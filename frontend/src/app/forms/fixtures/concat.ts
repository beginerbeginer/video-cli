import type { components } from "@/api/schema";
import type { FsList, MediaInfo } from "@/lib/api-types";

import concatJson from "./concat.json";

type ConcatCheckResponse = components["schemas"]["ConcatCheckResponse"];

// concat の画面のテスト用の見本（API の実際の応答の形）。null を含むので JSON に置く（./index.ts と同じ理由）。
// JSON の "kind" や "strategy" は string と推論されるので、API の型へはここで 1 回だけ寄せる。
export const concatFolder = concatJson.folder as FsList;
export const concatMedia = concatJson.media as Record<keyof typeof concatJson.media, MediaInfo>;
export const concatChecks = concatJson.checks as Record<
  keyof typeof concatJson.checks,
  ConcatCheckResponse
>;
