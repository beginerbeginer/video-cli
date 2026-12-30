import type { FsList, MediaInfo } from "@/lib/api-types";

import foldersJson from "./folders.json";
import mediaInfoJson from "./media-info.json";

// API の見本は JSON に置く。TS で書くと API の null を書けない（unicorn/no-null）うえ、
// JSON なら実際のレスポンスを貼り替えるだけで見本を更新できる。
// JSON の "kind" は string と推論されるので、API の型へはここで 1 回だけ寄せる。
export const folders = foldersJson as Record<keyof typeof foldersJson, FsList>;
export const mediaInfos = mediaInfoJson as Record<keyof typeof mediaInfoJson, MediaInfo>;

export function folderWithManyFiles(count: number): FsList {
  const directory = "/home/user/videos/連番";
  return {
    path: directory,
    parent: "/home/user/videos",
    entries: Array.from({ length: count }, (_, index) => {
      const name = `clip_${String(index + 1).padStart(3, "0")}.mp4`;
      return {
        name,
        path: `${directory}/${name}`,
        kind: "file",
        size: (index + 1) * 1_048_576,
        modified: "2026-12-01T12:00:00+09:00",
        is_video: true,
        is_audio: false,
      };
    }),
  };
}
