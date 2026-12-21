import { renderHook } from "@testing-library/react";

import { stubMatchMedia } from "@/test/match-media";

import { MOBILE_QUERY, useViewport } from "./use-viewport";

describe("useViewport", () => {
  it("スマホ幅のメディアクエリに合うときは mobile を返す", () => {
    // Arrange
    const restore = stubMatchMedia(MOBILE_QUERY);

    // Act
    const { result } = renderHook(() => useViewport());

    // Assert
    expect(result.current).toBe("mobile");
    restore();
  });

  it("合わないときは wide を返す", () => {
    // Arrange / Act
    const { result } = renderHook(() => useViewport());

    // Assert
    expect(result.current).toBe("wide");
  });
});
