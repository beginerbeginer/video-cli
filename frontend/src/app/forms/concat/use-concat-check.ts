import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/api/client";
import { parseFieldErrors } from "@/api/field-errors";
import type { ApiFieldError } from "@/api/field-errors";
import type { components } from "@/api/schema";

type ConcatCheckResponse = components["schemas"]["ConcatCheckResponse"];

export type ConcatCheckState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; check: ConcatCheckResponse }
  | { status: "invalid"; errors: ApiFieldError[] }
  | { status: "failed"; message: string };

type ConcatCheckOutcome =
  { status: "ready"; check: ConcatCheckResponse } | { status: "invalid"; errors: ApiFieldError[] };

async function fetchConcatCheck(paths: readonly string[]): Promise<ConcatCheckOutcome> {
  const { data, error, response } = await apiClient.POST("/api/concat/check", {
    body: { input_files: [...paths] },
  });
  if (data !== undefined) {
    return { status: "ready", check: data };
  }
  const errors = parseFieldErrors(error);
  // 入力の誤り（422・範囲の外の 403）は、どの行が悪いかを出すための値として返す。
  // Why not queries.ts の unwrap を使う: 項目名（input_files.N）を捨ててしまい、行の横に出せない。
  if ((response.status === 422 || response.status === 403) && errors.length > 0) {
    return { status: "invalid", errors };
  }
  throw new Error(
    errors[0]?.message ?? `結合の方法を確かめられませんでした（HTTP ${String(response.status)}）。`,
  );
}

/**
結合する順のパスが変わるたびに /api/concat/check を呼び、結合の方法と違いを返す。
Why not preview のように打ち終わりを待つ: 一覧は追加・並べ替え・削除のボタンでしか変わらず、途中の値が無い。
*/
export function useConcatCheck(paths: readonly string[], isEnabled: boolean): ConcatCheckState {
  const query = useQuery({
    queryKey: ["concat-check", paths],
    queryFn: () => fetchConcatCheck(paths),
    enabled: isEnabled,
    retry: false,
  });
  if (!isEnabled) {
    return { status: "idle" };
  }
  if (query.isPending) {
    return { status: "loading" };
  }
  if (query.isError) {
    return { status: "failed", message: query.error.message };
  }
  return query.data;
}
