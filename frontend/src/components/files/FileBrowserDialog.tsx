import {
  ArrowUpIcon,
  CheckIcon,
  FileIcon,
  FileMusicIcon,
  FileVideoIcon,
  FolderIcon,
  HouseIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { FsEntry } from "@/lib/api-types";
import { cn } from "@/lib/utils";

import { FILE_KINDS } from "./file-kind";
import { formatBytes } from "./format";
import { joinPath, toBreadcrumbs } from "./path-utils";
import { filterEntries, hasSameFileName, moveActiveIndex, toggleSelection } from "./selection";

import type { FileKind } from "./file-kind";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

export type FileBrowserMode = "open" | "save" | "multiple";

export type FolderListing =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; entries: readonly FsEntry[] };

export interface FileBrowserDialogProps {
  open: boolean;
  onOpenChange: (isOpen: boolean) => void;
  mode: FileBrowserMode;
  title: string;
  // 今のフォルダ。一覧を読み込み中やエラーのときもパンくずを出せるよう、一覧とは別に受け取る。
  path: string;
  // 一つ上のフォルダ。参照できる範囲の一番上では null。一覧を読み込み中でまだ分からないときは省略する。
  parent?: string | null | undefined;
  homePath: string;
  listing: FolderListing;
  onNavigate: (path: string) => void;
  // 決定したパス。開くと保存は 1 件、複数選択は選んだ順。
  onConfirm: (paths: string[]) => void;
  defaultFileName?: string;
  defaultSelectedPaths?: readonly string[];
  // 選んでほしいファイルの種類。はじめはこの種類とフォルダだけを出す。
  fileKind?: FileKind;
  defaultKindOnly?: boolean;
}

const CONFIRM_LABELS: Record<FileBrowserMode, string> = {
  open: "開く",
  save: "ここに保存",
  multiple: "一覧に追加",
};

const DESCRIPTIONS: Record<FileBrowserMode, string> = {
  open: "開くファイルを選んでください。上下キーで移動し、Enter でフォルダに入るか、ファイルを開きます。",
  save: "保存するフォルダに移動し、ファイル名を入れてください。",
  multiple:
    "ファイルを選んだ順に追加します。上下キーで移動し、スペースキーで選ぶ・外す、Enter で決定します。",
};

const NO_PATHS: readonly string[] = [];

const dateFormatter = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" });

function EntryIcon({ entry }: { entry: FsEntry }) {
  if (entry.kind === "dir") {
    return <FolderIcon aria-hidden="true" className="size-4 shrink-0" />;
  }
  if (entry.is_video) {
    return <FileVideoIcon aria-hidden="true" className="size-4 shrink-0" />;
  }
  if (entry.is_audio) {
    return <FileMusicIcon aria-hidden="true" className="size-4 shrink-0" />;
  }
  return <FileIcon aria-hidden="true" className="size-4 shrink-0" />;
}

