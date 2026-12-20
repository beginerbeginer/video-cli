import { formatDurationJa, formatHms, parseTimeInput } from "./time";

describe("parseTimeInput", () => {
  it.each([
    ["90", 90],
    ["0", 0],
    ["90.5", 90.5],
    ["00:01:30", 90],
    ["01:02:03", 3723],
    ["00:00:01.25", 1.25],
    [" 90 ", 90],
  ])("%s を %d 秒と読む", (raw, expected) => {
    expect(parseTimeInput(raw)).toBe(expected);
  });

  it.each(["", "abc", "1:30", "00:60:00", "00:00:60", "-5", "1e3", "00:01:30:00", "90."])(
    "%s は形式が違うので undefined を返す",
    (raw) => {
      expect(parseTimeInput(raw)).toBeUndefined();
    },
  );
});

describe("formatHms", () => {
  it.each([
    [90, "00:01:30"],
    [0, "00:00:00"],
    [3723, "01:02:03"],
    [90.5, "00:01:30.5"],
    [1.25, "00:00:01.25"],
    [360_000, "100:00:00"],
  ])("%d 秒を %s と書く", (seconds, expected) => {
    expect(formatHms(seconds)).toBe(expected);
  });
});

describe("formatDurationJa", () => {
  it.each([
    [135, "2分15秒"],
    [45, "45秒"],
    [3723, "1時間2分3秒"],
    [3600, "1時間"],
    [120, "2分"],
    [0, "0秒"],
    [1.5, "1.5秒"],
  ])("%d 秒を %s と書く", (seconds, expected) => {
    expect(formatDurationJa(seconds)).toBe(expected);
  });
});
