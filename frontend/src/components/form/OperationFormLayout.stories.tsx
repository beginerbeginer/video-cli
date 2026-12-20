import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { Input } from "@/components/ui/input";

import { CommandPreview } from "./CommandPreview";
import { FormField } from "./FormField";
import { OperationFormLayout } from "./OperationFormLayout";
import { OutputExistsWarning } from "./OutputExistsWarning";
import { parseTimeInput } from "./time";
import { TimeInput } from "./TimeInput";
import { TrimRangeBar } from "./TrimRangeBar";

import type { FormError } from "./OperationFormLayout";
import type { OutputExistsDecision } from "./OutputExistsWarning";
import type { Meta, StoryObj } from "@storybook/react-vite";

const TRIM_COMMAND =
  "ffmpeg -hide_banner -y -ss 30 -to 165 -i /Users/example/Movies/trip.mp4 -c copy /Users/example/Movies/trip-trimmed.mp4";

interface TrimFormExampleProps {
  inputFile: string;
  start: string;
  end: string;
  errors?: readonly FormError[];
  submitting?: boolean;
  disabledReason?: string;
  outputExists?: boolean;
  onSubmit: () => void;
}

const NO_ERRORS: readonly FormError[] = [];

const errorOf = (errors: readonly FormError[], field: string) =>
  errors.find((error) => error.field === field)?.message;

// 画面（#96）での組み合わせ方の見本として、trim のフォームを部品だけで組む。
function TrimFormExample({
  inputFile,
  start: initialStart,
  end: initialEnd,
  errors = NO_ERRORS,
  submitting = false,
  disabledReason,
  outputExists = false,
  onSubmit,
}: TrimFormExampleProps) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);
  const [decision, setDecision] = useState<OutputExistsDecision>("pending");
  const hasInput = inputFile !== "";
  const isNeedsDecision = outputExists && decision === "pending";

  return (
    <OperationFormLayout
      operationName="切り出し"
      operationId="trim"
      description="動画の一部を、開始と終了の時間を指定して切り出します。"
      hasInput={hasInput}
      errors={errors}
      submitting={submitting}
      disabledReason={
        disabledReason ?? (isNeedsDecision ? "上書きするか、別の名前にしてください" : undefined)
      }
      onSubmit={onSubmit}
      input={
        <FormField name="input_file" label="入力ファイル" error={errorOf(errors, "input_file")}>
          {(control) => <Input {...control} defaultValue={inputFile} placeholder="./input.mp4" />}
        </FormField>
      }
      settings={
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TimeInput
              name="start_raw"
              label="開始時間"
              value={start}
              onChange={setStart}
              durationSeconds={600}
              error={errorOf(errors, "start_raw")}
            />
            <TimeInput
              name="end_raw"
              label="終了時間"
              value={end}
              onChange={setEnd}
              durationSeconds={600}
              error={errorOf(errors, "end_raw")}
            />
          </div>
          <TrimRangeBar
            durationSeconds={600}
            startSeconds={parseTimeInput(start)}
            endSeconds={parseTimeInput(end)}
          />
        </div>
      }
      output={
        <div className="flex flex-col gap-3">
          <FormField name="output_file" label="出力ファイル" error={errorOf(errors, "output_file")}>
            {(control) => <Input {...control} defaultValue="./movies/trip-trimmed.mp4" />}
          </FormField>
          {outputExists ? (
            <OutputExistsWarning
              path="./movies/trip-trimmed.mp4"
              sizeBytes={12_345_678}
              modifiedAt={new Date(2026, 11, 18, 21, 4)}
              decision={decision}
              onOverwrite={() => {
                setDecision("overwrite");
              }}
              onRename={() => {
                setDecision("pending");
              }}
              onUndo={() => {
                setDecision("pending");
              }}
            />
          ) : undefined}
        </div>
      }
      command={
        <CommandPreview
          command={hasInput && errors.length === 0 ? TRIM_COMMAND : undefined}
          unavailableReason={
            errors.length > 0 ? "入力にエラーがあるため、コマンドを作れません。" : undefined
          }
          onCopy={fn()}
        />
      }
    />
  );
}

