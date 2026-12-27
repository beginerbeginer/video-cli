import { fileName } from "@/lib/format-job";

import type { ConcatDifference, ConcatField, ConcatTarget } from "./concat-types";

const FIELD_LABELS = {
  container: "コンテナ",
  has_video: "映像",
  video_codec: "映像コーデック",
  resolution: "解像度",
  rotation: "回転",
  fps: "fps",
  has_audio: "音声",
  audio_codec: "音声コーデック",
} as const satisfies Record<ConcatField, string>;

// API は解像度を "1920x1080" で返す。画面では掛け算の記号にして読みやすくする。
function valueText(field: ConcatField, value: string): string {
  if (field === "resolution") {
    return value.replace("x", "×");
  }
  return field === "rotation" ? `${value} 度` : value;
}

export function describeFieldValue(field: ConcatField, value: string): string {
  return `${FIELD_LABELS[field]} ${valueText(field, value)}`;
}

// API の differences は 1 本目を基準に比べた結果なので、比べた相手も「1 本目」と書く。
export function describeDifference({
  index,
  path,
  field,
  value,
  expected,
}: ConcatDifference): string {
  return `${String(index + 1)} 本目 ${fileName(path)}: ${FIELD_LABELS[field]}が ${valueText(field, value)}（1 本目は ${valueText(field, expected)}）`;
}

export function formatTarget({ resolution, fps, videoCodec, audioCodec }: ConcatTarget): string {
  return [
    resolution === undefined ? undefined : valueText("resolution", resolution),
    fps === undefined ? undefined : `${fps} fps`,
    videoCodec === undefined ? undefined : `映像 ${videoCodec}`,
    audioCodec === undefined ? undefined : `音声 ${audioCodec}`,
  ]
    .filter((part) => part !== undefined)
    .join("・");
}
