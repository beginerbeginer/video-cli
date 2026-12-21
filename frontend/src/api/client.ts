import createClient from "openapi-fetch";

import type { paths } from "./schema";
import type { Middleware } from "openapi-fetch";

// API（#85）は、このメソッドで JSON 以外の本文を 415 で断る。本文の有無ではなくメソッドで判定しているので、
// 本文の無い POST（ジョブのキャンセルなど）にもヘッダーが要る。
const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function withJsonContentType(request: Request): Request {
  // openapi-fetch は本文が無いと Content-Type を付けない。呼び出し側で毎回 headers を渡す案もあるが、
  // 付け忘れが 415 になって初めて分かるので、共通の設定で必ず付ける。
  if (BODY_METHODS.has(request.method) && !request.headers.has("Content-Type")) {
    request.headers.set("Content-Type", "application/json");
  }
  return request;
}

const jsonContentType: Middleware = {
  onRequest: ({ request }) => withJsonContentType(request),
};

export function createApiClient(baseUrl: string) {
  const client = createClient<paths>({
    baseUrl,
    // fetch をそのまま渡さない（既定もそう）と、作った時点の fetch を握ったままになり、
    // あとから差し替えたもの（テストの MSW など）を通らない。呼ぶたびに今の fetch を引く。
    fetch: (request) => fetch(request),
  });
  client.use(jsonContentType);
  return client;
}

// 相対パスのままにしない: Node（テスト）の fetch は相対 URL を解決できない。画面は FastAPI と同じオリジンから配信される。
export const apiClient = createApiClient(location.origin);
