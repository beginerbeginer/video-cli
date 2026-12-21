import { expect, fn, userEvent, within } from "storybook/test";

import { operationGroups, operations } from "./fixtures";
import { OperationSidebar } from "./OperationSidebar";

import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Layout/OperationSidebar",
  component: OperationSidebar,
  args: { operations, groups: operationGroups, selectedId: "trim", onSelect: fn() },
  decorators: [
    (Story) => (
      <div className="w-60 border">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OperationSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    // まとまりは決めた順に見出しとして並ぶ。
    await expect(
      canvas.getAllByRole("heading").map((heading) => heading.textContent),
    ).toStrictEqual(["切る・つなぐ", "見た目・形式", "音声", "画像に書き出す", "情報"]);
    // 各項目に、表示名と小さく id を出す。
    const trim = canvas.getByRole("button", { name: /動画を切り出す/ });
    await expect(trim).toHaveTextContent("trim");
    await expect(trim).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("button", { name: /動画を結合する/ })).not.toHaveAttribute(
      "aria-current",
    );

    await userEvent.click(canvas.getByRole("button", { name: /音量を調整する/ }));

    await expect(args.onSelect).toHaveBeenCalledWith("volume");
  },
};

export const KeyboardNavigation: Story = {
  name: "キーボードで選ぶ",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("button", { name: /動画を切り出す/ }).focus();

    await userEvent.tab();
    await userEvent.keyboard("{Enter}");

    await expect(args.onSelect).toHaveBeenCalledWith("concat");
  },
};

export const NothingSelected: Story = {
  name: "何も選んでいない",
  args: { selectedId: undefined },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole("navigation", { name: "操作" });
    await expect(nav.querySelector("[aria-current]")).toBeNull();
  },
};

export const Dark: Story = {
  name: "ダーク",
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  globals: { viewport: { value: "mobile", isRotated: false } },
};

export const Loading: Story = {
  name: "読み込み中",
  args: { operations: [], groups: [], loading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("操作の一覧を読み込んでいます");
    await expect(canvas.queryAllByRole("button")).toHaveLength(0);
  },
};

export const WithError: Story = {
  name: "エラー",
  args: {
    operations: [],
    groups: [],
    errorMessage: "操作の一覧を読み込めませんでした。",
    onRetry: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("操作の一覧を読み込めませんでした。");

    await userEvent.click(canvas.getByRole("button", { name: "もう一度読み込む" }));

    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};
