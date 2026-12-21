import { expect, fn, userEvent, within } from "storybook/test";

import { ThemeToggle } from "./ThemeToggle";

import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Layout/ThemeToggle",
  component: ThemeToggle,
  args: { value: "system", onValueChange: fn() },
} satisfies Meta<typeof ThemeToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    // アイコンだけのボタンなので、名前は aria-label から付く。
    await expect(canvas.getByRole("radio", { name: "システムに合わせる" })).toBeChecked();

    await userEvent.click(canvas.getByRole("radio", { name: "ダーク" }));

    await expect(args.onValueChange).toHaveBeenCalledWith("dark");
  },
};

export const KeepsSelection: Story = {
  name: "選んでいるものをもう一度押しても外れない",
  args: { value: "light" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("radio", { name: "ライト" }));

    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { value: "dark" },
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  globals: { viewport: { value: "mobile", isRotated: false } },
};
