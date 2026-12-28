import { useMutation } from "@tanstack/react-query";
import { useEffect, useReducer, useState } from "react";

import { apiClient } from "@/api/client";
import type { JobPanelState, JobStatus } from "@/components/job/job-types";

import { streamJobEvents } from "./job-events";
import { initialJobModel, isTerminal, jobReducer, toPanelState } from "./job-state";

import type { JobAction, JobEvent, JobView } from "./job-state";

export type JobEventSource = (
  jobId: string,
  onEvent: (event: JobEvent) => void,
  signal: AbortSignal,
) => Promise<void>;

export interface UseJobOptions {
  // イベントの受け取り方。既定は SSE（GET /api/jobs/{id}/events）。
  subscribe?: JobEventSource;
  // 切れてからつなぎ直すまでの待ち時間。
  retryDelayMs?: number;
  // 何も届かないまま、続けて何回つなぎ直したらあきらめるか。
  maxRetries?: number;
}

export interface UseJobResult {
  status: JobStatus;
  state: JobPanelState;
  logs: readonly string[];
  operation: string | undefined;
  outputFile: string | undefined;
  outputFiles: readonly string[] | undefined;
  cancel: () => void;
}

const NOT_FOUND_MESSAGE = "ジョブが見つかりません。";
const LOST_MESSAGE =
  "API との接続が切れ、実行状況を確かめられません。video-gui が動いているか確かめて、画面を読み込み直してください。";

const NOT_FOUND = Symbol("not-found");

async function fetchJob(
  jobId: string,
  signal: AbortSignal,
): Promise<JobView | typeof NOT_FOUND | undefined> {
  try {
    const { data, response } = await apiClient.GET("/api/jobs/{job_id}", {
      params: { path: { job_id: jobId } },
      signal,
    });
    return response.status === 404 ? NOT_FOUND : data;
  } catch {
    // つながらないときは「分からない」として扱い、呼び出し側でつなぎ直す。
    return undefined;
  }
}

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

interface FollowOptions {
  jobId: string;
  dispatch: (action: JobAction) => void;
  subscribe: JobEventSource;
  signal: AbortSignal;
  retryDelayMs: number;
  maxRetries: number;
}

interface Connection {
  // この接続で新しく受け取ったイベントがあったか
  progressed: boolean;
  // 終わった status を受け取ったか
  finished: boolean;
}

function isFinishEvent(event: JobEvent): boolean {
  return event.type === "status" && isTerminal(event.status);
}

/**
1 回つなぎ、イベントを dispatch する。終わった status が来たら、API が閉じるのを待たずにこちらから閉じる。
API は接続のたびにイベントを最初から流し直す（api/jobs.py の iter_events）ので、すでに受け取った数（applied）までは読み飛ばす。
*/
async function connectOnce(
  { jobId, dispatch, subscribe, signal }: FollowOptions,
  applied: { count: number },
): Promise<Connection> {
  const connection = new AbortController();
  const stop = () => {
    connection.abort();
  };
  signal.addEventListener("abort", stop);
  const result: Connection = { progressed: false, finished: false };
  let index = 0;
  try {
    await subscribe(
      jobId,
      (event) => {
        index += 1;
        if (index <= applied.count || result.finished) {
          return;
        }
        applied.count = index;
        result.progressed = true;
        dispatch({ type: "event", event, now: Date.now() });
        if (!isFinishEvent(event)) {
          return;
        }
        result.finished = true;
        stop();
      },
      connection.signal,
    );
  } catch {
    // 切れたときは、呼び出し側が GET で取り直す。
  } finally {
    signal.removeEventListener("abort", stop);
  }
  return result;
}

/**
GET で今の状態を取り、SSE でその後を追う。切れたら GET で取り直し、まだ終わっていなければつなぎ直す。
*/
async function followJob(options: FollowOptions): Promise<void> {
  const { jobId, dispatch, signal, retryDelayMs, maxRetries } = options;
  const applied = { count: 0 };
  // signal.aborted を直接読むと、ループの条件で false に絞り込まれ、await のあとの確認が「不要な条件」になる。
  const isStopped = () => signal.aborted;
  let failures = 0;
  while (!isStopped()) {
    const view = await fetchJob(jobId, signal);
    if (isStopped()) {
      return;
    }
    if (view === NOT_FOUND) {
      dispatch({ type: "lost", message: NOT_FOUND_MESSAGE, now: Date.now() });
      return;
    }
    if (view !== undefined) {
      dispatch({ type: "snapshot", view, now: Date.now() });
      if (isTerminal(view.status)) {
        return;
      }
    }
    const connection = await connectOnce(options, applied);
    if (connection.finished || isStopped()) {
      return;
    }
    failures = view !== undefined || connection.progressed ? 0 : failures + 1;
    if (failures > maxRetries) {
      dispatch({ type: "lost", message: LOST_MESSAGE, now: Date.now() });
      return;
    }
    await wait(retryDelayMs, signal);
  }
}

// 実行中だけ 1 秒ごとに時刻を進め、経過時間と残り時間の表示を動かす。
function useNow(isTicking: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!isTicking) {
      return;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [isTicking]);
  return now;
}

/**
1 つのジョブの実行状況を追う。jobId が変わるときは、呼び出し側で key を変えて作り直す。
*/
export function useJob(
  jobId: string,
  { subscribe = streamJobEvents, retryDelayMs = 1000, maxRetries = 5 }: UseJobOptions = {},
): UseJobResult {
  const [model, dispatch] = useReducer(jobReducer, initialJobModel);
  const isFinished = isTerminal(model.status);

  // 終わったら（キャンセルの応答で先に分かったときも）片付けで接続を閉じる。終わったあとはつなぎ直さない。
  useEffect(() => {
    if (isFinished) {
      return;
    }
    const controller = new AbortController();
    void followJob({
      jobId,
      dispatch,
      subscribe,
      signal: controller.signal,
      retryDelayMs,
      maxRetries,
    });
    return () => {
      controller.abort();
    };
  }, [jobId, isFinished, subscribe, retryDelayMs, maxRetries]);

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.POST("/api/jobs/{job_id}/cancel", {
        params: { path: { job_id: jobId } },
      });
      return data;
    },
    onSuccess: (view) => {
      if (view !== undefined) {
        dispatch({ type: "snapshot", view, now: Date.now() });
      }
    },
  });

  const now = useNow(model.status === "running");
  return {
    status: model.status,
    state: toPanelState(model, now),
    logs: model.logs,
    operation: model.operation,
    outputFile: model.outputFile,
    outputFiles: model.outputFiles,
    cancel: () => {
      cancelMutation.mutate();
    },
  };
}
