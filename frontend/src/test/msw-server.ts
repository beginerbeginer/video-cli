import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import type { components } from "@/api/schema";
import { folders, mediaInfos } from "@/components/files/fixtures";
import { operationGroups, operations } from "@/components/layout/fixtures";

type Schemas = components["schemas"];

// サイドバーの仮データに、API が返す残りの項目を足す。フォームは #96 以降なので、既定値と選択肢は空でよい（null は unicorn/no-null で書けないので空のオブジェクトにする）。
export const operationsResponse: Schemas["OperationSummary"][] = operations.map((operation) => ({
  ...operation,
  defaults: {},
  choices: {},
}));

export const healthyResponse: Schemas["HealthStatus"] = { ffmpeg: true, ffprobe: true };

// ファイル選択のテスト用の小さなファイルシステム。Storybook と同じ見本（ホームの下に videos）を使う。
export const HOME_PATH = folders.home.path;

export const fakeFolders: Record<string, Schemas["FsList"]> = Object.fromEntries(
  [folders.home, folders.videos, folders.empty].map((folder) => [folder.path, folder]),
);

export const fakeMediaInfos: Record<string, Schemas["ProbeResult"]> = Object.fromEntries(
  Object.values(mediaInfos).map((info) => [info.path, info]),
);

// API（api/app.py）と同じ形のエラー。項目ごとのエラーは 422、参照できる範囲の外は 403 で返る。
export function apiErrorResponse(message: string, status = 422) {
  return HttpResponse.json({ errors: [{ field: "path", message }] }, { status });
}

// テストごとに server.use で上書きする。既定は「ffmpeg も ffprobe もある」普段の状態にしておく。
export const defaultHandlers = [
  http.get("/api/health", () => HttpResponse.json(healthyResponse)),
  http.get("/api/operations", () => HttpResponse.json(operationsResponse)),
  http.get("/api/operation-groups", () =>
    HttpResponse.json<Schemas["OperationGroup"][]>(operationGroups),
  ),
  http.get("/api/fs/home", () => HttpResponse.json<Schemas["FsHome"]>({ path: HOME_PATH })),
  http.get("/api/fs/list", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? HOME_PATH;
    const folder = fakeFolders[path];
    return folder === undefined
      ? apiErrorResponse(`ディレクトリではありません: ${path}`)
      : HttpResponse.json(folder);
  }),
  http.post("/api/probe", async ({ request }) => {
    const { path } = (await request.json()) as Schemas["ProbeRequest"];
    const info = fakeMediaInfos[path];
    return info === undefined
      ? apiErrorResponse(`入力ファイルが存在しません: ${path}`)
      : HttpResponse.json(info);
  }),
];

export const server = setupServer(...defaultHandlers);
