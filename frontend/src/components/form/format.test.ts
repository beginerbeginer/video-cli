import { formatDateTime, formatFileSize, suggestAlternativeName } from "./format";

describe("formatFileSize", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1536, "1.5 KB"],
    [12_345_678, "12.3 MB"],
    [3_000_000_000, "3.0 GB"],
  ])("%d バイトを %s と書く", (bytes, expected) => {
    expect(formatFileSize(bytes)).toBe(expected);
  });
});

describe("formatDateTime", () => {
  it("年月日と時分を 0 埋めして書く", () => {
    expect(formatDateTime(new Date(2026, 0, 5, 9, 7))).toBe("2026/01/05 09:07");
  });
});

describe("suggestAlternativeName", () => {
  it.each([
    ["output.mp4", "output-2.mp4"],
    ["/movies/trip.mov", "/movies/trip-2.mov"],
    ["clip-2.mp4", "clip-3.mp4"],
    ["README", "README-2"],
    ["archive.tar.gz", "archive.tar-2.gz"],
    ["/a.b/noext", "/a.b/noext-2"],
  ])("%s の別の名前は %s", (path, expected) => {
    expect(suggestAlternativeName(path)).toBe(expected);
  });
});
