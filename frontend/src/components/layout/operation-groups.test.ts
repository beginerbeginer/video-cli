import type { OperationGroup, OperationSummary } from "@/lib/api-types";

import { groupOperations } from "./operation-groups";

const groups: OperationGroup[] = [
  { id: "audio", label: "音声", order: 3 },
  { id: "cut_join", label: "切る・つなぐ", order: 1 },
  { id: "info", label: "情報", order: 5 },
];

describe("groupOperations", () => {
  it("まとまりを order の順に並べ、各まとまりに操作を受け取った順で入れる", () => {
    // Arrange
    const operations: OperationSummary[] = [
      { id: "trim", label: "動画を切り出す", group: "cut_join" },
      { id: "volume", label: "音量を調整する", group: "audio" },
      { id: "concat", label: "動画を結合する", group: "cut_join" },
      { id: "info", label: "動画情報を確認する", group: "info" },
    ];

    // Act
    const result = groupOperations(operations, groups);

    // Assert
    expect(result.map((g) => [g.id, g.operations.map((o) => o.id)])).toStrictEqual([
      ["cut_join", ["trim", "concat"]],
      ["audio", ["volume"]],
      ["info", ["info"]],
    ]);
  });

  it("操作が 1 つも無いまとまりは出さない", () => {
    const operations: OperationSummary[] = [
      { id: "trim", label: "動画を切り出す", group: "cut_join" },
    ];

    const result = groupOperations(operations, groups);

    expect(result.map((g) => g.id)).toStrictEqual(["cut_join"]);
  });

  it("どのまとまりにも属さない操作は出さない", () => {
    const operations: OperationSummary[] = [{ id: "exit", label: "終了する", group: "unknown" }];

    const result = groupOperations(operations, groups);

    expect(result).toStrictEqual([]);
  });
});
