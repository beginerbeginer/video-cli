import type { OperationGroup, OperationSummary } from "@/lib/api-types";

// GET /api/operation-groups と /api/operations が返すまとまりと操作（domain/operations.py）の写し。ストーリーとテストで使う。
export const operationGroups: OperationGroup[] = [
  { id: "cut_join", label: "切る・つなぐ", order: 1 },
  { id: "look_format", label: "見た目・形式", order: 2 },
  { id: "audio", label: "音声", order: 3 },
  { id: "image", label: "画像に書き出す", order: 4 },
  { id: "info", label: "情報", order: 5 },
];

export const operations: OperationSummary[] = [
  { id: "trim", label: "動画を切り出す", group: "cut_join" },
  { id: "concat", label: "動画を結合する", group: "cut_join" },
  { id: "split", label: "動画を分割する", group: "cut_join" },
  { id: "crop", label: "動画をクロップする", group: "cut_join" },
  { id: "resize", label: "動画サイズを変更する", group: "look_format" },
  { id: "rotate", label: "回転・反転する", group: "look_format" },
  { id: "fps", label: "フレームレートを変換する", group: "look_format" },
  { id: "speed", label: "速度を変更する", group: "look_format" },
  { id: "compress", label: "動画を圧縮する", group: "look_format" },
  { id: "convert", label: "フォーマットを変換する", group: "look_format" },
  { id: "volume", label: "音量を調整する", group: "audio" },
  { id: "mute", label: "音声を削除する", group: "audio" },
  { id: "audio_extract", label: "音声を抽出する", group: "audio" },
  { id: "audio_mix", label: "音声を追加・ミックスする", group: "audio" },
  { id: "thumbnail", label: "サムネイルを抽出する", group: "image" },
  { id: "gif", label: "GIFに変換する", group: "image" },
  { id: "info", label: "動画情報を確認する", group: "info" },
];
