import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { ChoiceField } from "./ChoiceField";

import type { ChoiceFieldProps } from "./ChoiceField";
import type { Meta, StoryObj } from "@storybook/react-vite";

function ChoiceExample({ value: initialValue, onChange, ...props }: ChoiceFieldProps) {
  const [value, setValue] = useState(initialValue);
  return (
    <ChoiceField
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const meta = {
  title: "フォーム/ChoiceField",
  component: ChoiceExample,
  args: {
    name: "mode",
    label: "分け方",
    value: "count",
    options: [
      { value: "length", label: "長さで分ける" },
      { value: "count", label: "本数で分ける" },
    ],
    onChange: fn(),
  },
} satisfies Meta<typeof ChoiceExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "1 つを選んでいる",
  play: async ({ args, canvasElement }) => {
    const group = within(within(canvasElement).getByRole("group", { name: "分け方" }));
    await expect(group.getByRole("radio", { name: "本数で分ける" })).toBeChecked();

    await userEvent.click(group.getByRole("radio", { name: "長さで分ける" }));

    await expect(args.onChange).toHaveBeenCalledWith("length");
    await expect(group.getByRole("radio", { name: "長さで分ける" })).toBeChecked();
    await expect(group.getByRole("radio", { name: "本数で分ける" })).not.toBeChecked();
  },
};

export const Keyboard: Story = {
  name: "矢印キーで選ぶ",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    await expect(canvas.getByRole("radio", { name: "本数で分ける" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect(canvas.getByRole("radio", { name: "長さで分ける" })).toBeChecked();
  },
};

export const WithError: Story = {
  name: "エラー",
  args: { error: "分け方は、長さか本数のどちらかを選んでください。" },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("group", { name: "分け方" }),
    ).toHaveAccessibleDescription("分け方は、長さか本数のどちらかを選んでください。");
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("radio", { name: "本数で分ける" })).toBeDisabled();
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
