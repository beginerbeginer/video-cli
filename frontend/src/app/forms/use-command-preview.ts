import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { apiClient } from "@/api/client";
import { parseFieldErrors } from "@/api/field-errors";
import type { ApiFieldError } from "@/api/field-errors";
import { useDebouncedValue } from "@/app/files/use-debounced-value";

// preview に送る params。concat の input_files はパスの配列なので、文字列の値（FormValues）だけでなく配列も受ける。
export type PreviewParameters = Readonly<Record<string, string | readonly string[]>>;

// 打ち終わったとみなすまでの時間。1 文字ごとに呼ぶと、打っている途中の値（"2." など）でエラーが出たり消えたりする。
export const PREVIEW_DELAY_MS = 400;

interface ReadyPreview {
  status: "ready";
  commandText: string;
  doesOutputExist: boolean;
  // 実際にできるファイルと、そのうちすでにあるもの。連番で書き出す操作では、出力ファイルの欄の名前と違う。
  outputFiles: readonly string[];
  existingOutputFiles: readonly string[];
}

export type PreviewState =
  | ReadyPreview
  | { status: "idle" }
  | { status: "loading" }
  | { status: "invalid"; errors: ApiFieldError[] }
  | { status: "failed"; message: string };

export const PREVIEW_QUERY_KEY = ["preview"] as const;

type PreviewOutcome = ReadyPreview | { status: "invalid"; errors: ApiFieldError[] };

async function fetchPreview(
  operation: string,
  parameters: PreviewParameters,
): Promise<PreviewOutcome> {
  const { data, error, response } = await apiClient.POST("/api/operations/{operation}/preview", {
    params: { path: { operation } },
    body: { params: parameters },
  });
  if (data !== undefined) {
    return {
      status: "ready",
      commandText: data.command_text,
      doesOutputExist: data.output_exists,
      outputFiles: data.output_files,
      existingOutputFiles: data.existing_output_files,
    };
  }
  const errors = parseFieldErrors(error);
  // 入力の誤り（422）はエラーとして投げずに、項目の横に出すための値として返す。
  if (response.status === 422 && errors.length > 0) {
    return { status: "invalid", errors };
  }
  throw new Error(
    errors[0]?.message ?? `コマンドを作れませんでした（HTTP ${String(response.status)}）。`,
  );
}

/**
入力が変わるたびに、少し待ってから preview を呼び、生成されるコマンドを返す。
待っているあいだと問い合わせ中は loading を返す。前の値のコマンドを出したままにすると、今の値のコマンドと読み違える。
*/
export function useCommandPreview(
  operation: string,
  parameters: PreviewParameters,
  isEnabled: boolean,
): PreviewState {
  // オブジェクトのまま待つと、描き直すたびに別のオブジェクトになって待ち直し続ける。文字列にして比べる。
  const key = JSON.stringify(parameters);
  const settledKey = useDebouncedValue(key, PREVIEW_DELAY_MS);
  const settledParameters = useMemo(
    () => JSON.parse(settledKey) as PreviewParameters,
    [settledKey],
  );
  const isSettled = settledKey === key;
  const query = useQuery({
    queryKey: [...PREVIEW_QUERY_KEY, operation, settledKey],
    queryFn: () => fetchPreview(operation, settledParameters),
    enabled: isEnabled && isSettled,
    retry: false,
  });

  if (!isEnabled) {
    return { status: "idle" };
  }
  if (!isSettled || query.isPending) {
    return { status: "loading" };
  }
  if (query.isError) {
    return { status: "failed", message: query.error.message };
  }
  return query.data;
}
