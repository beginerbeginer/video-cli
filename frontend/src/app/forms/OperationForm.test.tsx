import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import type { components } from "@/api/schema";
import { LAST_FOLDER_KEY } from "@/app/files/last-folder";
import { fakeCommandText, server } from "@/test/msw-server";

import { operationSummaryOf } from "./fixtures";
import { operationForms } from "./operation-forms";
import { OperationForm } from "./OperationForm";
import { PREVIEW_DELAY_MS } from "./use-command-preview";

import type { OperationFormProps } from "./OperationForm";

type Schemas = components["schemas"];

const VIDEO = "/home/user/videos/旅行_2026.mp4";
const SUGGESTED_OUTPUT = "/home/user/videos/旅行_2026-volume.mp4";

function renderForm(props: Partial<OperationFormProps> = {}) {
  const onStart = vi.fn<OperationFormProps["onStart"]>(() =>
    Promise.resolve({ ok: true, jobId: "job-1" }),
  );
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <OperationForm
        operation={operationSummaryOf("volume", "音量を調整する")}
        definition={operationForms.volume}
        onStart={onStart}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onStart };
}

async function chooseInputFile(name = /旅行_2026\.mp4/) {
  const section = within(screen.getByRole("group", { name: /入力ファイル/ }));
  await userEvent.click(section.getByRole("button", { name: "参照…" }));
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.dblClick(await dialog.findByRole("option", { name }));
}

const runButton = () => screen.getByRole("button", { name: "実行する" });
const commandBox = () => screen.findByRole("textbox", { name: "ffmpeg コマンド" });
const outputBox = () => screen.getByRole("textbox", { name: "出力ファイル" });

// preview に送った params を、送った順に残す。
function recordPreviews(response: (parameters: Record<string, unknown>) => Response | undefined) {
  const sent: Record<string, unknown>[] = [];
  server.use(
    http.post("/api/operations/:operation/preview", async ({ request }) => {
      const { params } = (await request.json()) as Schemas["PreviewRequest"];
      sent.push(params);
      return response(params);
    }),
  );
  return sent;
}

function previewResponse(parameters: Record<string, unknown>, doesOutputExist = false) {
  return HttpResponse.json<Schemas["PreviewResponse"]>({
    command: [],
    command_text: fakeCommandText(parameters),
    output_exists: doesOutputExist,
    output_files: [String(parameters["output_file"])],
    existing_output_files: doesOutputExist ? [String(parameters["output_file"])] : [],
  });
}

const partOf = (n: number) => `/home/user/videos/旅行_2026-split_00${String(n)}.mp4`;

async function changeCount(count: string) {
  const field = screen.getByRole("spinbutton", { name: "本数" });
  await userEvent.clear(field);
  await userEvent.type(field, count);
}

// 本数と同じ数のファイルができ、existing の番号のファイルがすでにある、という API の応答。
function respondSplit(existing: (count: number) => number[]) {
  server.use(
    http.post("/api/operations/:operation/preview", async ({ request }) => {
      const { params } = (await request.json()) as Schemas["PreviewRequest"];
      const count = Number(params["count_raw"]);
      const existingFiles = existing(count).map((n) => partOf(n));
      return HttpResponse.json<Schemas["PreviewResponse"]>({
        command: [],
        command_text: fakeCommandText(params),
        output_exists: existingFiles.length > 0,
        output_files: Array.from({ length: count }, (_, index) => partOf(index + 1)),
        existing_output_files: existingFiles,
      });
    }),
  );
}

const audioBox = () => screen.getByRole("textbox", { name: "音声ファイル" });

async function chooseAudioFile() {
  const [, browseAudio] = within(screen.getByRole("group", { name: /入力ファイル/ })).getAllByRole(
    "button",
    { name: "参照…" },
  );
  if (browseAudio === undefined) {
    throw new Error("音声ファイルの「参照…」がありません");
  }
  await userEvent.click(browseAudio);
  const dialog = within(await screen.findByRole("dialog", { name: "音声ファイルを選ぶ" }));
  await userEvent.dblClick(await dialog.findByRole("option", { name: /bgm\.mp3/ }));
}

