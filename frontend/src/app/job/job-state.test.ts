import { jobViews } from "./fixtures";
import { initialJobModel, jobReducer, toPanelState } from "./job-state";

import type { JobModel } from "./job-state";

function model(overrides: Partial<JobModel> = {}): JobModel {
  return { ...initialJobModel, ...overrides };
}

describe("jobReducer", () => {
  it("GET の結果を受け取ると、状態・進み具合・操作・出力ファイルを取り込む", () => {
    // Arrange / Act
    const next = jobReducer(initialJobModel, {
      type: "snapshot",
      view: jobViews.running,
      now: 1000,
    });

    // Assert
    expect(next).toMatchObject({
      status: "running",
      operation: "trim",
      outputFile: "/videos/out.mp4",
      percent: 20,
      outTimeSeconds: 12,
      speed: "2.0x",
      startedAt: 1000,
    });
  });

  it("GET の出力ファイルが null（キャンセルで消した）でも、前に知っていたパスは残す", () => {
    // Arrange
    const before = model({ outputFile: "/videos/out.mp4" });

    // Act
    const next = jobReducer(before, {
      type: "snapshot",
      view: jobViews.cancelled,
      now: 1000,
    });

    // Assert
    expect(next.outputFile).toBe("/videos/out.mp4");
  });

  it("出力が複数のジョブは、完了の知らせに付いた「実際にできたファイル」で一覧を置き換える", () => {
    // Arrange
    const planned = ["/videos/a_001.mp4", "/videos/a_002.mp4", "/videos/a_003.mp4"];
    const running = jobReducer(initialJobModel, {
      type: "snapshot",
      view: { ...jobViews.running, output_file: "/videos/a_001.mp4", output_files: planned },
      now: 0,
    });
    expect(running.outputFiles).toStrictEqual(planned);

    // Act
    const done = jobReducer(running, {
      type: "event",
      event: { type: "status", status: "succeeded", outputFiles: planned.slice(1) },
      now: 0,
    });

    // Assert
    expect(done.outputFiles).toStrictEqual(planned.slice(1));
    expect(done.outputFile).toBe("/videos/a_002.mp4");
  });

  it("progress のイベントで % と書き出し済みの秒数と速度が変わる", () => {
    // Arrange
    const before = model({ status: "running" });

    // Act
    const next = jobReducer(before, {
      type: "event",
      event: { type: "progress", percent: 55.5, outTimeSeconds: 33, speed: "3.1x" },
      now: 0,
    });

    // Assert
    expect(next).toMatchObject({ percent: 55.5, outTimeSeconds: 33, speed: "3.1x" });
  });

  it("progress に % が無い（予定の長さが無い操作）なら % を持たない", () => {
    // Arrange
    const before = model({ status: "running" });

    // Act
    const next = jobReducer(before, {
      type: "event",
      event: { type: "progress", outTimeSeconds: 75, speed: "8.4x" },
      now: 0,
    });

    // Assert
    expect(next.percent).toBeUndefined();
    expect(next.outTimeSeconds).toBe(75);
  });

  it("log のイベントは届いた順にログの末尾へ足す", () => {
    // Arrange
    const before = model({ logs: ["a"] });

    // Act
    const next = jobReducer(before, { type: "event", event: { type: "log", line: "b" }, now: 0 });

    // Assert
    expect(next.logs).toStrictEqual(["a", "b"]);
  });

  it("status が running になった時刻を、経過時間の起点にする", () => {
    // Arrange / Act
    const next = jobReducer(initialJobModel, {
      type: "event",
      event: { type: "status", status: "running" },
      now: 5000,
    });

    // Assert
    expect(next).toMatchObject({ status: "running", startedAt: 5000 });
  });

  it("終わった status を受け取ると終わった時刻を残し、そのあとの時刻では上書きしない", () => {
    // Arrange
    const started = model({ status: "running", startedAt: 1000 });
    const finished = jobReducer(started, {
      type: "event",
      event: { type: "status", status: "succeeded" },
      now: 4000,
    });

    // Act
    const again = jobReducer(finished, {
      type: "snapshot",
      view: jobViews.succeeded,
      now: 9000,
    });

    // Assert
    expect(again).toMatchObject({ status: "succeeded", startedAt: 1000, finishedAt: 4000 });
  });

  it("failed の status はエラーの文と詳細を持つ", () => {
    // Arrange / Act
    const next = jobReducer(model({ status: "running" }), {
      type: "event",
      event: {
        type: "status",
        status: "failed",
        error: { message: "ffmpeg が失敗しました", detail: "終了コード: 1" },
      },
      now: 0,
    });

    // Assert
    expect(next.error).toStrictEqual({ message: "ffmpeg が失敗しました", detail: "終了コード: 1" });
  });

  it("接続が戻らないときは、失敗として理由を持つ", () => {
    // Arrange / Act
    const next = jobReducer(model({ status: "running" }), {
      type: "lost",
      message: "つながりません",
      now: 0,
    });

    // Assert
    expect(next).toMatchObject({ status: "failed", error: { message: "つながりません" } });
  });
});

