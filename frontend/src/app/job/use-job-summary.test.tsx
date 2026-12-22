import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import { server } from "@/test/msw-server";

import { jobViews } from "./fixtures";
import { useJobSummary } from "./use-job-summary";

import type { JobView } from "./job-state";
import type { ReactNode } from "react";

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      {children}
    </QueryClientProvider>
  );
}

function renderUseJobSummary() {
  return renderHook(() => useJobSummary("job-1", { intervalMs: 10 }), { wrapper });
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

describe("useJobSummary", () => {
  it("終わるまで取り直し、終わった状態と操作・出力ファイルを返す", async () => {
    // Arrange
    respondJob(jobViews.queued, jobViews.running, jobViews.succeeded);

    // Act
    const { result } = renderUseJobSummary();

    // Assert
    await waitFor(() => {
      expect(result.current).toStrictEqual({
        operation: "trim",
        outputFile: "/videos/out.mp4",
        status: "succeeded",
      });
    });
  });

  it("終わったあとは取り直さない", async () => {
    // Arrange
    const calls = respondJob(jobViews.cancelled);
    const { result } = renderUseJobSummary();
    await waitFor(() => {
      expect(result.current?.status).toBe("cancelled");
    });

    // Act
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert
    expect(calls()).toBe(1);
  });

  it("API がジョブを知らない（404）ときは、失敗として返す", async () => {
    // Arrange
    server.use(
      http.get("/api/jobs/:jobId", () =>
        HttpResponse.json({ detail: "not found" }, { status: 404 }),
      ),
    );

    // Act
    const { result } = renderUseJobSummary();

    // Assert
    await waitFor(() => {
      expect(result.current?.status).toBe("failed");
    });
  });

  it("出力ファイルがまだ決まっていない（null）ときは、出力ファイルを返さない", async () => {
    // Arrange
    // cancelled の見本は、途中までの出力を消したので output_file が null。
    respondJob(jobViews.cancelled);

    // Act
    const { result } = renderUseJobSummary();

    // Assert
    await waitFor(() => {
      expect(result.current).toStrictEqual({ operation: "trim", status: "cancelled" });
    });
  });

  it("まだ答えが無いあいだは undefined を返す", () => {
    // Arrange
    respondJob(jobViews.running);

    // Act
    const { result } = renderUseJobSummary();

    // Assert
    expect(result.current).toBeUndefined();
  });
});
