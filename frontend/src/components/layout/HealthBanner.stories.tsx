import { expect, fn, userEvent, within } from "storybook/test";

import { HealthBanner } from "./HealthBanner";

import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Layout/HealthBanner",
  component: HealthBanner,
  args: {
    health: { ffmpeg: false, ffprobe: true },
    installGuideUrl: "https://ffmpeg.org/download.html",
    onRecheck: fn(),
  },
} satisfies Meta<typeof HealthBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FfmpegMissing: Story = {
  name: "ffmpeg だけ無い",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const banner = canvas.getByRole("alert");
    await expect(banner).toHaveTextContent("ffmpeg が見つかりません");
    await expect(banner).toHaveTextContent("ffmpeg -version");
    // 実行だけができないことを伝え、入力と確認まで止まると誤解させない。
    await expect(banner).toHaveTextContent("入力と確認はできますが、実行はできません");
    await expect(canvas.getByRole("link", { name: /入れ方を見る/ })).toHaveAttribute(
      "href",
      args.installGuideUrl,
    );

    await userEvent.click(canvas.getByRole("button", { name: "もう一度確かめる" }));

    await expect(args.onRecheck).toHaveBeenCalledTimes(1);
  },
};

export const BothMissing: Story = {
  name: "両方とも無い",
  args: { health: { ffmpeg: false, ffprobe: false } },
  play: async ({ canvasElement }) => {
    const banner = within(canvasElement).getByRole("alert");
    await expect(banner).toHaveTextContent("ffmpeg と ffprobe が見つかりません");
    await expect(banner).toHaveTextContent("ffprobe -version");
  },
};

export const Rechecking: Story = {
  name: "確かめている途中",
  args: { rechecking: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "確かめています…" }),
    ).toBeDisabled();
  },
};

export const AllAvailable: Story = {
  name: "両方ある（何も出さない）",
  args: { health: { ffmpeg: true, ffprobe: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("alert")).not.toBeInTheDocument();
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
  args: { health: { ffmpeg: false, ffprobe: false } },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
