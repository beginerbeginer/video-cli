const SIZE_UNITS = ["KB", "MB", "GB", "TB"] as const;

// Why not 1024 で割る（KiB）: OS のファイル一覧（macOS の Finder など）は 1000 で割った値を出すので、
// 同じファイルが画面ごとに違う大きさに見えないようにそろえる。
export function formatFileSize(bytes: number): string {
  if (bytes < 1000) {
    return `${String(bytes)} B`;
  }
  let value = bytes;
  let unit = "B";
  for (const next of SIZE_UNITS) {
    if (value < 1000) {
      break;
    }
    value /= 1000;
    unit = next;
  }
  return `${value.toFixed(1)} ${unit}`;
}

const pad2 = (value: number) => String(value).padStart(2, "0");

// Why not toLocaleString: 実行する環境のロケールで書式が変わり、ストーリーとテストの見た目が揺れる。
export function formatDateTime(date: Date): string {
  const day = `${String(date.getFullYear())}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;
  return `${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

const NUMBERED_STEM = /^(.*)-(\d+)$/;

// CLI と同じく、拡張子の前に "-2" を付ける。すでに "-2" なら "-3" に進める。
export function suggestAlternativeName(path: string): string {
  const slash = path.lastIndexOf("/");
  const directory = path.slice(0, slash + 1);
  const fileName = path.slice(slash + 1);
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const extension = dot > 0 ? fileName.slice(dot) : "";
  const numbered = NUMBERED_STEM.exec(stem);
  const nextStem =
    numbered === null ? `${stem}-2` : `${numbered[1] ?? ""}-${String(Number(numbered[2]) + 1)}`;
  return `${directory}${nextStem}${extension}`;
}
