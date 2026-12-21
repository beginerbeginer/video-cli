/// <reference types="vitest/config" />
import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig } from "vite";

import type { PluginOption } from "vite";

// npm run analyze（vite build --mode analyze）のときだけ足す。
// いつものビルドに常に入れると遅くなり、配信に要らない stats.html もできる。
function analyzePlugins(mode: string): PluginOption[] {
  if (mode !== "analyze") {
    return [];
  }
  return [
    visualizer({
      filename: path.resolve(import.meta.dirname, "stats.html"),
      template: "treemap",
      gzipSize: true,
      brotliSize: true,
      // CI やクラウドの環境にはブラウザが無いので、自動では開かない。
      open: false,
    }),
  ];
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...analyzePlugins(mode)],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  server: {
    // CORS を API 側で許可する案もあるが、本番は FastAPI から同一オリジンで配信する予定（#91）なので、
    // 開発時だけ proxy で同一オリジンに見せて本番と挙動をそろえる。
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: true,
  },
}));
