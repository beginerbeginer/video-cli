import { useSyncExternalStore } from "react";

export type Viewport = "mobile" | "wide";

// Tailwind の md（48rem = 768px）より狭いとスマホ幅。AppShell がサイドバーを引き出しにする幅とそろえる。
export const MOBILE_QUERY = "(max-width: 47.99rem)";

/**
今の画面がスマホ幅かどうかを返し、幅が変わったら描き直す。
Why not CSS（md:hidden など）だけで出し分ける: スマホ幅の Sheet と PC 幅の列の両方に実行パネルを置くと、
同じジョブのパネルが 2 つ描かれ、読み上げやテストで二重に見える。
*/
export function useViewport(): Viewport {
  return useSyncExternalStore(
    (onChange) => {
      const media = matchMedia(MOBILE_QUERY);
      media.addEventListener("change", onChange);
      return () => {
        media.removeEventListener("change", onChange);
      };
    },
    () => (matchMedia(MOBILE_QUERY).matches ? "mobile" : "wide"),
  );
}
