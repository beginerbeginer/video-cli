import { folders } from "./fixtures";
import { filterEntries, hasSameFileName, moveActiveIndex, toggleSelection } from "./selection";

// clips（フォルダ）、書き出し（フォルダ）、動画 3 つ、bgm.mp3、メモ.txt
const { entries } = folders.videos;

describe("toggleSelection", () => {
  it("選んでいないパスは末尾に足す", () => {
    expect(toggleSelection(["/a", "/b"], "/c")).toStrictEqual(["/a", "/b", "/c"]);
  });

  it("選んでいるパスは外し、ほかの順番はそのまま保つ", () => {
    expect(toggleSelection(["/a", "/b", "/c"], "/b")).toStrictEqual(["/a", "/c"]);
  });
});

describe("filterEntries", () => {
  it("動画だけ表示のときは、フォルダと動画ファイルだけを残す", () => {
    expect(filterEntries(entries, "video").map((item) => item.name)).toStrictEqual([
      "clips",
      "書き出し",
      "旅行_2026.mp4",
      "会議の録画.mov",
      "out.mp4",
    ]);
  });

  it("音声だけ表示のときは、フォルダと音声ファイルだけを残す", () => {
    expect(filterEntries(entries, "audio").map((item) => item.name)).toStrictEqual([
      "clips",
      "書き出し",
      "bgm.mp3",
    ]);
  });

  it("種類で絞らないときは、すべて残す", () => {
    expect(filterEntries(entries, undefined)).toHaveLength(entries.length);
  });
});

describe("hasSameFileName", () => {
  it("同じ名前のファイルがあれば true", () => {
    expect(hasSameFileName(entries, "out.mp4")).toBe(true);
  });

  it("同じ名前がフォルダだけなら false", () => {
    expect(hasSameFileName(entries, "clips")).toBe(false);
  });

  it("名前が空なら false", () => {
    expect(hasSameFileName(entries, "")).toBe(false);
  });
});

describe("moveActiveIndex", () => {
  it.each([
    ["ArrowDown", 0, 1],
    ["ArrowDown", 2, 2],
    ["ArrowUp", 1, 0],
    ["ArrowUp", 0, 0],
    ["Home", 2, 0],
    ["End", 0, 2],
  ])("%s を押すと %d 番目から %d 番目に移る（3 件のとき）", (key, from, to) => {
    expect(moveActiveIndex(key, from, 3)).toBe(to);
  });

  it("どこも選んでいないときに ArrowDown を押すと先頭に移る", () => {
    expect(moveActiveIndex("ArrowDown", -1, 3)).toBe(0);
  });

  it("移動に関係しないキーのときは何も返さない", () => {
    expect(moveActiveIndex("a", 0, 3)).toBeUndefined();
  });
});
