# frontend

video-cli の新しい GUI（React + TypeScript + Vite + Tailwind CSS + shadcn/ui）。
API（FastAPI）とは HTTP だけでつながる。開発中は Vite の proxy で `/api` を `http://127.0.0.1:8000` に転送する。

## 使い方

```bash
cd frontend
nvm use            # .nvmrc の Node（LTS）に合わせる
npm install        # Git フック（lefthook）もここで入る
npm run dev        # 開発サーバー
```

| コマンド                  | 内容                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run dev`             | 開発サーバー（`/api` は 127.0.0.1:8000 に転送）                                                   |
| `npm run build`           | 型チェックしてから本番ビルド（`dist/`）                                                           |
| `npm run lint`            | ESLint（警告も 0 件でないと失敗: `--max-warnings 0`）                                             |
| `npm run lint:fix`        | ESLint の自動修正                                                                                 |
| `npm run typecheck`       | TypeScript の型チェック（`tsc -b`）                                                               |
| `npm run format`          | Prettier で整形                                                                                   |
| `npm run format:check`    | 整形されているかの確認                                                                            |
| `npm test`                | Vitest + Testing Library                                                                          |
| `npm run storybook`       | Storybook（http://localhost:6006）                                                                |
| `npm run build-storybook` | Storybook の静的ビルド（`storybook-static/`）                                                     |
| `npm run gen:api`         | API の OpenAPI と型を作り直す（下の「API の型」）                                                 |
| `npm run analyze`         | ビルドして、中身の大きさのツリーマップ（`stats.html`）を作る（下の「ビルドの中身の大きさ」）      |
| `npm run e2e`             | E2E のスモークテスト（Playwright）。先に `npm run build` しておく（下の「E2E のスモークテスト」） |

## ビルドの中身の大きさ（`npm run analyze`）

どのパッケージやファイルがビルドを大きくしているかを、ツリーマップで確かめる。

```bash
cd frontend
npm run analyze
```

- `vite build --mode analyze` でビルドし、`frontend/stats.html` を作る。ブラウザで開くと、四角の大きさが中身の大きさになる
- 大きさは、そのまま・gzip・brotli の 3 つで見られる（ツリーマップの上で切り替える）
- ブラウザは自動では開かない（CI やクラウドの環境にはブラウザが無いため）
- `stats.html` はビルドのたびに変わるので、コミットしない（`.gitignore` に入れている）
- いつもの `npm run build` では作らない（遅くなり、配信に要らないファイルもできるため）
- `dist/` も作り直すので、`uv run video-gui` で配信する画面も、このビルドのものになる

## E2E のスモークテスト（`npm run e2e`）

ビルドした画面・API サーバー・ffmpeg を通しで動かす（`e2e/smoke.e2e.ts`）。確かめることの一覧は、リポジトリ直下の README の「E2E のスモークテスト」にある。

```bash
cd frontend
npx playwright install chromium   # 初回だけ
npm run build
npm run e2e
```

- 設定は `playwright.config.ts`。API サーバー（`uv run video-gui --no-browser --port 8765`）は Playwright が起動し、終わったら止める。すでに 8765 番で動いていれば、手元ではそれを使う
- ファイル名は `*.e2e.ts` にする。`*.test.ts` や `*.spec.ts` にすると、`npm test`（Vitest）が拾ってしまう
- 失敗すると、`test-results/` に画面の記録（trace）が残る。`npx playwright show-trace <trace.zip>` で開ける
- `e2e/` も、ほかのコードと同じ ESLint・TypeScript の設定で確かめる（`tsconfig.node.json`）

## API の型と呼び出し

API の型は、FastAPI が出す OpenAPI から `openapi-typescript` で生成する。手で書かない。

```bash
cd frontend
npm run gen:api   # uv が要る（リポジトリ直下の Python の環境を使う）
```

`npm run gen:api` は次の 2 つを順に行う。どちらの出力もコミットする。

1. リポジトリ直下で `uv run python -m api.export_openapi` を動かし、`create_app().openapi()` を `frontend/openapi.json` に書き出す
2. `openapi-typescript` で `openapi.json` から `src/api/schema.d.ts` を生成する

API（`api/`）を変えたら、必ず `npm run gen:api` を実行して、両方のファイルをコミットする。作り直し忘れはテストで気付ける。

| 食い違い                                | 気付くテスト                                      |
| --------------------------------------- | ------------------------------------------------- |
| API と `openapi.json`                   | `uv run pytest`（`tests/test_export_openapi.py`） |
| `openapi.json` と `src/api/schema.d.ts` | `npm test`（`config-tests/api-schema.test.ts`）   |

- 生成したファイルは Prettier と ESLint の対象から外している（`.prettierignore`・`eslint.config.ts`）
- 部品に渡す型は `src/lib/api-types.ts` で、生成した型に名前を付けて使う
- `openapi-typescript` は TypeScript 5 を peer に求めるが、このリポジトリは TypeScript 6 なので、`package.json` の `overrides` でこのリポジトリの TypeScript を使わせている

### 呼び出し

- API は `src/api/client.ts` の `apiClient`（`openapi-fetch`）で呼ぶ。パスと本文・レスポンスに型が付く
- POST・PUT・PATCH・DELETE には、本文が無くても必ず `Content-Type: application/json` を付ける（クライアントの共通設定で付ける）。API は JSON 以外の本文をメソッドで判定して 415 で断るため（#85）。キャンセルのような本文の無い POST も対象
- 画面からは TanStack Query で呼ぶ。クエリは `src/api/queries.ts` にまとめる
- テストでは MSW（`src/test/msw-server.ts`）で API をモックする。既定は「ffmpeg も ffprobe もある」状態で、テストごとに `server.use(...)` で上書きする。用意していない API を呼ぶとテストが落ちる

### ファイル選択（#94）

部品（`PathField`・`FileBrowserDialog`・`MediaInfoPanel`）を API につないだものは `src/app/files/` に置く。各操作のフォームからはここを使う。

| 使うもの          | 用途                                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| `FilePickerField` | パスの入力欄 +「参照」。`mode` は `open`（入力ファイル）か `save`（出力先） |
| `FileBrowser`     | ダイアログだけ。複数選択（concat）はこれを `mode="multiple"` で使う         |
| `useMediaInfo`    | `/api/probe` の結果を `MediaInfoPanel` の状態にする                         |

- 最後に開けたフォルダを localStorage（`video-cli:last-folder`）に覚え、次はそこから始める。入力欄ごとには分けず、すべての入力欄で共有する
- テストの MSW には、Storybook と同じ見本（`src/components/files/fixtures/`）で小さなファイルシステムを用意している（`/home/user` の下に `videos`）

## 厳しくしている設定

このあと書くコードはすべてこの設定の上で書く。ルールに引っかかったときは、ルールを外さずにコードを直す。

### TypeScript（`tsconfig.strict.json`、app と node の両方が継承）

- `strict`
- `noUncheckedIndexedAccess`（配列・辞書の要素は `undefined` かもしれないものとして扱う）
- `exactOptionalPropertyTypes`（省略可能なプロパティに `undefined` を明示的に入れられない）
- `noImplicitOverride` / `noImplicitReturns` / `noPropertyAccessFromIndexSignature`
- `noFallthroughCasesInSwitch` / `noUnusedLocals` / `noUnusedParameters`
- `allowUnreachableCode: false` / `allowUnusedLabels: false`
- `forceConsistentCasingInFileNames` / `noUncheckedSideEffectImports`
- `erasableSyntaxOnly`（`enum` など、型を消すだけでは JS にならない構文を禁止）
- `verbatimModuleSyntax` / `isolatedModules` / `allowJs: false`

### ESLint（`eslint.config.ts`）

- `typescript-eslint` の `strictTypeChecked` と `stylisticTypeChecked`（`projectService` で型情報を使う）
  - `any`・非 null アサーション（`!`）を禁止
  - `@ts-ignore` / `@ts-nocheck` を禁止。`@ts-expect-error` は 10 文字以上の説明つきのときだけ許す
  - 型の import は `import type` にそろえる（`consistent-type-imports`、`consistent-type-specifier-style`）
  - 追加: `switch-exhaustiveness-check`、`strict-boolean-expressions`、`prefer-readonly`、`require-array-sort-compare`、`consistent-type-exports`、`no-import-type-side-effects`
- import（`eslint-plugin-import-x` + TypeScript リゾルバ）
  - 順番とグループ分けを強制し、`--fix` で並べ替える（組み込み → 外部 → `@/` → 相対 → 型。グループ間は空行、各グループ内はアルファベット順）
  - 重複・循環参照・自分自身の import・存在しないパス・`package.json` に無いパッケージ・無駄なパス区切りを禁止
- React: `@eslint-react` の `strict-type-checked`、`react-hooks` の `recommended-latest`、`react-refresh`
- アクセシビリティ: `eslint-plugin-jsx-a11y-x` の `strict`
- `eslint-plugin-unicorn` の `recommended`
- ストーリー（`*.stories.tsx`）と `.storybook/main.ts`: `eslint-plugin-storybook` の `flat/recommended`（`.storybook/preview.tsx` にも React のルールを効かせる）
- テストファイル（`*.test.ts(x)`）だけ: `@vitest/eslint-plugin`、`eslint-plugin-testing-library`、`eslint-plugin-jest-dom`
- `console`・`debugger`・`alert` を禁止
- 使われていない `eslint-disable` コメントもエラーにする
- 見た目のルールは `eslint-config-prettier` で切り、整形は Prettier に任せる

`config-tests/` に、「import の順番を崩す」「`any` を書く」などの見本（`fixtures/`）を置き、それが実際にエラーになることを `npm test` で確かめている。

### 整形（Prettier）

- `prettier-plugin-tailwindcss` で Tailwind のクラス順をそろえる（`cn()` / `cva()` / `clsx()` の中も対象）

## 書いた時点で自動でチェックされる仕組み

| タイミング                 | 仕組み                                                          | 内容                                                                           |
| -------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| エディタで保存したとき     | `.vscode/settings.json`（推奨拡張は `.vscode/extensions.json`） | Prettier で整形し、ESLint の自動修正をかける                                   |
| Claude Code が編集した直後 | `.claude/settings.json` の PostToolUse フック                   | Prettier と `eslint --fix` をかけ、直しきれない違反を Claude に返す            |
| コミットするとき           | `lefthook.yml`（リポジトリ直下）                                | ステージしたファイルに `eslint --fix` と Prettier。TS を変えたときは型チェック |
| push / PR                  | `.github/workflows/frontend.yml`                                | `lint` → `typecheck` → `format:check` → `test` → `build` → `build-storybook`   |
| push / PR                  | `.github/workflows/e2e.yml`                                     | ffmpeg を入れ、`build` → `e2e`（`frontend/` 以外を変えたときも動く）           |

## 開発の流れ: 部品を Storybook で先に作り、あとで画面に組み込む

UI は次の順番で作ります。

1. **作る部品を決める**: Storybook の「はじめに / コンポーネント一覧」に「予定」として載せる
   （データは `src/docs/component-catalog.ts`）
2. **部品を Storybook で作る**: ストーリーを書き、状態ごとの見た目とテストを固める。
   できたら一覧の状態を「作成済み」にする
3. **画面で組み合わせる**: 画面側の issue で、部品を組み合わせて API とつなぐ。
   組み込んだら一覧の状態を「画面で使用中」にする

### 部品と画面の役割分担

|                | 部品（`src/components/`）                               | 画面（画面側の issue で作る）    |
| -------------- | ------------------------------------------------------- | -------------------------------- |
| 担当           | 表示だけ                                                | データの取得と、部品の組み合わせ |
| データ         | **props で受け取る**                                    | API から取って部品に渡す         |
| API の呼び出し | **しない**（`fetch` や TanStack Query を使わない）      | する                             |
| 操作の結果     | `onSelect` や `onCancel` などのコールバックで親に伝える | コールバックを受けて API を呼ぶ  |

部品が API を呼ばないので、Storybook では props を変えるだけで
「読み込み中」「エラー」などの状態をすべて再現できます。

## ストーリーの書き方の決まり

### ファイルの置き場所と命名

- ストーリーは部品と同じフォルダに `部品名.stories.tsx` で置く
  - 例: `src/components/ui/button.tsx` → `src/components/ui/button.stories.tsx`
- `meta.title` は `分類/部品名`（例: `UI/Button`）
- ストーリーの export 名は英語の PascalCase、画面に出す名前は `name` で日本語にする
  （export 名はストーリーの URL の ID になるので、英語にしておくとリンクが壊れにくい）

```tsx
export const Loading: Story = {
  name: "読み込み中",
  args: { loading: true },
};
```

### 用意する状態

部品ごとに、意味のある状態をストーリーにします。当てはまらない状態は作らなくてかまいません。

| 状態       | 例                                                                                    |
| ---------- | ------------------------------------------------------------------------------------- |
| 通常       | `Default` / `name: "通常"`                                                            |
| 読み込み中 | `Loading`                                                                             |
| 空         | `Empty`（一覧が 0 件など）                                                            |
| エラー     | `WithError`（エラーメッセージの表示。`Error` はグローバルと名前がぶつかるので避ける） |
| 長い文字列 | `LongText`（長いファイル名・パス・ログ）                                              |
| ダーク     | `Dark`（`globals: { theme: "ダーク" }`）                                              |
| スマホ幅   | `Mobile`（`globals: { viewport: { value: "mobile", isRotated: false } }`）            |

ライト / ダークと PC 幅 / スマホ幅は、Storybook のツールバーからも切り替えられます。

### ストーリーはそのままテストになる

`src/stories.test.tsx` が `src/**/*.stories.tsx` をすべて集め、
各ストーリーを描画して `play` 関数を実行します（portable stories）。
ストーリーを書けば、テストへの登録は不要です。

操作の結果は `play` 関数で確かめます。

```tsx
export const Default: Story = {
  name: "通常",
  args: { onClick: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "実行" }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};
