import { expect, within } from "storybook/test";

import { mediaInfos } from "./fixtures";
import { MediaInfoPanel } from "./MediaInfoPanel";

import type { Meta, StoryObj } from "@storybook/react-vite";

// dt（項目名）と dd（値）の組を、画面に出ている順で取り出す。
function readItems(canvasElement: HTMLElement): [string, string][] {
  return [...canvasElement.querySelectorAll("dt")].map((term) => [
    term.textContent,
    term.nextElementSibling?.textContent ?? "",
  ]);
}

const meta = {
  title: "Files/MediaInfoPanel",
  component: MediaInfoPanel,
  args: { state: { status: "ready", info: mediaInfos.normal } },
} satisfies Meta<typeof MediaInfoPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "通常",
  play: async ({ canvasElement }) => {
    await expect(readItems(canvasElement)).toStrictEqual([
      ["長さ", "00:12:34"],
      ["解像度", "1920×1080"],
      ["映像", "h264"],
      ["fps", "29.97 fps"],
      ["音声", "aac"],
      ["サイズ", "460.0 MB"],
    ]);
  },
};

export const Loading: Story = {
  name: "読み込み中",
  args: { state: { status: "loading" } },
  play: async ({ canvasElement }) => {
    const panel = within(canvasElement).getByRole("region", { name: "メディア情報" });
    await expect(panel).toHaveAttribute("aria-busy", "true");
    await expect(panel).toHaveTextContent("読み込み中");
  },
};

export const WithError: Story = {
  name: "エラー",
  args: { state: { status: "error", message: "動画の情報を読み取れませんでした" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent(
      "動画の情報を読み取れませんでした",
    );
  },
};

export const NoAudio: Story = {
  name: "音声なし",
  args: { state: { status: "ready", info: mediaInfos.noAudio } },
  play: async ({ canvasElement }) => {
    await expect(readItems(canvasElement)).toContainEqual(["音声", "なし"]);
  },
};

export const NoVideo: Story = {
  name: "映像なし",
  args: { state: { status: "ready", info: mediaInfos.noVideo } },
  play: async ({ canvasElement }) => {
    const items = readItems(canvasElement);
    await expect(items).toContainEqual(["解像度", "なし"]);
    await expect(items).toContainEqual(["映像", "なし"]);
    await expect(items).toContainEqual(["fps", "なし"]);
    await expect(items).toContainEqual(["長さ", "01:02:03"]);
  },
};

export const AudioFile: Story = {
  name: "音声ファイル",
  args: { fileKind: "audio", state: { status: "ready", info: mediaInfos.bgm } },
  play: async ({ canvasElement }) => {
    // 動画の情報と並べて出すので、名前で見分けられるようにする。
    await expect(
      within(canvasElement).getByRole("region", { name: "音声ファイルの情報" }),
    ).toBeInTheDocument();
    // カバー画像が映像として読まれても、出さない。
    await expect(readItems(canvasElement)).toStrictEqual([
      ["長さ", "00:01:35"],
      ["音声", "mp3"],
      ["サイズ", "3.0 MB"],
    ]);
  },
};

export const UnknownValues: Story = {
  name: "値が分からない",
  args: { state: { status: "ready", info: mediaInfos.unknownValues } },
  play: async ({ canvasElement }) => {
    const items = readItems(canvasElement);
    await expect(items).toContainEqual(["長さ", "不明"]);
    await expect(items).toContainEqual(["映像", "不明"]);
    await expect(items).toContainEqual(["音声", "不明"]);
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
