import type { components } from "@/api/schema";
import type { ConcatField, ConcatFileItem, ConcatTarget } from "@/components/concat/concat-types";
import type { ConcatCompatibilityProps } from "@/components/concat/ConcatCompatibility";
import type { MediaInfo } from "@/lib/api-types";

type ConcatCheckResponse = components["schemas"]["ConcatCheckResponse"];

// 画面で持つ 1 行。メディア情報や互換性の結果は、描くたびに API の結果から組み立てる。
// Why not ConcatFileItem をそのまま持つ: 並べ替えのたびに合わない項目が変わり、持った値が古くなる。
export interface ConcatEntry {
  id: string;
  path: string;
}

// API の fps（validation/media_validators.py の _fps）と同じく、小数 3 桁に丸めて余分な 0 を付けない。
// 丸め方を変えると、互換性の結果の「60」と行のタグの「60.000」のように、同じ値が違って見える。
function fpsText(fps: number | null): string {
  return fps === null || fps === 0 ? "不明" : String(Number(fps.toFixed(3)));
}

function textOrUnknown(value: string | null | undefined): string {
  return value ?? "不明";
}

// API の解像度（domain/media_info.py の display_size）と同じく、回転の情報どおりに回したあとの大きさにする。
// 回す前の値を出すと、互換性の結果の「360×640」と行のタグの「640×360」のように、同じ動画が違って見える。
function resolutionText({ width, height, rotation }: NonNullable<MediaInfo["video"]>): string {
  const isSideways = rotation === 90 || rotation === 270;
  return isSideways ? `${String(height)}x${String(width)}` : `${String(width)}x${String(height)}`;
}

function mismatchesAt(check: ConcatCheckResponse | undefined, index: number): ConcatField[] {
  return (check?.differences ?? [])
    .filter((difference) => difference.index === index)
    .map((difference) => difference.field as ConcatField);
}

/**
一覧の 1 行を、/api/probe のメディア情報と /api/concat/check の違いから組み立てる。
index は結合する順（0 始まり）。API の違いはこの順で返るので、並べ替えたあとは今の順で引く。
*/
export function toConcatFileItem(
  entry: ConcatEntry,
  index: number,
  media: MediaInfo | undefined,
  check: ConcatCheckResponse | undefined,
): ConcatFileItem {
  const item: ConcatFileItem = { ...entry, mismatches: mismatchesAt(check, index) };
  if (media === undefined) {
    return item;
  }
  const { duration_seconds: duration, format_name: container, video, audio } = media;
  return {
    ...item,
    ...(duration !== null && { durationSeconds: duration }),
    ...(container !== null && { container }),
    ...(video !== null && {
      video: {
        codec: textOrUnknown(video.codec_name),
        resolution: resolutionText(video),
        fps: fpsText(video.fps),
        ...(video.rotation !== 0 && { rotation: String(video.rotation) }),
      },
    }),
    ...(audio !== null && { audio: { codec: textOrUnknown(audio.codec_name) } }),
  };
}

// コピーで結合できるとき、全ファイルでそろっている項目。API はそろっている値を返さないので、1 本目の値を出す。
// Why not has_video / has_audio も並べる: 「映像 あり」は情報が少なく、コーデックの項目で有無も分かる。
type AlignedValue = ConcatCompatibilityProps["alignedValues"][number];

function alignedValuesOf(first: MediaInfo | undefined): AlignedValue[] {
  if (first === undefined) {
    return [];
  }
  const { format_name: container, video, audio } = first;
  const values: AlignedValue[] = [{ field: "container", value: textOrUnknown(container) }];
  if (video !== null) {
    values.push(
      { field: "video_codec", value: textOrUnknown(video.codec_name) },
      { field: "resolution", value: resolutionText(video) },
      { field: "fps", value: fpsText(video.fps) },
    );
  }
  if (audio !== null) {
    values.push({ field: "audio_codec", value: textOrUnknown(audio.codec_name) });
  }
  return values;
}

function toTarget(target: NonNullable<ConcatCheckResponse["target"]>): ConcatTarget {
  return {
    ...(target.video_codec !== null && { videoCodec: target.video_codec }),
    ...(target.resolution !== null && { resolution: target.resolution }),
    ...(target.fps !== null && { fps: target.fps }),
    ...(target.audio_codec !== null && { audioCodec: target.audio_codec }),
  };
}

// /api/concat/check の結果（snake_case）を、ConcatCompatibility の props（camelCase）にする。
export function toCompatibilityProps(
  check: ConcatCheckResponse,
  paths: readonly string[],
  firstMedia: MediaInfo | undefined,
): ConcatCompatibilityProps {
  return {
    strategy: check.strategy,
    files: paths,
    alignedValues: check.strategy === "copy" ? alignedValuesOf(firstMedia) : [],
    differences: check.differences.map((difference) => ({
      ...difference,
      field: difference.field as ConcatField,
    })),
    ...(check.target !== null && { target: toTarget(check.target) }),
    removableToCopy: check.removable_to_copy,
  };
}

const INPUT_ITEM_PREFIX = "input_files.";

const FIXED_LABELS: Readonly<Partial<Record<string, string>>> = {
  input_files: "結合するファイル",
  output_file: "出力ファイル",
};

// API の 422 の項目名を、エラーの一覧に出す名前にする。input_files.N は結合する順（0 始まり）。
export function concatFieldLabel(field: string): string {
  const index = field.startsWith(INPUT_ITEM_PREFIX)
    ? Number(field.slice(INPUT_ITEM_PREFIX.length))
    : NaN;
  return Number.isSafeInteger(index)
    ? `${String(index + 1)} 本目のファイル`
    : (FIXED_LABELS[field] ?? field);
}
