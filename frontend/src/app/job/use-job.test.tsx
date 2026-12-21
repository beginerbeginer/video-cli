import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import { server } from "@/test/msw-server";
import { sseResponse } from "@/test/sse";
import type { SseItem } from "@/test/sse";

import { jobViews } from "./fixtures";
import { useJob } from "./use-job";

import type { JobView } from "./job-state";
import type { ReactNode } from "react";

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      {children}
    </QueryClientProvider>
  );
}

function renderUseJob() {
  return renderHook(() => useJob("job-1", { retryDelayMs: 0, maxRetries: 2 }), { wrapper });
}

// GET /api/jobs/job-1 が呼ばれるたびに、views を先頭から 1 つずつ返す（最後の 1 つは返し続ける）。
function respondJob(...views: JobView[]) {
  let calls = 0;
  server.use(
    http.get("/api/jobs/:jobId", () => {
      const view = views[Math.min(calls, views.length - 1)];
      calls += 1;
      return HttpResponse.json(view);
    }),
  );
  return () => calls;
}

// SSE の接続ごとに、streams を先頭から 1 つずつ流して閉じる。
function respondEvents(...streams: (readonly SseItem[])[]) {
  let connections = 0;
  server.use(
    http.get("/api/jobs/:jobId/events", () => {
      const items = streams[Math.min(connections, streams.length - 1)] ?? [];
      connections += 1;
      return sseResponse(items);
    }),
  );
  return () => connections;
}

