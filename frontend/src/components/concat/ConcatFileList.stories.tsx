import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { ConcatFileList } from "./ConcatFileList";

import type { ConcatFileItem } from "./concat-types";
import type { ConcatFileListProps } from "./ConcatFileList";
import type { Meta, StoryObj } from "@storybook/react-vite";

const FULL_HD = { codec: "h264", resolution: "1920x1080", fps: "29.97" } as const;

const TWO_FILES: ConcatFileItem[] = [
  {
    id: "1",
    path: "/home/user/videos/part1.mp4",
    durationSeconds: 125,
    video: FULL_HD,
    audio: { codec: "aac" },
  },
  {
    id: "2",
    path: "/home/user/videos/part2.mp4",
    durationSeconds: 95,
    video: FULL_HD,
    audio: { codec: "aac" },
  },
];

const MANY_FILES: ConcatFileItem[] = Array.from({ length: 12 }, (_, index) => ({
  id: String(index + 1),
  path: `/home/user/videos/clip_${String(index + 1).padStart(2, "0")}.mp4`,
  durationSeconds: 30 + index * 7,
  video: FULL_HD,
  audio: { codec: "aac" },
}));

const MISMATCHED_FILES: ConcatFileItem[] = [
  {
    id: "1",
    path: "/home/user/videos/opening.mp4",
    durationSeconds: 15,
    video: FULL_HD,
    audio: { codec: "aac" },
  },
  {
    id: "2",
    path: "/home/user/videos/phone.mov",
    durationSeconds: 248,
    container: "mov,mp4,m4a,3gp,3g2,mj2",
    video: { codec: "hevc", resolution: "1280x720", fps: "60" },
    audio: { codec: "aac" },
    mismatches: ["video_codec", "resolution", "fps"],
  },
  {
    id: "3",
    path: "/home/user/videos/screen.mp4",
    video: FULL_HD,
    mismatches: ["has_audio"],
  },
];

// 一覧の中身は親が持つ（制御された部品）。ストーリーでは親の代わりに state を持ち、操作の結果を画面に反映する。
function StatefulConcatFileList(props: ConcatFileListProps) {
  const [files, setFiles] = useState(props.files);
  return (
    <ConcatFileList
      {...props}
      files={files}
      onFilesChange={(next) => {
        setFiles(next);
        props.onFilesChange(next);
      }}
    />
  );
}

const meta = {
  title: "concat/ConcatFileList",
  component: ConcatFileList,
  args: { files: TWO_FILES, onFilesChange: fn(), onAddFiles: fn() },
  render: (arguments_) => <StatefulConcatFileList {...arguments_} />,
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ConcatFileList>;

export default meta;
type Story = StoryObj<typeof meta>;

// 並び順は、各行の data-file-name を上から読んで確かめる。
const rowNames = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByRole("listitem")
    .map((item) => item.dataset["fileName"]);

export const Empty: Story = {
  name: "0 件",
  args: { files: [] },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("0 本")).toBeVisible();
    await expect(canvas.getByText(/結合する動画を追加してください/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "動画を追加（複数選べます）" }));
    await expect(args.onAddFiles).toHaveBeenCalledTimes(1);
  },
};

export const Two: Story = {
  name: "2 件",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("2 本")).toBeVisible();
    await expect(canvas.getByText("合計 3:40")).toBeVisible();
    await expect(rowNames(canvasElement)).toStrictEqual(["part1.mp4", "part2.mp4"]);
    // 先頭の ↑ と末尾の ↓ は押せない
    await expect(canvas.getByRole("button", { name: "part1.mp4 を上へ" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "part2.mp4 を下へ" })).toBeDisabled();
  },
};

export const MoveWithButtons: Story = {
  name: "↑↓ ボタンで並べ替える",
  args: { files: MANY_FILES.slice(0, 3) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "clip_01.mp4 を下へ" }));
    await expect(rowNames(canvasElement)).toStrictEqual([
      "clip_02.mp4",
      "clip_01.mp4",
      "clip_03.mp4",
    ]);

    await userEvent.click(canvas.getByRole("button", { name: "clip_03.mp4 を上へ" }));
    await expect(rowNames(canvasElement)).toStrictEqual([
      "clip_02.mp4",
      "clip_03.mp4",
      "clip_01.mp4",
    ]);
    await expect(args.onFilesChange).toHaveBeenCalledTimes(2);
  },
};

export const Remove: Story = {
  name: "× で一覧から外す",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "part1.mp4 を一覧から外す" }));
    await expect(rowNames(canvasElement)).toStrictEqual(["part2.mp4"]);
    await expect(canvas.getByText("1 本")).toBeVisible();
    await expect(args.onFilesChange).toHaveBeenCalledWith([TWO_FILES[1]]);
  },
};

export const Many: Story = {
  name: "多数",
  args: { files: MANY_FILES },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("12 本")).toBeVisible();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(12);
  },
};

export const LongFileName: Story = {
  name: "長いファイル名",
  args: {
    files: [
      {
        ...TWO_FILES[0],
        id: "1",
        path: "/home/user/videos/2026/family/summer_vacation_okinawa_day3_snorkeling_highlights_final_v2.mp4",
      },
      ...TWO_FILES.slice(1),
    ],
  },
};

export const Mismatched: Story = {
  name: "合わないファイルがあるとき",
  args: { files: MISMATCHED_FILES },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const phone = canvas.getAllByRole("listitem")[1];
    if (phone === undefined) throw new Error("2 行目がありません");
    const row = within(phone);
    await expect(row.getByText("1280×720")).toHaveAttribute("data-mismatch", "true");
    await expect(row.getByText("hevc")).toHaveAttribute("data-mismatch", "true");
    await expect(row.getByText("60 fps")).toHaveAttribute("data-mismatch", "true");
    await expect(row.getByText("音声 aac")).toHaveAttribute("data-mismatch", "false");
    await expect(canvas.getByText("音声なし")).toHaveAttribute("data-mismatch", "true");
    // 長さが分からないファイルがあると、合計はそれを除いた値になる
    await expect(canvas.getByText("合計 4:23（長さ不明を除く）")).toBeVisible();
  },
};

export const WithErrors: Story = {
  name: "ファイルにエラーがあるとき",
  args: {
    files: TWO_FILES,
    errors: { "2": "入力ファイルが存在しません: /home/user/videos/part2.mp4" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = canvas.getAllByRole("listitem");
    if (first === undefined || second === undefined) throw new Error("行が 2 つありません");
    await expect(
      within(second).getByText("入力ファイルが存在しません: /home/user/videos/part2.mp4"),
    ).toBeVisible();
    // API の 422 の項目名（input_files.1）から、エラーの一覧が行のつまみへ移れる。
    const handle = within(second).getByRole("button", { name: "part2.mp4 をドラッグして並べ替え" });
    await expect(handle).toHaveAttribute("id", "field-input_files.1");
    await expect(handle).toHaveAccessibleDescription(
      expect.stringContaining("入力ファイルが存在しません: /home/user/videos/part2.mp4"),
    );
    await expect(within(first).queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { files: MISMATCHED_FILES },
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { files: MISMATCHED_FILES },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
