import { expect, fn, userEvent, within } from "storybook/test";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

import { JobPanel } from "./JobPanel";

import type { Meta, StoryObj } from "@storybook/react-vite";

const OUTPUT = "/home/user/videos/trip_trimmed.mp4";

const meta = {
  title: "実行/JobPanel",
  component: JobPanel,
  args: {
    operation: "trim",
    operationLabel: "切り出し",
    outputFile: OUTPUT,
    state: { status: "idle" },
    onCancel: fn(),
    onCopyPath: fn(),
    onContinueWith: fn(),
    onCopyDetail: fn(),
    onBackToForm: fn(),
    onRetry: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JobPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  name: "まだ実行していない",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "実行状況" })).toBeVisible();
    await expect(canvas.getByText("未実行")).toBeVisible();
    await expect(canvas.getByText("trim")).toBeVisible();
    await expect(canvas.getByText("trip_trimmed.mp4")).toBeVisible();
    await expect(canvas.getByText(/「実行する」を押すと/)).toBeVisible();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

export const IdleWithoutOutput: Story = {
  name: "まだ実行していない（出力ファイルが未定）",
  args: { outputFile: "" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("trim")).toBeVisible();
    // 出力ファイルが決まる前は、「→ ファイル名」を出さない
    await expect(canvas.queryByText("→")).not.toBeInTheDocument();
  },
};

export const Queued: Story = {
  name: "待機中",
  args: { state: { status: "queued" } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("待機中")).toBeVisible();
    await expect(canvas.getByText(/前のジョブが終わると始まります/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "取り消す" }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

const RUNNING_STATE = {
  status: "running",
  percent: 42,
  outTimeSeconds: 126,
  expectedDurationSeconds: 300,
  speed: "2.1x",
  elapsedSeconds: 30,
} as const;

export const Running: Story = {
  name: "実行中",
  args: { state: RUNNING_STATE },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("実行中")).toBeVisible();
    await expect(canvas.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "42");
    await expect(canvas.getByText("42%")).toBeVisible();
    // 30 秒で 42 % なので、残りは 30 × 58 / 42 ≒ 41 秒
    await expect(canvas.getByText("残り 約 0:41")).toBeVisible();
    await expect(canvas.getByText("2:06 / 5:00")).toBeVisible();
    await expect(canvas.getByText("2.1x")).toBeVisible();
    await expect(canvas.getByText("0:30")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "キャンセル" }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

export const RunningWithoutPercent: Story = {
  name: "実行中（予定の長さが無い操作）",
  args: {
    operation: "extract_audio",
    operationLabel: "音声の取り出し",
    outputFile: "/home/user/videos/trip.m4a",
    state: { status: "running", outTimeSeconds: 75, speed: "8.4x", elapsedSeconds: 9 },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    await expect(canvas.queryByText(/%$/)).not.toBeInTheDocument();
    await expect(canvas.getByText("この操作は % が出ません")).toBeVisible();
    await expect(canvas.getByText("1:15")).toBeVisible();
    await expect(canvas.queryByText(/^残り/)).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "キャンセル" }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

export const Succeeded: Story = {
  name: "完了",
  args: {
    state: {
      status: "succeeded",
      outputFile: OUTPUT,
      durationSeconds: 300,
      sizeBytes: 48 * 1024 * 1024,
      elapsedSeconds: 72,
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("完了")).toBeVisible();
    await expect(canvas.getByText(OUTPUT)).toBeVisible();
    await expect(canvas.getByText("5:00")).toBeVisible();
    await expect(canvas.getByText("48.0 MB")).toBeVisible();
    await expect(canvas.getByText("1:12")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "パスをコピー" }));
    await expect(args.onCopyPath).toHaveBeenCalledWith(OUTPUT);
    await userEvent.click(canvas.getByRole("button", { name: "この出力で続ける" }));
    await expect(args.onContinueWith).toHaveBeenCalledWith(OUTPUT);
  },
};

const SPLIT_OUTPUTS = [
  "/home/user/videos/trip-split_001.mp4",
  "/home/user/videos/trip-split_002.mp4",
  "/home/user/videos/trip-split_003.mp4",
];

export const SucceededWithManyOutputs: Story = {
  name: "完了（出力が複数）",
  args: {
    operation: "split",
    operationLabel: "動画を分割する",
    outputFile: "/home/user/videos/trip-split_001.mp4",
    outputCount: 3,
    state: {
      status: "succeeded",
      outputFile: "/home/user/videos/trip-split_001.mp4",
      outputFiles: SPLIT_OUTPUTS,
      elapsedSeconds: 12,
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("trip-split_001.mp4 ほか 2 個")).toBeVisible();
    const files = within(canvas.getByRole("group", { name: "できたファイル（3 個）" }));
    await expect(files.getByRole("radio", { name: "trip-split_001.mp4" })).toBeChecked();

    // コピーと「続ける」は、選んだファイルに効く。
    await userEvent.click(files.getByRole("radio", { name: "trip-split_002.mp4" }));
    await userEvent.click(canvas.getByRole("button", { name: "パスをコピー" }));
    await expect(args.onCopyPath).toHaveBeenCalledWith(SPLIT_OUTPUTS[1]);
    await userEvent.click(canvas.getByRole("button", { name: "この出力で続ける" }));
    await expect(args.onContinueWith).toHaveBeenCalledWith(SPLIT_OUTPUTS[1]);
  },
};

const FAILED_DETAIL = [
  "[mp4 @ 0x5581] Could not find tag for codec pcm_s16le in stream #1",
  "Could not write header (incorrect codec parameters ?): Invalid argument",
  "Error opening output files: Invalid argument",
  "終了コード: 234",
].join("\n");

export const Failed: Story = {
  name: "失敗",
  args: {
    state: {
      status: "failed",
      message: "ffmpeg の実行に失敗しました。出力の形式と音声のコーデックが合っていません。",
      detail: FAILED_DETAIL,
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("失敗")).toBeVisible();
    await expect(canvas.getByText(/コーデックが合っていません/)).toBeVisible();
    await expect(canvas.queryByText(/終了コード: 234/)).not.toBeInTheDocument();

    const toggle = canvas.getByRole("button", { name: "詳細を表示" });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByText(/終了コード: 234/)).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "詳細をコピー" }));
    await expect(args.onCopyDetail).toHaveBeenCalledWith(FAILED_DETAIL);
    await userEvent.click(canvas.getByRole("button", { name: "フォームに戻って直す" }));
    await expect(args.onBackToForm).toHaveBeenCalledTimes(1);
  },
};

