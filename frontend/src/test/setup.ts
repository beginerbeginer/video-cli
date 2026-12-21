import "@testing-library/jest-dom/vitest";

import { server } from "./msw-server";

// 用意していない API を呼んだら、黙って素通りさせずにテストを落とす。呼ぶ先の打ち間違いに気付けるようにする。
beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

// jsdom には matchMedia が無い。テーマの「システムに合わせる」は OS がライトのときとして動かす。
Object.defineProperty(globalThis, "matchMedia", {
  configurable: true,
  value: (query: string): MediaQueryList =>
    Object.assign(new EventTarget(), {
      matches: false,
      media: query,
      onchange: undefined,
    }) as unknown as MediaQueryList,
});
