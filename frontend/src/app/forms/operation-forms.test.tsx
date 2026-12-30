import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import type { components } from "@/api/schema";
import { LAST_FOLDER_KEY } from "@/app/files/last-folder";
import { fakeCommandText, server } from "@/test/msw-server";

import { operationSummaryOf } from "./fixtures";
import { formDefinitionOf, operationForms } from "./operation-forms";
import { OperationForm } from "./OperationForm";

const VIDEO = "/home/user/videos/旅行_2026.mp4";

// preview に最後に送った params。
function recordLastPreview() {
  const last: { params?: Record<string, unknown> } = {};
  server.use(
    http.post("/api/operations/:operation/preview", async ({ request }) => {
      type Schemas = components["schemas"];
      const body = (await request.json()) as Schemas["PreviewRequest"];
      last.params = body.params;
      return HttpResponse.json<Schemas["PreviewResponse"]>({
        command: [],
        command_text: fakeCommandText(body.params),
        output_exists: false,
        output_files: [],
        existing_output_files: [],
      });
    }),
  );
  return last;
}

async function renderOperation(
  id: keyof typeof operationForms,
  { inputFile = VIDEO, operation = operationSummaryOf(id) } = {},
) {
  const last = recordLastPreview();
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <OperationForm
        operation={operation}
        definition={operationForms[id]}
        initialInputFile={inputFile}
        onStart={() => Promise.resolve({ ok: true, jobId: "job-1" })}
      />
    </QueryClientProvider>,
  );
  // 入力ファイルの情報（長さ・fps）を使う欄があるので、読み込みを待つ。
  const panel = within(await screen.findByRole("region", { name: "メディア情報" }));
  await panel.findByText("長さ");
  return { lastPreview: last };
}

async function expectPreviewed(
  last: { params?: Record<string, unknown> },
  expected: Record<string, string>,
) {
  await waitFor(() => {
    expect(last.params).toStrictEqual(expect.objectContaining(expected));
  });
}

const originalVolume = () => screen.queryByRole("spinbutton", { name: "動画の音声の音量" });

async function typeAudioFile() {
  await userEvent.type(
    screen.getByRole("textbox", { name: "音声ファイル" }),
    "/home/user/videos/bgm.mp3",
  );
}

