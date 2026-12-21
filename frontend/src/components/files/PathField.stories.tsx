import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { PathField } from "./PathField";

import type { PathFieldProps } from "./PathField";
import type { Meta, StoryObj } from "@storybook/react-vite";

// 入力欄は値を親が持つ（制御された部品）ので、ストーリーでは入力が画面に反映されるよう state を持たせる。
function StatefulPathField(props: PathFieldProps) {
  const [value, setValue] = useState(props.value);
  return (
    <PathField
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        props.onChange(next);
      }}
    />
  );
}

const LONG_PATH =
  "/home/user/videos/2026年の家族旅行/北海道/札幌から小樽までの移動と雪まつりの記録/2026-02-08_さっぽろ雪まつり_大通公園_最終版.mp4";

const meta = {
  title: "Files/PathField",
  component: PathField,
  render: (arguments_) => <StatefulPathField {...arguments_} />,
  args: {
    label: "入力ファイル",
    value: "",
    placeholder: "/home/user/videos/input.mp4",
    onChange: fn(),
    onBrowse: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PathField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "空",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "入力ファイル" });
    await expect(input).toHaveValue("");
    await expect(input).toHaveAttribute("placeholder", "/home/user/videos/input.mp4");

    await userEvent.click(canvas.getByRole("button", { name: "参照…" }));

    await expect(args.onBrowse).toHaveBeenCalledTimes(1);
  },
};

export const TypeDirectly: Story = {
  name: "直接入力する",
  play: async ({ args, canvasElement }) => {
    const input = within(canvasElement).getByRole("textbox", { name: "入力ファイル" });

    await userEvent.type(input, "/tmp/a.mp4");

    await expect(input).toHaveValue("/tmp/a.mp4");
    await expect(args.onChange).toHaveBeenLastCalledWith("/tmp/a.mp4");
  },
};

export const Filled: Story = {
  name: "入力済み",
  args: {
    label: "出力ファイル",
    value: "/home/user/videos/旅行_2026_trim.mp4",
    description: "入力ファイルの名前から提案しました",
  },
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("textbox", { name: "出力ファイル" });
    await expect(input).toHaveAccessibleDescription("入力ファイルの名前から提案しました");
    await expect(input).not.toBeInvalid();
  },
};

export const NotFound: Story = {
  name: "エラー（見つからない）",
  args: {
    value: "/home/user/videos/ないファイル.mp4",
    error: "ファイルが見つかりません",
  },
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("textbox", { name: "入力ファイル" });
    await expect(input).toBeInvalid();
    await expect(input).toHaveAccessibleDescription("ファイルが見つかりません");
  },
};

export const WrongExtension: Story = {
  name: "エラー（拡張子が違う）",
  args: {
    value: "/home/user/videos/メモ.txt",
    description: "mp4・mov・mkv などの動画を選んでください",
    error: "動画ファイルではありません（.txt）",
  },
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("textbox", { name: "入力ファイル" });
    await expect(input).toBeInvalid();
    // 説明とエラーの両方を読み上げる。
    await expect(input).toHaveAccessibleDescription(
      "mp4・mov・mkv などの動画を選んでください 動画ファイルではありません（.txt）",
    );
  },
};

export const LongPath: Story = {
  name: "長いパス",
  args: { value: LONG_PATH },
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("textbox", { name: "入力ファイル" });
    // 表示は末尾（ファイル名）に寄せるだけで、値そのものは省略しない。
    await expect(input).toHaveValue(LONG_PATH);
    await expect(input).toHaveAttribute("title", LONG_PATH);
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { value: "/home/user/videos/旅行_2026.mp4", disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "入力ファイル" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "参照…" })).toBeDisabled();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { value: "/home/user/videos/ないファイル.mp4", error: "ファイルが見つかりません" },
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { value: LONG_PATH },
  globals: { viewport: { value: "mobile", isRotated: false } },
};

export const WithId: Story = {
  name: "入力欄の id を渡す",
  args: { id: "field-input_file", error: "ファイルが見つかりません" },
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("textbox", { name: "入力ファイル" });
    // フォームのエラーの一覧（OperationFormLayout）は、この id で入力欄へ移る。
    await expect(input).toHaveAttribute("id", "field-input_file");
    await expect(input).toHaveAccessibleDescription("ファイルが見つかりません");
  },
};
