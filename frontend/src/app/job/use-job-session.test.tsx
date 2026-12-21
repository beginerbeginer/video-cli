import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import { server } from "@/test/msw-server";

import { useJobSession } from "./use-job-session";

import type { ReactNode } from "react";

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      {children}
    </QueryClientProvider>
  );
}

const TRIM_REQUEST = {
  operation: "trim",
  params: { input_file: "/videos/in.mp4", output_file: "/videos/out.mp4" },
  overwrite: false,
};

// POST /api/jobs を受け、呼ばれた順に job-1, job-2, ... を返す。受け取った本文も残す。
function acceptJobs() {
  const bodies: unknown[] = [];
  server.use(
    http.post("/api/jobs", async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({ job_id: `job-${String(bodies.length)}` }, { status: 202 });
    }),
  );
  return bodies;
}

describe("useJobSession", () => {
  it("はじめは今のジョブも履歴も無い", () => {
    // Arrange / Act
    const { result } = renderHook(() => useJobSession(), { wrapper });

    // Assert
    expect(result.current.currentJobId).toBeUndefined();
    expect(result.current.history).toStrictEqual([]);
  });

  it("start は操作・パラメータ・上書きを JSON で送り、返ったジョブを今のジョブにする", async () => {
    // Arrange
    const bodies = acceptJobs();
    const { result } = renderHook(() => useJobSession(), { wrapper });

    // Act
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.start(TRIM_REQUEST);
    });

    // Assert
    expect(bodies).toStrictEqual([TRIM_REQUEST]);
    expect(outcome).toStrictEqual({ ok: true, jobId: "job-1" });
    expect(result.current.currentJobId).toBe("job-1");
    expect(result.current.history).toStrictEqual([
      { id: "job-1", operation: "trim", outputFile: "/videos/out.mp4", status: "queued" },
    ]);
  });

  it("入力エラー（422）なら項目ごとのエラーを返し、今のジョブは変えない", async () => {
    // Arrange
    server.use(
      http.post("/api/jobs", () =>
        HttpResponse.json(
          { errors: [{ field: "start_raw", message: "開始時間の形式が正しくありません。" }] },
          { status: 422 },
        ),
      ),
    );
    const { result } = renderHook(() => useJobSession(), { wrapper });

    // Act
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.start(TRIM_REQUEST);
    });

    // Assert
    expect(outcome).toStrictEqual({
      ok: false,
      errors: [{ field: "start_raw", message: "開始時間の形式が正しくありません。" }],
    });
    expect(result.current.currentJobId).toBeUndefined();
  });

  it("出力ファイルがすでにある（409）ときも、エラーの文を返す", async () => {
    // Arrange
    server.use(
      http.post("/api/jobs", () =>
        HttpResponse.json(
          { errors: [{ field: "output_file", message: "出力ファイルがすでにあります。" }] },
          { status: 409 },
        ),
      ),
    );
    const { result } = renderHook(() => useJobSession(), { wrapper });

    // Act
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.start(TRIM_REQUEST);
    });

    // Assert
    expect(outcome).toStrictEqual({
      ok: false,
      errors: [{ field: "output_file", message: "出力ファイルがすでにあります。" }],
    });
  });

  it("API につながらないときは、項目に結び付かないエラーを返す", async () => {
    // Arrange
    server.use(http.post("/api/jobs", () => HttpResponse.error()));
    const { result } = renderHook(() => useJobSession(), { wrapper });

    // Act
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.start(TRIM_REQUEST);
    });

    // Assert
    expect(outcome).toStrictEqual({
      ok: false,
      errors: [{ message: "API につながらず、ジョブを始められませんでした。" }],
    });
  });

  it("2 つ目を始めると、新しいジョブが今のジョブになり、履歴の先頭に並ぶ", async () => {
    // Arrange
    acceptJobs();
    const { result } = renderHook(() => useJobSession(), { wrapper });
    await act(async () => {
      await result.current.start(TRIM_REQUEST);
    });

    // Act
    await act(async () => {
      await result.current.start({ ...TRIM_REQUEST, operation: "speed" });
    });

    // Assert
    expect(result.current.currentJobId).toBe("job-2");
    expect(result.current.history.map((job) => job.id)).toStrictEqual(["job-2", "job-1"]);
  });

  it("report で、履歴のジョブの状態と出力ファイルを書き換える", async () => {
    // Arrange
    acceptJobs();
    const { result } = renderHook(() => useJobSession(), { wrapper });
    await act(async () => {
      await result.current.start(TRIM_REQUEST);
    });

    // Act
    act(() => {
      result.current.report("job-1", {
        operation: "trim",
        outputFile: "/videos/out.mp4",
        status: "succeeded",
      });
    });

    // Assert
    expect(result.current.history[0]).toMatchObject({ id: "job-1", status: "succeeded" });
  });

  it("dismiss で今のジョブを外す（履歴には残る）", async () => {
    // Arrange
    acceptJobs();
    const { result } = renderHook(() => useJobSession(), { wrapper });
    await act(async () => {
      await result.current.start(TRIM_REQUEST);
    });

    // Act
    act(() => {
      result.current.dismiss();
    });

    // Assert
    expect(result.current.currentJobId).toBeUndefined();
    expect(result.current.history).toHaveLength(1);
  });

  it("retry は今のジョブと同じ依頼でもう一度始める", async () => {
    // Arrange
    const bodies = acceptJobs();
    const { result } = renderHook(() => useJobSession(), { wrapper });
    await act(async () => {
      await result.current.start(TRIM_REQUEST);
    });

    // Act
    await act(async () => {
      await result.current.retry();
    });

    // Assert
    expect(bodies).toStrictEqual([TRIM_REQUEST, TRIM_REQUEST]);
    expect(result.current.currentJobId).toBe("job-2");
  });

  it("始める前から決まっているジョブ（initialJobId）を今のジョブにして始められる", async () => {
    // Arrange / Act
    const { result } = renderHook(() => useJobSession({ initialJobId: "job-9" }), { wrapper });

    // Assert
    await waitFor(() => {
      expect(result.current.currentJobId).toBe("job-9");
    });
    expect(result.current.history).toStrictEqual([
      { id: "job-9", operation: "", outputFile: "", status: "queued" },
    ]);
  });
});