describe("各操作のフォーム", () => {
  beforeEach(() => {
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("concat と info のほかの 15 操作にフォームがある", () => {
    // Arrange
    const ids = [
      "trim",
      "resize",
      "volume",
      "speed",
      "fps",
      "compress",
      "thumbnail",
      "gif",
      "crop",
      "rotate",
      "mute",
      "convert",
      "audio_extract",
      "split",
      "audio_mix",
      "concat",
      "info",
    ];

    // Act
    const withForm = ids.filter((id) => formDefinitionOf(id) !== undefined);

    // Assert
    expect(withForm).toStrictEqual(ids.slice(0, -2));
  });

  it("trim: 時間は秒か HH:MM:SS で入れ、切り出す範囲を帯で示して preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("trim");
    const start = screen.getByRole("textbox", { name: "開始時間" });

    // Act
    await userEvent.type(start, "10");
    await userEvent.type(screen.getByRole("textbox", { name: "終了時間" }), "00:01:00");

    // Assert
    expect(start).toHaveAccessibleDescription(/秒数 または HH:MM:SS（例: 90、00:01:30）/);
    expect(screen.getByText("切り出す長さ 50秒")).toBeInTheDocument();
    await expectPreviewed(lastPreview, {
      start_raw: "10",
      end_raw: "00:01:00",
      output_file: "/home/user/videos/旅行_2026-trimmed.mp4",
    });
  });

  it("trim: 動画の長さを超えた終了時間は、その場でエラーにする", async () => {
    // Arrange
    await renderOperation("trim");

    // Act
    await userEvent.type(screen.getByRole("textbox", { name: "終了時間" }), "00:20:00");

    // Assert
    expect(screen.getByRole("textbox", { name: "終了時間" })).toHaveAccessibleDescription(
      /動画の長さ（00:12:34.32）を超えています。/,
    );
  });

  it("resize: 解像度のプリセットで幅と高さをまとめて入れる", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("resize");
    const presets = within(screen.getByRole("group", { name: "解像度のプリセット" }));
    expect(presets.getByRole("button", { name: /720p/ })).toHaveAttribute("aria-pressed", "true");

    // Act
    await userEvent.click(presets.getByRole("button", { name: /480p/ }));

    // Assert
    expect(screen.getByRole("spinbutton", { name: "幅" })).toHaveValue(854);
    expect(screen.getByRole("spinbutton", { name: "高さ" })).toHaveValue(480);
    expect(screen.getByRole("spinbutton", { name: "幅" })).toHaveAccessibleDescription(
      /範囲: 16〜7680 px/,
    );
    await expectPreviewed(lastPreview, { width_raw: "854", height_raw: "480" });
  });

  it("volume: 倍率と範囲を出し、入れた値を preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("volume");
    const volume = screen.getByRole("spinbutton", { name: "音量の倍率" });

    // Act
    await userEvent.clear(volume);
    await userEvent.type(volume, "0.8");

    // Assert
    expect(volume).toHaveAccessibleDescription(/範囲: 0\.0〜10\.0 倍/);
    await expectPreviewed(lastPreview, { volume_raw: "0.8" });
  });

  it("speed: 0.5x / 1.5x / 2x のプリセットで選び、出力の長さの目安を出す", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("speed");
    const presets = within(screen.getByRole("group", { name: "プリセット" }));
    expect(presets.getAllByRole("button").map((button) => button.textContent)).toStrictEqual([
      "0.5x",
      "1.5x",
      "2x",
    ]);

    // Act
    await userEvent.click(presets.getByRole("button", { name: "0.5x" }));

    // Assert
    expect(screen.getByRole("spinbutton", { name: "速度の倍率" })).toHaveValue(0.5);
    expect(
      screen.getByText("出力の長さ: およそ 25分8.64秒（元は 12分34.32秒）"),
    ).toBeInTheDocument();
    await expectPreviewed(lastPreview, { speed_raw: "0.5" });
  });

  it("fps: 元の動画の fps を添え、入れた値を preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("fps");
    const fps = screen.getByRole("spinbutton", { name: "フレームレート" });

    // Act
    await userEvent.clear(fps);
    await userEvent.type(fps, "24");

    // Assert
    expect(screen.getByText("元の動画: 29.97 fps")).toBeInTheDocument();
    expect(fps).toHaveAccessibleDescription(/範囲: 1\.0〜120\.0 fps/);
    await expectPreviewed(lastPreview, { fps_raw: "24" });
  });

  it("compress: CRF の目安を出し、選んだ CRF を preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("compress");

    // Act
    await userEvent.click(screen.getByRole("button", { name: /^28/ }));

    // Assert
    expect(screen.getByText("標準（23）と比べて、サイズはおよそ 0.56 倍")).toBeInTheDocument();
    await expectPreviewed(lastPreview, { crf_raw: "28" });
  });

  it("thumbnail: 書き出す位置を秒か HH:MM:SS で入れ、画像の出力名を提案する", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("thumbnail");
    const position = screen.getByRole("textbox", { name: "書き出す位置" });

    // Act
    await userEvent.clear(position);
    await userEvent.type(position, "00:00:30");

    // Assert
    expect(position).toHaveAccessibleDescription(/秒数 または HH:MM:SS/);
    expect(screen.getByText("= 30 秒")).toBeInTheDocument();
    await expectPreviewed(lastPreview, {
      timestamp_raw: "00:00:30",
      output_file: "/home/user/videos/旅行_2026-thumbnail.jpg",
    });
  });

  it("thumbnail: 動画の長さを超えた位置は、その場でエラーにする", async () => {
    // Arrange
    await renderOperation("thumbnail");
    const position = screen.getByRole("textbox", { name: "書き出す位置" });

    // Act
    await userEvent.clear(position);
    await userEvent.type(position, "1000");

    // Assert
    expect(position).toHaveAccessibleDescription(/動画の長さ（00:12:34.32）を超えています。/);
  });

  it("gif: fps と幅を範囲つきで入れ、GIF の出力名を提案する", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("gif");
    const fps = screen.getByRole("spinbutton", { name: "フレームレート" });
    const width = screen.getByRole("spinbutton", { name: "幅" });

    // Act
    await userEvent.clear(fps);
    await userEvent.type(fps, "15");
    await userEvent.clear(width);
    await userEvent.type(width, "320");

    // Assert
    expect(fps).toHaveAccessibleDescription(/範囲: 1〜60 fps/);
    expect(width).toHaveAccessibleDescription(/範囲: 16〜1920 px/);
    await expectPreviewed(lastPreview, {
      fps_raw: "15",
      width_raw: "320",
      output_file: "/home/user/videos/旅行_2026.gif",
    });
  });

  it("crop: 幅・高さ・位置を入れ、元の解像度を横に出す", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("crop");
    const width = screen.getByRole("spinbutton", { name: "幅" });
    const x = screen.getByRole("spinbutton", { name: "左からの位置（X）" });

    // Act
    await userEvent.clear(width);
    await userEvent.type(width, "640");
    await userEvent.clear(x);
    await userEvent.type(x, "100");

    // Assert
    expect(screen.getByText("元の解像度: 1920×1080")).toBeInTheDocument();
    expect(width).toHaveAccessibleDescription(/範囲: 2〜7680 px/);
    await expectPreviewed(lastPreview, {
      width: "640",
      height: "720",
      x: "100",
      y: "0",
      output_file: "/home/user/videos/旅行_2026-cropped.mp4",
    });
  });

  it("rotate: API の選択肢の向きをアイコンボタンで選び、preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("rotate");
    const directions = within(screen.getByRole("group", { name: "回転・反転の向き" }));
    expect(directions.getByRole("radio", { name: "右 90°" })).toBeChecked();

    // Act
    await userEvent.click(directions.getByRole("radio", { name: "左右反転" }));

    // Assert
    expect(directions.getAllByRole("radio")).toHaveLength(5);
    await expectPreviewed(lastPreview, { direction: "hflip" });
  });

  it("rotate: API の選択肢に無い向きは出さない", async () => {
    // Arrange
    const summary = operationSummaryOf("rotate");
    const operation = {
      ...summary,
      choices: { direction: summary.choices["direction"]?.slice(0, 3) ?? [] },
    };

    // Act
    await renderOperation("rotate", { operation });

    // Assert
    const directions = within(screen.getByRole("group", { name: "回転・反転の向き" }));
    expect(
      directions.getAllByRole("radio").map((radio) => radio.getAttribute("value")),
    ).toStrictEqual(["right90", "left90", "rot180"]);
  });

  it("mute: 設定する項目は無く、入力と出力だけを preview に送る", async () => {
    // Arrange / Act
    const { lastPreview } = await renderOperation("mute");

    // Assert
    expect(screen.getByText("設定する項目はありません。")).toBeInTheDocument();
    await waitFor(() => {
      expect(lastPreview.params).toStrictEqual({
        input_file: VIDEO,
        output_file: "/home/user/videos/旅行_2026-muted.mp4",
      });
    });
  });

  it("mute: 音声の無い動画では、取り除く音声が無いことを知らせる", async () => {
    // Arrange / Act
    await renderOperation("mute", { inputFile: "/home/user/videos/画面収録.mp4" });

    // Assert
    expect(
      await screen.findByText("この動画には音声がありません。出力は入力と同じ内容になります。"),
    ).toBeInTheDocument();
  });

  it("convert: 入力と同じ形式は選べず、入力と違う形式で出力名を提案する", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("convert");
    const formats = within(screen.getByRole("group", { name: "出力の形式" }));
    expect(screen.getByRole("textbox", { name: "出力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026.mov",
    );
    expect(formats.queryByRole("button", { name: ".mp4" })).not.toBeInTheDocument();

    // Act
    await userEvent.click(formats.getByRole("button", { name: ".mkv" }));

    // Assert
    expect(formats.getByRole("button", { name: ".mkv" })).toHaveAttribute("aria-pressed", "true");
    await expectPreviewed(lastPreview, { output_file: "/home/user/videos/旅行_2026.mkv" });
  });

  it("audio_extract: 出力の拡張子の選択肢を示し、選んだ拡張子の出力名にする", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("audio_extract");
    const formats = within(screen.getByRole("group", { name: "出力の形式" }));
    expect(formats.getAllByRole("button").map((button) => button.textContent)).toStrictEqual([
      ".mp3",
      ".aac",
      ".m4a",
      ".wav",
    ]);
    expect(formats.getByRole("button", { name: ".mp3" })).toHaveAttribute("aria-pressed", "true");

    // Act
    await userEvent.click(formats.getByRole("button", { name: ".m4a" }));

    // Assert
    await expectPreviewed(lastPreview, {
      output_file: "/home/user/videos/旅行_2026-audio.m4a",
    });
  });

  it("split: 本数で分けるときは本数だけを入れ、範囲を示して preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("split");
    const modes = within(screen.getByRole("group", { name: "分け方" }));
    expect(modes.getByRole("radio", { name: "本数で分ける" })).toBeChecked();
    expect(screen.queryByRole("textbox", { name: "1 本の長さ" })).not.toBeInTheDocument();
    const count = screen.getByRole("spinbutton", { name: "本数" });

    // Act
    await userEvent.clear(count);
    await userEvent.type(count, "3");

    // Assert
    expect(count).toHaveAccessibleDescription(/範囲: 2〜999 本/);
    await expectPreviewed(lastPreview, {
      mode: "count",
      count_raw: "3",
      output_file: "/home/user/videos/旅行_2026-split.mp4",
    });
  });

  it("split: 長さで分けるときは 1 本の長さを秒か HH:MM:SS で入れ、preview に送る", async () => {
    // Arrange
    const { lastPreview } = await renderOperation("split");

    // Act
    await userEvent.click(screen.getByRole("radio", { name: "長さで分ける" }));
    const length = screen.getByRole("textbox", { name: "1 本の長さ" });
    await userEvent.clear(length);
    await userEvent.type(length, "00:05:00");

    // Assert
    expect(screen.queryByRole("spinbutton", { name: "本数" })).not.toBeInTheDocument();
    expect(length).toHaveAccessibleDescription(/秒数 または HH:MM:SS/);
    await expectPreviewed(lastPreview, { mode: "length", length_raw: "00:05:00" });
  });

  describe("audio_mix", () => {
    it("重ねるときは、両方の音量を範囲つきで入れ、preview に送る", async () => {
      // Arrange
      const { lastPreview } = await renderOperation("audio_mix");
      const added = screen.getByRole("spinbutton", { name: "足す音声の音量" });

      // Act
      await typeAudioFile();
      await userEvent.clear(added);
      await userEvent.type(added, "0.3");

      // Assert
      expect(screen.getByRole("radio", { name: "元の音声に重ねる" })).toBeChecked();
      expect(originalVolume()).toHaveValue(1);
      expect(added).toHaveAccessibleDescription(/範囲: 0\.0〜10\.0 倍/);
      await expectPreviewed(lastPreview, {
        audio_file: "/home/user/videos/bgm.mp3",
        mode: "mix",
        original_volume_raw: "1.0",
        added_volume_raw: "0.3",
      });
    });

    it("置き換えるときは、使わない動画の音声の音量を出さない", async () => {
      // Arrange
      const { lastPreview } = await renderOperation("audio_mix");

      // Act
      await typeAudioFile();
      await userEvent.click(screen.getByRole("radio", { name: "元の音声と置き換える" }));

      // Assert
      expect(originalVolume()).not.toBeInTheDocument();
      await expectPreviewed(lastPreview, { mode: "replace" });
    });

    it("音声の無い動画では、足す音声だけになることを知らせる", async () => {
      // Arrange / Act
      await renderOperation("audio_mix", { inputFile: "/home/user/videos/画面収録.mp4" });

      // Assert
      expect(
        await screen.findByText("この動画には音声がありません。足す音声だけを付けます。"),
      ).toBeInTheDocument();
      expect(originalVolume()).not.toBeInTheDocument();
    });
  });
});
