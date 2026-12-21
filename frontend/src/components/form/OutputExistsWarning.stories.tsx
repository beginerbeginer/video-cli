import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import { OutputExistsWarning } from "./OutputExistsWarning";

import type { OutputExistsDecision } from "./OutputExistsWarning";
import type { Meta, StoryObj } from "@storybook/react-vite";

const MODIFIED_AT = new Date(2026, 11, 18, 21, 4);

const meta = {
  title: "フォーム/OutputExistsWarning",
  component: OutputExistsWarning,
  args: {
    path: "/Users/example/Movies/trip-trimmed.mp4",
    sizeBytes: 12_345_678,
    modifiedAt: MODIFIED_AT,
    decision: "pending",
    onOverwrite: fn(),
    onRename: fn(),
    onUndo: fn(),
  },
} satisfies Meta<typeof OutputExistsWarning>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pending: Story = {
  name: "まだ選んでいない",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("出力ファイルがすでにあります")).toBeInTheDocument();
    await expect(canvas.getByText("/Users/example/Movies/trip-trimmed.mp4")).toBeInTheDocument();
    await expect(canvas.getByText("12.3 MB")).toBeInTheDocument();
    await expect(canvas.getByText("2026/12/18 21:04")).toBeInTheDocument();

    await userEvent.click(
      canvas.getByRole("button", { name: "別の名前にする（trip-trimmed-2.mp4）" }),
    );
    await expect(args.onRename).toHaveBeenCalledWith("/Users/example/Movies/trip-trimmed-2.mp4");

    await userEvent.click(canvas.getByRole("button", { name: "上書きする" }));
    await expect(args.onOverwrite).toHaveBeenCalledTimes(1);
  },
};

export const WithoutDetails: Story = {
  name: "サイズと更新日時が分からない",
  args: { sizeBytes: undefined, modifiedAt: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("出力ファイルがすでにあります")).toBeInTheDocument();
    await expect(canvas.queryByText("サイズ")).not.toBeInTheDocument();
    await expect(canvas.queryByText("更新日時")).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "上書きする" })).toBeEnabled();
  },
};

export const Overwrite: Story = {
  name: "上書きを選んだ",
  args: { decision: "overwrite" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("既存のファイルを上書きします")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "上書きする" })).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "取り消す" }));
    await expect(args.onUndo).toHaveBeenCalledTimes(1);
  },
};

// 実行ボタンとの関係は OperationFormLayout が持つが、ここでも「選ぶまで押せない」流れを確かめられるようにする。
function WithRunButtonExample() {
  const [decision, setDecision] = useState<OutputExistsDecision>("pending");
  const [path, setPath] = useState("./output.mp4");
  return (
    <div className="flex flex-col gap-4">
      <OutputExistsWarning
        path={path}
        sizeBytes={2_048_000}
        modifiedAt={MODIFIED_AT}
        decision={decision}
        onOverwrite={() => {
          setDecision("overwrite");
        }}
        onRename={setPath}
        onUndo={() => {
          setDecision("pending");
        }}
      />
      <Button className="self-start" disabled={decision === "pending"}>
        実行する
      </Button>
    </div>
  );
}

export const WithRunButton: Story = {
  name: "上書きを選ぶまで実行できない",
  render: () => <WithRunButtonExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "実行する" })).toBeDisabled();

    await userEvent.click(canvas.getByRole("button", { name: "上書きする" }));
    await expect(canvas.getByRole("button", { name: "実行する" })).toBeEnabled();

    await userEvent.click(canvas.getByRole("button", { name: "取り消す" }));
    await expect(canvas.getByRole("button", { name: "実行する" })).toBeDisabled();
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
