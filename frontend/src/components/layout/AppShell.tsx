import { MenuIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import type { ReactNode } from "react";

export interface AppShellProps {
  title: string;
  sidebar: ReactNode;
  children: ReactNode;
  // 実行パネルの差し込み口。無ければメイン領域は 1 列になる。
  aside?: ReactNode;
  banner?: ReactNode;
  headerActions?: ReactNode;
  // スマホ幅の引き出しの開閉。渡さなければ部品の中で持つ。
  sidebarOpen?: boolean;
  onSidebarOpenChange?: (isOpen: boolean) => void;
}

export function AppShell({
  title,
  sidebar,
  children,
  aside,
  banner,
  headerActions,
  sidebarOpen,
  onSidebarOpenChange,
}: AppShellProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isSidebarOpen = sidebarOpen ?? uncontrolledOpen;
  const setSidebarOpen = (isOpen: boolean) => {
    setUncontrolledOpen(isOpen);
    onSidebarOpenChange?.(isOpen);
  };

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="操作の一覧を開く"
          aria-expanded={isSidebarOpen}
          onClick={() => {
            setSidebarOpen(true);
          }}
        >
          <MenuIcon aria-hidden="true" />
        </Button>
        <p className="font-semibold">{title}</p>
        <div className="ml-auto flex items-center gap-2">{headerActions}</div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="hidden w-60 shrink-0 overflow-y-auto border-r md:block">{sidebar}</div>

        <Sheet open={isSidebarOpen} onOpenChange={setSidebarOpen}>
          <SheetContent side="left" className="w-72 overflow-y-auto p-0">
            <SheetHeader className="border-b">
              <SheetTitle>操作を選ぶ</SheetTitle>
              <SheetDescription className="sr-only">
                行いたい操作を一覧から選んでください。
              </SheetDescription>
            </SheetHeader>
            {sidebar}
          </SheetContent>
        </Sheet>

        {/* 画面幅（md: など）で 2 列を切り替えると、サイドバーの有無でフォームの幅が変わっても追従できない。
            メイン領域そのものの幅で切り替えるため、コンテナクエリを使う。 */}
        <main className="@container min-w-0 flex-1 p-4 md:p-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-4">
            {banner}
            <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="min-w-0">{children}</div>
              {aside !== undefined && (
                <aside aria-label="実行パネル" className="@3xl:sticky @3xl:top-20 @3xl:self-start">
                  {aside}
                </aside>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
