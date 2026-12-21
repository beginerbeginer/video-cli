import { useQuery } from "@tanstack/react-query";

import { probeQuery } from "@/api/queries";
import type { MediaInfoState } from "@/components/files/MediaInfoPanel";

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
