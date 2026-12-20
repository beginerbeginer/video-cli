import { CircleAlert } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { fieldId } from "./field-id";

import type { ReactNode } from "react";

export interface FormError {
  // API の 422 の errors[].field。FormField の name と同じ。
  field: string;
  label: string;
  message: string;
}

export interface OperationFormLayoutProps {
  operationName: string;
  operationId: string;
  description: ReactNode;
  input: ReactNode;
  settings: ReactNode;
  output: ReactNode;
  command: ReactNode;
  hasInput: boolean;
  errors?: readonly FormError[] | undefined;
  submitting?: boolean | undefined;
  // 画面の外の事情で実行できない理由（ffmpeg が無い、実行中のジョブがある、上書きを選んでいない など）。
  disabledReason?: string | undefined;
  onSubmit: () => void;
}

const NO_ERRORS: readonly FormError[] = [];

function blockedReason({
  hasInput,
  errors,
  disabledReason,
}: Pick<OperationFormLayoutProps, "hasInput" | "disabledReason"> & {
  errors: readonly FormError[];
}): string | undefined {
  if (disabledReason !== undefined) {
    return disabledReason;
  }
  if (!hasInput) {
    return "入力ファイルを選ぶと実行できます";
  }
  return errors.length > 0 ? "入力のエラーを直すと実行できます" : undefined;
}

function Section({
  index,
  title,
  disabled = false,
  children,
}: {
  index: number;
  title: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  // <section> と見出しにしないのは、入力ファイルが無いときに 2〜3 の区画をまとめて無効にしたいため。
  // fieldset の disabled なら、中の入力欄とボタンをすべてブラウザが無効にしてくれる。
  return (
    <fieldset
      disabled={disabled}
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 text-card-foreground sm:p-6",
        disabled && "opacity-60",
      )}
    >
      <legend className="flex items-center gap-2 px-1 text-base font-semibold">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
          {index}
        </span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function ErrorSummary({ errors }: { errors: readonly FormError[] }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm"
    >
      <p className="flex items-center gap-1.5 font-medium">
        <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
        入力にエラーがあります（{errors.length} 件）
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-6">
        {errors.map((error) => (
          <li key={`${error.field}:${error.message}`}>
            <a
              href={`#${fieldId(error.field)}`}
              className="underline underline-offset-4 hover:text-destructive"
              onClick={(event) => {
                // アンカーの移動だけではフォーカスが入力欄に移らず、そのまま直し始められない。
                // focus() はその欄までスクロールもするので、scrollIntoView は呼ばない。
                const target = document.querySelector<HTMLElement>(
                  `[id="${CSS.escape(fieldId(error.field))}"]`,
                );
                if (target === null) {
                  return;
                }

                event.preventDefault();
                target.focus();
              }}
            >
              {error.label}: {error.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OperationFormLayout({
  operationName,
  operationId,
  description,
  input,
  settings,
  output,
  command,
  hasInput,
  errors = NO_ERRORS,
  submitting = false,
  disabledReason,
  onSubmit,
}: OperationFormLayoutProps) {
  const reasonId = useId();
  const reason = blockedReason({ hasInput, errors, disabledReason });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-xl font-semibold">{operationName}</h2>
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
            {operationId}
          </code>
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      {errors.length > 0 ? <ErrorSummary errors={errors} /> : undefined}
      <Section index={1} title="入力ファイル">
        {input}
      </Section>
      <Section index={2} title="設定" disabled={!hasInput}>
        {settings}
      </Section>
      <Section index={3} title="出力ファイル" disabled={!hasInput}>
        {output}
      </Section>
      <Section index={4} title="実行するコマンド">
        {command}
      </Section>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="lg"
          disabled={submitting || reason !== undefined}
          aria-busy={submitting}
          aria-describedby={reason === undefined ? undefined : reasonId}
          onClick={onSubmit}
        >
          {submitting ? "送信中…" : "実行する"}
        </Button>
        {reason === undefined ? undefined : (
          <p id={reasonId} className="text-sm text-muted-foreground">
            {reason}
          </p>
        )}
      </div>
    </div>
  );
}
