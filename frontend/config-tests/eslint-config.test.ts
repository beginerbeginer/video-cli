// @vitest-environment node
import path from "node:path";

import eslintReact from "@eslint-react/eslint-plugin";
import { ESLint } from "eslint";

import type { Linter } from "eslint";

const FRONTEND_ROOT = path.resolve(import.meta.dirname, "..");
const FIXTURES_DIR = path.join(import.meta.dirname, "fixtures");
// 型情報つきの lint は初回に TypeScript のプロジェクトを読むので、既定の 5 秒では足りない。
const TYPED_LINT_TIMEOUT_MS = 60_000;

// fixtures は違反をわざと含むので普段の lint からは外している。ここでは ignore を切って直接当てる。
async function lintFixture(name: string, options: ESLint.Options = {}): Promise<ESLint.LintResult> {
  const eslint = new ESLint({ cwd: FRONTEND_ROOT, ignore: false, ...options });
  const [result] = await eslint.lintFiles([path.join(FIXTURES_DIR, name)]);
  if (result === undefined) {
    throw new Error(`${name} の lint 結果がありません`);
  }
  return result;
}

function ruleIdsOf(result: ESLint.LintResult): (string | null)[] {
  return result.messages.map((message) => message.ruleId);
}

describe("eslint の設定", { timeout: TYPED_LINT_TIMEOUT_MS }, () => {
  it("決まりどおりに書いたファイルは警告もエラーも出ない", async () => {
    // Arrange / Act
    const result = await lintFixture("valid.ts");

    // Assert
    expect(result.messages).toStrictEqual([]);
  });

  it("import の順番を崩すと import-x/order のエラーになる", async () => {
    // Arrange / Act
    const result = await lintFixture("unordered-imports.ts");

    // Assert
    expect(ruleIdsOf(result)).toContain("import-x/order");
    expect(result.errorCount).toBeGreaterThan(0);
  });

  it("import の順番の崩れは --fix で組み込みモジュールが先頭に並び直る", async () => {
    // Arrange / Act
    const result = await lintFixture("unordered-imports.ts", { fix: true });

    // Assert
    expect(result.output).toMatch(
      /^import path from "node:path";\n\nimport \{ useState \} from "react";/,
    );
  });

  it("any を書くと no-explicit-any のエラーになる", async () => {
    // Arrange / Act
    const result = await lintFixture("explicit-any.ts");

    // Assert
    expect(ruleIdsOf(result)).toContain("@typescript-eslint/no-explicit-any");
  });

  it("非 null アサーションを書くと no-non-null-assertion のエラーになる", async () => {
    // Arrange / Act
    const result = await lintFixture("non-null-assertion.ts");

    // Assert
    expect(ruleIdsOf(result)).toContain("@typescript-eslint/no-non-null-assertion");
  });

  it("@ts-ignore を書くと ban-ts-comment のエラーになる", async () => {
    // Arrange / Act
    const result = await lintFixture("ts-ignore.ts");

    // Assert
    expect(ruleIdsOf(result)).toContain("@typescript-eslint/ban-ts-comment");
  });

  it("console を書くと no-console のエラーになる", async () => {
    // Arrange / Act
    const result = await lintFixture("console.ts");

    // Assert
    expect(ruleIdsOf(result)).toContain("no-console");
    expect(result.warningCount).toBe(0);
  });
});

// React のルールは src の下にしか効かないので、src に実在するファイルのパスを借りて中身だけ差し替える。
// Why not fixtures を src の下に置く: 型情報つきの lint は tsconfig に含まれるファイルしか読めず、
// 違反をわざと含む見本を src に置くと、tsc やビルドの対象にも入ってしまう。
const REACT_FILE_PATH = "src/main.tsx";

async function lintReactCode(code: string): Promise<ESLint.LintResult> {
  const eslint = new ESLint({ cwd: FRONTEND_ROOT });
  const [result] = await eslint.lintText(code, { filePath: REACT_FILE_PATH });
  if (result === undefined) {
    throw new Error("lint 結果がありません");
  }
  return result;
}

