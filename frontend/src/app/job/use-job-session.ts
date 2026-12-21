import { useMutation } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { apiClient } from "@/api/client";
import type { components } from "@/api/schema";
import type { JobHistoryItem } from "@/components/job/JobHistory";

export type JobRequest = components["schemas"]["JobRequest"];

export interface JobFieldError {
  // 項目に結び付かないエラー（上書きの確認や API の不調など）では無い。
  field?: string;
  message: string;
}

export type StartJobResult = { ok: true; jobId: string } | { ok: false; errors: JobFieldError[] };

const UNREACHABLE_MESSAGE = "API につながらず、ジョブを始められませんでした。";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toFieldError(value: unknown): JobFieldError | undefined {
  if (!isRecord(value) || typeof value["message"] !== "string") {
    return undefined;
  }
  const { field, message } = value;
  return typeof field === "string" ? { field, message } : { message };
}

// API は入力エラー（422）と上書きの確認（409）を {"errors": [{field, message}]} で返す（#85, #89）。
// 生成した型は FastAPI の既定の 422（HTTPValidationError）のままなので、形は実行時に確かめる。
function toFieldErrors(body: unknown, status: number): JobFieldError[] {
  const errors = isRecord(body) && Array.isArray(body["errors"]) ? body["errors"] : [];
  const parsed = errors.map((error) => toFieldError(error)).filter((error) => error !== undefined);
  return parsed.length > 0
    ? parsed
    : [{ message: `ジョブを始められませんでした（HTTP ${String(status)}）。` }];
}

export async function postJob(request: JobRequest): Promise<StartJobResult> {
  try {
    const { data, error, response } = await apiClient.POST("/api/jobs", { body: request });
    return data === undefined
      ? { ok: false, errors: toFieldErrors(error, response.status) }
      : { ok: true, jobId: data.job_id };
  } catch {
    return { ok: false, errors: [{ message: UNREACHABLE_MESSAGE }] };
  }
}

export type JobSummary = Omit<JobHistoryItem, "id">;

interface SessionState {
  currentJobId?: string;
  // 新しい順
  history: readonly JobHistoryItem[];
  requests: ReadonlyMap<string, JobRequest>;
}

// 出力先の項目名は操作によらず output_file（concat も同じ）。
// Why not 操作ごとの項目名の表を持つ: 履歴の見出しに使うだけで、正しいパスは GET の結果で上書きされる（report）。
function outputFileOf(request: JobRequest): string {
  const value = request.params["output_file"];
  return typeof value === "string" ? value : "";
}

function isSameSummary(item: JobHistoryItem, summary: JobSummary): boolean {
  return (
    item.operation === summary.operation &&
    item.outputFile === summary.outputFile &&
    item.status === summary.status
  );
}

function initialState(initialJobId: string | undefined): SessionState {
  if (initialJobId === undefined) {
    return { history: [], requests: new Map() };
  }
  return {
    currentJobId: initialJobId,
    history: [{ id: initialJobId, operation: "", outputFile: "", status: "queued" }],
    requests: new Map(),
  };
}

function addJob(state: SessionState, jobId: string, request: JobRequest): SessionState {
  const item: JobHistoryItem = {
    id: jobId,
    operation: request.operation,
    outputFile: outputFileOf(request),
    status: "queued",
  };
  return {
    currentJobId: jobId,
    history: [item, ...state.history],
    requests: new Map(state.requests).set(jobId, request),
  };
}

export interface UseJobSessionOptions {
  // 画面を開いた時点で追うジョブ。
  initialJobId?: string | undefined;
}

export interface JobSession {
  currentJobId: string | undefined;
  history: readonly JobHistoryItem[];
  isStarting: boolean;
  start: (request: JobRequest) => Promise<StartJobResult>;
  // 今のジョブと同じ依頼で、もう一度始める。
  retry: () => Promise<StartJobResult | undefined>;
  report: (jobId: string, summary: JobSummary) => void;
  dismiss: () => void;
}

/**
この画面で動かしたジョブ（今のジョブと履歴）を覚え、ジョブを始める。
フォーム（#96）と実行パネルの両方から使うので、App で 1 つ持って渡す。
*/
export function useJobSession({ initialJobId }: UseJobSessionOptions = {}): JobSession {
  const [state, setState] = useState(() => initialState(initialJobId));
  const mutation = useMutation({ mutationFn: postJob });

  // 実行パネルが effect の中から呼ぶので、同じ関数を返し続け、中身が変わらなければ state も変えない。
  // そうしないと「report → 描き直し → 新しい report → effect → report」と回り続ける。
  const report = useCallback((jobId: string, summary: JobSummary) => {
    setState((current) => {
      const index = current.history.findIndex((item) => item.id === jobId);
      const item = current.history[index];
      if (item === undefined || isSameSummary(item, summary)) {
        return current;
      }
      const history = current.history.with(index, { ...item, ...summary });
      return { ...current, history };
    });
  }, []);

  const start = async (request: JobRequest) => {
    const result = await mutation.mutateAsync(request);
    if (result.ok) {
      setState((current) => addJob(current, result.jobId, request));
    }
    return result;
  };

  return {
    currentJobId: state.currentJobId,
    history: state.history,
    isStarting: mutation.isPending,
    start,
    retry: async () => {
      const request =
        state.currentJobId === undefined ? undefined : state.requests.get(state.currentJobId);
      return request === undefined ? undefined : start(request);
    },
    report,
    dismiss: () => {
      setState(({ currentJobId: _current, ...rest }) => rest);
    },
  };
}
