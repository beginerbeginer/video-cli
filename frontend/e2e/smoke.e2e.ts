import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";

import type { Page } from "@playwright/test";

// ファイル参照の API はホームの下しか見せないので、テスト動画もホームの下に作る。
// mkdtemp で名前を毎回変えないのは、Playwright がこのファイルを読むたびにフォルダが増えるため。
// 決まった名前にして、始めと終わりに消す。
const workDirectory = path.join(homedir(), "video-cli-e2e");

function makeVideo(output: string, seconds: number, size: string) {
  const video = `testsrc=duration=${String(seconds)}:size=${size}:rate=30`;
  const audio = `sine=frequency=440:duration=${String(seconds)}`;
  // 作るのは速く済ませたいので ultrafast にする。圧縮（キャンセルの確認）は既定の重さで動く。
  const encode = ["-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest"];
  const arguments_ = ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", video];
  execFileSync("ffmpeg", [...arguments_, "-f", "lavfi", "-i", audio, ...encode, output], {
    stdio: "inherit",
  });
}

test.beforeAll(() => {
  rmSync(workDirectory, { recursive: true, force: true });
  mkdirSync(workDirectory);
  makeVideo(path.join(workDirectory, "short.mp4"), 10, "320x240");
  // 圧縮に十数秒かかる重さにして、途中でキャンセルできる時間を作る。
  makeVideo(path.join(workDirectory, "long.mp4"), 60, "1280x720");
});

test.afterAll(() => {
  rmSync(workDirectory, { recursive: true, force: true });
});

async function openOperation(page: Page, name: RegExp) {
  await page.goto("/");
  await page.getByRole("navigation", { name: "操作" }).getByRole("button", { name }).click();
}

// 入力欄に直接打たず、画面と同じように「参照…」のダイアログから選ぶ。
async function chooseInputFile(page: Page, fileName: string) {
  await page
    .getByRole("group", { name: /入力ファイル/ })
    .getByRole("button", { name: "参照…" })
    .click();
  const dialog = page.getByRole("dialog");
  // name に文字列を渡すと部分一致になる。行の名前には種類やサイズも入るため。
  await dialog.getByRole("option", { name: path.basename(workDirectory) }).click();
  await dialog.getByRole("option", { name: fileName }).dblclick();
  await expect(page.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
    path.join(workDirectory, fileName),
  );
}

test("ファイルを選んで trim を実行すると、進捗が 100% になり出力ファイルができる", async ({
  page,
}) => {
  await openOperation(page, /動画を切り出す/);
  await chooseInputFile(page, "short.mp4");
  await page.getByRole("textbox", { name: "開始時間" }).fill("2");
  await page.getByRole("textbox", { name: "終了時間" }).fill("6");
  const output = page.getByRole("textbox", { name: "出力ファイル" });
  const outputPath = await output.inputValue();
  await expect(page.getByRole("textbox", { name: "ffmpeg コマンド" })).toHaveValue(/-ss/);

  const created = page.waitForResponse(
    (response) => response.url().endsWith("/api/jobs") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "実行する" }).click();
  const createdResponse = await created;
  const { job_id: jobId } = (await createdResponse.json()) as { job_id: string };

  const panel = page.getByRole("complementary", { name: "実行パネル" });
  await expect(panel.getByRole("region", { name: "実行状況" })).toContainText("完了", {
    timeout: 60_000,
  });
  // 完了の画面には進み具合のバーを出さないので、% はジョブの状態から確かめる。
  const jobResponse = await page.request.get(`/api/jobs/${jobId}`);
  const job = (await jobResponse.json()) as {
    status: string;
    progress: { percent: number | null };
  };
  expect(job.status).toBe("succeeded");
  expect(job.progress.percent).toBe(100);
  expect(existsSync(outputPath)).toBe(true);
});

test("時間のかかる処理を、途中でキャンセルできる", async ({ page }) => {
  await openOperation(page, /動画を圧縮する/);
  await chooseInputFile(page, "long.mp4");
  const outputPath = await page.getByRole("textbox", { name: "出力ファイル" }).inputValue();
  await expect(page.getByRole("textbox", { name: "ffmpeg コマンド" })).toHaveValue(/-crf/);

  await page.getByRole("button", { name: "実行する" }).click();
  const panel = page.getByRole("complementary", { name: "実行パネル" });
  // 実行中にだけ出るボタンなので、押せた時点で「途中」であることも確かめられる。
  await panel.getByRole("button", { name: "キャンセル" }).click();

  // 「キャンセル」だけで待つと、実行中のボタンの文字にも当たってしまう。
  await expect(panel.getByRole("region", { name: "実行状況" })).toContainText(
    "キャンセルしました",
    {
      timeout: 30_000,
    },
  );
  // 途中まで書いたファイルを残すと、壊れた動画が出力として残ってしまう。
  expect(existsSync(outputPath)).toBe(false);
});

