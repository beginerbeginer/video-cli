import { apiClient } from "@/api/client";
import type { JobStatus } from "@/components/job/job-types";

import { createSseParser } from "./sse-parser";

import type { JobErrorInfo, JobEvent } from "./job-state";
import type { SseMessage } from "./sse-parser";

type Json = Record<string, unknown>;

const JOB_STATUSES = new Set<unknown>(["queued", "running", "succeeded", "failed", "cancelled"]);

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJobStatus(value: unknown): value is JobStatus {
  return JOB_STATUSES.has(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toProgress(data: Json): JobEvent | undefined {
  const { percent, out_time_seconds: outTimeSeconds, speed } = data;
  if (typeof outTimeSeconds !== "number" || typeof speed !== "string") {
    return undefined;
  }
  return typeof percent === "number"
    ? { type: "progress", percent, outTimeSeconds, speed }
    : { type: "progress", outTimeSeconds, speed };
}

function toLog(data: Json): JobEvent | undefined {
  return typeof data["line"] === "string" ? { type: "log", line: data["line"] } : undefined;
}

function toErrorInfo(error: unknown): JobErrorInfo | undefined {
  if (!isRecord(error) || typeof error["message"] !== "string") {
    return undefined;
  }
  const { message, detail } = error;
  return typeof detail === "string" ? { message, detail } : { message };
}

function toPaths(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : undefined;
}

function toStatus(data: Json): JobEvent | undefined {
  const { status } = data;
  if (!isJobStatus(status)) {
    return undefined;
  }
  const error = toErrorInfo(data["error"]);
  const outputFiles = toPaths(data["output_files"]);
  return {
    type: "status",
    status,
    ...(error !== undefined && { error }),
    ...(outputFiles !== undefined && { outputFiles }),
  };
}

const PARSERS: Record<string, (data: Json) => JobEvent | undefined> = {
  progress: toProgress,
  log: toLog,
  status: toStatus,
};

/**
SSE の 1 件を画面のイベントにする。形の違うものは undefined にして読み飛ばす。
Why not 例外にする: 1 件の崩れたイベントで、実行中のジョブの表示ごと止めたくない。
*/
export function toJobEvent(message: SseMessage): JobEvent | undefined {
  const parse = PARSERS[message.event];
  const data = parseJson(message.data);
  return parse === undefined || !isRecord(data) ? undefined : parse(data);
}

/**
GET /api/jobs/{id}/events を読み、イベントを届いた順に onEvent へ渡す。
API が流し終えて閉じたら resolve し、つながらない・途中で切れたときは reject する。
*/
export async function streamJobEvents(
  jobId: string,
  onEvent: (event: JobEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const { response } = await apiClient.GET("/api/jobs/{job_id}/events", {
    params: { path: { job_id: jobId } },
    parseAs: "stream",
    signal,
  });
  if (!response.ok || response.body === null) {
    throw new Error(`${response.url} が ${String(response.status)} を返しました`);
  }
  const push = createSseParser((message) => {
    const event = toJobEvent(message);
    if (event !== undefined) {
      onEvent(event);
    }
  });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    push(chunk.value);
  }
}
