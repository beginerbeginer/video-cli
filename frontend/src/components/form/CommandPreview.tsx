import { CircleAlert, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface CommandPreviewProps {
  command?: string | undefined;
  loading?: boolean | undefined;
  // 入力エラーなどでコマンドを作れないときの理由。command より先に見る。
  unavailableReason?: string | undefined;
  // Why not 部品の中で navigator.clipboard を呼ぶ: 使えるかどうかがブラウザや権限で変わり、
  // Storybook とテストで成功・失敗を作り分けられない。書き込みは画面側に任せる。
  onCopy: (command: string) => Promise<void> | void;
}

type CopyState = "idle" | "copied" | "failed";

const COPY_MESSAGES: Record<CopyState, string> = {
  idle: "",
  copied: "コピーしました",
  failed: "コピーできませんでした",
};

// 暗い枠はテーマに関係なく暗くする。ライトで反転させると、端末の画面に見えなくなる。
const FRAME_CLASS =
  "rounded-md border border-neutral-800 bg-neutral-950 p-3 font-mono text-sm text-neutral-50";

function PreviewBody({
  command,
  loading,
  unavailableReason,
}: Pick<CommandPreviewProps, "command" | "loading" | "unavailableReason">) {
  if (loading === true) {
    return <p className={cn(FRAME_CLASS, "text-neutral-400")}>コマンドを作っています…</p>;
  }
  if (unavailableReason !== undefined || command === undefined) {
    return (
      <p className={cn(FRAME_CLASS, "flex items-start gap-1.5 font-sans text-neutral-300")}>
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {unavailableReason ?? "まだコマンドはありません。"}
      </p>
    );
  }
  // Why not <pre> に tabIndex を付けてスクロールさせる: 操作できない要素にフォーカスを持たせることになる。
  // 読み取り専用の欄なら、フォーカス・スクロール・範囲選択をブラウザがそのまま扱える。
  return (
    <textarea
      readOnly
      aria-label="ffmpeg コマンド"
      value={command}
      rows={1}
      className={cn(
        FRAME_CLASS,
        "field-sizing-content max-h-48 w-full resize-none overflow-auto break-all",
        "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
      )}
    />
  );
}

export function CommandPreview({
  command,
  loading,
  unavailableReason,
  onCopy,
}: CommandPreviewProps) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const copyable = loading !== true && unavailableReason === undefined ? command : undefined;

  const copy = async (text: string) => {
    try {
      await onCopy(text);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <section aria-label="実行するコマンド" aria-busy={loading === true}>
        <PreviewBody command={command} loading={loading} unavailableReason={unavailableReason} />
      </section>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={copyable === undefined}
          onClick={() => {
            if (copyable !== undefined) {
              void copy(copyable);
            }
          }}
        >
          <Copy aria-hidden />
          コピー
        </Button>
        <span
          role="status"
          className={cn(
            "text-sm",
            copyState === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {COPY_MESSAGES[copyState]}
        </span>
      </div>
    </div>
  );
}
