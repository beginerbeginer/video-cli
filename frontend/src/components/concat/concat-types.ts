// /api/concat/check の differences[].field（validation/media_validators.py の _compare_fields）と同じ値。
export type ConcatField =
  | "container"
  | "has_video"
  | "video_codec"
  | "resolution"
  | "rotation"
  | "fps"
  | "has_audio"
  | "audio_codec";

/**
結合する 1 本のファイル。
Why not パスを key にする: 同じファイルを 2 回つなぐこともあるので、画面側が一意な id を振る。
*/
export interface ConcatFileItem {
  id: string;
  path: string;
  durationSeconds?: number;
  container?: string;
  // API の resolution（"1920x1080"）と fps（"29.97"）は、/api/concat/check と同じ文字列で受け取る。
  // resolution は回転の情報どおりに回したあとの、見えている向き。rotation（度）は、回転の情報が無ければ持たない。
  video?: { codec: string; resolution: string; fps: string; rotation?: string };
  audio?: { codec: string };
  // ほかのファイルと合わない項目。/api/concat/check の differences を、画面側がファイルごとにまとめて渡す。
  mismatches?: readonly ConcatField[];
}

// /api/concat/check の differences[] と同じ形（キーだけ camelCase）。
export interface ConcatDifference {
  index: number;
  path: string;
  field: ConcatField;
  value: string;
  expected: string;
}

// /api/concat/check の target と同じ形。映像（音声）が無い結合では、その項目が無い。
export interface ConcatTarget {
  videoCodec?: string;
  resolution?: string;
  fps?: string;
  audioCodec?: string;
}
