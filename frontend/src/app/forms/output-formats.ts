import { extensionOf, replaceExtension, suggestOutputPath } from "./output-name";

/**
出力の形式（拡張子）の選択肢。API の写しを画面に持つ（動画は validation/file_validators.py の
SUPPORTED_VIDEO_EXTENSIONS、音声は domain/audio_formats.py の AUDIO_CODEC_BY_EXTENSION）。
Why not /api/operations で返す: number-ranges.ts と同じ理由。選択肢は出力名を作る近道で、
出力ファイルの欄には自由に書ける。最後に判断するのは API で、対応していない拡張子は 422 で出力ファイルの横に出る。
並びはよく使うものを先にした。
*/
export const VIDEO_FORMATS = [".mp4", ".mov", ".mkv", ".webm", ".avi"] as const;
export const AUDIO_FORMATS = [".mp3", ".aac", ".m4a", ".wav"] as const;

/**
convert の出力名の提案。API は入力と同じ拡張子を断る（validate_different_extension）ので、
既定の拡張子（.mp4）が入力と同じなら、入力と違う最初の形式にする（input.mp4 → input.mov）。
Why not 接尾辞を足す（input-converted.mp4）: 名前が変わっても拡張子が同じなので、API の 422 は消えない。
*/
export function suggestConvertOutputPath(inputPath: string, defaultOutput: string): string {
  const suggested = suggestOutputPath(inputPath, defaultOutput);
  const inputExtension = extensionOf(inputPath);
  if (suggested === "" || extensionOf(suggested) !== inputExtension) {
    return suggested;
  }
  const other = VIDEO_FORMATS.find((format) => format !== inputExtension);
  return other === undefined ? suggested : replaceExtension(suggested, other);
}

// 映像をコピーして書き出せる形式。API の写し（domain/video_containers.py の VIDEO_COPY_CONTAINERS）。
const COPIED_VIDEO_FORMATS: ReadonlySet<string> = new Set([".mp4", ".mov", ".mkv", ".webm"]);

/**
映像を再エンコードせずにコピーする操作の出力名の提案。入力と同じ形式なら映像を必ず入れられるので、入力の拡張子を残す。
既定の .mp4 のままだと、webm の動画（VP8）を選んだ途端に、出力ファイルのエラーが出る。
*/
export function suggestCopiedVideoOutputPath(inputPath: string, defaultOutput: string): string {
  const suggested = suggestOutputPath(inputPath, defaultOutput);
  const inputExtension = extensionOf(inputPath);
  return suggested !== "" && COPIED_VIDEO_FORMATS.has(inputExtension)
    ? replaceExtension(suggested, inputExtension)
    : suggested;
}
