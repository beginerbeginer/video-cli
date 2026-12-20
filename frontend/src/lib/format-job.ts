const pad2 = (value: number) => String(value).padStart(2, "0");

/**
秒を「分:秒」、1 時間を超えたら「時:分:秒」にする。端数は切り捨てる。
*/
export function formatDuration(seconds: number): string {
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours > 0
    ? `${String(hours)}:${pad2(minutes)}:${pad2(rest)}`
    : `${String(minutes)}:${pad2(rest)}`;
}

const BYTE_UNITS = ["KB", "MB", "GB", "TB"] as const;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  // GB 以上は 0.1 の差でも数百 MB になるので、桁を 1 つ多く出す。
  const digits = unitIndex >= 2 ? 2 : 1;
  return `${value.toFixed(digits)} ${BYTE_UNITS[unitIndex] ?? "TB"}`;
}

/**
パスからファイル名だけを取り出す。API はサーバーの OS の区切り文字のまま返すので、両方に対応する。
*/
export function fileName(path: string): string {
  return path.split(/[/\\]/).at(-1) ?? path;
}

/**
これまでの速さが続くとみなして、残りの秒数を見積もる。
Why not ffmpeg の speed から計算する: speed は直近の速さで揺れが大きく、目安の数字が跳ねて読みにくい。
*/
export function estimateRemainingSeconds(
  percent: number | undefined,
  elapsedSeconds: number,
): number | undefined {
  return percent === undefined || percent <= 0
    ? undefined
    : (elapsedSeconds * (100 - percent)) / percent;
}
