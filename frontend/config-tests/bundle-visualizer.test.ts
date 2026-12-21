// @vitest-environment node
import viteConfig from "../vite.config";

import type { ConfigEnv, PluginOption, UserConfig } from "vite";

const VISUALIZER_PLUGIN_NAME = "visualizer";

function resolveConfig(mode: string): UserConfig {
  if (typeof viteConfig !== "function") {
    throw new TypeError("vite.config.ts は mode で設定を変えるため、関数で書く");
  }
  const environment: ConfigEnv = { command: "build", mode, isSsrBuild: false, isPreview: false };
  const config = viteConfig(environment);
  if (config instanceof Promise) {
    throw new TypeError("vite.config.ts の関数は同期で設定を返す");
  }
  return config;
}

function pluginNames(option: PluginOption): string[] {
  if (Array.isArray(option)) {
    return option.flatMap((child) => pluginNames(child));
  }
  if (option === false || option === null || option === undefined) {
    return [];
  }
  // 非同期のプラグインは名前を読む前に解決が要る。今の設定には無いので、増えたら気付けるように落とす。
  if (option instanceof Promise) {
    throw new TypeError("非同期のプラグインはこのテストで名前を読めない");
  }
  return [option.name];
}

describe("ビルドの中身のツリーマップ（rollup-plugin-visualizer）", () => {
  it("analyze のモードでビルドするとプラグインが入る", () => {
    // Act
    const config = resolveConfig("analyze");

    // Assert
    expect(pluginNames(config.plugins)).toContain(VISUALIZER_PLUGIN_NAME);
  });

  // npm run build と Storybook のビルドは production のモードで動く。
  it("いつものビルド（production）ではプラグインが入らず、stats.html を作らない", () => {
    // Act
    const config = resolveConfig("production");

    // Assert
    expect(pluginNames(config.plugins)).not.toContain(VISUALIZER_PLUGIN_NAME);
  });
});