describe("useJob", () => {
  it("SSE のイベントで、実行中から完了まで状態が変わり、ログがたまる", async () => {
    // Arrange
    respondJob(jobViews.queued);
    respondEvents([
      ["status", { status: "queued" }],
      ["status", { status: "running" }],
      ["progress", { percent: 50, out_time_seconds: 30, speed: "2.0x" }],
      ["log", { line: "frame=100" }],
      ["log", { line: "frame=200" }],
      ["progress", { percent: 100, out_time_seconds: 60, speed: "2.0x" }],
      ["status", { status: "succeeded" }],
    ]);

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state.status).toBe("succeeded");
    });
    expect(result.current.state).toMatchObject({ outputFile: "/videos/out.mp4" });
    expect(result.current.logs).toStrictEqual(["frame=100", "frame=200"]);
    expect(result.current.operation).toBe("trim");
    expect(result.current.outputFile).toBe("/videos/out.mp4");
  });

  it("実行中は % と速度が出る", async () => {
    // Arrange
    respondJob(jobViews.running);
    server.use(
      http.get("/api/jobs/:jobId/events", ({ request }) =>
        sseResponse(
          [
            ["status", { status: "running" }],
            ["progress", { percent: 42, out_time_seconds: 126, speed: "2.1x" }],
          ],
          { keepOpenUntil: request.signal },
        ),
      ),
    );

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state).toMatchObject({
        status: "running",
        percent: 42,
        outTimeSeconds: 126,
        expectedDurationSeconds: 300,
        speed: "2.1x",
      });
    });
  });

  it("% が出ない操作（percent が null）では、% なしの実行中になる", async () => {
    // Arrange
    respondJob(jobViews.queued);
    server.use(
      http.get("/api/jobs/:jobId/events", ({ request }) =>
        sseResponse(
          [
            ["status", { status: "running" }],
            // percent が null の見本は JSON から取る（テストに null を直接書けない: unicorn/no-null）。
            ["progress", { ...jobViews.queued.progress, out_time_seconds: 75, speed: "8.4x" }],
          ],
          { keepOpenUntil: request.signal },
        ),
      ),
    );

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state).toMatchObject({ status: "running", outTimeSeconds: 75 });
    });
    expect(result.current.state).not.toHaveProperty("percent");
  });

  it("失敗したら、エラーの文と詳細が出る", async () => {
    // Arrange
    respondJob(jobViews.running);
    respondEvents([
      ["status", { status: "running" }],
      ["log", { line: "Invalid argument" }],
      [
        "status",
        {
          status: "failed",
          error: { message: "ffmpeg の実行に失敗しました。", detail: "終了コード: 1" },
        },
      ],
    ]);

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state).toStrictEqual({
        status: "failed",
        message: "ffmpeg の実行に失敗しました。",
        detail: "終了コード: 1",
      });
    });
    expect(result.current.logs).toStrictEqual(["Invalid argument"]);
  });

  it("cancel を呼ぶと本文の無い POST でキャンセルを頼み、キャンセル済みになって接続を閉じる", async () => {
    // Arrange
    respondJob(jobViews.running);
    let cancelRequest: Request | undefined;
    let isClosed = false;
    const finish = new AbortController();
    server.use(
      http.get("/api/jobs/:jobId/events", ({ request }) => {
        request.signal.addEventListener("abort", () => {
          isClosed = true;
        });
        return sseResponse(
          [
            ["status", { status: "running" }],
            ["progress", { percent: 30, out_time_seconds: 18, speed: "2.0x" }],
          ],
          { keepOpenUntil: finish.signal },
        );
      }),
      http.post("/api/jobs/:jobId/cancel", ({ request }) => {
        cancelRequest = request;
        return HttpResponse.json(jobViews.cancelled, { status: 202 });
      }),
    );
    const { result } = renderUseJob();
    await waitFor(() => {
      expect(result.current.state.status).toBe("running");
    });

    // Act
    act(() => {
      result.current.cancel();
    });

    // Assert
    await waitFor(() => {
      expect(result.current.state).toStrictEqual({
        status: "cancelled",
        percent: 30,
        partialOutputNote: "途中まで書かれた出力ファイルは消しました。",
      });
    });
    expect(cancelRequest?.headers.get("Content-Type")).toBe("application/json");
    await waitFor(() => {
      expect(isClosed).toBe(true);
    });
    finish.abort();
  });

  it("終わらないまま接続が切れたら GET で状態を取り直し、終わっていればつなぎ直さない", async () => {
    // Arrange
    const getCalls = respondJob(jobViews.running, jobViews.succeeded);
    const connections = respondEvents([
      ["status", { status: "running" }],
      ["progress", { percent: 40, out_time_seconds: 24, speed: "2.0x" }],
    ]);

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state.status).toBe("succeeded");
    });
    expect(getCalls()).toBe(2);
    expect(connections()).toBe(1);
  });

  it("取り直してもまだ実行中ならつなぎ直し、流し直されたイベントは重ねない", async () => {
    // Arrange
    respondJob(jobViews.running);
    const connections = respondEvents(
      [
        ["status", { status: "running" }],
        ["log", { line: "a" }],
      ],
      [
        ["status", { status: "running" }],
        ["log", { line: "a" }],
        ["log", { line: "b" }],
        ["status", { status: "succeeded" }],
      ],
    );

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state.status).toBe("succeeded");
    });
    expect(result.current.logs).toStrictEqual(["a", "b"]);
    expect(connections()).toBe(2);
  });

  it("API につながらないままなら、何度か試したあと失敗として理由を出す", async () => {
    // Arrange
    server.use(
      http.get("/api/jobs/:jobId", () => HttpResponse.error()),
      http.get("/api/jobs/:jobId/events", () => HttpResponse.error()),
    );

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state).toMatchObject({
        status: "failed",
        message: expect.stringContaining("接続が切れ") as unknown,
      });
    });
  });

  it("ジョブが見つからない（API を起動し直したなど）ときは、失敗として理由を出す", async () => {
    // Arrange
    server.use(
      http.get("/api/jobs/:jobId", () =>
        HttpResponse.json(
          { errors: [{ field: undefined, message: "ジョブが見つかりません。" }] },
          { status: 404 },
        ),
      ),
    );
    const connections = respondEvents([]);

    // Act
    const { result } = renderUseJob();

    // Assert
    await waitFor(() => {
      expect(result.current.state).toStrictEqual({
        status: "failed",
        message: "ジョブが見つかりません。",
      });
    });
    expect(connections()).toBe(0);
  });
});
