import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import { MOBILE_QUERY } from "@/app/use-viewport";
import { operations } from "@/components/layout/fixtures";
import { stubMatchMedia } from "@/test/match-media";
import { server } from "@/test/msw-server";
import { sseResponse } from "@/test/sse";
import type { SseItem } from "@/test/sse";

import { jobViews } from "./fixtures";
import { JobArea } from "./JobArea";
import { useJobSession } from "./use-job-session";

import type { JobView } from "./job-state";

const TRIM = operations[0];
const REQUEST = {
  operation: "trim",
  params: { input_file: "/videos/in.mp4", output_file: "/videos/out.mp4" },
  overwrite: false,
};

// フォーム（#96）の代わりに、「始める」ボタンでジョブを始める。
interface HarnessProps {
  withOperation?: boolean;
  onContinueWith?: (path: string) => void;
}

function Harness({ withOperation = true, onContinueWith }: HarnessProps) {
  const session = useJobSession();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void session.start(REQUEST);
        }}
      >
        始める
      </button>
      <JobArea
        session={session}
        operations={operations}
        selectedOperation={withOperation ? TRIM : undefined}
        {...(onContinueWith !== undefined && { onContinueWith })}
      />
    </>
  );
}

function renderArea(props: HarnessProps = {}) {
  return render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <Harness {...props} />
    </QueryClientProvider>,
  );
}

// POST /api/jobs を受け、呼ばれた順に job-1, job-2, ... を返す。
function acceptJobs() {
  let count = 0;
  server.use(
    http.post("/api/jobs", () => {
      count += 1;
      return HttpResponse.json({ job_id: `job-${String(count)}` }, { status: 202 });
    }),
  );
  return () => count;
}

function respondJob(view = jobViews.queued) {
  server.use(http.get("/api/jobs/:jobId", () => HttpResponse.json(view)));
}

function respondEvents(items: readonly SseItem[], { keepOpen = false } = {}) {
  server.use(
    http.get("/api/jobs/:jobId/events", ({ request }) =>
      sseResponse(items, keepOpen ? { keepOpenUntil: request.signal } : {}),
    ),
  );
}

async function startJob() {
  await userEvent.click(screen.getByRole("button", { name: "始める" }));
}

function panel() {
  return screen.getByRole("region", { name: "実行状況" });
}

// ジョブごとに GET の答えを変えられるようにする。SSE は終わりを知らせないまま開いておく。
function respondJobsById(views: Record<string, JobView>) {
  server.use(
    http.get("/api/jobs/:jobId", ({ params }) => {
      const view = views[String(params["jobId"])];
      return view === undefined
        ? HttpResponse.json({ detail: "not found" }, { status: 404 })
        : HttpResponse.json(view);
    }),
  );
  respondEvents([["status", { status: "running" }]], { keepOpen: true });
}

// 履歴は新しい順なので、前のジョブは 2 行目になる。
function previousJobRow() {
  const history = screen.getByRole("region", { name: "このセッションのジョブ" });
  const rows = within(history).getAllByRole("listitem");
  const [, previous] = rows;
  if (previous === undefined || rows.length !== 2) {
    throw new Error(`履歴の行が 2 つではありません（${String(rows.length)} 行）。`);
  }
  return previous;
}

