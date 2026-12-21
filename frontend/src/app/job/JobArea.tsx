import { useEffect, useState } from "react";

import { useViewport } from "@/app/use-viewport";
import { JobHistory } from "@/components/job/JobHistory";
import { JobPanel } from "@/components/job/JobPanel";
import type { JobPanelProps } from "@/components/job/JobPanel";
import { JobPanelSheet } from "@/components/job/JobPanelSheet";
import { LogViewer } from "@/components/job/LogViewer";
import type { OperationSummary } from "@/lib/api-types";

import { useJob } from "./use-job";

import type { JobSession } from "./use-job-session";
import type { ReactNode } from "react";

export interface JobAreaProps {
  session: JobSession;
  operations: readonly OperationSummary[];
  // ジョブが無いとき、「未実行」のパネルに出す操作
  selectedOperation?: OperationSummary | undefined;
  // 「この出力で続ける」で、出力ファイルを次の操作の入力にする（#96 でフォームにつなぐ）。
  onContinueWith?: (path: string) => void;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // コピーできなくても（権限が無いなど）画面の動きは変わらないので、失敗は握りつぶす。
  }
}

const copy = (text: string) => {
  void copyText(text);
};

// キャンセルはジョブごとに違うので、ここには含めない。
type PanelHandlers = Omit<
  JobPanelProps,
  "operation" | "operationLabel" | "outputFile" | "state" | "onCancel"
>;

function labelOf(operations: readonly OperationSummary[], id: string): string {
  return operations.find((operation) => operation.id === id)?.label ?? "";
}

interface ActiveJobProps {
  jobId: string;
  session: JobSession;
  operations: readonly OperationSummary[];
  handlers: PanelHandlers;
}

function ActiveJob({ jobId, session, operations, handlers }: ActiveJobProps) {
  const job = useJob(jobId);
  const requested = session.history.find((item) => item.id === jobId);
  const operation = job.operation ?? requested?.operation ?? "";
  const outputFile = job.outputFile ?? requested?.outputFile ?? "";
  const { report } = session;

  // 履歴の行（状態のバッジ）を、今のジョブの進み具合に合わせる。
  useEffect(() => {
    report(jobId, { operation, outputFile, status: job.status });
  }, [report, jobId, operation, outputFile, job.status]);

  return (
    <>
      <JobPanel
        operation={operation}
        operationLabel={labelOf(operations, operation)}
        outputFile={outputFile}
        state={job.state}
        {...handlers}
        onCancel={job.cancel}
      />
      <LogViewer lines={job.logs} onCopy={copy} />
    </>
  );
}

/**
実行パネルの中身（今のジョブ・ログ・履歴）を組み立て、置き場所を画面幅で切り替える。
PC 幅と狭い幅では AppShell の実行パネルの列（フォームの右、狭いと下）に、スマホ幅では下から出るパネルに入れる（#131）。
*/
export function JobArea({ session, operations, selectedOperation, onContinueWith }: JobAreaProps) {
  const viewport = useViewport();
  const { currentJobId } = session;
  // 閉じたジョブを覚える。新しいジョブが始まったら、閉じていても開き直す。
  const [closedJobId, setClosedJobId] = useState<string>();

  const handlers: PanelHandlers = {
    onCopyPath: copy,
    onCopyDetail: copy,
    // フォームに戻ってから入力を差し替える。パネルを残すと、前の結果を見たまま次の設定をすることになる。
    onContinueWith: (path) => {
      session.dismiss();
      onContinueWith?.(path);
    },
    onBackToForm: session.dismiss,
    onRetry: () => {
      void session.retry();
    },
  };

  let current: ReactNode;
  if (currentJobId !== undefined) {
    current = (
      <ActiveJob
        key={currentJobId}
        jobId={currentJobId}
        session={session}
        operations={operations}
        handlers={handlers}
      />
    );
  } else if (selectedOperation === undefined) {
    return;
  } else {
    current = (
      <JobPanel
        operation={selectedOperation.id}
        operationLabel={selectedOperation.label}
        outputFile=""
        state={{ status: "idle" }}
        {...handlers}
        // 未実行のパネルにはキャンセルのボタンが無いので、呼ばれることはない。
        onCancel={session.dismiss}
      />
    );
  }

  const content = (
    <div className="flex flex-col gap-4">
      {current}
      {session.history.length > 0 && <JobHistory jobs={session.history} />}
    </div>
  );

  if (viewport === "wide") {
    return content;
  }
  // スマホ幅で、まだ何も始めていないときは出さない。フォームを広く使う。
  if (currentJobId === undefined) {
    return;
  }
  const status = session.history.find((item) => item.id === currentJobId)?.status ?? "queued";
  return (
    <JobPanelSheet
      open={closedJobId !== currentJobId}
      status={status}
      onOpenChange={(isOpen) => {
        setClosedJobId(isOpen ? undefined : currentJobId);
      }}
    >
      {content}
    </JobPanelSheet>
  );
}
