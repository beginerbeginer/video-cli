/**
仮の入り口: URL の ?job=<id> で、すでに始まっているジョブを実行パネルで追う。
フォーム（#96）ができるまで、画面でパネルの動きを確かめるためだけに置く。#96 でこのファイルと App の 1 行を外す。
Why not 仮の「実行する」ボタンを置く: 操作ごとのパラメータを画面に持つことになり、#96 のフォームと二重になる。
*/
export function jobIdFromSearch(search: string): string | undefined {
  const jobId = new URLSearchParams(search).get("job");
  return jobId === null || jobId === "" ? undefined : jobId;
}
