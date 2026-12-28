import type { components } from "@/api/schema";
import type { JobPanelState, JobStatus } from "@/components/job/job-types";

export type JobView = components["schemas"]["JobView"];

export interface JobErrorInfo {
  message: string;
  detail?: string;
}

// SSE の 1 件。API の null は、受け取った時点（job-events.ts）で「項目なし」に直してから渡す。
export type JobEvent =
  | { type: "progress"; percent?: number; outTimeSeconds: number; speed: string }
  | { type: "log"; line: string }
  | { type: "status"; status: JobStatus; error?: JobErrorInfo; outputFiles?: readonly string[] };

/**
画面が覚えておく 1 つのジョブの状態。GET の結果と SSE のイベントを、届いた順に重ねて作る。
*/
export interface JobModel {
  status: JobStatus;
  operation?: string;
  outputFile?: string;
  // 終わる前は書き出す予定のファイル、終わったあとは実際に書いたファイル。
  outputFiles?: readonly string[];
  percent?: number;
  outTimeSeconds: number;
  speed: string;
  logs: readonly string[];
  error?: JobErrorInfo;
  // 経過時間は API が返さないので、画面が状態の変わりを見た時刻（ミリ秒）から数える。
  startedAt?: number;
  finishedAt?: number;
}

export type JobAction =
  | { type: "snapshot"; view: JobView; now: number }
  | { type: "event"; event: JobEvent; now: number }
  | { type: "lost"; message: string; now: number };

export const initialJobModel: JobModel = {
  status: "queued",
  outTimeSeconds: 0,
  speed: "",
  logs: [],
};

const TERMINAL_STATUSES = new Set<JobStatus>(["succeeded", "failed", "cancelled"]);

export function isTerminal(status: JobStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

function withStatus(model: JobModel, status: JobStatus, now: number): JobModel {
  const next: JobModel = { ...model, status };
  if (status !== "queued" && next.startedAt === undefined) {
    next.startedAt = now;
  }
  if (isTerminal(status) && next.finishedAt === undefined) {
    next.finishedAt = now;
  }
  return next;
}

function withError(model: JobModel, error: JobErrorInfo | undefined): JobModel {
  return error === undefined ? model : { ...model, error };
}

function toErrorInfo(error: JobView["error"]): JobErrorInfo | undefined {
  if (error === null) {
    return undefined;
  }
  return error.detail === null
    ? { message: error.message }
    : { message: error.message, detail: error.detail };
}

// 空（キャンセルで消した・古い応答で分からない）なら、前に知っていたパスを残す。理由は applySnapshot の output_file と同じ。
function withOutputFiles(model: JobModel, outputFiles: readonly string[] = []): JobModel {
  const [first] = outputFiles;
  return first === undefined ? model : { ...model, outputFile: first, outputFiles };
}

type Progress = Extract<JobEvent, { type: "progress" }>;

// % が無い進み具合が来たら、前の % を残さずに消す（exactOptionalPropertyTypes なので undefined は入れられない）。
function withProgress(model: JobModel, progress: Progress): JobModel {
  const { percent: _previous, ...rest } = model;
  const next: JobModel = {
    ...rest,
    outTimeSeconds: progress.outTimeSeconds,
    speed: progress.speed,
  };
  return progress.percent === undefined ? next : { ...next, percent: progress.percent };
}

function applySnapshot(model: JobModel, view: JobView, now: number): JobModel {
  const { percent, out_time_seconds: outTimeSeconds, speed } = view.progress;
  const progress: Progress =
    percent === null
      ? { type: "progress", outTimeSeconds, speed }
      : { type: "progress", percent, outTimeSeconds, speed };
  const next: JobModel = {
    ...withProgress(withStatus(model, view.status, now), progress),
    operation: view.operation,
  };
  // キャンセルで途中のファイルを消すと null になるが、パネルの見出しには何を作ろうとしたかを出し続けたい。
  if (view.output_file !== null) {
    next.outputFile = view.output_file;
  }
  return withError(withOutputFiles(next, view.output_files), toErrorInfo(view.error));
}

function applyEvent(model: JobModel, event: JobEvent, now: number): JobModel {
  switch (event.type) {
    case "progress": {
      return withProgress(model, event);
    }
    case "log": {
      return { ...model, logs: [...model.logs, event.line] };
    }
    case "status": {
      const next = withStatus(model, event.status, now);
      return withError(withOutputFiles(next, event.outputFiles), event.error);
    }
  }
}

export function jobReducer(model: JobModel, action: JobAction): JobModel {
  switch (action.type) {
    case "snapshot": {
      return applySnapshot(model, action.view, action.now);
    }
    case "event": {
      return applyEvent(model, action.event, action.now);
    }
    case "lost": {
      return withError(withStatus(model, "failed", action.now), { message: action.message });
    }
  }
}

const toSeconds = (milliseconds: number) => milliseconds / 1000;

function elapsedSeconds(model: JobModel, now: number): number {
  // 表示の時刻は 1 秒ごとにしか進まないので、始まった直後は起点より前になりうる。0 秒で止める。
  return model.startedAt === undefined
    ? 0
    : Math.max(0, toSeconds((model.finishedAt ?? now) - model.startedAt));
}

// API の進み具合は「書き出した秒数 ÷ 予定の長さ」なので、逆にたどれば予定の長さが分かる。
// Why not API に予定の長さを足す: JobView の形を変えると #89 の API とテストに手が入る。画面の表示だけのために広げない。
function expectedDuration(percent: number, outTimeSeconds: number): number | undefined {
  return percent > 0 ? (outTimeSeconds * 100) / percent : undefined;
}

function runningState(model: JobModel, now: number): JobPanelState {
  const state: JobPanelState = {
    status: "running",
    outTimeSeconds: model.outTimeSeconds,
    speed: model.speed,
    elapsedSeconds: elapsedSeconds(model, now),
  };
  if (model.percent === undefined) {
    return state;
  }
  const expected = expectedDuration(model.percent, model.outTimeSeconds);
  return {
    ...state,
    percent: model.percent,
    ...(expected !== undefined && { expectedDurationSeconds: expected }),
  };
}

// #89 で、キャンセルしたときは途中まで書いた出力ファイルを消すと決めた（api/jobs.py の KEEP_PARTIAL_OUTPUT_ON_CANCEL）。
const PARTIAL_OUTPUT_NOTE = "途中まで書かれた出力ファイルは消しました。";

export function toPanelState(model: JobModel, now: number): JobPanelState {
  switch (model.status) {
    case "queued": {
      return { status: "queued" };
    }
    case "running": {
      return runningState(model, now);
    }
    case "succeeded": {
      return {
        status: "succeeded",
        outputFile: model.outputFile ?? "",
        ...(model.outputFiles !== undefined &&
          model.outputFiles.length > 1 && { outputFiles: model.outputFiles }),
        elapsedSeconds: elapsedSeconds(model, now),
      };
    }
    case "failed": {
      const error = model.error ?? { message: "ジョブが失敗しました。" };
      return { status: "failed", ...error };
    }
    case "cancelled": {
      return {
        status: "cancelled",
        ...(model.percent !== undefined && { percent: model.percent }),
        partialOutputNote: PARTIAL_OUTPUT_NOTE,
      };
    }
  }
}
