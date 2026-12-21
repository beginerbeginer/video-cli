import type { components } from "@/api/schema";

import operationsJson from "./operations.json";

type OperationSummary = components["schemas"]["OperationSummary"];
type OperationDetail = Pick<OperationSummary, "defaults" | "choices">;

// GET /api/operations の既定値と選択肢の写し（API の実際の応答を貼ったもの）。テストとストーリーで使う。
// JSON に置くのは、info の既定値が null で、TS では null を書けない（unicorn/no-null）ため。
const operationDetails: Partial<Record<string, OperationDetail>> = operationsJson;

// 見本に無い操作を渡したら、空の既定値で黙って進めずに落とす。見本の貼り忘れに気付けるようにする。
export function operationDetailOf(id: string): OperationDetail {
  const detail = operationDetails[id];
  if (detail === undefined) {
    throw new Error(`操作の見本がありません: ${id}`);
  }
  return detail;
}

export function operationSummaryOf(id: string, label = id, group = ""): OperationSummary {
  return { id, label, group, ...operationDetailOf(id) };
}
