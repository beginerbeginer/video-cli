import type { FsEntry } from "@/lib/api-types";

// 入力欄が受け付けるファイルの種類。ファイル選択の絞り込みと、情報の出し方に使う。
// 種類を足すとき（字幕・画像など）は、ここと FILE_KINDS に足す。
export type FileKind = "video" | "audio";

export const FILE_KINDS: Readonly<
  Record<FileKind, { label: string; matches: (entry: FsEntry) => boolean }>
> = {
  video: { label: "動画", matches: (entry) => entry.is_video },
  audio: { label: "音声", matches: (entry) => entry.is_audio },
};
