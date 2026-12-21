import { HttpResponse } from "msw";

export type SseItem = readonly [event: string, data: unknown];

export function formatSse(items: readonly SseItem[]): string {
  return items
    .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    .join("");
}

export interface SseResponseOptions {
  // 渡すと、items を流したあとも閉じずに、このシグナル（ふつうはリクエストの signal）が止まるまで待つ。
  // 実行中のジョブの「まだ続いている接続」を作るのに使う。
  keepOpenUntil?: AbortSignal;
}

/**
API の GET /api/jobs/{id}/events と同じ形（text/event-stream）で、items を流すレスポンス。
Why not msw の sse(): EventSource 用の仕組みで、画面は fetch で読む（src/app/job/sse-parser.ts）。
*/
export function sseResponse(
  items: readonly SseItem[],
  { keepOpenUntil }: SseResponseOptions = {},
): HttpResponse<ReadableStream> {
  const body = new TextEncoder().encode(formatSse(items));
  // 読む側が先にやめた（cancel）あとで close すると例外になるので、どちらが先でも 1 回だけ閉じる。
  let isClosed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const close = () => {
        if (isClosed) {
          return;
        }

        isClosed = true;
        controller.close();
      };
      controller.enqueue(body);
      if (keepOpenUntil === undefined) {
        close();
        return;
      }
      keepOpenUntil.addEventListener("abort", close);
    },
    cancel() {
      isClosed = true;
    },
  });
  return new HttpResponse(stream, { headers: { "Content-Type": "text/event-stream" } });
}
