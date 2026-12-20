import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ConcatFileList } from "./ConcatFileList";

import type { ConcatFileItem } from "./concat-types";

const FILES: ConcatFileItem[] = ["a", "b", "c"].map((id) => ({ id, path: `/videos/${id}.mp4` }));

const ROW_HEIGHT = 50;

// jsdom は描画しないので、要素の位置がすべて 0 になる。dnd-kit は位置から落とし先を決めるため、
// 行（li）を縦に並んだ位置にあるように見せる。
function layoutRowsVertically() {
  for (const [index, row] of screen.getAllByRole("listitem").entries()) {
    const top = index * ROW_HEIGHT;
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: top, width: 300, height: ROW_HEIGHT }),
    );
  }
}

describe("ConcatFileList", () => {
  it("つまみをキーボードでドラッグすると、落とした位置へ並べ替える", async () => {
    // Arrange
    const onFilesChange = vi.fn();
    render(<ConcatFileList files={FILES} onFilesChange={onFilesChange} onAddFiles={vi.fn()} />);
    layoutRowsVertically();
    const handle = screen.getByRole("button", { name: "a.mp4 をドラッグして並べ替え" });
    const user = userEvent.setup();
    handle.focus();

    // Act: 持ち上げて、1 つ下へ動かし、置く
    await user.keyboard("[Space]");
    await user.keyboard("[ArrowDown]");
    await user.keyboard("[Space]");

    // Assert
    await waitFor(() => {
      expect(onFilesChange).toHaveBeenCalledTimes(1);
    });
    const [next] = onFilesChange.mock.lastCall as [ConcatFileItem[]];
    expect(next.map((file) => file.id)).toStrictEqual(["b", "a", "c"]);
  });

  it("ドラッグを Esc で取り消すと、並び順を変えない", async () => {
    // Arrange
    const onFilesChange = vi.fn();
    render(<ConcatFileList files={FILES} onFilesChange={onFilesChange} onAddFiles={vi.fn()} />);
    layoutRowsVertically();
    const handle = screen.getByRole("button", { name: "a.mp4 をドラッグして並べ替え" });
    const user = userEvent.setup();
    handle.focus();

    // Act
    await user.keyboard("[Space]");
    await user.keyboard("[ArrowDown]");
    await user.keyboard("[Escape]");

    // Assert
    expect(onFilesChange).not.toHaveBeenCalled();
  });
});
