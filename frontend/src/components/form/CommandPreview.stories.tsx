import { expect, fn, userEvent, within } from "storybook/test";

import { CommandPreview } from "./CommandPreview";

import type { Meta, StoryObj } from "@storybook/react-vite";

const TRIM_COMMAND =
  "ffmpeg -hide_banner -y -ss 30 -to 165 -i /Users/example/Movies/trip.mp4 -c copy /Users/example/Movies/trip-trimmed.mp4";

const LONG_COMMAND = [
  "ffmpeg -hide_banner -y",
  ...Array.from(
    { length: 24 },
    (_, index) =>
      `-i '/Users/example/Movies/2026/family-trip/very-long-directory-name/clip-${String(index + 1).padStart(4, "0")}.mp4'`,
  ),
  "-filter_complex '[0:v][0:a][1:v][1:a]concat=n=24:v=1:a=1[v][a]' -map '[v]' -map '[a]' -c:v libx264 -crf 23 -c:a aac /Users/example/Movies/joined.mp4",
].join(" ");

const meta = {
  title: "フォーム/CommandPreview",
  component: CommandPreview,
  args: { command: TRIM_COMMAND, onCopy: fn() },
} satisfies Meta<typeof CommandPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "ffmpeg コマンド" })).toHaveValue(
      TRIM_COMMAND,
    );

    await userEvent.click(canvas.getByRole("button", { name: "コピー" }));

    await expect(args.onCopy).toHaveBeenCalledWith(TRIM_COMMAND);
    await expect(await canvas.findByRole("status")).toHaveTextContent("コピーしました");
  },
};

export const CopyFailed: Story = {
  name: "コピーに失敗",
  args: { onCopy: fn(() => Promise.reject(new Error("denied"))) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "コピー" }));

    await expect(await canvas.findByRole("status")).toHaveTextContent("コピーできませんでした");
  },
};

export const Loading: Story = {
  name: "読み込み中",
  args: { command: undefined, loading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "実行するコマンド" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(canvas.getByText("コマンドを作っています…")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "コピー" })).toBeDisabled();
  },
};

export const LongCommand: Story = {
  name: "とても長いコマンド",
  args: { command: LONG_COMMAND },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 高さを決めて枠の中でスクロールする。読み取り専用の欄なので、キーボードでも入ってスクロールできる。
    const frame = canvas.getByRole("textbox", { name: "ffmpeg コマンド" });
    await expect(frame).toHaveAttribute("readonly");
    await expect(frame).toHaveClass("max-h-48", "overflow-auto");
    frame.focus();
    await expect(frame).toHaveFocus();
  },
};

export const Unavailable: Story = {
  name: "入力エラーで出せない",
  args: { command: undefined, unavailableReason: "入力にエラーがあるため、コマンドを作れません。" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("入力にエラーがあるため、コマンドを作れません。"),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "コピー" })).toBeDisabled();
  },
};

export const Dark: Story = {
  name: "ダーク",
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { command: LONG_COMMAND },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
