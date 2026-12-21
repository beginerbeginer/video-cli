import { useEffect, useState } from "react";

import type { ThemePreference } from "@/components/layout/ThemeToggle";

export const THEME_STORAGE_KEY = "video-cli:theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function isThemePreference(value: string | null): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

function readStoredTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    // プライベートモードなどで localStorage が使えなくても、画面は開けるようにする。
    return "system";
  }
}

function storeTheme(theme: ThemePreference) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 覚えられないだけで、切り替え自体はできるので握りつぶす。
  }
}

export function useTheme(): [ThemePreference, (theme: ThemePreference) => void] {
  const [theme, setTheme] = useState(readStoredTheme);

  useEffect(() => {
    const media = matchMedia(DARK_QUERY);
    const apply = () => {
      const isDark = theme === "dark" || (theme === "system" && media.matches);
      // shadcn/ui のダークは <html class="dark"> 前提（index.css の @custom-variant）。
      document.documentElement.classList.toggle("dark", isDark);
    };
    apply();
    if (theme !== "system") {
      return;
    }
    // 「システムに合わせる」の間だけ、OS の切り替えに追従する。
    media.addEventListener("change", apply);
    return () => {
      media.removeEventListener("change", apply);
    };
  }, [theme]);

  return [
    theme,
    (next) => {
      storeTheme(next);
      setTheme(next);
    },
  ];
}
