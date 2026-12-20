import { useId, useLayoutEffect, useState } from "react";

import { Button } from "@/components/ui/button";

import { isNearBottom } from "./scroll";

// Why not effect の中で直接代入する: 要素を state で持っているため、react-hooks が「state の書き換え」として止める。
function scrollToBottom(element: HTMLElement) {
  element.scrollTop = element.scrollHeight;
}

export interface LogViewerProps {
  lines: readonly string[];
  onCopy: (text: string) => void;
  defaultOpen?: boolean;
}

// ffmpeg のログ。新しい行が来たら最下行へ追いかけるが、利用者が上を読んでいる間は追いかけない。
export function LogViewer({ lines, onCopy, defaultOpen = true }: LogViewerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const logId = useId();
  // Why not useRef: unicorn は `ref` を `reference` に直させ、@eslint-react は `ref` か `〜Ref` を求めるので両立しない。
  // コールバック ref で要素を state に持てば、どちらの命名の決まりにもかからない。
  const [element, setElement] = useState<HTMLTextAreaElement>();
  // スクロールのたびに同じ値を set しても、React は再描画しないので、state で持っても重くならない。
  const [follow, setFollow] = useState(true);

  useLayoutEffect(() => {
    if (element !== undefined && follow) {
      scrollToBottom(element);
    }
  }, [element, lines, open, follow]);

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
          ref={(node) => {
            setElement(node ?? undefined);
          }}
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