const meta = {
  title: "フォーム/OperationFormLayout",
  component: TrimFormExample,
  args: {
    inputFile: "./movies/trip.mp4",
    start: "00:00:30",
    end: "00:02:45",
    onSubmit: fn(),
  },
} satisfies Meta<typeof TrimFormExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "空（入力ファイルなし）",
  args: { inputFile: "", start: "", end: "" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("group", { name: /設定/ })).toBeDisabled();
    await expect(canvas.getByRole("group", { name: /出力ファイル/ })).toBeDisabled();
    await expect(canvas.getByRole("textbox", { name: "開始時間" })).toBeDisabled();
    await expect(canvas.getByRole("textbox", { name: "入力ファイル" })).toBeEnabled();
    const run = canvas.getByRole("button", { name: "実行する" });
    await expect(run).toBeDisabled();
    await expect(run).toHaveAccessibleDescription("入力ファイルを選ぶと実行できます");
  },
};

export const Ready: Story = {
  name: "実行できる",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "切り出し" })).toBeInTheDocument();
    await expect(canvas.getByText("trim")).toBeInTheDocument();
    for (const section of [/入力ファイル/, /設定/, /出力ファイル/, /実行するコマンド/]) {
      await expect(canvas.getByRole("group", { name: section })).toBeEnabled();
    }

    await userEvent.click(canvas.getByRole("button", { name: "実行する" }));

    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
  },
};

export const Submitting: Story = {
  name: "送信中",
  args: { submitting: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 二重に送らないよう、返事が来るまで押せなくする。
    const run = canvas.getByRole("button", { name: "送信中…" });
    await expect(run).toBeDisabled();
    await expect(run).toHaveAttribute("aria-busy", "true");
  },
};

export const WithErrors: Story = {
  name: "実行できない（入力エラーあり）",
  args: {
    end: "00:00:10",
    errors: [
      {
        field: "start_raw",
        label: "開始時間",
        message: "開始時間は終了時間より前にしてください。",
      },
      {
        field: "output_file",
        label: "出力ファイル",
        message: "出力ファイルに入力ファイルと同じものは指定できません。",
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = canvas.getByRole("alert");
    await expect(summary).toHaveTextContent("入力にエラーがあります（2 件）");
    await expect(canvas.getByRole("button", { name: "実行する" })).toBeDisabled();
    // エラーは一覧だけでなく、該当する項目のすぐ下にも出る。
    await expect(canvas.getByRole("textbox", { name: "出力ファイル" })).toHaveAccessibleDescription(
      "出力ファイルに入力ファイルと同じものは指定できません。",
    );

    await userEvent.click(
      within(summary).getByRole("link", { name: /出力ファイル: 出力ファイルに入力ファイルと/ }),
    );

    await expect(canvas.getByRole("textbox", { name: "出力ファイル" })).toHaveFocus();
  },
};

export const JobRunning: Story = {
  name: "実行中のジョブがある",
  args: { disabledReason: "実行中のジョブが終わると、次を実行できます" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const run = canvas.getByRole("button", { name: "実行する" });
    await expect(run).toBeDisabled();
    await expect(run).toHaveAccessibleDescription("実行中のジョブが終わると、次を実行できます");
  },
};

export const FfmpegMissing: Story = {
  name: "ffmpeg が無い",
  args: { disabledReason: "ffmpeg が無いため実行できません" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("ffmpeg が無いため実行できません")).toBeInTheDocument();
  },
};

export const OutputExists: Story = {
  name: "出力ファイルがすでにある",
  args: { outputExists: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const run = canvas.getByRole("button", { name: "実行する" });
    await expect(run).toBeDisabled();
    await expect(run).toHaveAccessibleDescription("上書きするか、別の名前にしてください");

    await userEvent.click(canvas.getByRole("button", { name: "上書きする" }));

    await expect(run).toBeEnabled();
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
