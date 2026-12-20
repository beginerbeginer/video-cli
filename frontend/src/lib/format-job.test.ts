import { estimateRemainingSeconds, fileName, formatBytes, formatDuration } from "./format-job";

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [65, "1:05"],
    [599.9, "9:59"],
    [3600, "1:00:00"],
    [3725, "1:02:05"],
  ])("%d 秒は %s になる", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1536, "1.5 KB"],
    [5 * 1024 * 1024, "5.0 MB"],
    [1.25 * 1024 * 1024 * 1024, "1.25 GB"],
  ])("%d バイトは %s になる", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("fileName", () => {
  it("スラッシュ区切りのパスからファイル名だけを取り出す", () => {
    expect(fileName("/home/user/videos/out.mp4")).toBe("out.mp4");
  });

  it("Windows のバックスラッシュ区切りでもファイル名だけを取り出す", () => {
    expect(fileName(String.raw`C:\Users\me\out.mp4`)).toBe("out.mp4");
  });

  it("区切りが無ければそのまま返す", () => {
    expect(fileName("out.mp4")).toBe("out.mp4");
  });
});

describe("estimateRemainingSeconds", () => {
  it("経過時間と % から残り時間を見積もる", () => {
    expect(estimateRemainingSeconds(25, 30)).toBe(90);
  });

  it("% が 0 のときは見積もれないので undefined を返す", () => {
    expect(estimateRemainingSeconds(0, 30)).toBeUndefined();
  });

  it("% が無いときは undefined を返す", () => {
    expect(estimateRemainingSeconds(undefined, 30)).toBeUndefined();
  });

  it("100 % なら残りは 0", () => {
    expect(estimateRemainingSeconds(100, 30)).toBe(0);
  });
});
