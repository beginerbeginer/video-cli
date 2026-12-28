import { describeDifference, describeFieldValue, formatTarget } from "./concat-format";

describe("describeFieldValue", () => {
  it.each([
    ["resolution", "1920x1080", "解像度 1920×1080"],
    ["fps", "29.97", "fps 29.97"],
    ["video_codec", "h264", "映像コーデック h264"],
    ["audio_codec", "aac", "音声コーデック aac"],
    ["container", "mov,mp4,m4a,3gp,3g2,mj2", "コンテナ mov,mp4,m4a,3gp,3g2,mj2"],
    ["rotation", "90", "回転 90 度"],
    ["has_video", "あり", "映像 あり"],
    ["has_audio", "なし", "音声 なし"],
  ] as const)("%s の %s は「%s」と出す", (field, value, expected) => {
    expect(describeFieldValue(field, value)).toBe(expected);
  });
});

describe("describeDifference", () => {
  it("どのファイルの、どの項目が、どう違うかを 1 文にする", () => {
    const text = describeDifference({
      index: 1,
      path: "/videos/phone.mov",
      field: "resolution",
      value: "1280x720",
      expected: "1920x1080",
    });

    expect(text).toBe("2 本目 phone.mov: 解像度が 1280×720（1 本目は 1920×1080）");
  });

  it("回転の違いは角度で伝える", () => {
    const text = describeDifference({
      index: 1,
      path: "/videos/phone.mov",
      field: "rotation",
      value: "270",
      expected: "90",
    });

    expect(text).toBe("2 本目 phone.mov: 回転が 270 度（1 本目は 90 度）");
  });
});

describe("formatTarget", () => {
  it("解像度・fps・コーデックを「・」でつなぐ", () => {
    expect(
      formatTarget({
        resolution: "1920x1080",
        fps: "29.97",
        videoCodec: "h264",
        audioCodec: "aac",
      }),
    ).toBe("1920×1080・29.97 fps・映像 h264・音声 aac");
  });

  it("無い項目は飛ばす", () => {
    expect(formatTarget({ audioCodec: "aac" })).toBe("音声 aac");
  });
});
