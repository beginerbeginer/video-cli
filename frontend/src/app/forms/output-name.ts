// API の既定値（/api/operations の defaults.output_file、例: "./output-trimmed.mp4"）は "output" の後ろに
// 操作ごとの接尾辞を付けた名前なので、その接尾辞と拡張子を入力の名前に付け替える。
// Why not 操作ごとの接尾辞の表を画面に持つ: CLI の既定値（usecases の XxxForm）と二重になり、#97 で操作を足すたびに増える。
const DEFAULT_STEM = "output";

function splitName(fileName: string): { stem: string; extension: string } {
  const dot = fileName.lastIndexOf(".");
  // 先頭の点（".env" のような名前）は拡張子の区切りではない。
  return dot > 0
    ? { stem: fileName.slice(0, dot), extension: fileName.slice(dot) }
    : { stem: fileName, extension: "" };
}

const lastSeparatorIndex = (path: string) =>
  Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));

/**
入力ファイルから出力ファイルの名前を提案する（例: input.mp4 → input-trimmed.mp4）。
置き場所は入力と同じフォルダにし、拡張子は既定の出力名のもの（GIF や音声の抽出では入力と変わる）を使う。
*/
export function suggestOutputPath(inputPath: string, defaultOutput: string): string {
  if (inputPath === "") {
    return "";
  }
  const slash = lastSeparatorIndex(inputPath);
  const directory = inputPath.slice(0, slash + 1);
  const input = splitName(inputPath.slice(slash + 1));
  const fallback = splitName(defaultOutput.slice(lastSeparatorIndex(defaultOutput) + 1));
  const suffix = fallback.stem.startsWith(DEFAULT_STEM)
    ? fallback.stem.slice(DEFAULT_STEM.length)
    : "";
  return `${directory}${input.stem}${suffix}${fallback.extension}`;
}

// パスの親フォルダ（区切りで終わらない形）。区切りが無ければ空を返す。
export function directoryOf(path: string): string {
  const slash = lastSeparatorIndex(path);
  if (slash < 0) {
    return "";
  }
  // "/a.mp4" の親は "/"。区切りを外すと空になってしまう。
  return path.slice(0, slash === 0 ? 1 : slash);
}

// パスの拡張子（"." から。小文字にそろえる）。無ければ空を返す。
export function extensionOf(path: string): string {
  return splitName(path.slice(lastSeparatorIndex(path) + 1)).extension.toLowerCase();
}

// パスの拡張子を付け替える（"/a/b.mp4", ".mov" → "/a/b.mov"）。拡張子が無ければ足す。
export function replaceExtension(path: string, extension: string): string {
  const slash = lastSeparatorIndex(path);
  const { stem } = splitName(path.slice(slash + 1));
  return `${path.slice(0, slash + 1)}${stem}${extension}`;
}
