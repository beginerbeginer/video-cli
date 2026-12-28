import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { OutputFileList } from "./OutputFileList";

import type { OutputFileListProps } from "./OutputFileList";
import type { Meta, StoryObj } from "@storybook/react-vite";

const partsOf = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => `/home/user/videos/旅行-split_${String(index + 1).padStart(3, "0")}.mp4`,
  );
const FOUR_FILES = partsOf(4);

function ListExample({ selected: initialSelected, onSelect, ...props }: OutputFileListProps) {
  const [selected, setSelected] = useState(initialSelected);
  return (
    <OutputFileList
      {...props}
      selected={selected}
      onSelect={(file) => {
        setSelected(file);
        onSelect(file);
      }}
    />
  );
}

const meta = {
  title: "実行/OutputFileList",
  component: ListExample,
  args: { files: FOUR_FILES, selected: FOUR_FILES[0] ?? "", onSelect: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ListExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "数本",
  play: async ({ args, canvasElement }) => {
    const group = within(
      within(canvasElement).getByRole("group", { name: "できたファイル（4 個）" }),
    );
    await expect(group.getAllByRole("radio")).toHaveLength(4);
    await expect(group.getByRole("radio", { name: "旅行-split_001.mp4" })).toBeChecked();

    await userEvent.click(group.getByRole("radio", { name: "旅行-split_003.mp4" }));

    await expect(args.onSelect).toHaveBeenCalledWith("/home/user/videos/旅行-split_003.mp4");
    await expect(group.getByRole("radio", { name: "旅行-split_003.mp4" })).toBeChecked();
  },
};

const MANY_FILES = partsOf(999);

export const Many: Story = {
  name: "とても多い（999 本）",
  args: { files: MANY_FILES, selected: MANY_FILES[0] ?? "" },
  play: async ({ canvasElement }) => {
    const group = within(canvasElement).getByRole("group", { name: "できたファイル（999 個）" });
    // 一覧の中だけをスクロールさせ、下のボタンが画面の外へ押し出されないようにする。
    await expect(group.getBoundingClientRect().height).toBeLessThan(300);
  },
};

export const LongName: Story = {
  name: "長い名前",
  args: {
    files: [
      "/home/user/videos/summer_vacation_okinawa_day3_snorkeling_highlights_final-split_001.mp4",
      "/home/user/videos/summer_vacation_okinawa_day3_snorkeling_highlights_final-split_002.mp4",
    ],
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
