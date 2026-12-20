import { expect, within } from "storybook/test";

import { Input } from "@/components/ui/input";

import { fieldId } from "./field-id";
import { FormField } from "./FormField";

import type { Meta, StoryObj } from "@storybook/react-vite";

interface FormFieldExampleProps {
  label: string;
  description?: string;
  error?: string;
  value?: string;
  disabled?: boolean;
}

function FormFieldExample({ label, description, error, value, disabled }: FormFieldExampleProps) {
  return (
    <FormField
      name="output_file"
      label={label}
      {...(description === undefined ? {} : { description })}
      error={error}
    >
      {(control) => (
        <Input {...control} defaultValue={value} disabled={disabled} placeholder="./output.mp4" />
      )}
    </FormField>
  );
}

const meta = {
  title: "フォーム/FormField",
  component: FormFieldExample,
  args: {
    label: "出力ファイル",
    description: "拡張子で形式が決まります（例: .mp4）",
  },
} satisfies Meta<typeof FormFieldExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "出力ファイル" });
    await expect(input).toHaveAttribute("id", fieldId("output_file"));
    await expect(input).toHaveAccessibleDescription("拡張子で形式が決まります（例: .mp4）");
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
  },
};

export const Filled: Story = {
  name: "入力済み",
  args: { value: "./movies/trip-trimmed.mp4" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "出力ファイル" })).toHaveValue(
      "./movies/trip-trimmed.mp4",
    );
  },
};

export const WithError: Story = {
  name: "エラー",
  args: {
    value: "./input.mp4",
    error: "出力ファイルに入力ファイルと同じものは指定できません。",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "出力ファイル" });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    // 説明とエラーの両方を読み上げる。エラーだけにすると、何を入れる欄かが分からなくなる。
    await expect(input).toHaveAccessibleDescription(
      "拡張子で形式が決まります（例: .mp4） 出力ファイルに入力ファイルと同じものは指定できません。",
    );
    await expect(canvasElement.querySelector('[data-field="output_file"]')).toContainElement(
      canvas.getByText("出力ファイルに入力ファイルと同じものは指定できません。"),
    );
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { value: "./output.mp4", disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "出力ファイル" })).toBeDisabled();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { error: "出力ファイルに入力ファイルと同じものは指定できません。" },
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { error: "出力ファイルに入力ファイルと同じものは指定できません。" },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
