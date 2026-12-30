# Changelog

## [1.2.0](https://github.com/beginerbeginer/video-cli/compare/v1.1.0...v1.2.0) (2026-12-30)


### 新機能

* 動画に BGM などの音声を重ねる・置き換える機能を追加する ([#178](https://github.com/beginerbeginer/video-cli/issues/178)) ([9985eb4](https://github.com/beginerbeginer/video-cli/commit/9985eb455ef2d1e00dfa26719066e06613bf5b54))

## [1.1.0](https://github.com/beginerbeginer/video-cli/compare/v1.0.0...v1.1.0) (2026-12-28)


### 新機能

* 動画を長さごと・本数ごとに分割できるようにする ([#175](https://github.com/beginerbeginer/video-cli/issues/175)) ([7b40642](https://github.com/beginerbeginer/video-cli/commit/7b40642ddcee51a4383ae1bceafc49730bbee3a2))


### 不具合の修正

* 向きの違う動画を結合すると横倒しになる不具合を直す ([#174](https://github.com/beginerbeginer/video-cli/issues/174)) ([aa4f095](https://github.com/beginerbeginer/video-cli/commit/aa4f095b5a8e8435650da18d348688a5b3e6bff7))
* 画面をビルドしていないときの案内を、README と同じコマンドにする ([#172](https://github.com/beginerbeginer/video-cli/issues/172)) ([b1139c8](https://github.com/beginerbeginer/video-cli/commit/b1139c8abd383f892fd3729d87b2e9814261983d))

## [1.0.0](https://github.com/beginerbeginer/video-cli/compare/v0.11.0...v1.0.0) (2026-12-22)


### 不具合の修正

* **ffmpeg:** 再エンコードの結合を concat フィルターで行い、映像と音声の長さをそろえる ([#166](https://github.com/beginerbeginer/video-cli/issues/166)) ([677fc57](https://github.com/beginerbeginer/video-cli/commit/677fc57468337882fb4896fb1fef9f145ee0ecc0))
* **frontend:** 前のジョブの履歴が「待機中」「実行中」のまま残らないようにする ([#168](https://github.com/beginerbeginer/video-cli/issues/168)) ([186031b](https://github.com/beginerbeginer/video-cli/commit/186031b305caa26b725584e794bcba36ea391504))


### その他

* 旧 Flask の GUI を消し、ドキュメントの更新と E2E のスモークテストで GUI 刷新を仕上げる ([#167](https://github.com/beginerbeginer/video-cli/issues/167)) ([484de7d](https://github.com/beginerbeginer/video-cli/commit/484de7dc46f23ec70e4ac19243652278b3241e34))

## [0.11.0](https://github.com/beginerbeginer/video-cli/compare/v0.10.0...v0.11.0) (2026-12-22)


### 新機能

* **frontend:** concat の画面を作る（複数選択・並べ替え・互換性の表示） ([#159](https://github.com/beginerbeginer/video-cli/issues/159)) ([21fb2be](https://github.com/beginerbeginer/video-cli/commit/21fb2be835a8b37aec1f5bd461609f6ecca7a72b))
* **frontend:** 残りの 8 操作（thumbnail・gif・crop・rotate・mute・convert・audio_extract・info）の画面を作る ([#162](https://github.com/beginerbeginer/video-cli/issues/162)) ([d3d18a6](https://github.com/beginerbeginer/video-cli/commit/d3d18a6212786394f6087cc254de5053f7aa9a60))


### 不具合の修正

* **ffmpeg:** 音声の取り出しで出力の形式に合わせて音声を変換する ([#160](https://github.com/beginerbeginer/video-cli/issues/160)) ([b732422](https://github.com/beginerbeginer/video-cli/commit/b732422a81e35a44acb12ce5f9c3865dd0a9f472))

## [0.10.0](https://github.com/beginerbeginer/video-cli/compare/v0.9.0...v0.10.0) (2026-12-21)


### 新機能

* **frontend:** フォームの共通の枠と、数値系 6 操作（trim・resize・volume・speed・fps・compress）のフォームを作る ([#157](https://github.com/beginerbeginer/video-cli/issues/157)) ([ef5cc32](https://github.com/beginerbeginer/video-cli/commit/ef5cc3234d9df8ea6c27c3b47c385e8a0c8195ce))

## [0.9.0](https://github.com/beginerbeginer/video-cli/compare/v0.8.0...v0.9.0) (2026-12-21)


### 新機能

* **frontend:** ファイル選択のダイアログとメディア情報を API につなぐ ([#147](https://github.com/beginerbeginer/video-cli/issues/147)) ([b8adb0d](https://github.com/beginerbeginer/video-cli/commit/b8adb0d03b7c4441e0cb8d146b889a5c5743da9b))

## [0.8.0](https://github.com/beginerbeginer/video-cli/compare/v0.7.0...v0.8.0) (2026-12-21)


### 新機能

* **frontend:** API の型を生成し、操作一覧のサイドバーと ffmpeg のチェックで画面の枠を組む ([#146](https://github.com/beginerbeginer/video-cli/issues/146)) ([7d2752d](https://github.com/beginerbeginer/video-cli/commit/7d2752ddaab708ff0b77084866e1d61aafb75ba1))
* **frontend:** ジョブの実行パネルを API につなぎ、進捗・キャンセル・ログ・エラーを出す ([#148](https://github.com/beginerbeginer/video-cli/issues/148)) ([d2b70b8](https://github.com/beginerbeginer/video-cli/commit/d2b70b89e31c85bbd27b2a614f80309681168ab9))
* **frontend:** フォームの部品を Storybook で作る ([#143](https://github.com/beginerbeginer/video-cli/issues/143)) ([fce1b5a](https://github.com/beginerbeginer/video-cli/commit/fce1b5ac393270fda6991f5d5b2f94e295681e58))
* **frontend:** 実行パネルと concat の部品を Storybook で作る ([#142](https://github.com/beginerbeginer/video-cli/issues/142)) ([b1ff48f](https://github.com/beginerbeginer/video-cli/commit/b1ff48ff0ae5b63b2d5672b1e46fc7f72efaf36c))
* **frontend:** 画面の枠とファイル選択の部品を Storybook で作る ([#144](https://github.com/beginerbeginer/video-cli/issues/144)) ([b951bb7](https://github.com/beginerbeginer/video-cli/commit/b951bb7eb4bf7ba8abdc33cff68dcf6f16be478b))

## [0.7.0](https://github.com/beginerbeginer/video-cli/compare/v0.6.0...v0.7.0) (2026-12-18)


### 新機能

* **api:** concat を API に載せ、互換性チェックと結合方法の自動選択を行う ([#140](https://github.com/beginerbeginer/video-cli/issues/140)) ([ddd9af8](https://github.com/beginerbeginer/video-cli/commit/ddd9af8e3bc6484ce56dfcee7a7493ed17049e9f))
* **api:** trim と concat 以外の 12 操作を API に登録する ([#139](https://github.com/beginerbeginer/video-cli/issues/139)) ([42dc0be](https://github.com/beginerbeginer/video-cli/commit/42dc0be030f0a030fbce63f2c0b2c923fab28396))

## [0.6.0](https://github.com/beginerbeginer/video-cli/compare/v0.5.0...v0.6.0) (2026-12-18)


### 新機能

* **api:** ジョブ実行の基盤を作り trim で一通り通す ([#135](https://github.com/beginerbeginer/video-cli/issues/135)) ([af62a01](https://github.com/beginerbeginer/video-cli/commit/af62a01b452578f8e88d2e00ce29d46b23ab7bfe))
* **api:** ビルドしたフロントを FastAPI から配信し、1 コマンドで起動する ([#133](https://github.com/beginerbeginer/video-cli/issues/133)) ([0c6a032](https://github.com/beginerbeginer/video-cli/commit/0c6a032547781832cde5f8e3c9c26c60b82724e9))

## [0.5.0](https://github.com/beginerbeginer/video-cli/compare/v0.4.0...v0.5.0) (2026-12-18)


### 新機能

* **api:** ファイル参照 API と probe API を作る ([#119](https://github.com/beginerbeginer/video-cli/issues/119)) ([3e394eb](https://github.com/beginerbeginer/video-cli/commit/3e394eb21035ad2df9992bdb9fee411453ee54e6))
* **ffmpeg:** runner に進捗の秒数・キャンセル・stderr の常時読み取りを入れる ([#103](https://github.com/beginerbeginer/video-cli/issues/103)) ([59c8bc9](https://github.com/beginerbeginer/video-cli/commit/59c8bc93785010934954bc40f0c50d3b9da418c2))
* **frontend:** React（Vite + TS + Tailwind + shadcn/ui）の雛形を作る ([#102](https://github.com/beginerbeginer/video-cli/issues/102)) ([99dbfcf](https://github.com/beginerbeginer/video-cli/commit/99dbfcfc24a0fda377df0eacdb5b43d8f27ff4b1))

## [0.4.0](https://github.com/beginerbeginer/video-cli/compare/v0.3.0...v0.4.0) (2026-11-20)


### 新機能

* **api:** FastAPI の雛形と video-gui 起動コマンドを作る ([a031725](https://github.com/beginerbeginer/video-cli/commit/a0317253791cd209cd4a5f4b854496e4dc92cf46))
* FFmpeg の処理進捗をプログレスバーで表示する ([#47](https://github.com/beginerbeginer/video-cli/issues/47)) ([e22cb27](https://github.com/beginerbeginer/video-cli/commit/e22cb27b385cb7a19203ceecbfd346d54563876a))
* Web GUI を追加する（Flask + シングルファイル SPA） ([9546e03](https://github.com/beginerbeginer/video-cli/commit/9546e034768f1270650eff899edfc9550696627b))


### 不具合の修正

* build_operation_handlers の引数型を CliUI から UIPort に変更する ([d4b7846](https://github.com/beginerbeginer/video-cli/commit/d4b7846291690f5daca126585e6028165b36a9bc))
* edit_crop_form の再入力ラベルを日本語化しコメントを修正する ([1e5cb73](https://github.com/beginerbeginer/video-cli/commit/1e5cb7314c9833d541bbcbe4486c16bcdd865030)), closes [#78](https://github.com/beginerbeginer/video-cli/issues/78)
* ruff エラーを修正する（isort・F401・E501・F841） ([ac5e694](https://github.com/beginerbeginer/video-cli/commit/ac5e6945ddde6c2a1b859bcf546e6a2eb7be780d))
* validate_volume_level でも NaN/Inf を弾く ([ffb2426](https://github.com/beginerbeginer/video-cli/commit/ffb24268554b07c471fca61e99977042e3d40c28))
* volume の NaN 入力と WebM→MP4 変換時の音声コーデック問題を修正する ([af5d8e1](https://github.com/beginerbeginer/video-cli/commit/af5d8e18c2917d7ab95fdd884180c749ed79f6ac))
* WebM→MKV変換で不要なAAC再エンコードを避けるため音声コーデック選択条件を絞り込む ([78f3fef](https://github.com/beginerbeginer/video-cli/commit/78f3fef9ee92d54004c47b6351fd2c21d0c2abe3))
* WebM音声コーデック不整合とNaN fps入力未検出を修正する ([e599e8f](https://github.com/beginerbeginer/video-cli/commit/e599e8f09d2bc2d63b486f09f5d4da9c94bec520))
* ライト/ダークモード切替を追加し、server.py のテストを補完する ([df6c932](https://github.com/beginerbeginer/video-cli/commit/df6c932eac3da1c4386131485619f0fba4e851f6))
* 本文中で引用されたマーカーを区画と取り違えないようにする ([52d3920](https://github.com/beginerbeginer/video-cli/commit/52d3920c8c172abc2dd01583deaa04e901d6d6bc))
