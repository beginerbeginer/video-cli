import { suggestConvertOutputPath, suggestCopiedVideoOutputPath } from "./output-formats";
import { extensionOf, replaceExtension } from "./output-name";

describe("suggestConvertOutputPath", () => {
  it("入力が .mp4 なら、既定の .mp4 ではなく入力と違う .mov で提案する", () => {
    // Arrange / Act
    const path = suggestConvertOutputPath("/home/user/videos/clip.mp4", "./output.mp4");

    // Assert
    expect(path).toBe("/home/user/videos/clip.mov");
  });

  it("入力が .mov なら、既定の .mp4 で提案する", () => {
    // Arrange / Act
    const path = suggestConvertOutputPath("/home/user/videos/clip.mov", "./output.mp4");

    // Assert
    expect(path).toBe("/home/user/videos/clip.mp4");
  });

  it("拡張子の大文字・小文字は区別しない", () => {
    // Arrange / Act
    const path = suggestConvertOutputPath("/videos/CLIP.MP4", "./output.mp4");

    // Assert
    expect(path).toBe("/videos/CLIP.mov");
  });

  it("入力が空なら空を返す", () => {
    // Arrange / Act
    const path = suggestConvertOutputPath("", "./output.mp4");

    // Assert
    expect(path).toBe("");
  });
});

describe("suggestCopiedVideoOutputPath", () => {
  it.each([
    ["/videos/clip.webm", "/videos/clip-audio-mix.webm"],
    ["/videos/clip.MOV", "/videos/clip-audio-mix.mov"],
    ["/videos/clip.mp4", "/videos/clip-audio-mix.mp4"],
    // .avi には書き出せないので、既定の形式にする。
    ["/videos/clip.avi", "/videos/clip-audio-mix.mp4"],
    ["", ""],
  ])("%s なら %s を提案する", (input, expected) => {
    expect(suggestCopiedVideoOutputPath(input, "./output-audio-mix.mp4")).toBe(expected);
  });
});

describe("extensionOf と replaceExtension", () => {
  it("拡張子を小文字で取り出す。無ければ空", () => {
    // Arrange / Act / Assert
    expect(extensionOf("/a/旅行.2026.MP3")).toBe(".mp3");
    expect(extensionOf("/a/.config/clip")).toBe("");
  });

  it("拡張子を付け替え、無ければ足す", () => {
    // Arrange / Act / Assert
    expect(replaceExtension("/a/b.c/clip.mp3", ".m4a")).toBe("/a/b.c/clip.m4a");
    expect(replaceExtension("/a/clip", ".aac")).toBe("/a/clip.aac");
  });
});
