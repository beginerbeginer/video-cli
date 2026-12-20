const SIZE_UNITS = ["KB", "MB", "GB", "TB"] as const;

// 1024 で割らない（KiB にしない）のは、OS のファイル一覧（macOS の Finder など）が 1000 で割った値を出すため。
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

// toLocaleString を使わないのは、実行する環境のロケールで書式が変わり、ストーリーとテストの見た目が揺れるため。
export function formatDateTime(date: Date): string {
  const day = `${String(date.getFullYear())}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;
  return `${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

const NUMBERED_STEM = /^(.*)-(\d+)$/;

// issue #107 の決めどおり、拡張子の前に "-2" を付ける。すでに "-2" なら "-3" に進め、"-2-2" と重ねない。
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
