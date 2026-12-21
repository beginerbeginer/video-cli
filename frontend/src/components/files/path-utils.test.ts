import { fileNameOf, joinPath, toBreadcrumbs } from "./path-utils";

describe("toBreadcrumbs", () => {
  it("POSIX のパスを、ルートから順に各段のパスへ分ける", () => {
    expect(toBreadcrumbs("/home/user/videos")).toStrictEqual([
      { label: "/", path: "/" },
      { label: "home", path: "/home" },
      { label: "user", path: "/home/user" },
      { label: "videos", path: "/home/user/videos" },
    ]);
  });

  it("ルートだけのときは 1 段になる", () => {
    expect(toBreadcrumbs("/")).toStrictEqual([{ label: "/", path: "/" }]);
  });

  it("Windows のパスはドライブを先頭の段にする", () => {
    expect(toBreadcrumbs(String.raw`C:\Users\me`)).toStrictEqual([
      { label: "C:", path: "C:\\" },
      { label: "Users", path: String.raw`C:\Users` },
      { label: "me", path: String.raw`C:\Users\me` },
    ]);
  });
});

describe("joinPath", () => {
  it("フォルダとファイル名を区切り文字でつなぐ", () => {
    expect(joinPath("/home/user", "out.mp4")).toBe("/home/user/out.mp4");
  });

  it("フォルダの末尾に区切り文字があれば重ねない", () => {
    expect(joinPath("/", "out.mp4")).toBe("/out.mp4");
  });

  it("Windows のフォルダは \\ でつなぐ", () => {
    expect(joinPath(String.raw`C:\Users\me`, "out.mp4")).toBe(String.raw`C:\Users\me\out.mp4`);
  });
});

describe("fileNameOf", () => {
  it("パスの最後の段（ファイル名）を返す", () => {
    expect(fileNameOf("/home/user/videos/out.mp4")).toBe("out.mp4");
  });

  it("Windows のパスでもファイル名を返す", () => {
    expect(fileNameOf(String.raw`C:\Users\me\out.mp4`)).toBe("out.mp4");
  });

  it("空のパスや区切り文字で終わるパスでは空文字を返す", () => {
    expect(fileNameOf("")).toBe("");
    expect(fileNameOf("/home/user/")).toBe("");
  });
});