```

TDD は次の順番で進めます。

1. Red: 状態のストーリーと、期待する結果を書いた `play` 関数を先に書き、`npm test` で失敗を確かめる
2. Green: 部品を実装して `npm test` を通す
3. Refactor: `npm test` が green のまま整える

`play` で書きにくい細かい振る舞い（関数の分岐など）は、従来どおり `*.test.tsx` に書きます。

### 色（成功・警告）

見た目は shadcn/ui の neutral（白黒）で、アクセントの色は足さない。
状態を伝える色だけを `src/index.css` に、`--destructive` と同じ流儀でライトとダークの両方に置いている（#107）。

| 変数                                 | Tailwind のクラス                 | 使う場面                   |
| ------------------------------------ | --------------------------------- | -------------------------- |
| `--destructive`                      | `text-destructive` など           | 入力のエラー、失敗         |
| `--success` / `--success-foreground` | `text-success`、`bg-success` など | ジョブの完了（#108）       |
| `--warning` / `--warning-foreground` | `text-warning`、`bg-warning` など | 出力ファイルの上書きの警告 |

- 背景や枠は、変数を増やさずに透明度で作る（例: `bg-warning/10`、`border-warning/40`）
- `--success` と `--warning` は文字にも使えるよう、ライトでは白の背景に対して 4.5:1 を超える濃さにしている
- `-foreground` は、`bg-success` などで塗った上に置く文字の色

### アクセシビリティ

Storybook の「Accessibility」パネル（addon-a11y）で、ストーリーごとに違反がないか確認してください。
