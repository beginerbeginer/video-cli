import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { useState } from "react";

import { createQueryClient } from "@/api/query-client";
import { apiErrorResponse, server } from "@/test/msw-server";

import { FilePickerField } from "./FilePickerField";
import { LAST_FOLDER_KEY } from "./last-folder";

import type { FilePickerFieldProps } from "./FilePickerField";

type HarnessProps = Omit<FilePickerFieldProps, "value" | "onChange"> & { initialValue?: string };

// 入力欄の値は呼び出し側（フォーム）が持つので、テストでも親の state として持たせる。
function Harness({ initialValue = "", ...props }: HarnessProps) {
  const [value, setValue] = useState(initialValue);
  return (
    <FilePickerField
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
      }}
    />
  );
}

function renderPicker(props: Partial<HarnessProps> = {}) {
  const queryClient = createQueryClient({ retry: false });
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness label="入力ファイル" mode="open" dialogTitle="入力ファイルを選ぶ" {...props} />
    </QueryClientProvider>,
  );
}

// ダイアログは body 直下に出るので、画面全体から探す。
function dialog() {
  return within(screen.getByRole("dialog"));
}

async function openDialog() {
  await userEvent.click(screen.getByRole("button", { name: "参照…" }));
  await screen.findByRole("dialog");
}

function findOption(name: RegExp) {
  return dialog().findByRole("option", { name });
}

describe("FilePickerField", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("初めて参照を押すと、ホームのフォルダの中身が出る", async () => {
    // Arrange
    renderPicker();

    // Act
    await openDialog();

    // Assert
    expect(await findOption(/videos/)).toBeInTheDocument();
    expect(
      within(dialog().getByRole("navigation", { name: "今のフォルダ" })).getByRole("button", {
        name: "user",
      }),
    ).toHaveAttribute("aria-current", "location");
  });

  it("フォルダを移動して動画を選ぶと、入力欄にそのパスが入りダイアログが閉じる", async () => {
    // Arrange
    renderPicker();
    await openDialog();

    // Act
    await userEvent.click(await findOption(/videos/));
    await userEvent.click(await findOption(/旅行_2026\.mp4/));
    await userEvent.click(dialog().getByRole("button", { name: "開く" }));

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
      "/home/user/videos/旅行_2026.mp4",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("最後に開いたフォルダを覚えていて、次に参照を押すとそこから始まる", async () => {
    // Arrange
    renderPicker();
    await openDialog();
    await userEvent.click(await findOption(/videos/));
    await findOption(/旅行_2026\.mp4/);
    await userEvent.click(dialog().getByRole("button", { name: "キャンセル" }));

    // Act
    await openDialog();

    // Assert
    expect(await findOption(/旅行_2026\.mp4/)).toBeInTheDocument();
    expect(localStorage.getItem(LAST_FOLDER_KEY)).toBe("/home/user/videos");
  });

  it("ほかの入力欄で開いたフォルダも、最後に開いたフォルダとして使う", async () => {
    // Arrange
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
    renderPicker();

    // Act
    await openDialog();

    // Assert
    expect(await findOption(/会議の録画\.mov/)).toBeInTheDocument();
  });

  it("ホームに戻るを押すと、ホームのフォルダに移る", async () => {
    // Arrange
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
    renderPicker();
    await openDialog();
    await findOption(/旅行_2026\.mp4/);

    // Act
    await userEvent.click(dialog().getByRole("button", { name: "ホームに戻る" }));

    // Assert
    expect(await findOption(/videos/)).toBeInTheDocument();
    expect(dialog().queryByRole("option", { name: /旅行_2026\.mp4/ })).not.toBeInTheDocument();
  });

  it("フォルダを読めないと、API が返した理由をダイアログに出す", async () => {
    // Arrange
    server.use(
      http.get("/api/fs/list", () => apiErrorResponse("参照できる範囲の外のパスです。", 403)),
    );
    renderPicker();

    // Act
    await openDialog();

    // Assert
    expect(await dialog().findByRole("alert")).toHaveTextContent("参照できる範囲の外のパスです。");
  });

  it("保存モードでは、フォルダとファイル名から作ったパスが入力欄に入る", async () => {
    // Arrange
    localStorage.setItem(LAST_FOLDER_KEY, "/home/user/videos");
    renderPicker({ label: "出力ファイル", mode: "save", dialogTitle: "保存先を選ぶ" });
    await openDialog();
    await findOption(/旅行_2026\.mp4/);

    // Act
    await userEvent.type(dialog().getByRole("textbox", { name: "ファイル名" }), "結果.mp4");
    await userEvent.click(dialog().getByRole("button", { name: "ここに保存" }));

    // Assert
    expect(screen.getByRole("textbox", { name: "出力ファイル" })).toHaveValue(
      "/home/user/videos/結果.mp4",
    );
  });

  it("保存モードでは、今の値のファイル名を最初から入れておく", async () => {
    // Arrange
    renderPicker({
      label: "出力ファイル",
      mode: "save",
      dialogTitle: "保存先を選ぶ",
      initialValue: "/home/user/videos/旅行_2026_trim.mp4",
    });

    // Act
    await openDialog();

    // Assert
    expect(dialog().getByRole("textbox", { name: "ファイル名" })).toHaveValue("旅行_2026_trim.mp4");
  });

  it("入力欄には直接パスを打ち込める", async () => {
    // Arrange
    renderPicker();

    // Act
    await userEvent.type(screen.getByRole("textbox", { name: "入力ファイル" }), "/tmp/a.mp4");

    // Assert
    expect(screen.getByRole("textbox", { name: "入力ファイル" })).toHaveValue("/tmp/a.mp4");
  });
});
