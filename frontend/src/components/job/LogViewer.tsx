import { useId, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { isNearBottom } from "./scroll";

export interface LogViewerProps {
  lines: readonly string[];
  onCopy: (text: string) => void;
  defaultOpen?: boolean;
}

// ffmpeg のログ。新しい行が来たら最下行へ追いかけるが、利用者が上を読んでいる間は追いかけない。
export function LogViewer({ lines, onCopy, defaultOpen = true }: LogViewerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const logId = useId();
  const logRef = useRef<HTMLTextAreaElement>(null);
  // スクロールのたびに同じ値を set しても、React は再描画しないので、state で持っても重くならない。
  const [follow, setFollow] = useState(true);

  // open は effect の中で読まないが、依存から外すと、開き直して作り直された textarea を最下行へ送れない。
  useLayoutEffect(() => {
    const log = logRef.current;
    if (log !== null && follow) {
      log.scrollTop = log.scrollHeight;
    }
  }, [lines, open, follow]);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={logId}
          onClick={() => {
            setOpen((current) => !current);
          }}
        >
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
          ffmpeg のログ
          {!open && (
            <span className="text-muted-foreground tabular-nums">{`${String(lines.length)} 行`}</span>
          )}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={lines.length === 0}
          onClick={() => {
            onCopy(lines.join("\n"));
          }}
        >
          コピー
        </Button>
      </div>
      {open && (
        // Why not role="log" の div: スクロールする枠にキーボードで入れるよう tabIndex を付けることになり、
        // 対話しない要素へのフォーカスになる。読み取り専用の textarea なら、フォーカス・スクロール・範囲選択が標準でできる。
        <textarea
          ref={logRef}
          id={logId}
          readOnly
          aria-label="ffmpeg のログ"
          value={lines.join("\n")}
          placeholder="まだログはありません。"
          onScroll={(event) => {
            setFollow(isNearBottom(event.currentTarget));
          }}
          className="h-64 w-full resize-none overflow-auto rounded-md border border-neutral-800 bg-neutral-950 p-3 font-mono text-xs leading-relaxed text-neutral-100 placeholder:text-neutral-400 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        />
      )}
    </section>
  );
}
