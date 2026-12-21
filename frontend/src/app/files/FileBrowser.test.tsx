import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";

import { createQueryClient } from "@/api/query-client";
import { apiErrorResponse, server } from "@/test/msw-server";

import { FileBrowser } from "./FileBrowser";
import { LAST_FOLDER_KEY } from "./last-folder";

function renderBrowser() {
  const onConfirm = vi.fn<(paths: string[]) => void>();
  const onOpenChange = vi.fn<(isOpen: boolean) => void>();
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <FileBrowser
        open
        onOpenChange={onOpenChange}
        mode="multiple"
        title="結合するファイルを選ぶ"
        onConfirm={onConfirm}
      />
    </QueryClientProvider>,
  );
  return { onConfirm, onOpenChange };
}

function dialog() {
  return within(screen.getByRole("dialog"));
}

describe("FileBrowser", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("複数選択では、選んだ順にパスを渡してダイアログを閉じる", async () => {
    // Arrange
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
    const { onConfirm, onOpenChange } = renderBrowser();

    // Act
    await userEvent.click(await dialog().findByRole("option", { name: /会議の録画\.mov/ }));
    await userEvent.click(dialog().getByRole("option", { name: /旅行_2026\.mp4/ }));
    await userEvent.click(dialog().getByRole("button", { name: "一覧に追加" }));

    // Assert
    expect(onConfirm).toHaveBeenCalledWith([
      "/home/user/videos/会議の録画.mov",
      "/home/user/videos/旅行_2026.mp4",
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ホームを取れないと、その理由を一覧の場所に出す", async () => {
    // Arrange
    server.use(http.get("/api/fs/home", () => apiErrorResponse("ホームを読めません", 500)));

    // Act
    renderBrowser();

    // Assert
    expect(await dialog().findByRole("alert")).toHaveTextContent("ホームを読めません");
  });

  it("一つ上のフォルダへを押すと、親のフォルダに移る", async () => {
    // Arrange
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
    renderBrowser();
    await dialog().findByRole("option", { name: /旅行_2026\.mp4/ });

    // Act
    await userEvent.click(dialog().getByRole("button", { name: "一つ上のフォルダへ" }));

    // Assert
    expect(await dialog().findByRole("option", { name: /videos/ })).toBeInTheDocument();
  });
});
