import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { ROTATE_DIRECTIONS } from "./rotate-directions";
import { RotateDirectionPicker } from "./RotateDirectionPicker";

import type { RotateDirection } from "./rotate-directions";
import type { Meta, StoryObj } from "@storybook/react-vite";

interface PickerExampleProps {
  initialValue: RotateDirection;
  disabled?: boolean;
  values?: readonly string[];
  onChange: (value: RotateDirection) => void;
}

function PickerExample({ initialValue, disabled, values, onChange }: PickerExampleProps) {
  const [value, setValue] = useState(initialValue);
  return (
    <RotateDirectionPicker
      value={value}
      disabled={disabled}
      values={values}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const meta = {
  title: "フォーム/RotateDirectionPicker",
  component: PickerExample,
  args: { initialValue: "right90", onChange: fn() },
} satisfies Meta<typeof PickerExample>;

export default meta;
type Story = StoryObj<typeof meta>;

const descriptionOf = (value: RotateDirection) =>
  ROTATE_DIRECTIONS.find((direction) => direction.value === value)?.description ?? "";

function selectedStory(value: RotateDirection, label: string): Story {
  return {
    name: `${label}を選んだとき`,
    args: { initialValue: value },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await expect(canvas.getByRole("radio", { name: label })).toBeChecked();
      await expect(
        canvas.getByRole("group", { name: "回転・反転の向き" }),
      ).toHaveAccessibleDescription(descriptionOf(value));
    },
  };
}

export const Right90 = selectedStory("right90", "右 90°");
export const Left90 = selectedStory("left90", "左 90°");
export const Rotate180 = selectedStory("rot180", "180°");
export const HorizontalFlip = selectedStory("hflip", "左右反転");
export const VerticalFlip = selectedStory("vflip", "上下反転");

export const Keyboard: Story = {
  name: "キーボードで選ぶ",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("radio")).toHaveLength(5);

    await userEvent.click(canvas.getByRole("radio", { name: "右 90°" }));
    await userEvent.keyboard("{ArrowRight}");

    await expect(canvas.getByRole("radio", { name: "左 90°" })).toBeChecked();
    await expect(canvas.getByRole("radio", { name: "左 90°" })).toHaveFocus();
    await expect(args.onChange).toHaveBeenLastCalledWith("left90");
    await expect(canvas.getByText(descriptionOf("left90"))).toBeInTheDocument();
  },
};

export const LimitedValues: Story = {
  name: "選べる向きを絞る",
  args: { values: ["right90", "left90", "unknown"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 部品の知らない値（"unknown"）はアイコンも説明も無いので出さない。
    await expect(canvas.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
      "right90",
      "left90",
    ]);
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const radio of canvas.getAllByRole("radio")) {
      await expect(radio).toBeDisabled();
    }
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
