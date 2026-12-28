import {
  buildFileTags,
  moveById,
  moveByStep,
  removeById,
  totalDurationSeconds,
} from "./concat-files";

import type { ConcatFileItem } from "./concat-types";

const file = (id: string, overrides: Partial<ConcatFileItem> = {}): ConcatFileItem => ({
  id,
  path: `/videos/${id}.mp4`,
  durationSeconds: 60,
  video: { codec: "h264", resolution: "1920x1080", fps: "29.97" },
  audio: { codec: "aac" },
  ...overrides,
});

const ids = (files: readonly ConcatFileItem[]) => files.map((f) => f.id);

const ABC = [file("a"), file("b"), file("c")];

describe("moveByStep", () => {
  it("1 つ下へ動かすと、次のファイルと入れ替わる", () => {
    expect(ids(moveByStep(ABC, "a", 1))).toStrictEqual(["b", "a", "c"]);
  });

  it("1 つ上へ動かすと、前のファイルと入れ替わる", () => {
    expect(ids(moveByStep(ABC, "c", -1))).toStrictEqual(["a", "c", "b"]);
  });

  it("先頭をさらに上へは動かせず、元の配列をそのまま返す", () => {
    const files = [file("a"), file("b")];
    expect(moveByStep(files, "a", -1)).toBe(files);
  });

  it("末尾をさらに下へは動かせず、元の配列をそのまま返す", () => {
    const files = [file("a"), file("b")];
    expect(moveByStep(files, "b", 1)).toBe(files);
  });
});

describe("moveById", () => {
  it("ドラッグしたファイルを、落とした先の位置へ動かす", () => {
    expect(ids(moveById(ABC, "a", "c"))).toStrictEqual(["b", "c", "a"]);
  });

  it("下から上へも動かせる", () => {
    expect(ids(moveById(ABC, "c", "a"))).toStrictEqual(["c", "a", "b"]);
  });

  it("一覧の外に落としたときは、元の配列をそのまま返す", () => {
    const files = [file("a"), file("b")];
    expect(moveById(files, "a", undefined)).toBe(files);
  });

  it("同じ位置に落としたときは、元の配列をそのまま返す", () => {
    const files = [file("a"), file("b")];
    expect(moveById(files, "a", "a")).toBe(files);
  });
});

describe("removeById", () => {
  it("指定したファイルだけを一覧から外す", () => {
    expect(ids(removeById(ABC, "b"))).toStrictEqual(["a", "c"]);
  });
});

describe("totalDurationSeconds", () => {
  it("長さを合計する", () => {
    expect(totalDurationSeconds([file("a"), file("b", { durationSeconds: 30 })])).toStrictEqual({
      seconds: 90,
      hasUnknown: false,
    });
  });

  it("長さが分からないファイルは合計に入れず、そのことを知らせる", () => {
    expect(totalDurationSeconds([file("a"), { id: "b", path: "/videos/b.mp4" }])).toStrictEqual({
      seconds: 60,
      hasUnknown: true,
    });
  });
});

describe("buildFileTags", () => {
  it("長さ・解像度・コーデック・fps・音声のタグを出す", () => {
    expect(buildFileTags(file("a")).map((tag) => tag.label)).toStrictEqual([
      "1:00",
      "1920×1080",
      "h264",
      "29.97 fps",
      "音声 aac",
    ]);
  });

  it("合わない項目のタグにだけ印を付ける", () => {
    const tags = buildFileTags(file("a", { mismatches: ["resolution", "audio_codec"] }));

    expect(tags.filter((tag) => tag.mismatch).map((tag) => tag.label)).toStrictEqual([
      "1920×1080",
      "音声 aac",
    ]);
  });

  it("映像も音声も無いファイルは、そのことをタグで出す", () => {
    const tags = buildFileTags({ id: "a", path: "/a.mp4", mismatches: ["has_video", "has_audio"] });

    expect(tags).toStrictEqual([
      { key: "duration", label: "長さ不明", mismatch: false },
      { key: "video", label: "映像なし", mismatch: true },
      { key: "audio", label: "音声なし", mismatch: true },
    ]);
  });

  it("コンテナが合わないときだけ、コンテナのタグを足す", () => {
    const tags = buildFileTags(
      file("a", { container: "matroska,webm", mismatches: ["container"] }),
    );

    expect(tags.at(-1)).toStrictEqual({ key: "container", label: "matroska,webm", mismatch: true });
  });

  it.each([
    ["270", "回転 270 度"],
    [undefined, "回転 0 度"],
  ])("回転（%s）が合わないときだけ、回転のタグを足す", (rotation, label) => {
    const video = {
      codec: "h264",
      resolution: "1920x1080",
      fps: "29.97",
      ...(rotation !== undefined && { rotation }),
    };

    const matched = buildFileTags(file("a", { video }));
    const mismatched = buildFileTags(file("a", { video, mismatches: ["rotation"] }));

    expect(matched.map((tag) => tag.key)).not.toContain("rotation");
    expect(mismatched).toContainEqual({ key: "rotation", label, mismatch: true });
  });
});
