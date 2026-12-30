import { expect, fn, screen, userEvent, within } from "storybook/test";

import { FileBrowserDialog } from "./FileBrowserDialog";
import { folders, folderWithManyFiles } from "./fixtures";

import type { Meta, StoryObj } from "@storybook/react-vite";

const { videos } = folders;

// ダイアログは body 直下に出るので、canvas ではなく画面全体から探す。
function dialog() {
  return within(screen.getByRole("dialog"));
}

function list() {
  return dialog().getByRole("listbox");
}

const meta = {
  title: "Files/FileBrowserDialog",
  component: FileBrowserDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    mode: "open",
    title: "入力ファイルを選ぶ",
    path: videos.path,
    parent: videos.parent,
    homePath: "/home/user",
    listing: { status: "ready", entries: videos.entries },
    onNavigate: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof FileBrowserDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  name: "開く",
  play: async ({ args }) => {
    const confirm = dialog().getByRole("button", { name: "開く" });
    await expect(confirm).toBeDisabled();

    await userEvent.click(dialog().getByRole("option", { name: /旅行_2026\.mp4/ }));

    await expect(dialog().getByText("/home/user/videos/旅行_2026.mp4")).toBeInTheDocument();
    await userEvent.click(confirm);
    await expect(args.onConfirm).toHaveBeenCalledWith(["/home/user/videos/旅行_2026.mp4"]);
  },
};

export const OpenWithDoubleClick: Story = {
  name: "開く（ダブルクリックで決定）",
  play: async ({ args }) => {
    await userEvent.dblClick(dialog().getByRole("option", { name: /会議の録画\.mov/ }));

    await expect(args.onConfirm).toHaveBeenCalledWith(["/home/user/videos/会議の録画.mov"]);
  },
};

export const Navigate: Story = {
  name: "フォルダを移動する",
  play: async ({ args }) => {
    await userEvent.click(dialog().getByRole("option", { name: /clips/ }));
    await expect(args.onNavigate).toHaveBeenLastCalledWith("/home/user/videos/clips");

    const breadcrumbs = dialog().getByRole("navigation", { name: "今のフォルダ" });
    await expect(within(breadcrumbs).getByRole("button", { name: "videos" })).toHaveAttribute(
      "aria-current",
      "location",
    );
    await userEvent.click(within(breadcrumbs).getByRole("button", { name: "home" }));
    await expect(args.onNavigate).toHaveBeenLastCalledWith("/home");

    await userEvent.click(dialog().getByRole("button", { name: "一つ上のフォルダへ" }));
    await expect(args.onNavigate).toHaveBeenLastCalledWith("/home/user");

    await userEvent.click(dialog().getByRole("button", { name: "ホームに戻る" }));
    await expect(args.onNavigate).toHaveBeenLastCalledWith("/home/user");
  },
};

export const Keyboard: Story = {
  name: "キーボードで操作する",
  play: async ({ args }) => {
    // 開いた直後は一覧にフォーカスがあり、そのまま上下キーで動ける。
    await expect(list()).toHaveFocus();

    // clips → 書き出し → 旅行_2026.mp4
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect(list()).toHaveAttribute(
      "aria-activedescendant",
      dialog().getByRole("option", { name: /旅行_2026\.mp4/ }).id,
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onConfirm).toHaveBeenCalledWith(["/home/user/videos/旅行_2026.mp4"]);

    // 先頭のフォルダで Enter を押すと、そのフォルダに入る。
    await userEvent.keyboard("{Home}{Enter}");
    await expect(args.onNavigate).toHaveBeenCalledWith("/home/user/videos/clips");
  },
};

