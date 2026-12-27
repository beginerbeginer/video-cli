import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { estimateRemainingSeconds, fileName, formatBytes, formatDuration } from "@/lib/format-job";
import { cn } from "@/lib/utils";

import { JobStatusBadge } from "./JobStatusBadge";
import { OutputFileList } from "./OutputFileList";

import type { JobPanelState } from "./job-types";
import type { ReactNode } from "react";

export interface JobPanelProps {
  operation: string;
  operationLabel: string;
  outputFile: string;
  // 出力の個数。複数のときは、見出しに「ほか N 個」を添える。
  outputCount?: number;
  state: JobPanelState;
  onCancel: () => void;
  onCopyPath: (path: string) => void;
  onContinueWith: (path: string) => void;
  onCopyDetail: (detail: string) => void;
  onBackToForm: () => void;
  onRetry: () => void;
}

type Handlers = Omit<
  JobPanelProps,
  "operation" | "operationLabel" | "outputFile" | "outputCount" | "state"
>;
type StateOf<S extends JobPanelState["status"]> = Extract<JobPanelState, { status: S }>;

/**
ジョブの実行状況。置き場所（フォームの右・下、スマホ幅の Sheet）は画面側が決め、中身はどこでも同じにする。
*/
export function JobPanel({
  operation,
  operationLabel,
  outputFile,
  outputCount = 1,
  state,
  ...handlers
}: JobPanelProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground shadow-sm",
        state.status === "succeeded" && "border-success",
        state.status === "failed" && "border-destructive/50",
      )}
    >
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="font-semibold">
            実行状況
          </h2>
          <JobStatusBadge status={state.status} />
        </div>
        <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <code className="rounded bg-muted px-1 font-mono text-xs text-foreground">
            {operation}
          </code>
          <span>{operationLabel}</span>
          {/* 出力ファイルはフォームで決まる。決まる前に矢印だけ出すと、何かが欠けて見える。 */}
          {outputFile !== "" && (
            <>
              <span aria-hidden="true">→</span>
              <span className="truncate" title={outputFile}>
                {fileName(outputFile)}
              </span>
              {/* 名前と同じ要素に入れると、名前が長いときに個数まで「…」で隠れる。 */}
              {outputCount > 1 && (
                <span className="shrink-0">{`ほか ${String(outputCount - 1)} 個`}</span>
              )}
            </>
          )}
        </p>
      </header>
      <JobPanelBody state={state} handlers={handlers} />
    </section>
  );
}