describe("JobArea", () => {
  it("ジョブが無いときは、選んだ操作の名前と「未実行」のパネルを出す", () => {
    // Arrange / Act
    renderArea();

    // Assert
    expect(within(panel()).getByText("未実行")).toBeInTheDocument();
    expect(within(panel()).getByText("動画を切り出す")).toBeInTheDocument();
  });

  it("ジョブも選んだ操作も無いときは、何も出さない", () => {
    // Arrange / Act
    renderArea({ withOperation: false });

    // Assert
    expect(screen.queryByRole("region", { name: "実行状況" })).not.toBeInTheDocument();
  });

  it("始めると、実行中の % とログが出て、終わると完了と出力ファイルが出る", async () => {
    // Arrange
    acceptJobs();
    respondJob();
    respondEvents([
      ["status", { status: "running" }],
      ["progress", { percent: 50, out_time_seconds: 30, speed: "2.0x" }],
      ["log", { line: "frame=100" }],
      ["status", { status: "succeeded" }],
    ]);
    renderArea();

    // Act
    await startJob();

    // Assert
    expect(await within(panel()).findByText("完了")).toBeInTheDocument();
    expect(within(panel()).getByText("/videos/out.mp4")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "ffmpeg のログ" })).toHaveValue("frame=100");
    const history = screen.getByRole("region", { name: "このセッションのジョブ" });
    expect(within(history).getByText("out.mp4")).toBeInTheDocument();
    // 履歴の状態は、パネルが完了になったあとの effect で追いつくので、待ってから確かめる。
    expect(await within(history).findByText("完了")).toBeInTheDocument();
  });

  it("完了から「この出力で続ける」を押すと、出力ファイルを渡して未実行のパネルに戻る", async () => {
    // Arrange
    acceptJobs();
    respondJob(jobViews.succeeded);
    const onContinueWith = vi.fn<(path: string) => void>();
    renderArea({ onContinueWith });
    await startJob();
    await within(panel()).findByText("完了");

    // Act
    await userEvent.click(within(panel()).getByRole("button", { name: "この出力で続ける" }));

    // Assert
    expect(onContinueWith).toHaveBeenCalledWith("/videos/out.mp4");
    expect(within(panel()).getByText("未実行")).toBeInTheDocument();
  });

  it("出力が複数のジョブは、一覧から選んだファイルを渡して続けられる", async () => {
    // Arrange
    acceptJobs();
    respondJob({
      ...jobViews.succeeded,
      output_file: "/videos/a_001.mp4",
      output_files: ["/videos/a_001.mp4", "/videos/a_002.mp4"],
    });
    const onContinueWith = vi.fn<(path: string) => void>();
    renderArea({ onContinueWith });
    await startJob();

    // Act
    await userEvent.click(await within(panel()).findByRole("radio", { name: "a_002.mp4" }));
    await userEvent.click(within(panel()).getByRole("button", { name: "この出力で続ける" }));

    // Assert
    expect(onContinueWith).toHaveBeenCalledWith("/videos/a_002.mp4");
  });

  it("実行中は % と速度が出て、キャンセルを押すとキャンセル済みになる", async () => {
    // Arrange
    acceptJobs();
    respondJob();
    respondEvents(
      [
        ["status", { status: "running" }],
        ["progress", { percent: 42, out_time_seconds: 126, speed: "2.1x" }],
      ],
      { keepOpen: true },
    );
    let cancelled = 0;
    server.use(
      http.post("/api/jobs/:jobId/cancel", () => {
        cancelled += 1;
        return HttpResponse.json(jobViews.cancelled, { status: 202 });
      }),
    );
    renderArea();
    await startJob();
    expect(await within(panel()).findByText("42%")).toBeInTheDocument();
    expect(within(panel()).getByText("2.1x")).toBeInTheDocument();
    expect(within(panel()).getByText("2:06 / 5:00")).toBeInTheDocument();

    // Act
    await userEvent.click(within(panel()).getByRole("button", { name: "キャンセル" }));

    // Assert
    expect(await within(panel()).findByText("キャンセル済み")).toBeInTheDocument();
    expect(
      within(panel()).getByText("途中まで書かれた出力ファイルは消しました。"),
    ).toBeInTheDocument();
    expect(cancelled).toBe(1);
  });

  it("% が出ない操作では、% の代わりにその旨が出る", async () => {
    // Arrange
    acceptJobs();
    respondJob();
    respondEvents(
      [
        ["status", { status: "running" }],
        ["progress", { ...jobViews.queued.progress, out_time_seconds: 75, speed: "8.4x" }],
      ],
      { keepOpen: true },
    );
    renderArea();

    // Act
    await startJob();

    // Assert
    expect(await within(panel()).findByText("この操作は % が出ません")).toBeInTheDocument();
    expect(within(panel()).getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  });

  it("失敗すると理由が出て、詳細を開ける。「フォームに戻って直す」で未実行に戻る", async () => {
    // Arrange
    acceptJobs();
    respondJob();
    respondEvents([
      ["status", { status: "running" }],
      [
        "status",
        {
          status: "failed",
          error: { message: "ffmpeg の実行に失敗しました。", detail: "終了コード: 1" },
        },
      ],
    ]);
    renderArea();
    await startJob();
    expect(await within(panel()).findByText("ffmpeg の実行に失敗しました。")).toBeInTheDocument();

    // Act
    await userEvent.click(within(panel()).getByRole("button", { name: "詳細を表示" }));

    // Assert
    expect(within(panel()).getByText("終了コード: 1")).toBeInTheDocument();
    await userEvent.click(within(panel()).getByRole("button", { name: "フォームに戻って直す" }));
    expect(within(panel()).getByText("未実行")).toBeInTheDocument();
  });

  it("キャンセル済みから「同じ設定でもう一度」を押すと、同じ依頼でもう一度始める", async () => {
    // Arrange
    const posted = acceptJobs();
    respondJob(jobViews.cancelled);
    renderArea();
    await startJob();
    await within(panel()).findByText("キャンセル済み");

    // Act
    await userEvent.click(within(panel()).getByRole("button", { name: "同じ設定でもう一度" }));

    // Assert
    await waitFor(() => {
      expect(posted()).toBe(2);
    });
  });

  describe("前のジョブの履歴の状態（#164）", () => {
    it("前のジョブが終わった直後に次のジョブを始めると、前のジョブは最後の状態（完了）になる", async () => {
      // Arrange
      acceptJobs();
      const views: Record<string, JobView> = { "job-1": jobViews.running };
      respondJobsById(views);
      renderArea();
      await startJob();
      expect(await within(panel()).findByText("実行中")).toBeInTheDocument();

      // Act
      views["job-1"] = { ...jobViews.succeeded, id: "job-1" };
      views["job-2"] = { ...jobViews.queued, id: "job-2" };
      await startJob();

      // Assert
      expect(await within(previousJobRow()).findByText("完了")).toBeInTheDocument();
    });

    it("前のジョブが動いているあいだに次のジョブを始めると、前のジョブは終わったあとの状態（失敗）になる", async () => {
      // Arrange
      acceptJobs();
      const views: Record<string, JobView> = { "job-1": jobViews.running };
      respondJobsById(views);
      renderArea();
      await startJob();
      expect(await within(panel()).findByText("実行中")).toBeInTheDocument();
      views["job-2"] = { ...jobViews.queued, id: "job-2" };
      await startJob();
      expect(await within(previousJobRow()).findByText("実行中")).toBeInTheDocument();

      // Act
      views["job-1"] = { ...jobViews.failed, id: "job-1" };

      // Assert
      expect(
        await within(previousJobRow()).findByText("失敗", {}, { timeout: 3000 }),
      ).toBeInTheDocument();
    });

    it("スマホ幅で下から出るパネルを閉じているあいだに終わっても、開くボタンの状態が最後の状態（完了）になる", async () => {
      // Arrange
      const restore = stubMatchMedia(MOBILE_QUERY);
      acceptJobs();
      const views: Record<string, JobView> = { "job-1": jobViews.running };
      respondJobsById(views);
      renderArea();
      await startJob();
      const dialog = await screen.findByRole("dialog", { name: "実行状況" });
      expect(await within(panel()).findByText("実行中")).toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      // Act
      views["job-1"] = { ...jobViews.succeeded, id: "job-1" };

      // Assert
      const reopen = screen.getByRole("button", { name: /実行状況を見る/ });
      expect(await within(reopen).findByText("完了", {}, { timeout: 3000 })).toBeInTheDocument();
      restore();
    });
  });

  it("スマホ幅では、下から出るパネルに出し、閉じても下のボタンから開き直せる", async () => {
    // Arrange
    const restore = stubMatchMedia(MOBILE_QUERY);
    acceptJobs();
    respondJob();
    respondEvents([["status", { status: "running" }]], { keepOpen: true });
    renderArea();

    // Act
    await startJob();

    // Assert
    const dialog = await screen.findByRole("dialog", { name: "実行状況" });
    expect(await within(dialog).findByRole("progressbar")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /実行状況を見る/ }));
    expect(await screen.findByRole("dialog", { name: "実行状況" })).toBeInTheDocument();
    restore();
  });
});
