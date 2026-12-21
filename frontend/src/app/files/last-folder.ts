export const LAST_FOLDER_KEY = "video-cli:last-folder";

// localStorage はプライベートモードや保存の制限で例外を投げることがある。覚えられなくても、ホームから始めれば使える。
export function loadLastFolder(): string | undefined {
  try {
    return localStorage.getItem(LAST_FOLDER_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveLastFolder(path: string): void {
  try {
    localStorage.setItem(LAST_FOLDER_KEY, path);
  } catch {
    // 覚えられないだけで、選ぶことはできる。
  }
}
