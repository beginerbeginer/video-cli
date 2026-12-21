import { expect, fn, userEvent, within } from "storybook/test";

import { JobPanel } from "./JobPanel";
import { JobPanelSheet } from "./JobPanelSheet";

import type { Meta, StoryObj } from "@storybook/react-vite";

const panel = (
  <JobPanel
    operation="trim"
    operationLabel="切り出し"
    outputFile="/home/user/videos/trip_trimmed.mp4"
    state={{
      status: "running",
      percent: 42,
      outTimeSeconds: 126,
      expectedDurationSeconds: 300,
      speed: "2.1x",
      elapsedSeconds: 30,
    }}
    onCancel={fn()}
    onCopyPath={fn()}
    onContinueWith={fn()}
    onCopyDetail={fn()}
    onBackToForm={fn()}
    onRetry={fn()}
  />
);

const meta = {
  title: "実行/JobPanelSheet",
  component: JobPanelSheet,
  args: {
    open: true,
    status: "running",
    onOpenChange: fn(),
    children: panel,
  },
  globals: { viewport: { value: "mobile", isRotated: false } },
} satisfies Meta<typeof JobPanelSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  name: "開いている（スマホ幅で下から出る）",
  play: async ({ args, canvasElement }) => {
    // Sheet は body 直下のポータルに描かれるので、canvas ではなく body から探す。
    const body = within(canvasElement.ownerDocument.body);
    const dialog = body.getByRole("dialog", { name: "実行状況" });
    await expect(within(dialog).getByRole("progressbar")).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};

export const Closed: Story = {
  name: "閉じている（画面の下に開くボタン）",
  args: { open: false },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole("dialog"),
    ).not.toBeInTheDocument();
    const button = canvas.getByRole("button", { name: /実行状況を見る/ });
    await expect(within(button).getByText("実行中")).toBeVisible();
    await userEvent.click(button);
    await expect(args.onOpenChange).toHaveBeenCalledWith(true);
  },
};

export const ClosedSucceeded: Story = {
  name: "閉じている（完了）",
  args: { open: false, status: "succeeded" },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: /実行状況を見る/ });
    await expect(within(button).getByText("完了")).toBeVisible();
  },
};
