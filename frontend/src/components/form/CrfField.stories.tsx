import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { CrfField } from "./CrfField";

import type { Meta, StoryObj } from "@storybook/react-vite";

function CrfFieldExample({ initialValue, disabled }: { initialValue: string; disabled?: boolean }) {
  const [value, setValue] = useState(initialValue);
  return <CrfField value={value} onChange={setValue} disabled={disabled} />;
}

const meta = {
  title: "フォーム/CrfField",
  component: CrfFieldExample,
  args: { initialValue: "23" },
} satisfies Meta<typeof CrfFieldExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "標準（23）",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: /^23/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByText("きれい・大きい")).toBeInTheDocument();
    await expect(canvas.getByText("粗い・小さい")).toBeInTheDocument();
    await expect(canvas.getByText(/数字が 6 上がるごとに、サイズはおよそ半分/)).toBeInTheDocument();
    await expect(canvas.getByRole("img", { name: "CRF 23（0〜51 の目盛り）" })).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: /^18/ }));

    await expect(canvas.getByRole("spinbutton", { name: "CRF（画質）" })).toHaveValue(18);
    await expect(canvas.getByText("標準（23）と比べて、サイズはおよそ 1.8 倍")).toBeInTheDocument();
  },
};

export const Custom: Story = {
  name: "プリセット以外の値",
  args: { initialValue: "20" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const preset of [/^18/, /^23/, /^28/]) {
      await expect(canvas.getByRole("button", { name: preset })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
    await expect(canvas.getByText("標準（23）と比べて、サイズはおよそ 1.4 倍")).toBeInTheDocument();
  },
};

export const OutOfRange: Story = {
  name: "範囲外のエラー",
  args: { initialValue: "60" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("spinbutton", { name: "CRF（画質）" }),
    ).toHaveAccessibleDescription(/0〜51 の範囲で入力してください。/);
    await expect(canvas.queryByRole("img")).not.toBeInTheDocument();
  },
};

export const Disabled: Story = {
  name: "無効",
  args: { disabled: true },
};

export const Dark: Story = {
  name: "ダーク",
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  globals: { viewport: { value: "mobile", isRotated: false } },
};
