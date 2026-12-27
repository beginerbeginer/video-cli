import { concatChecks, concatMedia } from "@/app/forms/fixtures/concat";
import type { MediaInfo } from "@/lib/api-types";

import { concatFieldLabel, toCompatibilityProps, toConcatFileItem } from "./concat-items";

const PART1 = concatMedia.part1.path;
const PHONE = concatMedia.phone.path;

const rotatedPart1 = (rotation: number): MediaInfo => ({
  ...concatMedia.part1,
  video: { codec_name: "h264", width: 1920, height: 1080, fps: 29.97, rotation },
});

describe("toConcatFileItem", () => {
  it("メディア情報から、長さ・映像・音声を一覧の行の形にする", () => {
    // Arrange
    const entry = { id: "a", path: PART1 };

    // Act
    const item = toConcatFileItem(entry, 0, concatMedia.part1, undefined);

    // Assert
    expect(item).toStrictEqual({
      id: "a",
      path: PART1,
      durationSeconds: 125,
      container: "mov,mp4,m4a,3gp,3g2,mj2",
      video: { codec: "h264", resolution: "1920x1080", fps: "29.97" },
      audio: { codec: "aac" },
      mismatches: [],
    });
  });

  it.each([
    [90, "1080x1920"],
    [180, "1920x1080"],
    [270, "1080x1920"],
  ])("回転 %i 度の動画は、見えている向きの解像度 %s と回転を持つ", (rotation, resolution) => {
    // Arrange / Act
    const item = toConcatFileItem({ id: "a", path: PART1 }, 0, rotatedPart1(rotation), undefined);

    // Assert
    expect(item.video).toStrictEqual({
      codec: "h264",
      resolution,
      fps: "29.97",
      rotation: String(rotation),
    });
  });

  it("長さと音声が無いファイルは、その項目を持たない", () => {
    // Arrange
    const entry = { id: "a", path: concatMedia.silent.path };

    // Act
    const item = toConcatFileItem(entry, 0, concatMedia.silent, undefined);

    // Assert
    expect(item).not.toHaveProperty("durationSeconds");
    expect(item).not.toHaveProperty("audio");
  });

  it("メディア情報がまだ無いときは、パスだけの行にする", () => {
    // Arrange / Act
    const item = toConcatFileItem({ id: "a", path: PART1 }, 0, undefined, undefined);

    // Assert
    expect(item).toStrictEqual({ id: "a", path: PART1, mismatches: [] });
  });

  it("互換性の結果の違いのうち、その行（結合する順）の項目だけを合わない項目にする", () => {
    // Arrange
    const entry = { id: "b", path: PHONE };

    // Act
    const first = toConcatFileItem(entry, 0, concatMedia.phone, concatChecks.reencode);
    const second = toConcatFileItem(entry, 1, concatMedia.phone, concatChecks.reencode);

    // Assert
    expect(first.mismatches).toStrictEqual([]);
    expect(second.mismatches).toStrictEqual(["video_codec", "resolution", "fps"]);
  });
});

describe("toCompatibilityProps", () => {
  it("コピーで結合できるときは、1 本目の値をそろっている項目として並べる", () => {
    // Arrange
    const paths = [PART1, concatMedia.part2.path];

    // Act
    const props = toCompatibilityProps(concatChecks.copy, paths, concatMedia.part1);

    // Assert
    expect(props).toStrictEqual({
      strategy: "copy",
      files: paths,
      alignedValues: [
        { field: "container", value: "mov,mp4,m4a,3gp,3g2,mj2" },
        { field: "video_codec", value: "h264" },
        { field: "resolution", value: "1920x1080" },
        { field: "fps", value: "29.97" },
        { field: "audio_codec", value: "aac" },
      ],
      differences: [],
      removableToCopy: [],
    });
  });

  it("縦の動画どうしをコピーで結合できるときは、見えている向きの解像度を並べる", () => {
    // Arrange / Act
    const props = toCompatibilityProps(concatChecks.copy, [PART1, PART1], rotatedPart1(90));

    // Assert
    expect(props.alignedValues).toContainEqual({ field: "resolution", value: "1080x1920" });
  });

  it("再エンコードのときは、違い・そろえる先・外せばコピーになるファイルを camelCase にして渡す", () => {
    // Arrange
    const paths = [PART1, concatMedia.part2.path, PHONE];

    // Act
    const props = toCompatibilityProps(concatChecks.removable, paths, concatMedia.part1);

    // Assert
    expect(props).toStrictEqual({
      strategy: "reencode",
      files: paths,
      alignedValues: [],
      differences: [
        { index: 2, path: PHONE, field: "video_codec", value: "hevc", expected: "h264" },
      ],
      target: { videoCodec: "h264", resolution: "1920x1080", fps: "29.97" },
      removableToCopy: [2],
    });
  });
});

describe("concatFieldLabel", () => {
  it.each([
    ["input_files.0", "1 本目のファイル"],
    ["input_files.2", "3 本目のファイル"],
    ["input_files", "結合するファイル"],
    ["output_file", "出力ファイル"],
    ["unknown", "unknown"],
  ])("%s は「%s」と表示する", (field, label) => {
    // Arrange / Act / Assert
    expect(concatFieldLabel(field)).toBe(label);
  });
});
