import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import type { components } from "@/api/schema";
import { LAST_FOLDER_KEY } from "@/app/files/last-folder";
import { operationSummaryOf } from "@/app/forms/fixtures";
import { concatChecks, concatFolder, concatMedia } from "@/app/forms/fixtures/concat";
import { server } from "@/test/msw-server";

import { ConcatForm } from "./ConcatForm";

import type { ConcatFormProps } from "./ConcatForm";

const PART1 = concatMedia.part1.path;
const PART2 = concatMedia.part2.path;
const PHONE = concatMedia.phone.path;
const SUGGESTED_OUTPUT = "/home/user/videos/結合/part1-merged.mp4";

// 結合のテストで使うフォルダとメディア情報を、既定の見本（src/test/msw-server.ts）に足す。
// 互換性は、phone.mov が入っていれば再エンコード、そうでなければコピーを返す。
function serveConcatApi({
  isExisting = () => false,
}: { isExisting?: (output: string) => boolean } = {}) {
  type Schemas = components["schemas"];
  const checks: string[][] = [];
  const previews: Record<string, unknown>[] = [];
  server.use(
    http.get("/api/fs/list", ({ request }) => {
      const path = new URL(request.url).searchParams.get("path");
      return path === concatFolder.path ? HttpResponse.json(concatFolder) : undefined;
    }),
    http.post("/api/probe", async ({ request }) => {
      const { path } = (await request.json()) as Schemas["ProbeRequest"];
      const media = Object.values(concatMedia).find((item) => item.path === path);
      return media === undefined ? undefined : HttpResponse.json(media);
    }),
    http.post("/api/concat/check", async ({ request }) => {
      const { input_files: files } = (await request.json()) as Schemas["ConcatCheckRequest"];
      checks.push(files);
      return HttpResponse.json(files.includes(PHONE) ? concatChecks.reencode : concatChecks.copy);
    }),
    http.post("/api/operations/:operation/preview", async ({ request }) => {
      const { params } = (await request.json()) as Schemas["PreviewRequest"];
      previews.push(params);
      const { input_files: files, output_file: output } = params as {
        input_files: string[];
        output_file: string;
      };
      const doesOutputExist = isExisting(output);
      return HttpResponse.json<Schemas["PreviewResponse"]>({
        command: [],
        command_text: `ffmpeg ${files.map((file) => `-i ${file}`).join(" ")} ${output}`,
        output_exists: doesOutputExist,
        output_files: [output],
        existing_output_files: doesOutputExist ? [output] : [],
      });
    }),
  );
  return { checks, previews };
}

// 1 回目の実行が終わり、画面が確かめたあとに同じ名前の出力ファイルができた状態で、もう一度実行する。
async function runAgainAfterOutputCreated() {
  const created = new Set<string>();
  serveConcatApi({ isExisting: (output) => created.has(output) });
  const message = "出力ファイルがすでにあります。上書きするか、別の名前にしてください。";
  const onStart = vi.fn<ConcatFormProps["onStart"]>(({ params, overwrite }) => {
    const output = String(params["output_file"]);
    if (!overwrite && created.has(output)) {
      return Promise.resolve({ ok: false, errors: [{ field: "output_file", message }] });
    }
    created.add(output);
    return Promise.resolve({ ok: true, jobId: "job-1" });
  });
  renderForm({ onStart });
  await addFiles("part1\\.mp4", "part2\\.mp4");
  await waitFor(() => {
    expect(runButton()).toBeEnabled();
  });
  await userEvent.click(runButton());
  await waitFor(() => {
    expect(runButton()).toBeEnabled();
  });
  await userEvent.click(runButton());
  return { onStart };
}

function renderForm(props: Partial<ConcatFormProps> = {}) {
  const onStart = vi.fn<ConcatFormProps["onStart"]>(() =>
    Promise.resolve({ ok: true, jobId: "job-1" }),
  );
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <ConcatForm
        operation={operationSummaryOf("concat", "動画を結合する")}
        onStart={onStart}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onStart };
}

