import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { fsHomeQuery, fsListQuery } from "@/api/queries";
import type { FileKind } from "@/components/files/file-kind";
import { FileBrowserDialog } from "@/components/files/FileBrowserDialog";
import type { FileBrowserMode, FolderListing } from "@/components/files/FileBrowserDialog";

import { loadLastFolder, saveLastFolder } from "./last-folder";

export interface FileBrowserProps {
  open: boolean;
  onOpenChange: (isOpen: boolean) => void;
  mode: FileBrowserMode;
  title: string;
  // 決定したパス。開くと保存は 1 件、複数選択は選んだ順。決定するとダイアログは閉じる。
  onConfirm: (paths: string[]) => void;
  defaultFileName?: string;
  defaultSelectedPaths?: readonly string[];
  fileKind?: FileKind;
}

interface QueryLike {
  isError: boolean;
  error: Error | null;
}

type Entries = Extract<FolderListing, { status: "ready" }>["entries"];

function toListing(
  home: QueryLike,
  list: QueryLike & { data: { entries: Entries } | undefined },
): FolderListing {
  // 始めのフォルダ（ホーム）が分からないと一覧も取れないので、ホームの失敗も一覧の失敗として出す。
  const failed = [home, list].find((query) => query.isError);
  if (failed !== undefined) {
    return { status: "error", message: failed.error?.message ?? "フォルダを読み込めませんでした" };
  }
  return list.data === undefined
    ? { status: "loading" }
    : { status: "ready", entries: list.data.entries };
}

// FileBrowserDialog（表示だけの部品）に、/api/fs/* の呼び出しと「最後に開いたフォルダ」を足したもの。
// 入力欄（FilePickerField）からも、concat の複数選択（#98）からも、このまま使う。
export function FileBrowser({
  open,
  onOpenChange,
  mode,
  title,
  onConfirm,
  defaultFileName,
  defaultSelectedPaths,
  fileKind,
}: FileBrowserProps) {
  // ダイアログの中で移動した先。閉じたら忘れ、次に開くときは「最後に開いたフォルダ」から始める。
  // 入力欄ごとに覚える案もあるが、入力と出力は同じフォルダに置くことが多いので、すべての入力欄で 1 つを共有する。
  const [navigatedPath, setNavigatedPath] = useState<string>();
  const home = useQuery({ ...fsHomeQuery, enabled: open });
  const currentPath = navigatedPath ?? loadLastFolder() ?? home.data?.path;
  const list = useQuery({
    ...fsListQuery(currentPath ?? ""),
    enabled: open && currentPath !== undefined,
  });

  // 読めたフォルダだけを覚える。読めなかったフォルダ（消された・範囲の外）を覚えると、次も開けない。
  const listedPath = list.data?.path;
  useEffect(() => {
    if (listedPath !== undefined) {
      saveLastFolder(listedPath);
    }
  }, [listedPath]);

  const changeOpen = (isOpen: boolean) => {
    if (!isOpen) {
      setNavigatedPath(undefined);
    }
    onOpenChange(isOpen);
  };

  return (
    <FileBrowserDialog
      open={open}
      onOpenChange={changeOpen}
      mode={mode}
      title={title}
      path={listedPath ?? currentPath ?? ""}
      parent={list.data?.parent}
      homePath={home.data?.path ?? currentPath ?? ""}
      listing={toListing(home, list)}
      onNavigate={setNavigatedPath}
      onConfirm={(paths) => {
        onConfirm(paths);
        changeOpen(false);
      }}
      {...(defaultFileName !== undefined && { defaultFileName })}
      {...(defaultSelectedPaths !== undefined && { defaultSelectedPaths })}
      {...(fileKind !== undefined && { fileKind })}
    />
  );
}
