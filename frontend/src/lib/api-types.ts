// API のレスポンスの型。#88 の予定に合わせて仮に手で書いておき、#90 で OpenAPI から生成した型に置き換える。
// 部品ごとに独自の props の型を作る案もあるが、そうすると #90 で API の型との詰め替えが部品の数だけ増える。

export interface OperationSummary {
  id: string;
  label: string;
  group: string;
}

export interface OperationGroup {
  id: string;
  label: string;
  order: number;
}

export interface HealthStatus {
  ffmpeg: boolean;
  ffprobe: boolean;
}

export interface FsEntry {
  name: string;
  path: string;
  kind: "dir" | "file";
  size: number | null;
  // ISO 8601 の文字列（JSON のまま。Date に直すのは表示する部品の役目）
  modified: string;
  is_video: boolean;
}

export interface FsList {
  path: string;
  parent: string | null;
  entries: FsEntry[];
}

export interface VideoStreamInfo {
  codec_name: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
}

export interface AudioStreamInfo {
  codec_name: string | null;
}

export interface MediaInfo {
  path: string;
  duration_seconds: number | null;
  format_name: string | null;
  video: VideoStreamInfo | null;
  audio: AudioStreamInfo | null;
  size_bytes: number;
}