test("範囲外の値を入れると、その項目の横にエラーが出る", async ({ page }) => {
  await openOperation(page, /動画を切り出す/);
  await chooseInputFile(page, "short.mp4");
  // 動画は 10 秒なので、終了時間 30 秒は範囲外になる。
  await page.getByRole("textbox", { name: "開始時間" }).fill("0");
  const end = page.getByRole("textbox", { name: "終了時間" });
  await end.fill("30");

  await expect(end).toHaveAttribute("aria-invalid", "true");
  await expect(end).toHaveAccessibleDescription(/動画の長さ（00:00:10）を超えています/);
  await expect(page.getByRole("button", { name: "実行する" })).toBeDisabled();
});

// 決まった名前で始まるファイルだけを、名前の順に返す。
const filesNamed = (prefix: string) =>
  readdirSync(workDirectory)
    .filter((name) => name.startsWith(prefix))
    .toSorted((a, b) => a.localeCompare(b));

test("本数で分割し、できたファイルを選んで次の入力にできる", async ({ page }) => {
  await openOperation(page, /動画を分割する/);
  await chooseInputFile(page, "short.mp4");
  await page
    .getByRole("textbox", { name: "出力ファイル" })
    .fill(path.join(workDirectory, "count.mp4"));
  await page.getByRole("spinbutton", { name: "本数" }).fill("3");
  await expect(page.getByText(/3 個のファイルができます/)).toBeVisible();

  await page.getByRole("button", { name: "実行する" }).click();
  const files = page.getByRole("group", { name: "できたファイル（3 個）" });
  await expect(files).toBeVisible({ timeout: 60_000 });
  expect(filesNamed("count_")).toStrictEqual(["count_001.mp4", "count_002.mp4", "count_003.mp4"]);

  await files.getByRole("radio", { name: "count_002.mp4" }).check();
  await page.getByRole("button", { name: "この出力で続ける" }).click();
  await expect(page.getByRole("textbox", { name: "入力ファイル" })).toHaveValue(
    path.join(workDirectory, "count_002.mp4"),
  );
});

test("長さで分割するとき、連番のファイルが 1 つでもあれば上書きを確かめる", async ({ page }) => {
  // 10 秒を 4 秒ごとに分けると 3 本。そのうち 2 本目だけが、すでにある。
  const existing = path.join(workDirectory, "length_002.mp4");
  writeFileSync(existing, "old");
  await openOperation(page, /動画を分割する/);
  await chooseInputFile(page, "short.mp4");
  await page
    .getByRole("textbox", { name: "出力ファイル" })
    .fill(path.join(workDirectory, "length.mp4"));
  await page.getByRole("radio", { name: "長さで分ける" }).check({ force: true });
  await page.getByRole("textbox", { name: "1 本の長さ" }).fill("4");

  const warning = page.getByRole("region", { name: "出力ファイルがすでにあります" });
  await expect(warning).toContainText(existing);
  const run = page.getByRole("button", { name: "実行する" });
  await expect(run).toBeDisabled();
  await warning.getByRole("button", { name: "上書きする" }).click();
  await run.click();

  await expect(page.getByRole("group", { name: "できたファイル（3 個）" })).toBeVisible({
    timeout: 60_000,
  });
  expect(readFileSync(existing).length).toBeGreaterThan(1000);
});

test("分割を途中でキャンセルすると、書いたファイルが全部消え、ほかのファイルは残る", async ({
  page,
}) => {
  const other = path.join(workDirectory, "cancel_note.txt");
  writeFileSync(other, "other");
  await openOperation(page, /動画を分割する/);
  await chooseInputFile(page, "long.mp4");
  await page
    .getByRole("textbox", { name: "出力ファイル" })
    .fill(path.join(workDirectory, "cancel.mp4"));
  await page.getByRole("spinbutton", { name: "本数" }).fill("30");
  await expect(page.getByText(/30 個のファイルができます/)).toBeVisible();

  await page.getByRole("button", { name: "実行する" }).click();
  // 2 本目を書き始めてから止め、書き終えたファイルも消えることを確かめる。
  await expect
    .poll(() => filesNamed("cancel_0").length, { intervals: [50], timeout: 30_000 })
    .toBeGreaterThan(1);
  await page.getByRole("button", { name: "キャンセル" }).click();

  await expect(page.getByRole("region", { name: "実行状況" })).toContainText("キャンセルしました", {
    timeout: 30_000,
  });
  expect(filesNamed("cancel")).toStrictEqual(["cancel_note.txt"]);
});
