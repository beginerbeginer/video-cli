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
      });
    }),
  );
  return last;
}

async function renderOperation(id: keyof typeof operationForms) {
  const last = recordLastPreview();
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <OperationForm
        operation={operationSummaryOf(id)}
        definition={operationForms[id]}
        initialInputFile={VIDEO}
        onStart={() => Promise.resolve({ ok: true, jobId: "job-1" })}
      />
    </QueryClientProvider>,
  );
  // 入力ファイルの情報（長さ・fps）を使う欄があるので、読み込みを待つ。
  const panel = within(await screen.findByRole("region", { name: "メディア情報" }));
  await panel.findByText("1920×1080");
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

describe("各操作のフォーム", () => {
  beforeEach(() => {
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("数値系の 6 操作のフォームがあり、ほかの操作には無い", () => {
    // Arrange / Act
    const ids = ["trim", "resize", "volume", "speed", "fps", "compress", "rotate", "concat"];

    // Assert
    expect(ids.filter((id) => formDefinitionOf(id) !== undefined)).toStrictEqual([
      "trim",
      "resize",
      "volume",
      "speed",
      "fps",
      "compress",
    ]);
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
});
