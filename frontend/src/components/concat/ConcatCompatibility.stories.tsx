import { expect, within } from "storybook/test";

import { ConcatCompatibility } from "./ConcatCompatibility";

import type { ConcatCompatibilityProps } from "./ConcatCompatibility";
import type { Meta, StoryObj } from "@storybook/react-vite";

const COMPATIBLE: ConcatCompatibilityProps = {
  strategy: "copy",
  files: ["/home/user/videos/part1.mp4", "/home/user/videos/part2.mp4"],
  alignedValues: [
    { field: "container", value: "mov,mp4,m4a,3gp,3g2,mj2" },
    { field: "video_codec", value: "h264" },
    { field: "resolution", value: "1920x1080" },
    { field: "fps", value: "29.97" },
    { field: "audio_codec", value: "aac" },
  ],
  differences: [],
  removableToCopy: [],
};

const INCOMPATIBLE: ConcatCompatibilityProps = {
  strategy: "reencode",
  files: [
    "/home/user/videos/opening.mp4",
    "/home/user/videos/phone.mov",
    "/home/user/videos/main.mp4",
  ],
  alignedValues: [],
  differences: [
    {
      index: 1,
      path: "/home/user/videos/phone.mov",
      field: "video_codec",
      value: "hevc",
      expected: "h264",
    },
    {
      index: 1,
      path: "/home/user/videos/phone.mov",
      field: "resolution",
      value: "1280x720",
      expected: "1920x1080",
    },
    { index: 1, path: "/home/user/videos/phone.mov", field: "fps", value: "60", expected: "29.97" },
  ],
  target: { videoCodec: "h264", resolution: "1920x1080", fps: "29.97", audioCodec: "aac" },
  removableToCopy: [1],
};

const meta = {
  title: "concat/ConcatCompatibility",
  component: ConcatCompatibility,
  args: COMPATIBLE,
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ConcatCompatibility>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Compatible: Story = {
  name: "互換あり",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "コピーで速く結合" })).toBeVisible();
    await expect(canvas.getByText("そろっている項目")).toBeVisible();
    await expect(canvas.getByText("解像度 1920×1080")).toBeVisible();
    await expect(canvas.getByText("fps 29.97")).toBeVisible();
    await expect(canvas.queryByText(/そろえる先/)).not.toBeInTheDocument();
  },
};

export const Incompatible: Story = {
  name: "互換なし（理由が複数）",
  args: INCOMPATIBLE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "再エンコードして結合（時間がかかります）" }),
    ).toBeVisible();
    const reasons = within(canvas.getByRole("list", { name: "違い" })).getAllByRole("listitem");
    await expect(reasons.map((item) => item.textContent)).toStrictEqual([
      "2 本目 phone.mov: 映像コーデックが hevc（1 本目は h264）",
      "2 本目 phone.mov: 解像度が 1280×720（1 本目は 1920×1080）",
      "2 本目 phone.mov: fpsが 60（1 本目は 29.97）",
    ]);
    await expect(canvas.getByText("1920×1080・29.97 fps・映像 h264・音声 aac")).toBeVisible();
    await expect(
      canvas.getByText("解像度の違う動画は、縦横比を保ったまま収め、余りを黒い帯で埋めます。"),
    ).toBeVisible();
    await expect(
      canvas.getByText("2 本目 phone.mov を外すと、コピーで速く結合できます。"),
    ).toBeVisible();
  },
};

export const IncompatibleWithoutRemovable: Story = {
  name: "互換なし（1 本外すだけではそろわない）",
  args: {
    ...INCOMPATIBLE,
    files: INCOMPATIBLE.files.slice(0, 2),
    removableToCopy: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/を外すと/)).not.toBeInTheDocument();
  },
};

export const IncompatibleSameResolution: Story = {
  name: "互換なし（解像度は同じ）",
  args: {
    ...INCOMPATIBLE,
    differences: INCOMPATIBLE.differences.filter(({ field }) => field !== "resolution"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 解像度がそろっていれば黒い帯は付かないので、その説明は出さない。
    await expect(canvas.queryByText(/黒い帯/)).not.toBeInTheDocument();
  },
};

export const IncompatibleRotationOnly: Story = {
  name: "互換なし（回転だけが違う）",
  args: {
    ...INCOMPATIBLE,
    differences: [
      {
        index: 1,
        path: "/home/user/videos/phone.mov",
        field: "rotation",
        value: "180",
        expected: "0",
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("2 本目 phone.mov: 回転が 180 度（1 本目は 0 度）"),
    ).toBeVisible();
    // 見えている解像度は同じなので、黒い帯は付かない。
    await expect(canvas.queryByText(/黒い帯/)).not.toBeInTheDocument();
  },
};

export const Dark: Story = {
  name: "ダーク",
  args: INCOMPATIBLE,
  globals: { theme: "ダーク" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark");
  },
};

export const DarkCompatible: Story = {
  name: "ダーク（互換あり）",
  globals: { theme: "ダーク" },
};

export const Mobile: Story = {
  name: "スマホ幅",
  args: INCOMPATIBLE,
  globals: { viewport: { value: "mobile", isRotated: false } },
};
