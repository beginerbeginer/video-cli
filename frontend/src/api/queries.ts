import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "./client";

import type { components } from "./schema";

type Schemas = components["schemas"];

// API の入力エラー（422）と範囲外（403）は {"errors": [{field, message}]} で理由を返す（api/app.py）。
function messageOf(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("errors" in body)) {
    return undefined;
  }
  const errors: unknown = body.errors;
  if (!Array.isArray(errors)) {
    return undefined;
  }
  const first: unknown = errors[0];
  return typeof first === "object" &&
    first !== null &&
    "message" in first &&
    typeof first.message === "string"
    ? first.message
    : undefined;
}

// openapi-fetch は失敗を例外にせず error で返す。TanStack Query の error と再試行に乗せるため、ここで投げる。
// 画面にそのまま出せるよう、API が理由を返したときはそれをメッセージにする。
async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await request;
  if (data === undefined || !response.ok) {
    throw new Error(
      messageOf(error) ?? `${response.url} が ${String(response.status)} を返しました`,
    );
  }
  return data;
}

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: (): Promise<Schemas["HealthStatus"]> => unwrap(apiClient.GET("/api/health")),
});

export const operationsQuery = queryOptions({
  queryKey: ["operations"],
  queryFn: (): Promise<Schemas["OperationSummary"][]> => unwrap(apiClient.GET("/api/operations")),
  // 操作の一覧は API を起動し直すまで変わらないので、一度取れば取り直さない。
  staleTime: Infinity,
});

export const operationGroupsQuery = queryOptions({
  queryKey: ["operation-groups"],
  queryFn: (): Promise<Schemas["OperationGroup"][]> =>
    unwrap(apiClient.GET("/api/operation-groups")),
  staleTime: Infinity,
});

export const fsHomeQuery = queryOptions({
  queryKey: ["fs", "home"],
  queryFn: (): Promise<Schemas["FsHome"]> => unwrap(apiClient.GET("/api/fs/home")),
  // ホームは API を起動し直すまで変わらない。
  staleTime: Infinity,
});

export function fsListQuery(path: string) {
  return queryOptions({
    queryKey: ["fs", "list", path],
    queryFn: (): Promise<Schemas["FsList"]> =>
      unwrap(apiClient.GET("/api/fs/list", { params: { query: { path } } })),
    // フォルダの中身は、ほかのアプリで書き出したファイルが増えることがある。ダイアログを開くたびに取り直す。
    staleTime: 0,
  });
}

export function probeQuery(path: string) {
  return queryOptions({
    queryKey: ["probe", path],
    queryFn: (): Promise<Schemas["ProbeResult"]> =>
      unwrap(apiClient.POST("/api/probe", { body: { path } })),
    // 読めないファイル（存在しない・動画でない）は、何度聞いても読めない。理由をすぐ出す。
    retry: false,
  });
}
