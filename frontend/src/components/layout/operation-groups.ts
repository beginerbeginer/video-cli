import type { OperationGroup, OperationSummary } from "@/lib/api-types";

export interface GroupedOperations extends OperationGroup {
  operations: OperationSummary[];
}

export function groupOperations(
  operations: readonly OperationSummary[],
  groups: readonly OperationGroup[],
): GroupedOperations[] {
  // まとまりに入らない操作を「その他」にまとめて出す案もあるが、#88 で 15 操作すべてがどれかに入ることを
  // API 側のテストで固定するので、ここで受け皿を作ると、入れ忘れが画面で目立たなくなるだけになる。
  return groups
    .toSorted((a, b) => a.order - b.order)
    .map((group) => ({
      ...group,
      operations: operations.filter((operation) => operation.group === group.id),
    }))
    .filter((group) => group.operations.length > 0);
}
