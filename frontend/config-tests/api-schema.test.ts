// @vitest-environment node
import { readFile } from "node:fs/promises";
import path from "node:path";

import openapiTS, { astToString, COMMENT_HEADER } from "openapi-typescript";

const FRONTEND_ROOT = path.resolve(import.meta.dirname, "..");
// openapi-typescript は初回に Redocly の設定を読むので、既定の 5 秒では足りないことがある。
const GENERATE_TIMEOUT_MS = 30_000;

describe("API の型", { timeout: GENERATE_TIMEOUT_MS }, () => {
  // openapi.json と API の一致は Python のテスト（tests/test_export_openapi.py）で確かめる。
  // ここでは、openapi.json だけ作り直して型の生成を忘れる事故を防ぐ。
  it("コミット済みの schema.d.ts は openapi.json から生成したものと一致する", async () => {
    // Arrange
    const schemaUrl = new URL(`file://${path.join(FRONTEND_ROOT, "openapi.json")}`);
    const committed = await readFile(path.join(FRONTEND_ROOT, "src/api/schema.d.ts"), "utf8");

    // Act
    const generated = COMMENT_HEADER + astToString(await openapiTS(schemaUrl));

    // Assert
    expect(committed, "frontend で `npm run gen:api` を実行して型を作り直してください").toBe(
      generated,
    );
  });
});
