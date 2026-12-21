import { expect, within } from "storybook/test";

import { OperationPlaceholder } from "./OperationPlaceholder";

import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Layout/OperationPlaceholder",
  component: OperationPlaceholder,
  args: { operation: { id: "trim", label: "動画を切り出す" } },
} satisfies Meta<typeof OperationPlaceholder>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "操作を選んだ（準備中）",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("動画を切り出す");
    await expect(canvas.getByText("準備中")).toBeInTheDocument();
    await expect(canvas.getByText("trim")).toBeInTheDocument();
  },
};

export const NothingSelected: Story = {
  name: "何も選んでいない",
  args: { operation: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "操作を選んでください",
    );
    await expect(canvas.queryByText("準備中")).not.toBeInTheDocument();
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