const ESLINT_REACT_PREFIX = "@eslint-react/";
// `x-` で始まる名前は同じルールの別名なので、数えない。
const ALIAS_PREFIX = "x-";

const RULES_OUTSIDE_STRICT = [
  "globals",
  "immutability",
  "refs",
  "no-duplicate-key",
  "no-unused-state",
  "no-missing-component-display-name",
  "no-missing-context-display-name",
  "dom-no-string-style-prop",
  "dom-no-unknown-property",
  "no-implicit-children",
  "no-implicit-key",
  "no-implicit-ref",
] as const;

function eslintReactRuleNames(): string[] {
  return Object.keys(eslintReact.rules ?? {})
    .filter((name) => !name.startsWith(ALIAS_PREFIX))
    .map((name) => `${ESLINT_REACT_PREFIX}${name}`);
}

function severityOf(entry: Linter.RuleEntry | undefined): Linter.Severity | undefined {
  if (entry === undefined) {
    return undefined;
  }
  const level = Array.isArray(entry) ? entry[0] : entry;
  if (level === "error") {
    return 2;
  }
  if (level === "warn") {
    return 1;
  }
  if (level === "off") {
    return 0;
  }
  return level;
}

describe("React のルールと名前のルール", { timeout: TYPED_LINT_TIMEOUT_MS }, () => {
  it("useRef の変数を inputRef と名付けても違反にならない", async () => {
    // Arrange
    const code = [
      'import { useRef } from "react";',
      "",
      "export function Probe() {",
      "  const inputRef = useRef<HTMLInputElement>(null);",
      '  return <input ref={inputRef} aria-label="入力" />;',
      "}",
      "",
    ].join("\n");

    // Act
    const result = await lintReactCode(code);

    // Assert
    expect(result.messages).toStrictEqual([]);
  });

  it("ref 以外の略語の btn は今までどおり name-replacements の違反になる", async () => {
    // Arrange
    const code = ["const btn = 1;", "", "export const usage = btn;", ""].join("\n");

    // Act
    const result = await lintReactCode(code);

    // Assert
    expect(ruleIdsOf(result)).toStrictEqual(["unicorn/name-replacements"]);
  });

  it("ref 以外の略語の e は今までどおり name-replacements の違反になる", async () => {
    // Arrange
    const code = ["export function handle(e: Event) {", "  return e.type;", "}", ""].join("\n");

    // Act
    const result = await lintReactCode(code);

    // Assert
    expect(ruleIdsOf(result)).toStrictEqual(["unicorn/name-replacements"]);
  });

  it("@eslint-react の 87 のルールがすべて効いている", async () => {
    // Arrange
    const eslint = new ESLint({ cwd: FRONTEND_ROOT });
    const ruleNames = eslintReactRuleNames();

    // Act
    const config = (await eslint.calculateConfigForFile(REACT_FILE_PATH)) as Linter.Config;
    const notOn = ruleNames.filter((name) => (severityOf(config.rules?.[name]) ?? 0) === 0);

    // Assert
    expect(ruleNames).toHaveLength(87);
    expect(notOn).toStrictEqual([]);
  });

  it("strict-type-checked に入っていない 12 のルールは error で効いている", async () => {
    // Arrange
    const eslint = new ESLint({ cwd: FRONTEND_ROOT });

    // Act
    const config = (await eslint.calculateConfigForFile(REACT_FILE_PATH)) as Linter.Config;
    const notError = RULES_OUTSIDE_STRICT.filter(
      (name) => severityOf(config.rules?.[`${ESLINT_REACT_PREFIX}${name}`]) !== 2,
    );

    // Assert
    expect(notError).toStrictEqual([]);
  });

  it("displayName の無い Context を作ると no-missing-context-display-name の違反になる", async () => {
    // Arrange
    const code = [
      'import { createContext } from "react";',
      "",
      "export const ThemeContext = createContext(0);",
      "",
    ].join("\n");

    // Act
    const result = await lintReactCode(code);

    // Assert
    expect(ruleIdsOf(result)).toContain("@eslint-react/no-missing-context-display-name");
  });
});