function JobPanelBody({ state, handlers }: { state: JobPanelState; handlers: Handlers }) {
  switch (state.status) {
    case "idle": {
      return <Note>「実行する」を押すと、ここに進み具合が出ます。</Note>;
    }
    case "queued": {
      return <QueuedBody onCancel={handlers.onCancel} />;
    }
    case "running": {
      return <RunningBody state={state} onCancel={handlers.onCancel} />;
    }
    case "succeeded": {
      return <SucceededBody state={state} handlers={handlers} />;
    }
    case "failed": {
      return <FailedBody state={state} handlers={handlers} />;
    }
    case "cancelled": {
      return <CancelledBody state={state} onRetry={handlers.onRetry} />;
    }
  }
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Stats({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function QueuedBody({ onCancel }: { onCancel: () => void }) {
  return (
    <>
      <Note>前のジョブが終わると始まります。ffmpeg は 1 つずつ動かします。</Note>
      <Actions>
        <Button variant="outline" onClick={onCancel}>
          取り消す
        </Button>
      </Actions>
    </>
  );
}

function ProgressBar({ percent }: { percent: number | undefined }) {
  // % が無い操作で 0 % のバーを出すと止まって見えるので、動き続けるバーにする。
  const isDeterminate = percent !== undefined;
  return (
    <div
      role="progressbar"
      aria-label="進み具合"
      aria-valuemin={0}
      aria-valuemax={100}
      {...(isDeterminate && { "aria-valuenow": percent })}
      className="h-2 w-full overflow-hidden rounded-full bg-primary/20"
    >
      <div
        className={cn(
          "h-full rounded-full bg-primary transition-[width]",
          !isDeterminate && "w-full animate-pulse",
        )}
        style={isDeterminate ? { width: `${String(percent)}%` } : undefined}
      />
    </div>
  );
}

function writtenText(state: StateOf<"running">) {
  const written = formatDuration(state.outTimeSeconds);
  return state.expectedDurationSeconds === undefined
    ? written
    : `${written} / ${formatDuration(state.expectedDurationSeconds)}`;
}

function RunningBody({ state, onCancel }: { state: StateOf<"running">; onCancel: () => void }) {
  const remaining = estimateRemainingSeconds(state.percent, state.elapsedSeconds);
  return (
    <>
      {state.percent === undefined ? (
        <Note>この操作は % が出ません</Note>
      ) : (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-4xl font-semibold tabular-nums">{`${String(Math.round(state.percent))}%`}</span>
          {remaining !== undefined && (
            <span className="text-sm text-muted-foreground tabular-nums">{`残り 約 ${formatDuration(remaining)}`}</span>
          )}
        </div>
      )}
      <ProgressBar percent={state.percent} />
      <Stats
        items={[
          ["書き出し済み", writtenText(state)],
          ["速度", state.speed],
          ["経過時間", formatDuration(state.elapsedSeconds)],
        ]}
      />
      <Actions>
        <Button variant="outline" onClick={onCancel}>
          キャンセル
        </Button>
      </Actions>
    </>
  );
}

function SucceededBody({ state, handlers }: { state: StateOf<"succeeded">; handlers: Handlers }) {
  const { outputFiles } = state;
  const [selectedFile, setSelectedFile] = useState(state.outputFile);
  // 出力が 1 つのときは、選ぶものが無いので state の値をそのまま使う。
  const target = outputFiles === undefined ? state.outputFile : selectedFile;
  const items: (readonly [string, string])[] = [];
  if (state.durationSeconds !== undefined)
    items.push(["長さ", formatDuration(state.durationSeconds)]);
  if (state.sizeBytes !== undefined) items.push(["サイズ", formatBytes(state.sizeBytes)]);
  items.push(["かかった時間", formatDuration(state.elapsedSeconds)]);
  return (
    <>
      {outputFiles !== undefined && (
        <OutputFileList files={outputFiles} selected={target} onSelect={setSelectedFile} />
      )}
      <p className="font-mono text-sm break-all">{target}</p>
      <Stats items={items} />
      <Actions>
        <Button
          variant="outline"
          onClick={() => {
            handlers.onCopyPath(target);
          }}
        >
          パスをコピー
        </Button>
        <Button
          onClick={() => {
            handlers.onContinueWith(target);
          }}
        >
          この出力で続ける
        </Button>
      </Actions>
    </>
  );
}

function FailedBody({ state, handlers }: { state: StateOf<"failed">; handlers: Handlers }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const { detail } = state;
  return (
    <>
      <p className="text-sm text-destructive">{state.message}</p>
      {detail !== undefined && (
        <div className="flex flex-col gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            aria-expanded={open}
            aria-controls={detailId}
            onClick={() => {
              setOpen((current) => !current);
            }}
          >
            {open ? "詳細を隠す" : "詳細を表示"}
          </Button>
          {open && (
            <pre
              id={detailId}
              className="max-h-48 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap"
            >
              {detail}
            </pre>
          )}
        </div>
      )}
      <Actions>
        {detail !== undefined && (
          <Button
            variant="outline"
            onClick={() => {
              handlers.onCopyDetail(detail);
            }}
          >
            詳細をコピー
          </Button>
        )}
        <Button onClick={handlers.onBackToForm}>フォームに戻って直す</Button>
      </Actions>
    </>
  );
}

function CancelledBody({ state, onRetry }: { state: StateOf<"cancelled">; onRetry: () => void }) {
  return (
    <>
      <Note>
        {state.percent === undefined
          ? "キャンセルしました。"
          : `${String(Math.round(state.percent))}% の時点でキャンセルしました。`}
      </Note>
      <Note>{state.partialOutputNote}</Note>
      <Actions>
        <Button variant="outline" onClick={onRetry}>
          同じ設定でもう一度
        </Button>
      </Actions>
    </>
  );
}
