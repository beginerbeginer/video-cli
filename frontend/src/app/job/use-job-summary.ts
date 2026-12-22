import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/api/client";

import { isTerminal } from "./job-state";

import type { JobView } from "./job-state";
import type { JobSummary } from "./use-job-session";

export interface UseJobSummaryOptions {
  // 終わるまで GET を取り直す間隔。
  intervalMs?: number;
}

// API がジョブを知らない（404。API を起動し直したなど）。終わったかどうかは、もう分からない。
// Why not null / Symbol: null は lint（unicorn/no-null）で使わない。Symbol はクエリのキャッシュの値として扱いにくい。
interface NotFound {
  notFound: true;
}
const NOT_FOUND: NotFound = { notFound: true };

type FetchedJob = JobView | NotFound;

function isNotFound(fetched: FetchedJob): fetched is NotFound {
  return "notFound" in fetched;
}

async function fetchJobView(jobId: string): Promise<FetchedJob> {
  const { data, response } = await apiClient.GET("/api/jobs/{job_id}", {
    params: { path: { job_id: jobId } },
  });
  if (response.status === 404) {
    return NOT_FOUND;
  }
  if (data === undefined) {
    throw new Error(`HTTP ${String(response.status)}`);
  }
  return data;
}

function isSettled(fetched: FetchedJob | undefined): boolean {
  return fetched !== undefined && (isNotFound(fetched) || isTerminal(fetched.status));
}

// 404 のときは状態しか分からない。操作と出力ファイルは、呼び出し側が持っているものを使う。
export type JobSummaryUpdate = Pick<JobSummary, "status"> & Partial<JobSummary>;

/**
履歴に残った、今のジョブではないジョブの状態を、終わるまで GET で取り直す（#164）。
Why not useJob（SSE）で追う: 見えないジョブにもログと進捗の接続を 1 本ずつ張ることになる。
ブラウザが同じ相手に張れる接続は 6 本ほどなので、待ちのジョブが重なると、今のジョブの接続や GET が詰まる。
履歴に要るのはバッジの状態だけなので、短い GET で足りる。
*/
export function useJobSummary(
  jobId: string,
  { intervalMs = 1000 }: UseJobSummaryOptions = {},
): JobSummaryUpdate | undefined {
  const { data } = useQuery({
    queryKey: ["jobs", jobId, "summary"],
    queryFn: () => fetchJobView(jobId),
    // 取れなかったとき（API が一時的に止まったなど）も、終わりが分かるまで取り直し続ける。
    refetchInterval: (query) => (isSettled(query.state.data) ? false : intervalMs),
  });
  if (data === undefined) {
    return undefined;
  }
  if (isNotFound(data)) {
    // useJob の「見つからない」と同じく失敗として出す。待機中のまま残すと、終わらないジョブに見える。
    return { status: "failed" };
  }
  // 出力ファイルが決まっていない（null）ときは、呼び出し側が持っているもの（依頼したときのパス）を残す。
  return {
    operation: data.operation,
    status: data.status,
    ...(data.output_file !== null && { outputFile: data.output_file }),
  };
}
