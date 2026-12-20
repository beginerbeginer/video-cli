import type { FsEntry } from "@/lib/api-types";

// 選んだ順番がそのまま concat の結合順になるので、Set ではなく配列で順番を持つ。
export function toggleSelection(selected: readonly string[], path: string): string[] {
  return selected.includes(path) ? selected.filter((item) => item !== path) : [...selected, path];
}

export function filterEntries(entries: readonly FsEntry[], isVideoOnly: boolean): FsEntry[] {
  // フォルダまで隠すと、動画の入ったフォルダへ移れなくなる。
  return entries.filter((entry) => !isVideoOnly || entry.kind === "dir" || entry.is_video);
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
