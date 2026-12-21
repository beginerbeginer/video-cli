import { useQuery } from "@tanstack/react-query";

import { probeQuery } from "@/api/queries";
import type { MediaInfoState } from "@/components/files/MediaInfoPanel";

import { useDebouncedValue } from "./use-debounced-value";

import type { PathSource } from "./FilePickerField";

// 打ち終わったとみなすまでの時間。1 文字ごとに問い合わせると、途中のパスで「存在しません」が出続ける。
export const TYPING_DELAY_MS = 400;

// /api/probe の結果を MediaInfoPanel の状態にする。パスが空なら、まだ何も選んでいないので undefined を返す。
export function useMediaInfo(path: string): MediaInfoState | undefined {
  const probe = useQuery({ ...probeQuery(path), enabled: path !== "" });
  if (path === "") {
    return undefined;
  }
  if (probe.isError) {
    return { status: "error", message: probe.error.message };
  }
  return probe.data === undefined ? { status: "loading" } : { status: "ready", info: probe.data };
}

// 入力ファイルの欄の値からメディア情報を引く。ダイアログで選んだパスは打ち終わりを待たずに問い合わせる。
export function useInputMediaInfo(path: string, source: PathSource): MediaInfoState | undefined {
  const typedPath = useDebouncedValue(path, TYPING_DELAY_MS);
  return useMediaInfo((source === "browsed" ? path : typedPath).trim());
}
