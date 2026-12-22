# video-cli

FFmpeg をラップしたシンプルな動画処理ツール。ターミナルで使う CLI と、ブラウザで使う GUI がある。どちらも同じ操作ができる。

## 機能

| 操作 | 説明 |
|------|------|
| trim | 動画を指定した時間範囲で切り出す |
| concat | 複数の動画を結合する（互換あり: copy / 互換なし: 再エンコード） |
| resize | 動画の解像度を変更する |
| volume | 音量を調整する |
| audio_extract | 動画から音声を抽出する |
| thumbnail | 指定秒数のフレームを画像として保存する |
| gif | 動画を GIF に変換する |
| speed | 動画の再生速度を変更する（0.25x〜4.0x） |
| mute | 動画から音声を削除する |
| convert | 動画のフォーマットを変換する（再エンコードなし） |
| rotate | 動画を回転・反転する |
| info | 動画の情報（解像度・コーデック・長さ等）を表示する |
| crop | 動画の指定範囲を切り出す |
| compress | 画質（CRF）を選んで動画を圧縮する |
| fps | 動画のフレームレートを変更する |

## 前提条件

- Python 3.10 以上
- [uv](https://github.com/astral-sh/uv) がインストール済み
- ffmpeg / ffprobe がインストール済みで PATH が通っていること

```bash
brew install ffmpeg
```

## セットアップ

```bash
git clone <repository>
cd video-cli
uv sync
```

## 使い方

```bash
uv run python main.py
```

メニューに従って操作を選択し、ファイルパスや時間を入力する。

### ドライラン

レビュー画面で「ドライランする」を選ぶと、FFmpeg コマンドの確認だけ行い実行しない。

## GUI（React）で使う

ブラウザで操作する GUI。普段使いは、画面をビルドしておけば `uv run video-gui` の 1 コマンドで起動できる。画面を直すときは、API サーバー（FastAPI）と画面の開発サーバー（Vite）を別々のターミナルで起動する。

### 前提

- Node.js 26.13.0 以上（`frontend/.nvmrc` のバージョン）
  - `frontend/.npmrc` で `engine-strict=true` にしているので、古い Node.js では `npm ci` が `EBADENGINE` で止まる
  - nvm を使っている場合は、リポジトリ直下で `nvm use "$(cat frontend/.nvmrc)"` を打つと `.nvmrc` のバージョンに切り替わる
- [uv](https://github.com/astral-sh/uv)
- ffmpeg / ffprobe（CLI と同じ）

### 初回だけ行う準備

このあとのコマンドは、どれもリポジトリ直下で打つ。`frontend` には `cd` せず、`npm --prefix frontend` で `frontend` のコマンドを動かす（続けて打っても、今いるフォルダがずれない）。

Python の依存を入れる。

```bash
uv sync
```

画面の依存を入れる。

```bash
npm --prefix frontend ci
```

このとき、コミット時のチェック（lefthook）も Git フックとして入る（`package.json` の `prepare` で `lefthook install` が走る）。`lefthook install` を別に打つ必要はない。

### 起動（普段使い）

1. 画面をビルドする（画面のコードが変わったときだけ、もう一度行う）

   ```bash
   npm --prefix frontend run build
   ```

2. 起動する

   ```bash
   uv run video-gui
   ```

   - サーバーが http://127.0.0.1:8000 で動き、ブラウザが自動で開く。開きたくないときは `uv run video-gui --no-browser` で起動する
   - API サーバーが、ビルドした画面（`frontend/dist`）も配信する。ビルドしていないと、http://127.0.0.1:8000 にビルドするよう案内が出る（上の 1 を行う）
   - ポートが使われていると、起動せずにメッセージを出して終わる。`uv run video-gui --port 8001` のように別のポートを指定する

### 起動（開発時）

画面のコードを直しながら確かめるときは、変更がすぐ反映される開発サーバーを使う。ターミナルを 2 つ使う。

1. 1 つ目のターミナルで、API サーバーを起動する

   ```bash
   uv run video-gui --no-browser
   ```

   - http://127.0.0.1:8000 で動く。画面は開発サーバーのほうで開くので、`--no-browser` でブラウザを開かないようにする
   - http://127.0.0.1:8000/docs で API の一覧を見られる
   - ポートを変えるときは `uv run video-gui --port 8001` のように指定する（ただし画面の開発サーバーは 8000 番に中継するので、普段は変えない）

2. 2 つ目のターミナルで、画面を起動する

   ```bash
   npm --prefix frontend run dev
   ```

3. ブラウザで、2 つ目のターミナルに表示された URL（`Local:` の行。通常は http://localhost:5173/ ）を開く

画面から `/api` へのリクエストは、開発サーバーが API サーバー（http://127.0.0.1:8000）へ中継する。そのため、API サーバーを先に起動しておく。

### 部品の一覧（Storybook）

画面の部品を、画面に組み込む前に 1 つずつ確かめられる。

```bash
npm --prefix frontend run storybook
```

ブラウザで、表示された URL（通常は http://localhost:6006/ ）を開く。Storybook だけなら API サーバーは要らない。

### 画面の使い方

1. 左のサイドバーで、操作（「動画を切り出す」など）を選ぶ
2. 「入力ファイル」の「参照…」で、動画を選ぶ（ダブルクリックで決まる）。パスを直接打ってもよい
   - 選ぶと、動画の情報（解像度・長さなど）が出る。出力ファイルの名前も提案される（例: `旅行.mp4` → `旅行-trimmed.mp4`）
3. 設定の欄に値を入れる
   - 範囲の外の値や、形の違う値を入れると、その項目の横にエラーが出る。直すまで実行できない
   - 出力ファイルがすでにあると警告が出る。「上書きする」か「別の名前にする」を選ぶ
4. 「ffmpeg コマンド」の欄で、実行するコマンドを確かめてから「実行する」を押す
5. 右の実行パネルに、進み具合（%）・残りの時間の目安・ffmpeg のログが出る
   - 途中でやめるときは「キャンセル」を押す。途中まで書かれた出力ファイルは消える
   - 終わったら「この出力で続ける」で、出力ファイルを次の操作の入力にできる

動画の結合（concat）は、動画を 2 本以上選び、並べ替えてから実行する。互換性（解像度・コーデックなど）がそろっていれば再エンコードせずにつなぐ。

### 終了

起動したターミナル（開発時は両方）で `Ctrl+C` を押す。

### 開発に便利なコマンド

リポジトリ直下で `npm --prefix frontend run <名前>` と打つ（例: `npm --prefix frontend run lint`）。`frontend` の中にいるなら `npm run <名前>` でよい。

| コマンド | 内容 |
|---|---|
| `npm run lint` | ESLint（警告が 1 件でもあると失敗する） |
| `npm run lint:fix` | ESLint で直せるものを自動で直す |
| `npm run typecheck` | TypeScript の型チェック |
| `npm run format` | Prettier で整形する |
| `npm run format:check` | 整形されているかだけを確かめる |
| `npm test` | テスト（Vitest） |
| `npm run build` | 型チェックしてから本番用にビルドする（`dist/`） |
| `npm run build-storybook` | Storybook を静的なファイルに書き出す（`storybook-static/`） |
| `npm run analyze` | ビルドして、中身の大きさのツリーマップ（`frontend/stats.html`）を作る |
| `npm run e2e` | E2E のスモークテスト（下の「テスト」）。先に `npm run build` しておく |

コミットすると、lefthook が変更した frontend のファイルに ESLint の自動修正・Prettier の整形・型チェックをかける。違反が残っているとコミットは止まる。設定はリポジトリ直下の `lefthook.yml`、細かいルールは `frontend/README.md` にある。

### よくあるつまずき

- **ポートがすでに使われている**
  - API サーバー: `ポート 8000 は使われています。` と出て、起動せずに終わる。前に起動した `uv run video-gui` が残っていないか確かめて止めるか、`--port` で別のポートを指定する（開発時は 8000 番のまま使う）
  - 画面: `Port 5173 is in use, trying another one...` と出て、別のポート（5174 など）で起動する。表示された URL を開けば使える
  - Storybook: `Port 6006 is not available.` と出て、別のポートで起動してよいか聞かれる。`y` で進めるか、前の Storybook を止めてから起動し直す
- **ffmpeg / ffprobe が無い**
  - 画面の上に「ffmpeg が見つかりません」などの警告が出る。入力と確認はできるが、「実行する」は押せない
  - 上の「前提条件」のとおりインストールしてから、警告の「もう一度確かめる」を押す
  - http://127.0.0.1:8000/api/health でも確かめられる（`"ffmpeg": false` や `"ffprobe": false` なら入っていない）
- **`npm ci` が `EBADENGINE` で止まる**
  - Node.js が古い。`frontend/.nvmrc` のバージョンに切り替えてから、もう一度 `npm --prefix frontend ci` を打つ
- **`cd frontend` で `no such file or directory` と出る**
  - すでに `frontend` の中にいる。`cd ..` でリポジトリ直下に戻るか、この README のとおり `cd` を使わずに `npm --prefix frontend ...` で打つ
- **`npm ci` で `lefthook@... (postinstall: node postinstall.js)` の警告が出る**
  - npm がインストールスクリプトの許可を確かめているだけで、Git フックは `prepare` で入る。気にしなくてよい

## プロジェクト構造

```
video-cli/
├── CLAUDE.md            # Claude Code 向け取扱説明書
├── main.py              # CLI のエントリーポイント・ディスパッチ
├── domain/              # ドメインモデル（MediaInfo, TrimRange など）と操作の表
├── shared/              # 共通ユーティリティ（errors, formatters）
├── validation/          # 入力バリデーション
├── ffmpeg/              # FFmpeg ラッパー（probe, runner, commands）
├── ui/cli/              # CLI のプロンプト・メニュー・レビュー
├── usecases/            # ユースケースフロー（各機能の flow。CLI と API の両方が使う）
├── api/                 # GUI の API サーバー（FastAPI。uv run video-gui）
├── frontend/            # GUI の画面（React + TypeScript + Vite）。細かいことは frontend/README.md
│   └── e2e/             # E2E のスモークテスト（Playwright）
└── tests/               # Python のテスト
```

## テスト

```bash
uv run pytest
```

CI では、テストの前に lint と整形の確認も行う。push する前に、手元でも同じものを打っておく。

```bash
uv run ruff check .
```

```bash
uv run ruff format --check .
```

整形がずれていたら `uv run ruff format .` で直す。

画面のテストは `npm --prefix frontend test`（上の「開発に便利なコマンド」）。

### E2E のスモークテスト

ビルドした画面・API サーバー・ffmpeg を通しで動かし、いちばん大事な流れが壊れていないかを確かめる（`frontend/e2e/smoke.e2e.ts`）。

| 確かめること | 内容 |
|---|---|
| trim を実行する | ファイルを選んで実行し、進捗が 100% になって出力ファイルができる |
| キャンセル | 時間のかかる処理（圧縮）を途中でキャンセルできる |
| 範囲外の値 | 範囲の外の値を入れると、その項目の横にエラーが出る |

- テスト動画は ffmpeg（`testsrc`）で、ホームの下の `video-cli-e2e` フォルダに作り、終わったら消す
- API サーバーは E2E 用に 8765 番で起動する（開発中の 8000 番とぶつからない）

初回だけ、Playwright のブラウザを入れる（かっこの中で `cd` するので、今いるフォルダはずれない）。

```bash
(cd frontend && npx playwright install chromium)
```

画面をビルドしてから動かす。

```bash
npm --prefix frontend run build
```

```bash
npm --prefix frontend run e2e
```

CI（`.github/workflows/e2e.yml`）でも、PR と main への push のたびに動く。失敗したときは、Actions の実行結果から `playwright-report` をダウンロードすると、画面の記録（trace）を見られる。

## 設計方針

- `handle_*_review`: Dictionary Dispatch で action → FlowResult を変換
- `execute_concat`: Strategy パターンで copy / 再エンコードを切り替え
- `run_*_iteration`: ガード節 + 小関数分割でフロー制御
- if を減らすために抽象クラスを増やさない
