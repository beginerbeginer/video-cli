import { QueryClient } from "@tanstack/react-query";

export interface QueryClientOptions {
  // テストでは失敗をすぐ画面に出したいので切る。画面では既定（3 回）のまま、一時的な失敗を吸収する。
  retry?: boolean;
}

export function createQueryClient({ retry }: QueryClientOptions = {}) {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 操作の一覧や ffmpeg の有無は、使っている間に変わらない。ウィンドウに戻るたびに取り直すと、
        // 「もう一度確かめる」を押していないのに警告が出たり消えたりする。
        refetchOnWindowFocus: false,
        ...(retry !== undefined && { retry }),
      },
    },
  });
}
