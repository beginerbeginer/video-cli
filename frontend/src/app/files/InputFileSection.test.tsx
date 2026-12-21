import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { useState } from "react";

import { createQueryClient } from "@/api/query-client";
import { apiErrorResponse, server } from "@/test/msw-server";

import { InputFileSection } from "./InputFileSection";
import { LAST_FOLDER_KEY } from "./last-folder";
import { useInputMediaInfo } from "./use-media-info";

import type { PathSource } from "./FilePickerField";

// フォーム（#96）と同じく、値と変わり方（打ち込んだか選んだか）は親が持つ。
function Harness() {
  const [path, setPath] = useState("");
  const [source, setSource] = useState<PathSource>("typed");
  const mediaInfo = useInputMediaInfo(path, source);
  return (
    <InputFileSection
      value={path}
      mediaInfo={mediaInfo}
      onChange={(value, changedBy) => {
        setPath(value);
        setSource(changedBy);
      }}
    />
  );
}

function renderSection() {
  return render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <Harness />
    </QueryClientProvider>,
  );
}

function mediaInfo() {
  return screen.queryByRole("region", { name: "メディア情報" });
}

async function chooseFromDialog(name: RegExp) {
  await userEvent.click(screen.getByRole("button", { name: "参照…" }));
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.dblClick(await dialog.findByRole("option", { name }));
}

describe("InputFileSection", () => {
  beforeEach(() => {
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("ファイルを選ぶまでは、メディア情報を出さない", () => {
    // Arrange / Act
    renderSection();

    // Assert
    expect(mediaInfo()).not.toBeInTheDocument();
  });

  it("ダイアログで動画を選ぶと、入力欄にパスが入り、その動画の情報が出る", async () => {
    // Arrange
    renderSection();

    // Act
    await chooseFromDialog(/旅行_2026\.mp4/);

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026.mp4",
    );
    const panel = within(await screen.findByRole("region", { name: "メディア情報" }));
    expect(await panel.findByText("00:12:34")).toBeInTheDocument();
    expect(panel.getByText("1920×1080")).toBeInTheDocument();
    expect(panel.getByText("h264")).toBeInTheDocument();
    expect(panel.getByText("29.97 fps")).toBeInTheDocument();
    expect(panel.getByText("aac")).toBeInTheDocument();
    expect(panel.getByText("460.0 MB")).toBeInTheDocument();
  });

  it("情報を読めないと、API が返した理由を出す", async () => {
    // Arrange
    server.use(
      http.post("/api/probe", () =>
        apiErrorResponse("ffprobe でメディア情報を取得できませんでした: 会議の録画.mov"),
      ),
    );
    renderSection();

    // Act
    await chooseFromDialog(/会議の録画\.mov/);

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ffprobe でメディア情報を取得できませんでした: 会議の録画.mov",
    );
  });

  it("パスを直接打ち込んでも、打ち終わるとその動画の情報が出る", async () => {
    // Arrange
    renderSection();

    // Act
    await userEvent.type(
      screen.getByRole("textbox", { name: "入力ファイル" }),
      "/home/user/videos/画面収録.mp4",
    );

    // Assert
    const panel = within(await screen.findByRole("region", { name: "メディア情報" }));
    expect(await panel.findByText("2560×1440")).toBeInTheDocument();
  });

  it("API のエラーを入力欄の下に出す", () => {
    // Arrange / Act
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <InputFileSection
          value="/home/user/videos/メモ.txt"
          mediaInfo={undefined}
          error="動画ファイルではありません: メモ.txt"
          onChange={vi.fn()}
        />
      </QueryClientProvider>,
    );

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveAccessibleDescription(
      "動画ファイルではありません: メモ.txt",
    );
  });

  it("打っている途中のパスでは、情報を問い合わせない", async () => {
    // Arrange
    const probed: string[] = [];
    server.use(
      http.post("/api/probe", async ({ request }) => {
        const { path } = (await request.json()) as { path: string };
        probed.push(path);
        return apiErrorResponse(`入力ファイルが存在しません: ${path}`);
      }),
    );
    renderSection();

    // Act
    await userEvent.type(screen.getByRole("textbox", { name: "入力ファイル" }), "/tmp/a.mp4");

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("/tmp/a.mp4");
    expect(probed).toStrictEqual(["/tmp/a.mp4"]);
  });
});
