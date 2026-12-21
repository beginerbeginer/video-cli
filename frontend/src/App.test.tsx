import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/api/query-client";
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

describe("App", () => {
  afterEach(() => {
    document.documentElement.classList.remove("dark");
    localStorage.clear();
    history.replaceState(undefined, "", "/");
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

  it("URL の ?job= で、そのジョブの実行状況を実行パネルに出す（#96 までの仮の入り口）", async () => {
    // Arrange
    history.replaceState(undefined, "", "/?job=job-1");
    server.use(
      http.get("/api/jobs/:jobId", () => HttpResponse.json(jobViews.running)),
      http.get("/api/jobs/:jobId/events", ({ request }) =>
        sseResponse(
          [
            ["status", { status: "running" }],
            ["progress", { percent: 42, out_time_seconds: 126, speed: "2.1x" }],
          ],
          { keepOpenUntil: request.signal },
        ),
      ),
    );

    // Act
    renderApp();

    // Assert
    const aside = await screen.findByRole("complementary", { name: "実行パネル" });
    expect(await within(aside).findByText("42%")).toBeInTheDocument();
    expect(within(aside).getByText("動画を切り出す")).toBeInTheDocument();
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

  it("サイドバーで操作を選ぶと、右側にその操作の名前と準備中が出る", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();

    // Act
    await userEvent.click(within(sidebar).getByRole("button", { name: /動画を切り出す/ }));

    // Assert
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("動画を切り出す");
    expect(screen.getByText("準備中")).toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: /動画を切り出す/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("操作を選び、ダイアログでフォルダを移動して動画を選ぶと、入力欄にパスが入りメディア情報が出る", async () => {
    // Arrange
    renderApp();
    const sidebar = await findSidebar();
    await userEvent.click(within(sidebar).getByRole("button", { name: /動画を切り出す/ }));

    // Act
    await userEvent.click(screen.getByRole("button", { name: "参照…" }));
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
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("音量を調整する");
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
});