function Breadcrumbs({ path, onNavigate }: { path: string; onNavigate: (path: string) => void }) {
  const crumbs = toBreadcrumbs(path);
  return (
    <nav
      aria-label="今のフォルダ"
      // 深いフォルダでは、末尾（今のフォルダ）が見えるよう右端へ送る。毎回作り直すコールバック ref は描画のたびに呼ばれる。
      ref={(nav) => {
        if (nav !== null) {
          nav.scrollLeft = nav.scrollWidth;
        }
      }}
      // スマホ幅では 1 行を使い切り、ボタンやスイッチと重ならないようにする。
      className="order-last w-full min-w-0 overflow-x-auto sm:order-none sm:w-auto sm:flex-1"
    >
      <ol className="flex items-center gap-0.5 text-sm whitespace-nowrap">
        {crumbs.map((crumb, index) => {
          const isCurrent = index === crumbs.length - 1;
          return (
            <li key={crumb.path} className="flex items-center gap-0.5">
              {index > 1 && (
                <span aria-hidden="true" className="text-muted-foreground">
                  /
                </span>
              )}
              <Button
                variant="ghost"
                size="sm"
                className={cn("h-7 px-1.5", isCurrent && "font-semibold")}
                aria-current={isCurrent ? "location" : undefined}
                onClick={() => {
                  onNavigate(crumb.path);
                }}
              >
                {crumb.label}
              </Button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function EntryRow({
  entry,
  optionId,
  mode,
  isActive,
  isSelected,
  order,
}: {
  entry: FsEntry;
  optionId: string;
  mode: FileBrowserMode;
  isActive: boolean;
  isSelected: boolean;
  order: number;
}) {
  const isFile = entry.kind === "file";
  return (
    <div
      id={optionId}
      role="option"
      aria-selected={isSelected}
      data-path={entry.path}
      className={cn(
        "grid cursor-default grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-1.5 text-sm sm:grid-cols-[1.25rem_minmax(0,1fr)_6rem_9rem]",
        isActive && "bg-accent text-accent-foreground ring-1 ring-ring",
        isSelected && "bg-accent font-medium",
        // 保存では既存のファイルは選ぶ対象ではない（名前を借りるだけ）ので薄く出す。
        mode === "save" && isFile && "text-muted-foreground",
      )}
    >
      {mode === "multiple" && isFile ? (
        <span
          aria-hidden="true"
          className={cn(
            "flex size-4 items-center justify-center rounded-sm border border-input",
            isSelected && "border-primary bg-primary text-primary-foreground",
          )}
        >
          {isSelected && <CheckIcon className="size-3" />}
        </span>
      ) : (
        <EntryIcon entry={entry} />
      )}
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate" title={entry.name}>
          {entry.name}
        </span>
        {order > 0 && (
          <span className="shrink-0 rounded-full border px-1.5 text-xs font-normal">
            {order} 番目
          </span>
        )}
      </span>
      <span className="text-right text-xs text-muted-foreground tabular-nums">
        {entry.size === null ? "" : formatBytes(entry.size)}
      </span>
      <span className="hidden text-xs text-muted-foreground tabular-nums sm:block">
        {dateFormatter.format(new Date(entry.modified))}
      </span>
    </div>
  );
}

function ListMessage({ children, isAlert = false }: { children: ReactNode; isAlert?: boolean }) {
  return (
    <div
      role={isAlert ? "alert" : undefined}
      className={cn(
        "flex items-center justify-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground",
        isAlert && "text-destructive",
      )}
    >
      {isAlert && <TriangleAlertIcon aria-hidden="true" className="size-4 shrink-0" />}
      {children}
    </div>
  );
}

function FooterSummary({
  mode,
  selectedPath = "ファイルを選んでください",
  savePath = "ファイル名を入れてください",
  selectedCount,
}: {
  mode: FileBrowserMode;
  selectedPath?: string | undefined;
  savePath?: string | undefined;
  selectedCount: number;
}) {
  switch (mode) {
    case "open": {
      return selectedPath;
    }
    case "save": {
      return savePath;
    }
    case "multiple": {
      return `${String(selectedCount)} 件を選択中`;
    }
  }
}

// ダイアログを閉じると Radix が中身を外すので、選択などの状態はこの中に置き、開き直すたびに初めからにする。
function FileBrowserContent({
  mode,
  title,
  path,
  parent,
  homePath,
  listing,
  onNavigate,
  onConfirm,
  defaultFileName = "",
  defaultSelectedPaths = NO_PATHS,
  fileKind = "video",
  defaultKindOnly = true,
}: Omit<FileBrowserDialogProps, "open" | "onOpenChange">) {
  const baseId = useId();
  const [isKindOnly, setIsKindOnly] = useState(defaultKindOnly);
  const kindLabel = FILE_KINDS[fileKind].label;
  const [selectedPaths, setSelectedPaths] = useState<readonly string[]>(defaultSelectedPaths);
  const [fileName, setFileName] = useState(defaultFileName);
  // フォルダを移ったら、どの行にいるかは初めからにする。effect で戻す案もあるが、1 回余計に描画される。
  const [active, setActive] = useState({ path, index: -1 });
  const activeIndex = active.path === path ? active.index : -1;

  const entries =
    listing.status === "ready"
      ? filterEntries(listing.entries, isKindOnly ? fileKind : undefined)
      : [];
  const optionId = (index: number) => `${baseId}-option-${String(index)}`;
  const activeEntry = entries[activeIndex];
  const selectedPath = mode === "open" ? selectedPaths[0] : undefined;
  const trimmedName = fileName.trim();
  const savePath = trimmedName === "" ? undefined : joinPath(path, trimmedName);
  const isSameName =
    mode === "save" && listing.status === "ready" && hasSameFileName(listing.entries, trimmedName);

  const confirmPaths = (): string[] => {
    switch (mode) {
      case "open": {
        return selectedPath === undefined ? [] : [selectedPath];
      }
      case "save": {
        return savePath === undefined ? [] : [savePath];
      }
      case "multiple": {
        return [...selectedPaths];
      }
    }
  };
  const canConfirm = listing.status === "ready" && confirmPaths().length > 0;

  const confirm = () => {
    if (canConfirm) {
      onConfirm(confirmPaths());
    }
  };

  // 行を押したとき・Enter・スペースの、モードごとの動き。
  const choose = (entry: FsEntry) => {
    if (entry.kind === "dir") {
      onNavigate(entry.path);
      return;
    }
    switch (mode) {
      case "open": {
        setSelectedPaths([entry.path]);
        break;
      }
      case "save": {
        setFileName(entry.name);
        break;
      }
      case "multiple": {
        setSelectedPaths((current) => toggleSelection(current, entry.path));
        break;
      }
    }
  };

  const decide = (entry: FsEntry) => {
    if (mode === "save" || entry.kind === "dir") {
      choose(entry);
    } else if (mode === "open") {
      onConfirm([entry.path]);
    } else {
      confirm();
    }
  };

  const entryFromEvent = (event: MouseEvent<HTMLElement>) => {
    // 行ごとにハンドラを付けると、行（role="option"）にもキー操作を求められる（jsx-a11y）。
    // キー操作は aria-activedescendant で一覧がまとめて受けるので、クリックも一覧で受けて行を探す。
    const row =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-path]")?.dataset["path"]
        : undefined;
    const index = entries.findIndex((entry) => entry.path === row);
    return { index, entry: entries[index] };
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = moveActiveIndex(event.key, activeIndex, entries.length);
    if (next !== undefined) {
      event.preventDefault();
      setActive({ path, index: next });
      // 一覧の子要素は行だけなので、id で探さずに順番で取る。
      const option = event.currentTarget.children.item(next);
      // テストの jsdom には scrollIntoView が無い。
      if (option !== null && "scrollIntoView" in option) {
        option.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (activeEntry === undefined) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      decide(activeEntry);
    } else if (event.key === " ") {
      event.preventDefault();
      choose(activeEntry);
    }
  };

  const renderList = () => {
    switch (listing.status) {
      case "loading": {
        return <ListMessage>読み込み中…</ListMessage>;
      }
      case "error": {
        return <ListMessage isAlert>{listing.message}</ListMessage>;
      }
      case "ready": {
        if (entries.length === 0) {
          return (
            <ListMessage>
              {listing.entries.length === 0
                ? "このフォルダには何もありません"
                : `${kindLabel}ファイルがありません`}
            </ListMessage>
          );
        }
        return entries.map((entry, index) => {
          const order = mode === "multiple" ? selectedPaths.indexOf(entry.path) + 1 : 0;
          return (
            <EntryRow
              key={entry.path}
              entry={entry}
              optionId={optionId(index)}
              mode={mode}
              isActive={index === activeIndex}
              isSelected={mode !== "save" && selectedPaths.includes(entry.path)}
              order={order}
            />
          );
        });
      }
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{DESCRIPTIONS[mode]}</DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="ホームに戻る"
          title="ホームに戻る"
          onClick={() => {
            onNavigate(homePath);
          }}
        >
          <HouseIcon aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="一つ上のフォルダへ"
          title="一つ上のフォルダへ"
          disabled={typeof parent !== "string"}
          onClick={() => {
            if (typeof parent === "string") {
              onNavigate(parent);
            }
          }}
        >
          <ArrowUpIcon aria-hidden="true" />
        </Button>
        <Breadcrumbs path={path} onNavigate={onNavigate} />
        <div className="ml-auto flex items-center gap-2">
          <Switch id={`${baseId}-kind-only`} checked={isKindOnly} onCheckedChange={setIsKindOnly} />
          <label htmlFor={`${baseId}-kind-only`} className="text-sm">
            {kindLabel}だけ表示
          </label>
        </div>
      </div>

      <div className="flex min-w-0 flex-col rounded-md border">
        <div
          aria-hidden="true"
          className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-2 border-b px-4 py-1.5 text-xs text-muted-foreground sm:grid-cols-[1.25rem_minmax(0,1fr)_6rem_9rem]"
        >
          <span />
          <span>名前</span>
          <span className="text-right">サイズ</span>
          <span className="hidden sm:block">更新日</span>
        </div>
        <div
          role="listbox"
          aria-label="フォルダの中身"
          aria-multiselectable={mode === "multiple" ? true : undefined}
          aria-busy={listing.status === "loading"}
          aria-activedescendant={activeEntry === undefined ? undefined : optionId(activeIndex)}
          tabIndex={0}
          data-autofocus={mode === "save" ? undefined : true}
          className="h-[min(20rem,45svh)] overflow-y-auto p-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onKeyDown={handleKeyDown}
          onClick={(event) => {
            const { index, entry } = entryFromEvent(event);
            if (entry === undefined) {
              return;
            }

            setActive({ path, index });
            choose(entry);
          }}
          onDoubleClick={(event) => {
            const { entry } = entryFromEvent(event);
            if (entry?.kind === "file") {
              decide(entry);
            }
          }}
        >
          {renderList()}
        </div>
      </div>

      {mode === "save" && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${baseId}-file-name`} className="text-sm font-medium">
            ファイル名
          </label>
          <Input
            id={`${baseId}-file-name`}
            value={fileName}
            spellCheck={false}
            autoComplete="off"
            data-autofocus
            className="font-mono"
            onChange={(event) => {
              setFileName(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") {
                return;
              }

              event.preventDefault();
              confirm();
            }}
          />
          {isSameName && (
            <p role="status" className="flex items-center gap-1.5 text-xs">
              <TriangleAlertIcon aria-hidden="true" className="size-3.5 shrink-0 text-warning" />
              同じ名前のファイルがあります。実行の前に上書きの確認が出ます
            </p>
          )}
        </div>
      )}

      <DialogFooter className="flex-col items-stretch sm:items-center sm:justify-between">
        <p className="min-w-0 truncate font-mono text-xs text-muted-foreground">
          <FooterSummary
            mode={mode}
            selectedPath={selectedPath}
            savePath={savePath}
            selectedCount={selectedPaths.length}
          />
        </p>
        <div className="flex shrink-0 gap-2 self-end">
          <DialogCloseButton />
          <Button disabled={!canConfirm} onClick={confirm}>
            {CONFIRM_LABELS[mode]}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}

function DialogCloseButton() {
  return (
    <Button variant="outline" asChild>
      <DialogClose>キャンセル</DialogClose>
    </Button>
  );
}

export function FileBrowserDialog({ open, onOpenChange, ...props }: FileBrowserDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-3xl"
        onOpenAutoFocus={(event) => {
          // Radix は最初のボタン（ホーム）にフォーカスを当てるが、すぐ上下キーで選べるよう一覧（保存ではファイル名）に当てる。
          if (!(event.currentTarget instanceof HTMLElement)) {
            return;
          }
          const target = event.currentTarget.querySelector<HTMLElement>("[data-autofocus]");
          if (target === null) {
            return;
          }

          event.preventDefault();
          target.focus();
        }}
      >
        <FileBrowserContent {...props} />
      </DialogContent>
    </Dialog>
  );
}
