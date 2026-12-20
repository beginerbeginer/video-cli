import { expect, within } from "storybook/test";

import { JobHistory } from "./JobHistory";

import type { JobHistoryItem } from "./JobHistory";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "実行/JobHistory",
  component: JobHistory,
  args: { jobs: [] },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JobHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "0 件",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "このセッションのジョブ" })).toBeVisible();
    await expect(canvas.getByText("まだジョブはありません。")).toBeVisible();
    await expect(canvas.queryByRole("list")).not.toBeInTheDocument();
  },
};

const SOME_JOBS: JobHistoryItem[] = [
  {
    id: "j4",
    operation: "concat",
    outputFile: "/home/user/videos/joined.mp4",
    status: "running",
  },
  {
    id: "j3",
    operation: "compress",
    outputFile: "/home/user/videos/trip_small.mp4",
    status: "failed",
  },
  {
    id: "j2",
    operation: "trim",
    outputFile: "/home/user/videos/trip_trimmed.mp4",
    status: "succeeded",
  },
  {
    id: "j1",
    operation: "extract_audio",
    outputFile: "/home/user/videos/trip.m4a",
    status: "cancelled",
  },
];

export const Some: Story = {
  name: "数件（完了と失敗が混ざる）",
  args: { jobs: SOME_JOBS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole("listitem");
    await expect(items).toHaveLength(4);
    // 新しい順に、渡された順のまま並べる
    await expect(items[0]).toHaveTextContent("concat");
    await expect(items[0]).toHaveTextContent("joined.mp4");
    await expect(items[0]).toHaveTextContent("実行中");
    await expect(items[1]).toHaveTextContent("失敗");
    await expect(items[2]).toHaveTextContent("trip_trimmed.mp4");
    await expect(items[2]).toHaveTextContent("完了");
    await expect(items[3]).toHaveTextContent("キャンセル済み");
  },
};

export const LongText: Story = {
  name: "長いファイル名",
  args: {
    jobs: [
      {
        id: "j1",
        operation: "trim",
        outputFile:
          "/home/user/videos/summer_vacation_okinawa_day3_snorkeling_highlights_final_v2_trimmed.mp4",
        status: "succeeded",
      },
    ],
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { jobs: SOME_JOBS },
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { jobs: SOME_JOBS },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
