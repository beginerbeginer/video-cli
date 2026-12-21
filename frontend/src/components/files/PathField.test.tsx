import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";

import { PathField } from "./PathField";

const LONG_PATH = "/home/user/videos/2026/12/holiday/a-very-long-file-name.mp4";

// jsdom は描画しないので scrollWidth が常に 0。ブラウザでの値を差し替え、scrollLeft への代入を記録する。
const SCROLL_WIDTH = 900;

function fakeScrollWidth() {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(SCROLL_WIDTH);
  return vi.spyOn(Element.prototype, "scrollLeft", "set");
}

function renderPathField(value: string) {
  return render(
    <PathField label="入力ファイル" value={value} onChange={vi.fn()} onBrowse={vi.fn()} />,
  );
}

describe("PathField", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("最初に出たとき、入力欄を末尾（ファイル名）まで横へ送る", () => {
    // Arrange
    const setScrollLeft = fakeScrollWidth();

    // Act
    renderPathField(LONG_PATH);

    // Assert
    expect(setScrollLeft).toHaveBeenCalledWith(SCROLL_WIDTH);
  });

  it("値が変わると、入力欄を末尾まで横へ送り直す", () => {
    // Arrange
    const setScrollLeft = fakeScrollWidth();
    const { rerender } = renderPathField("/tmp/a.mp4");
    setScrollLeft.mockClear();

    // Act
    rerender(
      <PathField label="入力ファイル" value={LONG_PATH} onChange={vi.fn()} onBrowse={vi.fn()} />,
    );

    // Assert
    expect(setScrollLeft).toHaveBeenCalledWith(SCROLL_WIDTH);
  });

  it("入力欄にフォーカスがあるあいだは、値が変わっても横へ送らない", async () => {
    // Arrange
    const setScrollLeft = fakeScrollWidth();
    const user = userEvent.setup();
    const { rerender } = renderPathField("/tmp/a.mp4");
    await user.click(screen.getByRole("textbox", { name: "入力ファイル" }));
    setScrollLeft.mockClear();

    // Act
    rerender(
      <PathField label="入力ファイル" value={LONG_PATH} onChange={vi.fn()} onBrowse={vi.fn()} />,
    );

    // Assert
    expect(setScrollLeft).not.toHaveBeenCalled();
  });

  it("入力欄からフォーカスが外れると、末尾まで横へ送る", async () => {
    // Arrange
    const setScrollLeft = fakeScrollWidth();
    const user = userEvent.setup();
    renderPathField(LONG_PATH);
    await user.click(screen.getByRole("textbox", { name: "入力ファイル" }));
    setScrollLeft.mockClear();

    // Act
    await user.tab();

    // Assert
    expect(setScrollLeft).toHaveBeenCalledWith(SCROLL_WIDTH);
  });
});