export const CloseWithEscape: Story = {
  name: "Esc で閉じる",
  play: async ({ args }) => {
    await userEvent.keyboard("{Escape}");

    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};

export const VideoOnlySwitch: Story = {
  name: "動画だけ表示を切り替える",
  play: async () => {
    const videoOnly = dialog().getByRole("switch", { name: "動画だけ表示" });
    await expect(videoOnly).toBeChecked();
    await expect(dialog().queryByRole("option", { name: /メモ\.txt/ })).not.toBeInTheDocument();

    await userEvent.click(videoOnly);

    await expect(dialog().getByRole("option", { name: /メモ\.txt/ })).toBeInTheDocument();
  },
};

export const AudioFiles: Story = {
  name: "音声ファイルを選ぶ",
  args: { fileKind: "audio", title: "音声ファイルを選ぶ" },
  play: async ({ args }) => {
    const audioOnly = dialog().getByRole("switch", { name: "音声だけ表示" });
    await expect(audioOnly).toBeChecked();
    await expect(dialog().queryByRole("option", { name: /旅行_2026/ })).not.toBeInTheDocument();

    await userEvent.dblClick(dialog().getByRole("option", { name: /bgm\.mp3/ }));
    await expect(args.onConfirm).toHaveBeenCalledWith(["/home/user/videos/bgm.mp3"]);

    await userEvent.click(audioOnly);
    await expect(dialog().getByRole("option", { name: /旅行_2026/ })).toBeInTheDocument();
  },
};

export const NoAudioFiles: Story = {
  name: "音声ファイルが無いフォルダ",
  args: {
    fileKind: "audio",
    title: "音声ファイルを選ぶ",
    path: folders.longNames.path,
    parent: folders.longNames.parent,
    listing: { status: "ready", entries: folders.longNames.entries.slice(1) },
  },
  play: async () => {
    await expect(dialog().getByText("音声ファイルがありません")).toBeInTheDocument();
  },
};

export const SaveWithSameName: Story = {
  name: "保存（同じ名前あり）",
  args: { mode: "save", title: "保存先を選ぶ", defaultFileName: "out.mp4" },
  play: async ({ args }) => {
    await expect(dialog().getByRole("status")).toHaveTextContent(
      "同じ名前のファイルがあります。実行の前に上書きの確認が出ます",
    );
    const fileName = dialog().getByRole("textbox", { name: "ファイル名" });

    // 既存のファイルを押すと、その名前が入る。
    await userEvent.click(dialog().getByRole("option", { name: /旅行_2026\.mp4/ }));
    await expect(fileName).toHaveValue("旅行_2026.mp4");

    await userEvent.clear(fileName);
    await userEvent.type(fileName, "new.mp4");
    await expect(dialog().queryByRole("status")).not.toBeInTheDocument();

    await userEvent.click(dialog().getByRole("button", { name: "ここに保存" }));
    await expect(args.onConfirm).toHaveBeenCalledWith(["/home/user/videos/new.mp4"]);
  },
};

export const SaveWithoutName: Story = {
  name: "保存（名前が空）",
  args: { mode: "save", title: "保存先を選ぶ" },
  play: async () => {
    await expect(dialog().getByRole("button", { name: "ここに保存" })).toBeDisabled();
  },
};

export const MultipleSelected: Story = {
  name: "複数選択（3 件を選択中）",
  args: {
    mode: "multiple",
    title: "結合するファイルを選ぶ",
    defaultSelectedPaths: [
      "/home/user/videos/会議の録画.mov",
      "/home/user/videos/旅行_2026.mp4",
      "/home/user/videos/out.mp4",
    ],
  },
  play: async ({ args }) => {
    await expect(list()).toHaveAttribute("aria-multiselectable", "true");
    await expect(dialog().getByRole("option", { name: /会議の録画\.mov/ })).toHaveTextContent(
      "1 番目",
    );
    await expect(dialog().getByRole("option", { name: /旅行_2026\.mp4/ })).toHaveTextContent(
      "2 番目",
    );
    await expect(dialog().getByText("3 件を選択中")).toBeInTheDocument();

    await userEvent.click(dialog().getByRole("button", { name: "一覧に追加" }));

    await expect(args.onConfirm).toHaveBeenCalledWith([
      "/home/user/videos/会議の録画.mov",
      "/home/user/videos/旅行_2026.mp4",
      "/home/user/videos/out.mp4",
    ]);
  },
};

export const MultipleKeepsOrder: Story = {
  name: "複数選択（選んだ順番を保つ）",
  args: { mode: "multiple", title: "結合するファイルを選ぶ" },
  play: async ({ args }) => {
    const option = (name: RegExp) => dialog().getByRole("option", { name });
    await userEvent.click(option(/out\.mp4/));
    await userEvent.click(option(/旅行_2026\.mp4/));
    await userEvent.click(option(/会議の録画\.mov/));
    await expect(option(/旅行_2026\.mp4/)).toHaveAttribute("aria-selected", "true");

    // 2 番目を外すと、3 番目が繰り上がる。
    await userEvent.click(option(/旅行_2026\.mp4/));
    await expect(option(/旅行_2026\.mp4/)).toHaveAttribute("aria-selected", "false");
    await expect(option(/会議の録画\.mov/)).toHaveTextContent("2 番目");

    // スペースキーでも選べる。旅行_2026.mp4 は 3 番目（clips・書き出しの次）。
    list().focus();
    await userEvent.keyboard("{Home}{ArrowDown}{ArrowDown}{ }");
    await expect(option(/旅行_2026\.mp4/)).toHaveTextContent("3 番目");

    await userEvent.click(dialog().getByRole("button", { name: "一覧に追加" }));
    await expect(args.onConfirm).toHaveBeenCalledWith([
      "/home/user/videos/out.mp4",
      "/home/user/videos/会議の録画.mov",
      "/home/user/videos/旅行_2026.mp4",
    ]);
  },
};

export const Loading: Story = {
  name: "読み込み中",
  args: { listing: { status: "loading" } },
  play: async () => {
    await expect(list()).toHaveAttribute("aria-busy", "true");
    await expect(dialog().getByText("読み込み中…")).toBeInTheDocument();
    await expect(dialog().getByRole("button", { name: "開く" })).toBeDisabled();
  },
};

export const Empty: Story = {
  name: "空のフォルダ",
  args: {
    path: folders.empty.path,
    parent: folders.empty.parent,
    listing: { status: "ready", entries: folders.empty.entries },
  },
  play: async () => {
    await expect(dialog().getByText("このフォルダには何もありません")).toBeInTheDocument();
  },
};

export const PermissionDenied: Story = {
  name: "エラー（権限なし）",
  args: {
    path: "/home/user/private",
    parent: "/home/user",
    listing: { status: "error", message: "このフォルダを開く権限がありません" },
  },
  play: async () => {
    await expect(dialog().getByRole("alert")).toHaveTextContent(
      "このフォルダを開く権限がありません",
    );
    // エラーのフォルダからも、上のフォルダには戻れる。
    await expect(dialog().getByRole("button", { name: "一つ上のフォルダへ" })).toBeEnabled();
  },
};

export const OutOfRange: Story = {
  name: "エラー（範囲外）",
  args: {
    path: "/etc",
    parent: "/",
    listing: {
      status: "error",
      message: "参照できる範囲の外です。ホームのフォルダの中から選んでください",
    },
  },
  play: async ({ args }) => {
    await expect(dialog().getByRole("alert")).toHaveTextContent("参照できる範囲の外です");

    await userEvent.click(dialog().getByRole("button", { name: "ホームに戻る" }));

    await expect(args.onNavigate).toHaveBeenCalledWith("/home/user");
  },
};

export const LongNames: Story = {
  name: "長いファイル名",
  args: {
    path: folders.longNames.path,
    parent: folders.longNames.parent,
    listing: { status: "ready", entries: folders.longNames.entries },
  },
  play: async () => {
    const [, longFile] = folders.longNames.entries;
    // 長い名前は省略して出し、マウスを載せると全体が出る（title）。
    await expect(dialog().getByTitle(longFile?.name ?? "")).toBeInTheDocument();
  },
};

const many = folderWithManyFiles(200);

export const ManyFiles: Story = {
  name: "ファイルが多いとき",
  args: {
    path: many.path,
    parent: many.parent,
    listing: { status: "ready", entries: many.entries },
  },
  play: async () => {
    await expect(dialog().getAllByRole("option")).toHaveLength(200);
    // 一覧の中だけがスクロールし、上部と下部は見えたままにする。
    await expect(list()).toHaveClass("overflow-y-auto");
    await userEvent.keyboard("{End}");
    await expect(list()).toHaveAttribute(
      "aria-activedescendant",
      dialog().getByRole("option", { name: /clip_200\.mp4/ }).id,
    );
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
  args: {
    mode: "multiple",
    title: "結合するファイルを選ぶ",
    defaultSelectedPaths: ["/home/user/videos/旅行_2026.mp4"],
  },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