// ダイアログの複数選択で、名前の順に選んで「一覧に追加」を押す。
async function addFiles(...names: string[]) {
  await userEvent.click(screen.getByRole("button", { name: "動画を追加（複数選べます）" }));
  const dialog = within(await screen.findByRole("dialog"));
  for (const name of names) {
    await userEvent.click(await dialog.findByRole("option", { name: new RegExp(name, "v") }));
  }
  await userEvent.click(dialog.getByRole("button", { name: "一覧に追加" }));
}

const fileList = () => screen.getByRole("region", { name: "結合するファイル" });
const rowNames = () =>
  within(fileList())
    .getAllByRole("listitem")
    .map((item) => item.dataset["fileName"]);
const runButton = () => screen.getByRole("button", { name: "実行する" });
const outputBox = () => screen.getByRole("textbox", { name: "出力ファイル" });

describe("ConcatForm", () => {
  beforeEach(() => {
    localStorage.setItem(LAST_FOLDER_KEY, concatFolder.path);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("はじめは 0 本で、2 本以上追加するまで実行できない", () => {
    // Arrange / Act
    serveConcatApi();
    renderForm();

    // Assert
    expect(within(fileList()).getByText("0 本")).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveAccessibleDescription("動画を 2 本以上追加すると実行できます");
  });

  it("ダイアログで複数選ぶと、選んだ順に一覧へ足し、各行にメディア情報のタグを出す", async () => {
    // Arrange
    serveConcatApi();
    renderForm();

    // Act
    await addFiles("part2\\.mp4", "part1\\.mp4");

    // Assert
    expect(rowNames()).toStrictEqual(["part2.mp4", "part1.mp4"]);
    expect(await within(fileList()).findByText("合計 3:40")).toBeInTheDocument();
    expect(within(fileList()).getAllByText("1920×1080")).toHaveLength(2);
  });

  it("もう一度追加すると、今の一覧の後ろに足す", async () => {
    // Arrange
    serveConcatApi();
    renderForm();
    await addFiles("part1\\.mp4");

    // Act
    await addFiles("part2\\.mp4", "part1\\.mp4");

    // Assert
    expect(rowNames()).toStrictEqual(["part1.mp4", "part2.mp4", "part1.mp4"]);
  });

  it("互換のある 2 本を並べると、/api/concat/check の結果から「コピーで速く結合」を出す", async () => {
    // Arrange
    const { checks } = serveConcatApi();
    renderForm();

    // Act
    await addFiles("part1\\.mp4", "part2\\.mp4");

    // Assert
    const result = await screen.findByRole("region", { name: "コピーで速く結合" });
    expect(result).toHaveTextContent("映像コーデック h264");
    expect(result).toHaveTextContent("解像度 1920×1080");
    expect(checks).toStrictEqual([[PART1, PART2]]);
  });

  it("互換の無い 2 本なら、再エンコードと違いを出し、合わない行のタグに印を付ける", async () => {
    // Arrange
    serveConcatApi();
    renderForm();

    // Act
    await addFiles("part1\\.mp4", "phone\\.mov");

    // Assert
    const result = await screen.findByRole("region", {
      name: "再エンコードして結合（時間がかかります）",
    });
    expect(result).toHaveTextContent("2 本目 phone.mov: 解像度が 1280×720（1 本目は 1920×1080）");
    expect(result).toHaveTextContent("そろえる先: 1920×1080・29.97 fps・映像 h264・音声 aac");
    const phoneRow = within(fileList()).getAllByRole("listitem")[1];
    if (phoneRow === undefined) throw new Error("2 行目がありません");
    expect(await within(phoneRow).findByText("1280×720")).toHaveAttribute("data-mismatch", "true");
  });

  it("↑↓ で並べ替えると、その順で互換性を確かめ直す", async () => {
    // Arrange
    const { checks } = serveConcatApi();
    renderForm();
    await addFiles("part1\\.mp4", "part2\\.mp4");
    await screen.findByRole("region", { name: "コピーで速く結合" });

    // Act
    await userEvent.click(screen.getByRole("button", { name: "part2.mp4 を上へ" }));

    // Assert
    expect(rowNames()).toStrictEqual(["part2.mp4", "part1.mp4"]);
    await waitFor(() => {
      expect(checks.at(-1)).toStrictEqual([PART2, PART1]);
    });
  });

  it("× で外して 1 本になると、互換性の表示が消え、実行できなくなる", async () => {
    // Arrange
    serveConcatApi();
    renderForm();
    await addFiles("part1\\.mp4", "part2\\.mp4");
    await screen.findByRole("region", { name: "コピーで速く結合" });

    // Act
    await userEvent.click(screen.getByRole("button", { name: "part2.mp4 を一覧から外す" }));

    // Assert
    expect(rowNames()).toStrictEqual(["part1.mp4"]);
    expect(screen.queryByRole("region", { name: "コピーで速く結合" })).not.toBeInTheDocument();
    expect(screen.getByText("2 本以上追加すると、結合の方法を確かめます。")).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
  });

  it("1 本目と同じフォルダに出力ファイルの名前を提案し、1 本目が変わると提案し直す", async () => {
    // Arrange
    serveConcatApi();
    renderForm();
    await addFiles("part1\\.mp4", "part2\\.mp4");
    expect(outputBox()).toHaveValue(SUGGESTED_OUTPUT);

    // Act
    await userEvent.click(screen.getByRole("button", { name: "part2.mp4 を上へ" }));

    // Assert
    expect(outputBox()).toHaveValue("/home/user/videos/結合/part2-merged.mp4");
  });

  it("出力ファイルを手で直したあとは、並べ替えても書き換えない", async () => {
    // Arrange
    serveConcatApi();
    renderForm();
    await addFiles("part1\\.mp4", "part2\\.mp4");
    await userEvent.clear(outputBox());
    await userEvent.type(outputBox(), "/home/user/videos/all.mp4");

    // Act
    await userEvent.click(screen.getByRole("button", { name: "part2.mp4 を上へ" }));

    // Assert
    expect(outputBox()).toHaveValue("/home/user/videos/all.mp4");
  });

  it("preview に input_files（結合する順）と output_file を送り、生成されるコマンドを出す", async () => {
    // Arrange
    const { previews } = serveConcatApi();
    renderForm();

    // Act
    await addFiles("part1\\.mp4", "part2\\.mp4");

    // Assert
    await waitFor(async () => {
      expect(await screen.findByRole("textbox", { name: "ffmpeg コマンド" })).toHaveValue(
        `ffmpeg -i ${PART1} -i ${PART2} ${SUGGESTED_OUTPUT}`,
      );
    });
    expect(previews.at(-1)).toStrictEqual({
      input_files: [PART1, PART2],
      output_file: SUGGESTED_OUTPUT,
    });
  });

  it("互換性の確認で返った 422 を、その行の横とエラーの一覧に出し、一覧からその行へ移れる", async () => {
    // Arrange
    serveConcatApi();
    const message = `入力ファイルが存在しません: ${PART2}`;
    server.use(
      http.post("/api/concat/check", () =>
        HttpResponse.json({ errors: [{ field: "input_files.1", message }] }, { status: 422 }),
      ),
    );
    renderForm();

    // Act
    await addFiles("part1\\.mp4", "part2\\.mp4");

    // Assert
    const link = await screen.findByRole("link", { name: `2 本目のファイル: ${message}` });
    const row = within(fileList()).getAllByRole("listitem")[1];
    if (row === undefined) throw new Error("2 行目がありません");
    expect(within(row).getByText(message)).toBeInTheDocument();
    await userEvent.click(link);
    expect(
      within(row).getByRole("button", { name: "part2.mp4 をドラッグして並べ替え" }),
    ).toHaveFocus();
    expect(runButton()).toBeDisabled();
  });

  it("実行すると、結合する順の input_files と出力ファイルでジョブを始める", async () => {
    // Arrange
    serveConcatApi();
    const { onStart } = renderForm();
    await addFiles("phone\\.mov", "part1\\.mp4");
    await screen.findByRole("textbox", { name: "ffmpeg コマンド" });
    await waitFor(() => {
      expect(runButton()).toBeEnabled();
    });

    // Act
    await userEvent.click(runButton());

    // Assert
    expect(onStart).toHaveBeenCalledWith({
      operation: "concat",
      params: {
        input_files: [PHONE, PART1],
        output_file: "/home/user/videos/結合/phone-merged.mp4",
      },
      overwrite: false,
    });
  });

  it("出力ファイルがすでにあると、上書きを選ぶまで実行できず、選ぶと overwrite: true で始める", async () => {
    // Arrange
    serveConcatApi({ isExisting: () => true });
    const { onStart } = renderForm();
    await addFiles("part1\\.mp4", "part2\\.mp4");
    await screen.findByRole("button", { name: "上書きする" });
    expect(runButton()).toBeDisabled();

    // Act
    await userEvent.click(screen.getByRole("button", { name: "上書きする" }));
    await userEvent.click(runButton());

    // Assert
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ overwrite: true }));
  });

  it("同じ設定でもう一度実行して 409 になったら、警告を出し、上書きを選べば実行できる", async () => {
    // Arrange
    const { onStart } = await runAgainAfterOutputCreated();

    // Act
    await userEvent.click(await screen.findByRole("button", { name: "上書きする" }));
    await userEvent.click(runButton());

    // Assert
    expect(onStart).toHaveBeenCalledTimes(3);
    expect(onStart).toHaveBeenLastCalledWith(expect.objectContaining({ overwrite: true }));
  });

  it("同じ設定でもう一度実行して 409 になったら、警告から別の名前に変えても実行できる", async () => {
    // Arrange
    const { onStart } = await runAgainAfterOutputCreated();

    // Act
    await userEvent.click(
      await screen.findByRole("button", { name: "別の名前にする（part1-merged-2.mp4）" }),
    );
    await waitFor(() => {
      expect(runButton()).toBeEnabled();
    });
    await userEvent.click(runButton());

    // Assert
    expect(onStart).toHaveBeenCalledTimes(3);
    const lastRequest = onStart.mock.lastCall?.[0];
    expect(lastRequest?.overwrite).toBe(false);
    expect(lastRequest?.params["output_file"]).not.toBe(SUGGESTED_OUTPUT);
  });

  it("実行で返った項目のエラーを、その項目の横に出す", async () => {
    // Arrange
    serveConcatApi();
    const message = "出力先のフォルダが存在しません。";
    const { onStart } = renderForm();
    onStart.mockResolvedValue({ ok: false, errors: [{ field: "output_file", message }] });
    await addFiles("part1\\.mp4", "part2\\.mp4");
    await waitFor(() => {
      expect(runButton()).toBeEnabled();
    });

    // Act
    await userEvent.click(runButton());

    // Assert
    expect(outputBox()).toHaveAccessibleDescription(expect.stringContaining(message));
  });

  it("実行できない理由（ffmpeg が無いなど）があると、確認はできて「実行する」だけ押せない", async () => {
    // Arrange
    serveConcatApi();
    renderForm({ runDisabledReason: "ffmpeg が見つからないため実行できません" });

    // Act
    await addFiles("part1\\.mp4", "part2\\.mp4");

    // Assert
    expect(await screen.findByRole("region", { name: "コピーで速く結合" })).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveAccessibleDescription("ffmpeg が見つからないため実行できません");
  });

  it("はじめから入力ファイルがあれば、一覧の 1 本目に入れておく", () => {
    // Arrange / Act
    serveConcatApi();
    renderForm({ initialInputFile: PART1 });

    // Assert
    expect(rowNames()).toStrictEqual(["part1.mp4"]);
    expect(outputBox()).toHaveValue(SUGGESTED_OUTPUT);
  });
});