describe("OperationForm", () => {
  beforeEach(() => {
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("入力ファイルを選ぶまでは、設定と出力が無効で、実行できない理由が出る", () => {
    // Arrange / Act
    renderForm();

    // Assert
    expect(screen.getByRole("spinbutton", { name: "音量の倍率" })).toBeDisabled();
    expect(outputBox()).toBeDisabled();
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveAccessibleDescription("入力ファイルを選ぶと実行できます");
  });

  it("設定の欄は /api/operations の既定値で始まる", () => {
    // Arrange / Act
    renderForm();

    // Assert
    expect(screen.getByRole("spinbutton", { name: "音量の倍率" })).toHaveValue(1.5);
  });

  it("入力ファイルを選ぶと、同じフォルダに出力ファイルの名前を提案する", async () => {
    // Arrange
    renderForm();

    // Act
    await chooseInputFile();

    // Assert
    expect(outputBox()).toHaveValue(SUGGESTED_OUTPUT);
  });

  it("出力ファイルを手で直したあとは、入力ファイルを変えても出力ファイルを書き換えない", async () => {
    // Arrange
    renderForm();
    await chooseInputFile();
    await userEvent.clear(outputBox());
    await userEvent.type(outputBox(), "/home/user/videos/my.mp4");

    // Act
    await chooseInputFile(/会議の録画\.mov/);

    // Assert
    expect(outputBox()).toHaveValue("/home/user/videos/my.mp4");
  });

  it("提案のままなら、入力ファイルを変えると出力ファイルの提案も変わる", async () => {
    // Arrange
    renderForm();
    await chooseInputFile();

    // Act
    await chooseInputFile(/会議の録画\.mov/);

    // Assert
    expect(outputBox()).toHaveValue("/home/user/videos/会議の録画-volume.mp4");
  });

  it("入力を少し待ってから preview を呼び、生成されるコマンドを出す", async () => {
    // Arrange
    const sent = recordPreviews((parameters) => previewResponse(parameters));
    renderForm();
    await chooseInputFile();
    const volume = screen.getByRole("spinbutton", { name: "音量の倍率" });

    // Act
    await userEvent.clear(volume);
    await userEvent.type(volume, "2.5");

    // Assert
    await waitFor(async () => {
      expect(await commandBox()).toHaveValue(
        `ffmpeg -i ${VIDEO} volume_raw=2.5 ${SUGGESTED_OUTPUT}`,
      );
    });
    // 打っている途中の "2" や "2." では呼ばない。
    expect(sent.map((parameters) => parameters["volume_raw"])).not.toContain("2.");
    expect(sent.at(-1)).toStrictEqual({
      input_file: VIDEO,
      volume_raw: "2.5",
      output_file: SUGGESTED_OUTPUT,
    });
  });

  it("preview の 422 を項目の横とエラーの一覧に出し、実行できなくする", async () => {
    // Arrange
    recordPreviews(() =>
      HttpResponse.json(
        {
          errors: [
            { field: "volume_raw", message: "音量倍率 は 0.0〜10.0 の範囲で入力してください。" },
          ],
        },
        { status: 422 },
      ),
    );
    renderForm();

    // Act
    await chooseInputFile();

    // Assert
    const volume = screen.getByRole("spinbutton", { name: "音量の倍率" });
    await waitFor(() => {
      expect(volume).toHaveAccessibleDescription(
        expect.stringContaining("音量倍率 は 0.0〜10.0 の範囲で入力してください。"),
      );
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "音量の倍率: 音量倍率 は 0.0〜10.0 の範囲で入力してください。",
    );
    expect(runButton()).toBeDisabled();
    expect(screen.getByRole("region", { name: "実行するコマンド" })).toHaveTextContent(
      "入力のエラーを直すと、コマンドを表示します。",
    );
  });

  it("エラーの一覧で入力ファイルのエラーを押すと、入力ファイルの欄に移る", async () => {
    // Arrange
    recordPreviews(() =>
      HttpResponse.json(
        { errors: [{ field: "input_file", message: "対応していない拡張子です。" }] },
        { status: 422 },
      ),
    );
    renderForm();
    await chooseInputFile();
    const summary = within(await screen.findByRole("alert"));

    // Act
    await userEvent.click(summary.getByRole("link", { name: /入力ファイル/ }));

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveFocus();
  });

  it("入力ファイルの 422 は、入力ファイルの欄の下に出す", async () => {
    // Arrange
    recordPreviews(() =>
      HttpResponse.json(
        { errors: [{ field: "input_file", message: "対応していない拡張子です。" }] },
        { status: 422 },
      ),
    );
    renderForm();

    // Act
    await chooseInputFile();

    // Assert
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveAccessibleDescription(
        "対応していない拡張子です。",
      );
    });
  });

  it("出力ファイルがすでにあると警告し、上書きを選ぶまで実行できない", async () => {
    // Arrange
    recordPreviews((parameters) => previewResponse(parameters, true));
    renderForm();
    await chooseInputFile();

    // Act
    const warning = await screen.findByRole("region", { name: "出力ファイルがすでにあります" });

    // Assert
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveAccessibleDescription("上書きするか、別の名前にしてください");
    await userEvent.click(within(warning).getByRole("button", { name: "上書きする" }));
    expect(runButton()).toBeEnabled();
  });

  it("上書きの警告には、フォルダの一覧から引いたサイズと更新日時を出す", async () => {
    // Arrange
    recordPreviews((parameters) => previewResponse(parameters, true));
    renderForm();
    await chooseInputFile();

    // Act
    await userEvent.clear(outputBox());
    await userEvent.type(outputBox(), "/home/user/videos/out.mp4");

    // Assert
    const warning = await screen.findByRole("region", { name: "出力ファイルがすでにあります" });
    expect(await within(warning).findByText("73.4 MB")).toBeInTheDocument();
  });

  it("「別の名前にする」で、出力ファイルを -2 を付けた名前に変える", async () => {
    // Arrange
    recordPreviews((parameters) =>
      previewResponse(parameters, parameters["output_file"] === SUGGESTED_OUTPUT),
    );
    renderForm();
    await chooseInputFile();
    const warning = await screen.findByRole("region", { name: "出力ファイルがすでにあります" });

    // Act
    await userEvent.click(within(warning).getByRole("button", { name: /別の名前にする/ }));

    // Assert
    expect(outputBox()).toHaveValue("/home/user/videos/旅行_2026-volume-2.mp4");
    await waitFor(() => {
      expect(
        screen.queryByRole("region", { name: "出力ファイルがすでにあります" }),
      ).not.toBeInTheDocument();
    });
  });

  it("「実行する」で、操作・params・上書きの有無を渡す", async () => {
    // Arrange
    recordPreviews((parameters) => previewResponse(parameters, true));
    const { onStart } = renderForm();
    await chooseInputFile();
    const warning = await screen.findByRole("region", { name: "出力ファイルがすでにあります" });
    await userEvent.click(within(warning).getByRole("button", { name: "上書きする" }));

    // Act
    await userEvent.click(runButton());

    // Assert
    expect(onStart).toHaveBeenCalledWith({
      operation: "volume",
      params: { input_file: VIDEO, volume_raw: "1.5", output_file: SUGGESTED_OUTPUT },
      overwrite: true,
    });
  });

  it("実行で返った項目のエラーは項目の横に、項目の無いエラーはフォームの下に出す", async () => {
    // Arrange
    const onStart = vi.fn<OperationFormProps["onStart"]>(() =>
      Promise.resolve({
        ok: false,
        errors: [
          { field: "output_file", message: "出力先のフォルダが存在しません。" },
          { message: "API につながらず、ジョブを始められませんでした。" },
        ],
      }),
    );
    renderForm({ onStart });
    await chooseInputFile();
    await commandBox();

    // Act
    await userEvent.click(runButton());

    // Assert
    expect(outputBox()).toHaveAccessibleDescription("出力先のフォルダが存在しません。");
    expect(
      screen.getByText("API につながらず、ジョブを始められませんでした。"),
    ).toBeInTheDocument();
  });

  it("実行できない理由（ffmpeg が無いなど）を渡すと、実行ボタンを押せずに理由を出す", async () => {
    // Arrange
    renderForm({ runDisabledReason: "ffmpeg が見つからないため実行できません" });

    // Act
    await chooseInputFile();
    await commandBox();

    // Assert
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveAccessibleDescription("ffmpeg が見つからないため実行できません");
  });

  it("はじめの入力ファイルを渡すと、その入力と提案した出力ファイルで始まる", () => {
    // Arrange / Act
    renderForm({ initialInputFile: VIDEO });

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(VIDEO);
    expect(outputBox()).toHaveValue(SUGGESTED_OUTPUT);
  });

  describe("入力ファイルが 2 つある操作", () => {
    const BGM = "/home/user/videos/bgm.mp3";
    const mixForm = {
      operation: operationSummaryOf("audio_mix", "音声を追加・ミックスする"),
      definition: operationForms.audio_mix,
      initialInputFile: VIDEO,
    };

    it("2 つ目を選ぶまでは、空のままエラーを出さず、選ぶよう案内する", async () => {
      // Arrange
      const sent = recordPreviews((parameters) => previewResponse(parameters));

      // Act
      renderForm(mixForm);
      // 打ち終わりを待って問い合わせるまでの時間より、長く待つ。
      await new Promise((resolve) => {
        setTimeout(resolve, PREVIEW_DELAY_MS * 1.5);
      });

      // Assert
      expect(audioBox()).toHaveValue("");
      expect(audioBox()).not.toBeInvalid();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      // 前のテストの preview が遅れて届くことがあるので、この操作のものだけを見る。
      expect(sent.filter((parameters) => "audio_file" in parameters)).toStrictEqual([]);
      expect(runButton()).toHaveAccessibleDescription("音声ファイルを選ぶと実行できます");
      expect(screen.getByRole("region", { name: "実行するコマンド" })).toHaveTextContent(
        "音声ファイルを選ぶと、コマンドを表示します。",
      );
    });

    it("どちらも選んでいないときは、先に入力ファイルを選ぶよう案内する", () => {
      // Arrange / Act
      renderForm({ ...mixForm, initialInputFile: undefined });

      // Assert
      expect(runButton()).toHaveAccessibleDescription("入力ファイルを選ぶと実行できます");
    });

    it("2 つ目を選ぶと、その長さを出し、両方のパスで実行できる", async () => {
      // Arrange
      const { onStart } = renderForm(mixForm);

      // Act
      await chooseAudioFile();

      // Assert
      expect(audioBox()).toHaveValue(BGM);
      const info = await screen.findByRole("region", { name: "音声ファイルの情報" });
      expect(await within(info).findByText("00:01:35")).toBeInTheDocument();
      await waitFor(() => {
        expect(runButton()).toBeEnabled();
      });
      await userEvent.click(runButton());
      expect(onStart).toHaveBeenCalledWith({
        operation: "audio_mix",
        params: {
          input_file: VIDEO,
          audio_file: BGM,
          mode: "mix",
          original_volume_raw: "1.0",
          added_volume_raw: "1.0",
          output_file: "/home/user/videos/旅行_2026-audio-mix.mp4",
        },
        overwrite: false,
      });
    });

    it("2 つ目の 422 は、その欄の下とエラーの一覧に出す", async () => {
      // Arrange
      const message = "音声が入っていません";
      recordPreviews(() =>
        HttpResponse.json({ errors: [{ field: "audio_file", message }] }, { status: 422 }),
      );
      renderForm(mixForm);

      // Act
      await chooseAudioFile();

      // Assert
      await waitFor(() => {
        expect(audioBox()).toHaveAccessibleDescription(message);
      });
      await userEvent.click(screen.getByRole("link", { name: `音声ファイル: ${message}` }));
      expect(audioBox()).toHaveFocus();
    });
  });

  describe("出力が複数になる操作", () => {
    const splitForm = {
      operation: operationSummaryOf("split", "動画を分割する"),
      definition: operationForms.split,
      initialInputFile: VIDEO,
    };

    it("できるファイルの数と名前の範囲を、実行の前に出す", async () => {
      // Arrange
      respondSplit(() => []);
      renderForm(splitForm);

      // Act
      await changeCount("4");

      // Assert
      expect(
        await screen.findByText(
          "4 個のファイルができます（旅行_2026-split_001.mp4 〜 旅行_2026-split_004.mp4）。",
        ),
      ).toBeInTheDocument();
      expect(runButton()).toBeEnabled();
    });

    it("重なるファイルを示し、上書きを選ぶまで実行できない", async () => {
      // Arrange
      respondSplit(() => [2]);
      const { onStart } = renderForm(splitForm);
      const warning = within(
        await screen.findByRole("region", { name: "出力ファイルがすでにあります" }),
      );
      expect(warning.getByText(partOf(2))).toBeInTheDocument();
      expect(runButton()).toBeDisabled();

      // Act
      await userEvent.click(warning.getByRole("button", { name: "上書きする" }));
      await userEvent.click(runButton());

      // Assert
      expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ overwrite: true }));
    });

    it("上書きを選んだあとで重なるファイルが増えたら、選び直してもらう", async () => {
      // Arrange
      respondSplit((count) => [1, 2, 3].slice(0, count));
      renderForm(splitForm);
      await userEvent.click(await screen.findByRole("button", { name: "上書きする" }));
      expect(runButton()).toBeEnabled();

      // Act
      await changeCount("3");

      // Assert
      expect(
        await screen.findByRole("region", { name: "出力ファイルがすでにあります（3 個）" }),
      ).toBeInTheDocument();
      expect(runButton()).toBeDisabled();
    });
  });

  it("確かめたあとにファイルができて 409 になったら、警告を出し直し、上書きを選べば実行できる", async () => {
    // Arrange: 1 回目の preview のあとで、同じ名前のファイルができる。
    let isCreated = false;
    recordPreviews((parameters) => previewResponse(parameters, isCreated));
    const message = "出力ファイルがすでにあります。上書きするか、別の名前にしてください。";
    const onStart = vi.fn<OperationFormProps["onStart"]>(({ overwrite }) =>
      Promise.resolve(
        overwrite
          ? { ok: true, jobId: "job-1" }
          : { ok: false, errors: [{ field: "output_file", message }] },
      ),
    );
    renderForm({ onStart, initialInputFile: VIDEO });
    await waitFor(() => {
      expect(runButton()).toBeEnabled();
    });
    isCreated = true;
    await userEvent.click(runButton());

    // Act
    await userEvent.click(await screen.findByRole("button", { name: "上書きする" }));
    await userEvent.click(runButton());

    // Assert
    expect(onStart).toHaveBeenLastCalledWith(expect.objectContaining({ overwrite: true }));
  });
});
