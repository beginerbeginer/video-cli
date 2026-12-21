import type { MediaInfo } from "@/lib/api-types";

import { formatBytes, formatDuration, formatFps, formatResolution } from "./format";

export type MediaInfoState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; info: MediaInfo };

export interface MediaInfoPanelProps {
  state: MediaInfoState;
}

const NONE = "なし";
const UNKNOWN = "不明";

// 「なし」（ストリームが無い）と「不明」（あるが値を読めない）を分けて出す。
// どちらも「-」にまとめる案もあるが、音声の無い動画に音量の操作をしても効かない、などの判断に使えなくなる。
function toItems(info: MediaInfo): [string, string][] {
  const { video, audio } = info;
  return [
    ["長さ", formatDuration(info.duration_seconds)],
    ["解像度", video === null ? NONE : formatResolution(video.width, video.height)],
    ["映像", video === null ? NONE : (video.codec_name ?? UNKNOWN)],
    ["fps", video === null ? NONE : formatFps(video.fps)],
    ["音声", audio === null ? NONE : (audio.codec_name ?? UNKNOWN)],
    ["サイズ", formatBytes(info.size_bytes)],
  ];
}

function Body({ state }: MediaInfoPanelProps) {
  switch (state.status) {
    case "loading": {
      return <p className="text-muted-foreground">読み込み中…</p>;
    }
    case "error": {
      return (
        <p role="alert" className="text-destructive">
          {state.message}
        </p>
      );
    }
    case "ready": {
      return (
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          {toItems(state.info).map(([term, value]) => (
            <div key={term} className="flex items-baseline gap-2">
              <dt className="text-xs text-muted-foreground">{term}</dt>
              <dd className="font-mono tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      );
    }
  }
}

export function MediaInfoPanel({ state }: MediaInfoPanelProps) {
  return (
    <section
      aria-label="メディア情報"
      aria-busy={state.status === "loading"}
      className="rounded-lg border bg-muted/40 px-4 py-2.5 text-sm"
    >
      <Body state={state} />
    </section>
  );
}
