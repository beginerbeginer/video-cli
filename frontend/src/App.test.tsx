import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
import { LAST_FOLDER_KEY } from "@/app/files/last-folder";
import { concatChecks, concatFolder, concatMedia } from "@/app/forms/fixtures/concat";
import { jobViews } from "@/app/job/fixtures";
import { server } from "@/test/msw-server";
import { sseResponse } from "@/test/sse";

import App from "./App";

function renderApp() {
  // テストごとに作り直す。使い回すと、前のテストで取った API の結果がキャッシュから出てしまう。
  const queryClient = createQueryClient({ retry: false });
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

function respondHealth(health: { ffmpeg: boolean; ffprobe: boolean }) {
  server.use(http.get("/api/health", () => HttpResponse.json(health)));
}

async function findSidebar() {
  return screen.findByRole("navigation", { name: "操作" });
}

async function selectOperation(name: RegExp) {
  const sidebar = await findSidebar();
  await userEvent.click(within(sidebar).getByRole("button", { name }));
}

async function chooseInputFile() {
  localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
  const section = within(screen.getByRole("group", { name: /入力ファイル/ }));
  await userEvent.click(section.getByRole("button", { name: "参照…" }));
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.dblClick(await dialog.findByRole("option", { name: /旅行_2026\.mp4/ }));
}

// 結合のフォルダとメディア情報、互換性の確認を、既定の見本に足す。
function serveConcatApi() {
  server.use(
    http.get("/api/fs/list", ({ request }) =>
      new URL(request.url).searchParams.get("path") === concatFolder.path
        ? HttpResponse.json(concatFolder)
        : undefined,
    ),
    http.post("/api/probe", async ({ request }) => {
      const { path } = (await request.json()) as { path: string };
      const media = Object.values(concatMedia).find((item) => item.path === path);
      return media === undefined ? undefined : HttpResponse.json(media);
    }),
    http.post("/api/concat/check", () => HttpResponse.json(concatChecks.copy)),
  );
}

describe("App", () => {
  afterEach(() => {
    document.documentElement.classList.remove("dark");
    localStorage.clear();
  });

  it("操作を選ぶまでは実行パネルを出さず、選ぶと右に「未実行」の実行パネルが出る", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();
    expect(screen.queryByRole("complementary", { name: "実行パネル" })).not.toBeInTheDocument();

    // Act
    await userEvent.click(within(sidebar).getByRole("button", { name: /動画を切り出す/ }));

    // Assert
    const aside = screen.getByRole("complementary", { name: "実行パネル" });
    expect(within(aside).getByRole("region", { name: "実行状況" })).toHaveTextContent("未実行");
  });

  it("開くとサイドバーにまとまりごとの操作が並び、右に操作を選ぶよう案内が出る", async () => {
    // Arrange / Act
    renderApp();

    // Assert
    const sidebar = await findSidebar();
    expect(
      within(sidebar)
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toStrictEqual(["切る・つなぐ", "見た目・形式", "音声", "画像に書き出す", "情報"]);
    expect(within(sidebar).getAllByRole("button")).toHaveLength(15);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("操作を選んでください");
  });

  it("操作を選ぶと、サイドバーでその操作が選択中になる", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();

    // Act
    await userEvent.click(within(sidebar).getByRole("button", { name: /回転・反転する/ }));

    // Assert
    expect(within(sidebar).getByRole("button", { name: /回転・反転する/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // concat（#98）と残りの操作（#97）で、すべての操作に画面ができた。
    expect(screen.queryByText("準備中")).not.toBeInTheDocument();
  });

  it("数値系の操作を選ぶと、その操作のフォームが出る", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();

    // Act
    await userEvent.click(within(sidebar).getByRole("button", { name: /動画を切り出す/ }));

    // Assert
    expect(screen.getByRole("heading", { name: "動画を切り出す" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "開始時間" })).toBeInTheDocument();
    expect(screen.queryByText("準備中")).not.toBeInTheDocument();
  });

  it("ファイルを選び、値を入れ、コマンドを確かめて実行すると、実行パネルに進み具合が出る", async () => {
    // Arrange
    const requests: unknown[] = [];
    server.use(
      http.post("/api/jobs", async ({ request }) => {
        requests.push(await request.json());
        return HttpResponse.json({ job_id: "job-1" }, { status: 202 });
      }),
      http.get("/api/jobs/:jobId", () => HttpResponse.json(jobViews.running)),
      http.get("/api/jobs/:jobId/events", ({ request }) =>
        sseResponse(
          [
            ["status", { status: "running" }],
            ["progress", { percent: 42, out_time_seconds: 21, speed: "2.1x" }],
          ],
          { keepOpenUntil: request.signal },
        ),
      ),
    );
    renderApp();
    await selectOperation(/動画を切り出す/);
    await chooseInputFile();

    // Act
    await userEvent.type(screen.getByRole("textbox", { name: "開始時間" }), "10");
    await userEvent.type(screen.getByRole("textbox", { name: "終了時間" }), "60");
    expect(await screen.findByRole("textbox", { name: "ffmpeg コマンド" })).toHaveValue(
      "ffmpeg -i /home/user/videos/旅行_2026.mp4 start_raw=10 end_raw=60 /home/user/videos/旅行_2026-trimmed.mp4",
    );
    await userEvent.click(screen.getByRole("button", { name: "実行する" }));

    // Assert
    const aside = screen.getByRole("complementary", { name: "実行パネル" });
    expect(await within(aside).findByText("42%")).toBeInTheDocument();
    expect(requests).toStrictEqual([
      {
        operation: "trim",
        params: {
          input_file: "/home/user/videos/旅行_2026.mp4",
          start_raw: "10",
          end_raw: "60",
          output_file: "/home/user/videos/旅行_2026-trimmed.mp4",
        },
        overwrite: false,
      },
    ]);
  });

  it("完了したジョブの「この出力で続ける」で、出力ファイルを入力ファイルにしてフォームに戻る", async () => {
    // Arrange
    server.use(
      http.post("/api/jobs", () => HttpResponse.json({ job_id: "job-1" }, { status: 202 })),
      http.get("/api/jobs/:jobId", () => HttpResponse.json(jobViews.succeeded)),
      http.get("/api/jobs/:jobId/events", () => sseResponse([["status", { status: "succeeded" }]])),
    );
    renderApp();
    await selectOperation(/音量を調整する/);
    await chooseInputFile();
    await screen.findByRole("textbox", { name: "ffmpeg コマンド" });
    await userEvent.click(screen.getByRole("button", { name: "実行する" }));
    const aside = screen.getByRole("complementary", { name: "実行パネル" });

    // Act
    await userEvent.click(await within(aside).findByRole("button", { name: /この出力で続ける/ }));

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue("/videos/out.mp4");
    expect(within(aside).getByRole("region", { name: "実行状況" })).toHaveTextContent("未実行");
  });

  it("回転・反転を選ぶと、向きを選ぶフォームが出る", async () => {
    // Arrange
    renderApp();

    // Act
    await selectOperation(/回転・反転する/);

    // Assert
    expect(screen.getByRole("heading", { name: "回転・反転する" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "右 90°" })).toBeChecked();
  });

  it("動画情報を選ぶと、入力ファイルとメディア情報だけを出し、実行ボタンは出さない", async () => {
    // Arrange
    renderApp();
    await selectOperation(/動画情報を確認する/);

    // Act
    await chooseInputFile();

    // Assert
    expect(screen.getByRole("heading", { name: "動画情報を確認する" })).toBeInTheDocument();
    const panel = within(await screen.findByRole("region", { name: "メディア情報" }));
    expect(await panel.findByText("1920×1080")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "実行する" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "出力ファイル" })).not.toBeInTheDocument();
    expect(screen.queryByText("準備中")).not.toBeInTheDocument();
    // 実行するものが無いので、まだジョブを動かしていなければ実行パネルも出さない。
    expect(screen.queryByRole("complementary", { name: "実行パネル" })).not.toBeInTheDocument();
  });

  it("動画情報で選んだファイルは、別の操作に切り替えてもそのまま使う", async () => {
    // Arrange
    renderApp();
    await selectOperation(/動画情報を確認する/);
    await chooseInputFile();

    // Act
    await selectOperation(/音声を抽出する/);

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026.mp4",
    );
    expect(screen.getByRole("textbox", { name: "出力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026-audio.mp3",
    );
  });

  it("別の操作に切り替えても、選んだ入力ファイルはそのまま使う", async () => {
    // Arrange
    renderApp();
    await selectOperation(/動画を切り出す/);
    await chooseInputFile();

    // Act
    await selectOperation(/動画を圧縮する/);

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026.mp4",
    );
    expect(screen.getByRole("textbox", { name: "出力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026-compressed.mp4",
    );
  });

  it("ffmpeg が無いと、入力と確認はでき、「実行する」だけ押せない", async () => {
    // Arrange
    respondHealth({ ffmpeg: false, ffprobe: true });
    renderApp();
    await selectOperation(/音量を調整する/);

    // Act
    await chooseInputFile();

    // Assert
    expect(await screen.findByRole("textbox", { name: "ffmpeg コマンド" })).toBeInTheDocument();
    const run = screen.getByRole("button", { name: "実行する" });
    expect(run).toBeDisabled();
    expect(run).toHaveAccessibleDescription("ffmpeg が見つからないため実行できません");
  });

  it("操作を選び、ダイアログでフォルダを移動して動画を選ぶと、入力欄にパスが入りメディア情報が出る", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();
    await userEvent.click(within(sidebar).getByRole("button", { name: /動画を切り出す/ }));

    // Act
    const section = within(screen.getByRole("group", { name: /入力ファイル/ }));
    await userEvent.click(section.getByRole("button", { name: "参照…" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("option", { name: /videos/ }));
    await userEvent.dblClick(await dialog.findByRole("option", { name: /旅行_2026\.mp4/ }));

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026.mp4",
    );
    const panel = within(await screen.findByRole("region", { name: "メディア情報" }));
    expect(await panel.findByText("1920×1080")).toBeInTheDocument();
  });

  it("別の操作を選び直すと、右側の表示もその操作に切り替わる", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();
    await userEvent.click(within(sidebar).getByRole("button", { name: /動画を切り出す/ }));

    // Act
    await userEvent.click(within(sidebar).getByRole("button", { name: /音量を調整する/ }));

    // Assert
    expect(screen.getByRole("heading", { name: "音量を調整する" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "動画を切り出す" })).not.toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: /動画を切り出す/ })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("ffmpeg が無いと、ヘッダーの下に警告が出る", async () => {
    // Arrange
    respondHealth({ ffmpeg: false, ffprobe: true });

    // Act
    renderApp();

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("ffmpeg が見つかりません");
  });

  it("ffmpeg も ffprobe も無いと、両方の名前を出して警告する", async () => {
    // Arrange
    respondHealth({ ffmpeg: false, ffprobe: false });

    // Act
    renderApp();

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ffmpeg と ffprobe が見つかりません",
    );
  });

  it("ffmpeg も ffprobe もあると、警告は出ない", async () => {
    // Arrange / Act
    renderApp();
    await findSidebar();

    // Assert
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("警告の「もう一度確かめる」を押すと確かめ直し、入っていれば警告が消える", async () => {
    // Arrange
    respondHealth({ ffmpeg: false, ffprobe: true });
    renderApp();
    const alert = await screen.findByRole("alert");
    respondHealth({ ffmpeg: true, ffprobe: true });

    // Act
    await userEvent.click(within(alert).getByRole("button", { name: "もう一度確かめる" }));

    // Assert
    await vi.waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("操作の一覧を取れないとエラーが出て、「もう一度読み込む」で取り直せる", async () => {
    // Arrange
    server.use(
      http.get("/api/operations", () => HttpResponse.json({ errors: [] }, { status: 500 }), {
        once: true,
      }),
    );
    renderApp();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("操作の一覧を読み込めませんでした");

    // Act
    await userEvent.click(within(alert).getByRole("button", { name: "もう一度読み込む" }));

    // Assert
    const sidebar = await findSidebar();
    expect(within(sidebar).getAllByRole("button")).toHaveLength(15);
  });

  it("テーマで「ダーク」を選ぶと画面がダークになり、選んだテーマを覚える", async () => {
    // Arrange
    renderApp();

    // Act
    await userEvent.click(screen.getByRole("radio", { name: "ダーク" }));

    // Assert
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("video-cli:theme")).toBe("dark");
  });

  it("前に選んだテーマで開き、「ライト」に戻すとダークが外れる", async () => {
    // Arrange
    localStorage.setItem("video-cli:theme", "dark");
    renderApp();
    expect(document.documentElement).toHaveClass("dark");

    // Act
    await userEvent.click(screen.getByRole("radio", { name: "ライト" }));

    // Assert
    expect(document.documentElement).not.toHaveClass("dark");
  });

  describe("concat（結合）", () => {
    it("「動画を結合する」を選び、2 本追加して実行すると、実行パネルに進み具合が出る", async () => {
      // Arrange
      serveConcatApi();
      const requests: unknown[] = [];
      server.use(
        http.post("/api/jobs", async ({ request }) => {
          requests.push(await request.json());
          return HttpResponse.json({ job_id: "job-1" }, { status: 202 });
        }),
        http.get("/api/jobs/:jobId", () => HttpResponse.json(jobViews.running)),
        http.get("/api/jobs/:jobId/events", ({ request }) =>
          sseResponse(
            [
              ["status", { status: "running" }],
              ["progress", { percent: 37, out_time_seconds: 81, speed: "3.0x" }],
            ],
            { keepOpenUntil: request.signal },
          ),
        ),
      );
      localStorage.setItem(LAST_FOLDER_KEY, concatFolder.path);
      renderApp();
      await selectOperation(/動画を結合する/);
      await userEvent.click(screen.getByRole("button", { name: "動画を追加（複数選べます）" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.click(await dialog.findByRole("option", { name: /part1\.mp4/ }));
      await userEvent.click(dialog.getByRole("option", { name: /part2\.mp4/ }));
      await userEvent.click(dialog.getByRole("button", { name: "一覧に追加" }));
      expect(await screen.findByRole("region", { name: "コピーで速く結合" })).toBeInTheDocument();
      await screen.findByRole("textbox", { name: "ffmpeg コマンド" });

      // Act
      await userEvent.click(screen.getByRole("button", { name: "実行する" }));

      // Assert
      const aside = screen.getByRole("complementary", { name: "実行パネル" });
      expect(await within(aside).findByText("37%")).toBeInTheDocument();
      expect(requests).toStrictEqual([
        {
          operation: "concat",
          params: {
            input_files: [concatMedia.part1.path, concatMedia.part2.path],
            output_file: "/home/user/videos/結合/part1-merged.mp4",
          },
          overwrite: false,
        },
      ]);
    });

    it("ほかの操作で選んだ入力ファイルは、結合に切り替えると一覧の 1 本目に入る", async () => {
      // Arrange
      renderApp();
      await selectOperation(/動画を切り出す/);
      await chooseInputFile();

      // Act
      await selectOperation(/動画を結合する/);

      // Assert
      const list = screen.getByRole("region", { name: "結合するファイル" });
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((item) => item.dataset["fileName"]),
      ).toStrictEqual(["旅行_2026.mp4"]);
    });
  });
});
