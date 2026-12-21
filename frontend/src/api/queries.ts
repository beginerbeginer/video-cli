import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "./client";

import type { components } from "./schema";

type Schemas = components["schemas"];

// openapi-fetch は失敗を例外にせず error で返す。TanStack Query の error と再試行に乗せるため、ここで投げる。
async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, response } = await request;
  if (data === undefined || !response.ok) {
    throw new Error(`${response.url} が ${String(response.status)} を返しました`);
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
