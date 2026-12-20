import { expect, within } from "storybook/test";

import { TrimRangeBar } from "./TrimRangeBar";

import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "フォーム/TrimRangeBar",
  component: TrimRangeBar,
  args: { durationSeconds: 600, startSeconds: 30, endSeconds: 165 },
} satisfies Meta<typeof TrimRangeBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("00:00:00")).toBeInTheDocument();
    await expect(canvas.getByText("00:10:00")).toBeInTheDocument();
    await expect(canvas.getByText("切り出す長さ 2分15秒")).toBeInTheDocument();
    const band = canvas.getByTestId("trim-range-band");
    await expect(band).toHaveStyle({ left: "5%", width: "22.5%" });
    await expect(
      canvas.getByRole("img", { name: "10分 の動画のうち 00:00:30 から 00:02:45 まで" }),
    ).toBeInTheDocument();
  },
};

export const InvalidRange: Story = {
  name: "範囲が正しくない",
  args: { startSeconds: 200, endSeconds: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("trim-range-band")).not.toBeInTheDocument();
    await expect(canvas.queryByText(/切り出す長さ/)).not.toBeInTheDocument();
    await expect(canvas.getByText("00:10:00")).toBeInTheDocument();
  },
};

export const Incomplete: Story = {
  name: "まだ入れていない",
  args: { startSeconds: undefined, endSeconds: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("trim-range-band")).not.toBeInTheDocument();
  },
};

export const Dark: Story = {
  name: "ダーク",
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  globals: { viewport: { value: "mobile", isRotated: false } },
};
