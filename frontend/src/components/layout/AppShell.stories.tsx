import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { AppShell } from "./AppShell";
import { operationGroups, operations } from "./fixtures";
import { HealthBanner } from "./HealthBanner";
import { OperationSidebar } from "./OperationSidebar";
import { ThemeToggle } from "./ThemeToggle";

import type { Meta, StoryObj } from "@storybook/react-vite";

// フォームと実行パネルは #107・#108 で作るので、ここでは場所が分かるだけの置き物にする。
function Placeholder({ label, lines }: { label: string; lines: number }) {
  return (
    <div className="rounded-lg border border-dashed p-4">
      <p className="text-sm font-medium">{label}</p>
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className="mt-3 h-8 rounded-md bg-muted" />
      ))}
    </div>
  );
}

// ☰ はスマホ幅でだけ見せる（md:hidden）。テストの jsdom はツールバーの画面幅に追従せず PC 幅のままなので、
// 隠れている要素も探す。Storybook の画面ではスマホ幅で実際に見えている。
function openSidebarButton(canvasElement: HTMLElement) {
  // 隠れた要素はアクセシブルな名前が空になり getByRole で名前を引けないので、aria-label から探す。
  return within(canvasElement).getByLabelText("操作の一覧を開く");
}

const meta = {
  title: "Layout/AppShell",
  component: AppShell,
  parameters: { layout: "fullscreen" },
  args: {
    title: "video-cli",
    headerActions: <ThemeToggle value="system" onValueChange={fn()} />,
    sidebar: (
      <OperationSidebar
        operations={operations}
        groups={operationGroups}
        selectedId="trim"
        onSelect={fn()}
      />
    ),
    children: <Placeholder label="フォーム（動画を切り出す）" lines={6} />,
    aside: <Placeholder label="実行パネル" lines={3} />,
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithAside: Story = {
  name: "実行パネルあり（2 列）",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("banner")).toHaveTextContent("video-cli");
    await expect(canvas.getByRole("main")).toHaveTextContent("フォーム（動画を切り出す）");
    // 実行パネルは差し込み口（aside）に入り、DOM の順でもフォームの後ろに来る。
    // 幅が足りずに 1 列になったとき、フォームの下に回るのはこの順番のため。
    const aside = canvas.getByRole("complementary", { name: "実行パネル" });
    await expect(aside).toHaveTextContent("実行パネル");
    await expect(
      canvas.getByText("フォーム（動画を切り出す）").compareDocumentPosition(aside) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  },
};

export const AsideBelow: Story = {
  name: "実行パネルが下に回る幅",
  // 画面幅ではなくメイン領域の幅で切り替える（コンテナクエリ）ので、枠を狭めるだけで再現できる。
  decorators: [
    (Story) => (
      <div className="w-[880px] border">
        <Story />
      </div>
    ),
  ],
};

export const WithoutAside: Story = {
  name: "実行パネルなし",
  args: { aside: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("complementary")).not.toBeInTheDocument();
  },
};

export const WithBanner: Story = {
  name: "ffmpeg が無いときの警告つき",
  args: {
    banner: (
      <HealthBanner
        health={{ ffmpeg: false, ffprobe: true }}
        installGuideUrl="https://ffmpeg.org/download.html"
        onRecheck={fn()}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeInTheDocument();
  },
};

export const MobileSidebarOpen: Story = {
  name: "スマホ幅でサイドバーを開いたところ",
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvasElement }) => {
    await userEvent.click(openSidebarButton(canvasElement));

    // 引き出し（Sheet）は body 直下に出るので、canvas の外を探す。
    const drawer = await screen.findByRole("dialog", { name: "操作を選ぶ" });
    await expect(
      within(drawer).getByRole("button", { name: /動画を切り出す/ }),
    ).toBeInTheDocument();
  },
};

export const MobileSidebarCloses: Story = {
  name: "スマホ幅のサイドバーを Esc で閉じる",
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvasElement }) => {
    await userEvent.click(openSidebarButton(canvasElement));
    await screen.findByRole("dialog", { name: "操作を選ぶ" });

    await userEvent.keyboard("{Escape}");

    // 引き出しが DOM から消えたかで確かめる案もあるが、Radix は閉じるアニメーションの終わりを待って消し、
    // テストの jsdom ではその終わりが来ない。開閉の状態を表す aria-expanded で確かめる。
    await waitFor(async () => {
      await expect(openSidebarButton(canvasElement)).toHaveAttribute("aria-expanded", "false");
    });
  },
};

export const ControlledSidebar: Story = {
  name: "サイドバーの開閉を親が持つ",
  args: { sidebarOpen: true, onSidebarOpenChange: fn() },
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ args }) => {
    const drawer = await screen.findByRole("dialog", { name: "操作を選ぶ" });

    await userEvent.click(within(drawer).getByRole("button", { name: "閉じる" }));

    // 操作を選んだら引き出しを閉じる、などを画面側（#90）で決められるよう、開閉を親に知らせる。
    await expect(args.onSidebarOpenChange).toHaveBeenCalledWith(false);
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
