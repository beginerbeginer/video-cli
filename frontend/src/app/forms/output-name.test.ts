import { directoryOf, suggestOutputPath } from "./output-name";

describe("suggestOutputPath", () => {
  it("入力ファイルと同じフォルダに、入力の名前と既定の出力名の接尾辞をつなげた名前を返す", () => {
    // Arrange / Act
    const path = suggestOutputPath("/home/user/videos/input.mp4", "./output-trimmed.mp4");

    // Assert
    expect(path).toBe("/home/user/videos/input-trimmed.mp4");
  });

  it("拡張子は既定の出力名のものを使う", () => {
    // Arrange / Act
    const path = suggestOutputPath("/home/user/videos/clip.mov", "./output-compressed.mp4");

    // Assert
    expect(path).toBe("/home/user/videos/clip-compressed.mp4");
  });

  it("ファイル名に点が複数あっても、最後の拡張子だけを外す", () => {
    // Arrange / Act
    const path = suggestOutputPath("/videos/旅行.2026.夏.mp4", "./output-resized.mp4");

    // Assert
    expect(path).toBe("/videos/旅行.2026.夏-resized.mp4");
  });

  it("拡張子の無い入力でも、接尾辞と既定の拡張子を付ける", () => {
    // Arrange / Act
    const path = suggestOutputPath("/videos/clip", "./output-speed.mp4");

    // Assert
    expect(path).toBe("/videos/clip-speed.mp4");
  });

  it("Windows のパスでは、同じフォルダの区切り（\\）のまま返す", () => {
    // Arrange / Act
    const path = suggestOutputPath(String.raw`C:\Users\me\input.mp4`, "./output-fps.mp4");

    // Assert
    expect(path).toBe(String.raw`C:\Users\me\input-fps.mp4`);
  });

  it("入力が空なら、空を返す", () => {
    // Arrange / Act
    const path = suggestOutputPath("", "./output-trimmed.mp4");

    // Assert
    expect(path).toBe("");
  });
});

describe("directoryOf", () => {
  it.each([
    ["/home/user/videos/out.mp4", "/home/user/videos"],
    ["/out.mp4", "/"],
    [String.raw`C:\Users\me\out.mp4`, String.raw`C:\Users\me`],
    ["out.mp4", ""],
  ])("%s の親フォルダは %s", (path, expected) => {
    expect(directoryOf(path)).toBe(expected);
  });
});