export const FailedWithoutDetail: Story = {
  name: "失敗（詳細なし）",
  args: {
    state: { status: "failed", message: "ジョブの実行中に予期しないエラーが起きました。" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "詳細を表示" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "詳細をコピー" })).not.toBeInTheDocument();
  },
};

export const Cancelled: Story = {
  name: "キャンセル済み",
  args: {
    state: {
      status: "cancelled",
      percent: 63,
      partialOutputNote: "途中まで書かれた出力ファイルは消しました。",
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("キャンセル済み")).toBeVisible();
    await expect(canvas.getByText("63% の時点でキャンセルしました。")).toBeVisible();
    await expect(canvas.getByText("途中まで書かれた出力ファイルは消しました。")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "同じ設定でもう一度" }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

export const LongText: Story = {
  name: "長い文字列",
  args: {
    outputFile:
      "/home/user/videos/2026/family/summer_vacation_okinawa_day3_snorkeling_highlights_final_v2_trimmed.mp4",
    state: {
      status: "succeeded",
      outputFile:
        "/home/user/videos/2026/family/summer_vacation_okinawa_day3_snorkeling_highlights_final_v2_trimmed.mp4",
      durationSeconds: 5400,
      sizeBytes: 3.2 * 1024 * 1024 * 1024,
      elapsedSeconds: 1830,
    },
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: { state: RUNNING_STATE },
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: { state: RUNNING_STATE },
  globals: { viewport: { value: "mobile", isRotated: false } },
};

export const MobileSheet: Story = {
  name: "スマホ幅（下から出るパネル）",
  args: { state: RUNNING_STATE },
  globals: { viewport: { value: "mobile", isRotated: false } },
  render: (arguments_) => (
    <Sheet defaultOpen>
      <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto p-4">
        {/* JobPanel が自分の見出しを持つので、Sheet の題名は読み上げ用にだけ置く */}
        <SheetTitle className="sr-only">実行状況</SheetTitle>
        <SheetDescription className="sr-only">ジョブの進み具合とキャンセル</SheetDescription>
        <JobPanel {...arguments_} />
      </SheetContent>
    </Sheet>
  ),
  play: async ({ args, canvasElement }) => {
    // Sheet は body 直下のポータルに描かれるので、canvas ではなく body から探す。
    const body = within(canvasElement.ownerDocument.body);
    const dialog = body.getByRole("dialog");
    await expect(within(dialog).getByRole("progressbar")).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};
