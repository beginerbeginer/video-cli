/**
matchMedia を、matching と同じクエリにだけ合う形に差し替える。戻り値を呼ぶと元に戻す。
setup.ts の既定は「どのクエリにも合わない」（PC 幅・ライト）なので、スマホ幅を試すときに使う。
*/
export function stubMatchMedia(matching: string): () => void {
  const original = matchMedia;
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: (query: string): MediaQueryList =>
      Object.assign(new EventTarget(), {
        matches: query === matching,
        media: query,
        onchange: undefined,
      }) as unknown as MediaQueryList,
  });
  return () => {
    Object.defineProperty(globalThis, "matchMedia", { configurable: true, value: original });
  };
}
