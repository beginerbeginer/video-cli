import { expect, fn, userEvent, within } from "storybook/test";

import { LogViewer } from "./LogViewer";

import type { Meta, StoryObj } from "@storybook/react-vite";

const SHORT_LOG = [
  "ffmpeg version 7.1 Copyright (c) 2000-2024 the FFmpeg developers",
  "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/home/user/videos/trip.mp4':",
  "  Duration: 00:05:00.00, start: 0.000000, bitrate: 4520 kb/s",
  "Output #0, mp4, to '/home/user/videos/trip_trimmed.mp4':",
  "frame=  900 fps=210 q=-1.0 size=   12288KiB time=00:00:30.00 bitrate=3355.4kbits/s speed=7.01x",
];

const VERY_LONG_LOG = Array.from(
  { length: 2000 },
  (_, index) =>
    `frame=${String(index * 30).padStart(6)} fps=210 q=28.0 size=${String(index * 64).padStart(8)}KiB time=00:${String(Math.floor(index / 60) % 60).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}.00 bitrate=3355.4kbits/s speed=7.01x`,
);

const meta = {
  title: "実行/LogViewer",
  component: LogViewer,
  args: { lines: SHORT_LOG, onCopy: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LogViewer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "ffmpeg のログ" })).toHaveValue(
      SHORT_LOG.join("\n"),
    );
    await userEvent.click(canvas.getByRole("button", { name: "コピー" }));
    await expect(args.onCopy).toHaveBeenCalledWith(SHORT_LOG.join("\n"));
  },
};

export const VeryLong: Story = {
  name: "とても長いログ",
  args: { lines: VERY_LONG_LOG },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "ffmpeg のログ" })).toHaveValue(
      VERY_LONG_LOG.join("\n"),
    );
  },
};

export const Empty: Story = {
  name: "空のログ",
  args: { lines: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByPlaceholderText("まだログはありません。")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "コピー" })).toBeDisabled();
  },
};

export const Collapsed: Story = {
  name: "折りたたんだとき",
  args: { defaultOpen: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("button", { name: /ffmpeg のログ/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByText("5 行")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();

    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByRole("textbox", { name: "ffmpeg のログ" })).toBeVisible();
  },
};

export const Collapse: Story = {
  name: "開いたログを折りたたむ",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /ffmpeg のログ/ }));
    await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();
    await expect(canvas.getByText("5 行")).toBeVisible();
  },
};

export const Dark: Story = {
  name: "ダーク",
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { lines: VERY_LONG_LOG.slice(0, 50) },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
