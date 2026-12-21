import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";

import { LogViewer } from "./LogViewer";
import { isNearBottom } from "./scroll";

// jsdom は描画しないので scrollHeight などが常に 0。ブラウザでの値を、要素ごとに差し替えて再現する。
// 高さ 200 の枠に、高さ 1000 の中身が入っている状態から始める。
function fakeScrollBox(element: HTMLElement) {
  let scrollHeight = 1000;
  const clientHeight = 200;
  let scrollTop = 0;
  Object.defineProperties(element, {
    scrollHeight: { configurable: true, get: () => scrollHeight },
    clientHeight: { configurable: true, get: () => clientHeight },
    scrollTop: {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    },
  });
  return {
    setScrollHeight: (value: number) => {
      scrollHeight = value;
    },
  };
}

const lines = (count: number) =>
  Array.from({ length: count }, (_, index) => `frame=${String(index)}`);

describe("isNearBottom", () => {
  it("最下行まで表示していれば true", () => {
    expect(isNearBottom({ scrollTop: 800, clientHeight: 200, scrollHeight: 1000 })).toBe(true);
  });

  it("数ピクセルの誤差は最下行とみなす", () => {
    expect(isNearBottom({ scrollTop: 797, clientHeight: 200, scrollHeight: 1000 })).toBe(true);
  });

  it("上へスクロールしていれば false", () => {
    expect(isNearBottom({ scrollTop: 300, clientHeight: 200, scrollHeight: 1000 })).toBe(false);
  });
});

describe("LogViewer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("新しい行が来ると最下行までスクロールする", () => {
    // Arrange
    const { rerender } = render(<LogViewer lines={lines(3)} onCopy={vi.fn()} />);
    const log = screen.getByRole("textbox", { name: "ffmpeg のログ" });
    const box = fakeScrollBox(log);

    // Act
    box.setScrollHeight(1200);
    rerender(<LogViewer lines={lines(4)} onCopy={vi.fn()} />);

    // Assert
    expect(log.scrollTop).toBe(1200);
  });

  it("利用者が上へスクロールしたら、新しい行が来ても自動でスクロールしない", () => {
    // Arrange
    const { rerender } = render(<LogViewer lines={lines(3)} onCopy={vi.fn()} />);
    const log = screen.getByRole("textbox", { name: "ffmpeg のログ" });
    const box = fakeScrollBox(log);
    log.scrollTop = 100;
    fireEvent.scroll(log);

    // Act
    box.setScrollHeight(1200);
    rerender(<LogViewer lines={lines(4)} onCopy={vi.fn()} />);

    // Assert
    expect(log.scrollTop).toBe(100);
  });

  it("最下行まで戻すと、自動のスクロールを再開する", () => {
    // Arrange
    const { rerender } = render(<LogViewer lines={lines(3)} onCopy={vi.fn()} />);
    const log = screen.getByRole("textbox", { name: "ffmpeg のログ" });
    const box = fakeScrollBox(log);
    log.scrollTop = 100;
    fireEvent.scroll(log);
    log.scrollTop = 800;
    fireEvent.scroll(log);

    // Act
    box.setScrollHeight(1200);
    rerender(<LogViewer lines={lines(4)} onCopy={vi.fn()} />);

    // Assert
    expect(log.scrollTop).toBe(1200);
  });

  it("閉じて開き直すと、最下行までスクロールした状態で出る", async () => {
    // Arrange
    // 開き直すと textarea は作り直されるので、要素ごとではなく全要素の値を差し替える。
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(1000);
    const setScrollTop = vi.spyOn(Element.prototype, "scrollTop", "set");
    const user = userEvent.setup();
    render(<LogViewer lines={lines(3)} onCopy={vi.fn()} />);
    const toggle = screen.getByRole("button", { name: /ffmpeg のログ/ });
    await user.click(toggle);
    setScrollTop.mockClear();

    // Act
    await user.click(toggle);

    // Assert
    expect(setScrollTop).toHaveBeenCalledWith(1000);
  });
});
