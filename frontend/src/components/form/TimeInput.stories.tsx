import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { TimeInput } from "./TimeInput";

import type { Meta, StoryObj } from "@storybook/react-vite";

interface TimeInputExampleProps {
  initialValue: string;
  durationSeconds?: number;
  disabled?: boolean;
  error?: string;
  onChange: (value: string) => void;
}

// 入力のたびに値を親へ返す部品なので、ストーリーの中で状態を持たないと打った文字が欄に残らない。
function TimeInputExample({ initialValue, onChange, ...rest }: TimeInputExampleProps) {
  const [value, setValue] = useState(initialValue);
  return (
    <TimeInput
      name="start_raw"
      label="開始時間"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      {...rest}
    />
  );
}

const meta = {
  title: "フォーム/TimeInput",
  component: TimeInputExample,
  args: { initialValue: "", durationSeconds: 600, onChange: fn() },
} satisfies Meta<typeof TimeInputExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "開始時間" });
    await expect(input).toHaveAccessibleDescription(/例: 90、00:01:30/);
    await expect(input).not.toHaveAccessibleDescription(/小数/);

    await userEvent.type(input, "90");

    await expect(args.onChange).toHaveBeenLastCalledWith("90");
    await expect(canvas.getByText("= 00:01:30")).toBeInTheDocument();
  },
};

export const Seconds: Story = {
  name: "秒で入れたとき",
  args: { initialValue: "125" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("= 00:02:05")).toBeInTheDocument();
    await expect(canvas.getByRole("textbox", { name: "開始時間" })).not.toHaveAttribute(
      "aria-invalid",
    );
  },
};

export const Decimal: Story = {
  name: "小数を入れたとき",
  args: { initialValue: "90.5" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "開始時間" });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription(/秒数 または HH:MM:SS で入力してください/);
  },
};

export const Hms: Story = {
  name: "HH:MM:SS で入れたとき",
  args: { initialValue: "00:02:15" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("= 135 秒")).toBeInTheDocument();
  },
};

export const InvalidFormat: Story = {
  name: "形式が違うとき",
  args: { initialValue: "1:30" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "開始時間" });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription(
      /秒数 または HH:MM:SS で入力してください（例: 90、00:01:30）。/,
    );
    await expect(canvas.queryByText(/^= /)).not.toBeInTheDocument();
  },
};

export const OverDuration: Story = {
  name: "動画の長さを超えたとき",
  args: { initialValue: "00:12:00" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "開始時間" })).toHaveAccessibleDescription(
      /動画の長さ（00:10:00）を超えています。/,
    );
  },
};

export const ApiError: Story = {
  name: "API から返ったエラー",
  args: { initialValue: "00:05:00", error: "開始時間は終了時間より前にしてください。" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "開始時間" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(canvas.getByText("開始時間は終了時間より前にしてください。")).toBeInTheDocument();
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { initialValue: "00:01:30", disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "開始時間" })).toBeDisabled();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { initialValue: "00:12:00" },
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { initialValue: "90" },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
