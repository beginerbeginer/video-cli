import { useId } from "react";

import { fileName } from "@/lib/format-job";

import { JobStatusBadge } from "./JobStatusBadge";

import type { JobStatus } from "./job-types";

export interface JobHistoryItem {
  id: string;
  operation: string;
  outputFile: string;
  status: JobStatus;
}

// このセッションで動かしたジョブの一覧。並べる順（ふつうは新しい順）は画面側が決める。
export function JobHistory({ jobs }: { jobs: readonly JobHistoryItem[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-semibold">
        このセッションのジョブ
      </h2>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">まだジョブはありません。</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {jobs.map((job) => (
            <li key={job.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <code className="shrink-0 rounded bg-muted px-1 font-mono text-xs">
                {job.operation}
              </code>
              <span className="min-w-0 flex-1 truncate" title={job.outputFile}>
                {fileName(job.outputFile)}
              </span>
              <JobStatusBadge status={job.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