describe("toPanelState", () => {
  it("実行中は、% と経過秒数と、% から逆算した予定の長さを渡す", () => {
    // Arrange
    const running = model({
      status: "running",
      percent: 40,
      outTimeSeconds: 120,
      speed: "2.0x",
      startedAt: 10_000,
    });

    // Act
    const state = toPanelState(running, 40_000);

    // Assert
    expect(state).toStrictEqual({
      status: "running",
      percent: 40,
      outTimeSeconds: 120,
      expectedDurationSeconds: 300,
      speed: "2.0x",
      elapsedSeconds: 30,
    });
  });

  it("% が出ない操作の実行中は、% も予定の長さも渡さない", () => {
    // Arrange
    const running = model({ status: "running", outTimeSeconds: 75, speed: "8.4x", startedAt: 0 });

    // Act
    const state = toPanelState(running, 9000);

    // Assert
    expect(state).toStrictEqual({
      status: "running",
      outTimeSeconds: 75,
      speed: "8.4x",
      elapsedSeconds: 9,
    });
  });

  it("始まった時刻より前の時刻で表示しても、経過時間は 0 秒より小さくならない", () => {
    // Arrange
    const running = model({ status: "running", startedAt: 5000 });

    // Act
    const state = toPanelState(running, 4000);

    // Assert
    expect(state).toMatchObject({ elapsedSeconds: 0 });
  });

  it("待機中はそのまま待機中にする", () => {
    // Arrange / Act / Assert
    expect(toPanelState(model({ status: "queued" }), 0)).toStrictEqual({ status: "queued" });
  });

  it("完了は、出力ファイルと、始まってから終わるまでの秒数を渡す", () => {
    // Arrange
    const done = model({
      status: "succeeded",
      outputFile: "/videos/out.mp4",
      startedAt: 1000,
      finishedAt: 73_000,
    });

    // Act / Assert
    expect(toPanelState(done, 99_999)).toStrictEqual({
      status: "succeeded",
      outputFile: "/videos/out.mp4",
      elapsedSeconds: 72,
    });
  });

  it("完了した出力が複数なら、できたファイルの一覧も渡す", () => {
    // Arrange
    const outputFiles = ["/videos/a_001.mp4", "/videos/a_002.mp4"];
    const done = model({ status: "succeeded", outputFile: "/videos/a_001.mp4", outputFiles });

    // Act / Assert
    expect(toPanelState(done, 0)).toMatchObject({ outputFile: "/videos/a_001.mp4", outputFiles });
  });

  it("失敗は、エラーの文と詳細を渡す", () => {
    // Arrange
    const failed = model({ status: "failed", error: { message: "だめでした", detail: "stderr" } });

    // Act / Assert
    expect(toPanelState(failed, 0)).toStrictEqual({
      status: "failed",
      message: "だめでした",
      detail: "stderr",
    });
  });

  it("詳細の無い失敗は、詳細を渡さない", () => {
    // Arrange
    const failed = model({ status: "failed", error: { message: "だめでした" } });

    // Act / Assert
    expect(toPanelState(failed, 0)).toStrictEqual({ status: "failed", message: "だめでした" });
  });

  it("キャンセル済みは、止めた時点の % と、途中の出力ファイルを消したことを渡す", () => {
    // Arrange
    const cancelled = model({ status: "cancelled", percent: 63 });

    // Act / Assert
    expect(toPanelState(cancelled, 0)).toStrictEqual({
      status: "cancelled",
      percent: 63,
      partialOutputNote: "途中まで書かれた出力ファイルは消しました。",
    });
  });
});
