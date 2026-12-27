import { arrayMove } from "@dnd-kit/sortable";

import { formatDuration } from "@/lib/format-job";

import { describeFieldValue } from "./concat-format";

import type { ConcatField, ConcatFileItem } from "./concat-types";

// 並べ替えられないときは元の配列をそのまま返す。親は「同じ参照なら変化なし」と分かり、無駄な再チェックを省ける。
export function moveByStep(
  files: readonly ConcatFileItem[],
  id: string,
  step: -1 | 1,
): readonly ConcatFileItem[] {
  const from = files.findIndex((file) => file.id === id);
  const to = from + step;
  return from === -1 || to < 0 || to >= files.length ? files : arrayMove([...files], from, to);
}

export function moveById(
  files: readonly ConcatFileItem[],
  activeId: string,
  overId: string | undefined,
): readonly ConcatFileItem[] {
  const from = files.findIndex((file) => file.id === activeId);
  const to = files.findIndex((file) => file.id === overId);
  return from === -1 || to === -1 || from === to ? files : arrayMove([...files], from, to);
}

export function removeById(
  files: readonly ConcatFileItem[],
  id: string,
): readonly ConcatFileItem[] {
  return files.filter((file) => file.id !== id);
}

export function totalDurationSeconds(files: readonly ConcatFileItem[]) {
  let seconds = 0;
  let hasUnknown = false;
  for (const file of files) {
    if (file.durationSeconds === undefined) {
      hasUnknown = true;
    } else {
      seconds += file.durationSeconds;
    }
  }
  return { seconds, hasUnknown };
}

export interface FileTag {
  key: string;
  label: string;
  mismatch: boolean;
}

function videoTags(
  video: NonNullable<ConcatFileItem["video"]>,
  isMismatched: (field: ConcatField) => boolean,
) {
  return [
    {
      key: "resolution",
      label: video.resolution.replace("x", "×"),
      mismatch: isMismatched("resolution"),
    },
    // 映像の有無が合わないときは、映像の代表としてコーデックのタグに印を付ける。
    {
      key: "video_codec",
      label: video.codec,
      mismatch: isMismatched("video_codec") || isMismatched("has_video"),
    },
    { key: "fps", label: `${video.fps} fps`, mismatch: isMismatched("fps") },
    // 縦に見える動画の回転の情報は利用者が気にするものではないので、合わないときだけ出す。
    ...(isMismatched("rotation")
      ? [
          {
            key: "rotation",
            label: describeFieldValue("rotation", video.rotation ?? "0"),
            mismatch: true,
          },
        ]
      : []),
  ];
}

export function buildFileTags(file: ConcatFileItem): FileTag[] {
  const mismatches = new Set(file.mismatches);
  const isMismatched = (field: ConcatField) => mismatches.has(field);
  const tags: FileTag[] = [
    {
      key: "duration",
      label: file.durationSeconds === undefined ? "長さ不明" : formatDuration(file.durationSeconds),
      mismatch: false,
    },
    ...(file.video === undefined
      ? [{ key: "video", label: "映像なし", mismatch: isMismatched("has_video") }]
      : videoTags(file.video, isMismatched)),
    file.audio === undefined
      ? { key: "audio", label: "音声なし", mismatch: isMismatched("has_audio") }
      : {
          key: "audio",
          label: `音声 ${file.audio.codec}`,
          mismatch: isMismatched("audio_codec") || isMismatched("has_audio"),
        },
  ];
  // コンテナはふつう拡張子で分かるので、合わないときだけ出して一覧を短く保つ。
  if (isMismatched("container")) {
    tags.push({ key: "container", label: file.container ?? "不明", mismatch: true });
  }
  return tags;
}
