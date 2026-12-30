import type { FsEntry } from "@/lib/api-types";

import { FILE_KINDS } from "./file-kind";

import type { FileKind } from "./file-kind";

// 選んだ順番がそのまま concat の結合順になるので、Set ではなく配列で順番を持つ。
export function toggleSelection(selected: readonly string[], path: string): string[] {
  return selected.includes(path) ? selected.filter((item) => item !== path) : [...selected, path];
}

// kind を省く（undefined）と、種類で絞らない。
export function filterEntries(entries: readonly FsEntry[], kind: FileKind | undefined): FsEntry[] {
  // フォルダまで隠すと、目当てのファイルの入ったフォルダへ移れなくなる。
  return entries.filter(
    (entry) => kind === undefined || entry.kind === "dir" || FILE_KINDS[kind].matches(entry),
  );
}

export function hasSameFileName(entries: readonly FsEntry[], fileName: string): boolean {
  return (
    fileName !== "" && entries.some((entry) => entry.kind === "file" && entry.name === fileName)
  );
}

export function moveActiveIndex(key: string, current: number, count: number): number | undefined {
  const last = count - 1;
  switch (key) {
    case "ArrowDown": {
      return Math.min(current + 1, last);
    }
    case "ArrowUp": {
      return Math.max(current - 1, 0);
    }
    case "Home": {
      return 0;
    }
    case "End": {
      return last;
    }
    default: {
      return undefined;
    }
  }
}
