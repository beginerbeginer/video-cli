import { defineConfig, devices } from "@playwright/test";

// 開発中の 8000 番（uv run video-gui）とぶつからないよう、E2E だけ別のポートで起動する。
const PORT = 8765;
const isCI = process.env["CI"] !== undefined;

export default defineConfig({
  testDir: "./e2e",
  // Vitest の既定の対象（*.test.ts・*.spec.ts）と重ならない名前にして、npm test では動かさない。
  testMatch: "**/*.e2e.ts",
  // ffmpeg は 1 本ずつしか動かない（ジョブは直列）ので、テストを並べても速くならず、待ち時間が読めなくなる。
  workers: 1,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: 0,
  timeout: 120_000,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    trace: "retain-on-failure",
    // テスト全体の待ち時間（timeout）はジョブの完了を待つために長くしているので、
    // 1 回の操作は短く切り、画面が出ないときにすぐ失敗させる。
    actionTimeout: 15_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // ビルドした画面（frontend/dist）を API サーバーが配信する、普段使いと同じ形で確かめる。
    // 先に npm run build しておく。
    command: `uv run video-gui --no-browser --port ${String(PORT)}`,
    cwd: "..",
    url: `http://127.0.0.1:${String(PORT)}/api/health`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
