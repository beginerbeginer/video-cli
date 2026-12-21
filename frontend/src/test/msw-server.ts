import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import type { components } from "@/api/schema";
import { operationGroups, operations } from "@/components/layout/fixtures";

type Schemas = components["schemas"];

// サイドバーの仮データに、API が返す残りの項目を足す。フォームは #96 以降なので、既定値と選択肢は空でよい（null は unicorn/no-null で書けないので空のオブジェクトにする）。
export const operationsResponse: Schemas["OperationSummary"][] = operations.map((operation) => ({
  ...operation,
  defaults: {},
  choices: {},
}));

export const healthyResponse: Schemas["HealthStatus"] = { ffmpeg: true, ffprobe: true };

// テストごとに server.use で上書きする。既定は「ffmpeg も ffprobe もある」普段の状態にしておく。
export const defaultHandlers = [
  http.get("/api/health", () => HttpResponse.json(healthyResponse)),
  http.get("/api/operations", () => HttpResponse.json(operationsResponse)),
  http.get("/api/operation-groups", () =>
    HttpResponse.json<Schemas["OperationGroup"][]>(operationGroups),
  ),
];

export const server = setupServer(...defaultHandlers);
