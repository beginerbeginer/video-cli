import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import { JobStatusBadge } from "./JobStatusBadge";

import type { JobPanelStatus } from "./job-types";
import type { ReactNode } from "react";

export interface JobPanelSheetProps {
  open: boolean;
  onOpenChange: (isOpen: boolean) => void;
  // 閉じているときに、開くボタンへ出す状態
  status: JobPanelStatus;
  children: ReactNode;
}

/**
スマホ幅で実行パネルを入れる、下から出るパネル（#131 の決定 3）。閉じても、画面の下のボタンからいつでも開き直せる。
Why not フォームの下に並べるだけ: スマホ幅ではフォームが縦に長く、実行中の様子が画面の外に出てしまう。
*/
export function JobPanelSheet({ open, onOpenChange, status, children }: JobPanelSheetProps) {
  return (
    <>
      {/* 下に固定したボタンの分だけ場所を空け、ページの最後（フォームの「実行する」など）が隠れないようにする */}
      {!open && <div aria-hidden="true" className="h-16" />}
      {!open && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 p-3 backdrop-blur">
          <Button
            variant="outline"
            className="w-full justify-between"
            onClick={() => {
              onOpenChange(true);
            }}
          >
            実行状況を見る
            <JobStatusBadge status={status} />
          </Button>
        </div>
      )}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="max-h-[85svh] gap-0 overflow-y-auto">
          {/* JobPanel が自分の見出しを持つので、Sheet の題名は読み上げ用にだけ置く */}
          <SheetHeader className="sr-only">
            <SheetTitle>実行状況</SheetTitle>
            <SheetDescription>ジョブの進み具合・ログ・結果</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 p-4 pt-12">{children}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
