import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { NumberField } from "./NumberField";
import { PresetGroup } from "./PresetGroup";
import { formatHms } from "./time";

import type { Meta, StoryObj } from "@storybook/react-vite";

const SOURCE_DURATION_SECONDS = 754;

function SpeedExample({ initialValue }: { initialValue: string }) {
  const [value, setValue] = useState(initialValue);
  const speed = Number(value);
  const estimate =
    Number.isFinite(speed) && speed > 0
      ? `出力の長さ ${formatHms(SOURCE_DURATION_SECONDS)} → 約 ${formatHms(Math.round(SOURCE_DURATION_SECONDS / speed))}`
      : undefined;
  return (
    <NumberField
      name="speed_raw"
      label="速度"
      description="1.0 で元の速さ。2.0 で 2 倍速、0.5 でスロー"
      unit="倍"
      min={0.25}
      max={4}
      presets={[
        { label: "0.5x", value: "0.5" },
        { label: "1.5x", value: "1.5" },
        { label: "2x", value: "2" },
      ]}
      estimate={estimate}
      value={value}
      onChange={setValue}
    />
  );
}

const RESIZE_PRESETS = [
  { label: "1080p", value: "1920x1080" },
  { label: "720p", value: "1280x720" },
  { label: "480p", value: "854x480" },
] as const;

// 幅と高さを 1 回で決めるプリセットは 2 つの欄にまたがるので、NumberField の外に PresetGroup を置く。
function ResizeExample({
  initialWidth,
  initialHeight,
}: {
  initialWidth: string;
  initialHeight: string;
}) {
  const [width, setWidth] = useState(initialWidth);
  const [height, setHeight] = useState(initialHeight);
  return (
    <div className="flex flex-col gap-4">
      <PresetGroup
        label="よく使う大きさ"
        options={RESIZE_PRESETS}
        selectedValue={`${width}x${height}`}
        onSelect={(preset) => {
          const [nextWidth = "", nextHeight = ""] = preset.split("x", 2);
          setWidth(nextWidth);
          setHeight(nextHeight);
        }}
      />
      <p className="text-sm text-muted-foreground">元: 1920 × 1080</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          name="width_raw"
          label="幅"
          unit="px"
          min={16}
          max={7680}
          integer
          value={width}
          onChange={setWidth}
        />
        <NumberField
          name="height_raw"
          label="高さ"
          unit="px"
          min={16}
          max={7680}
          integer
          value={height}
          onChange={setHeight}
        />
      </div>
    </div>
  );
}

const meta = {
  title: "フォーム/NumberField",
  component: NumberField,
  args: {
    name: "fps_raw",
    label: "フレームレート",
    unit: "fps",
    min: 1,
    max: 60,
    integer: true,
    presets: [
      { label: "24", value: "24" },
      { label: "30", value: "30" },
      { label: "60", value: "60" },
    ],
    value: "",
    onChange: fn(),
  },
} satisfies Meta<typeof NumberField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("spinbutton", { name: "フレームレート" });
    await expect(input).toHaveAccessibleDescription(/範囲: 1〜60 fps/);
    await expect(canvas.getByText("fps")).toBeInTheDocument();
  },
};

export const Filled: Story = {
  name: "入力済み",
  args: { value: "30" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "30" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "24" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
};

export const Resize: Story = {
  name: "resize（幅と高さ、プリセット）",
  render: () => <ResizeExample initialWidth="1920" initialHeight="1080" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "1080p" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await userEvent.click(canvas.getByRole("button", { name: "720p" }));

    await expect(canvas.getByRole("spinbutton", { name: "幅" })).toHaveValue(1280);
    await expect(canvas.getByRole("spinbutton", { name: "高さ" })).toHaveValue(720);
    await expect(canvas.getByRole("button", { name: "720p" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "1080p" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
};

export const Speed: Story = {
  name: "speed（目安あり）",
  render: () => <SpeedExample initialValue="1.5" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("spinbutton", { name: "速度" })).toHaveAccessibleDescription(
      /範囲: 0.25〜4.0 倍/,
    );
    await expect(canvas.getByText("出力の長さ 00:12:34 → 約 00:08:23")).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "2x" }));

    await expect(canvas.getByRole("spinbutton", { name: "速度" })).toHaveValue(2);
    await expect(canvas.getByText("出力の長さ 00:12:34 → 約 00:06:17")).toBeInTheDocument();
  },
};

export const OutOfRange: Story = {
  name: "範囲外のエラー（volume）",
  args: {
    name: "volume_raw",
    label: "音量",
    unit: "倍",
    min: 0,
    max: 10,
    integer: false,
    presets: [],
    value: "12",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("spinbutton", { name: "音量" });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription(/0.0〜10.0 の範囲で入力してください。/);
  },
};

export const NotInteger: Story = {
  name: "整数でない",
  args: { value: "29.97" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("spinbutton", { name: "フレームレート" }),
    ).toHaveAccessibleDescription(/整数で入力してください。/);
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { value: "30", disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("spinbutton", { name: "フレームレート" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "60" })).toBeDisabled();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { value: "30" },
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  render: () => <ResizeExample initialWidth="1280" initialHeight="720" />,
  globals: { viewport: { value: "mobile", isRotated: false } },
};
