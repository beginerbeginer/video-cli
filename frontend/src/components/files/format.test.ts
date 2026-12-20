import { mediaInfos } from "./fixtures";
import { formatBytes, formatDuration, formatFps, formatResolution } from "./format";

// API が値を返せなかったときの null。テストに null を直接書けない（unicorn/no-null）ので、API の見本から取る。
const missing = mediaInfos.unknownValues.duration_seconds;

describe("formatDuration", () => {
  it.each([
    [0, "00:00:00"],
    [83.9, "00:01:23"],
    [3723, "01:02:03"],
  ])("%d 秒は %s になる", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it("長さが分からないときは「不明」になる", () => {
    expect(formatDuration(missing)).toBe("不明");
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1536, "1.5 KB"],
    [10 * 1024 * 1024, "10.0 MB"],
    [1.25 * 1024 * 1024 * 1024, "1.25 GB"],
  ])("%d バイトは %s になる", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("formatFps", () => {
  it("小数のある fps は小数第 2 位までにし、末尾の 0 は消す", () => {
    expect(formatFps(29.97003)).toBe("29.97 fps");
    expect(formatFps(30)).toBe("30 fps");
  });

  it("fps が分からないときは「不明」になる", () => {
    expect(formatFps(missing)).toBe("不明");
  });
});

describe("formatResolution", () => {
  it("幅と高さを × でつなぐ", () => {
    expect(formatResolution(1920, 1080)).toBe("1920×1080");
  });

  it("どちらかが分からないときは「不明」になる", () => {
    expect(formatResolution(missing, 1080)).toBe("不明");
  });
});
