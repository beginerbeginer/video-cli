const UNKNOWN = "不明";

const BYTE_UNITS = ["KB", "MB", "GB", "TB"] as const;

// CLI の format_seconds_to_hhmmss（shared/formatters.py）と同じ書き方にして、CLI と GUI で見え方をそろえる。
export function formatDuration(seconds: number | null): string {
  if (seconds === null) {
    return UNKNOWN;
  }
  const total = Math.floor(seconds);
  const parts = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}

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
  // GB 以上は 0.1 の差でも大きいので、桁を 1 つ多く出す。
  const digits = unitIndex >= 2 ? 2 : 1;
  return `${value.toFixed(digits)} ${BYTE_UNITS[unitIndex] ?? "TB"}`;
}

export function formatFps(fps: number | null): string {
  // toFixed(2) のままだと 30 が "30.00" になり、整数の fps が読みにくくなる。
  return fps === null ? UNKNOWN : `${String(Number(fps.toFixed(2)))} fps`;
}

export function formatResolution(width: number | null, height: number | null): string {
  return width === null || height === null ? UNKNOWN : `${String(width)}×${String(height)}`;
}
