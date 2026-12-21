import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { LucideIcon } from "lucide-react";

export type ThemePreference = "light" | "dark" | "system";

const OPTIONS = [
  { value: "light", label: "ライト", Icon: SunIcon },
  { value: "dark", label: "ダーク", Icon: MoonIcon },
  { value: "system", label: "システムに合わせる", Icon: MonitorIcon },
] as const satisfies readonly { value: ThemePreference; label: string; Icon: LucideIcon }[];

function isThemePreference(value: string): value is ThemePreference {
  return OPTIONS.some((option) => option.value === value);
}

export interface ThemeToggleProps {
  value: ThemePreference;
  onValueChange: (value: ThemePreference) => void;
}

export function ThemeToggle({ value, onValueChange }: ThemeToggleProps) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      aria-label="テーマ"
      value={value}
      onValueChange={(next) => {
        // Radix は選んでいる項目をもう一度押すと "" を返す。テーマが「どれでもない」状態は無いので無視する。
        if (isThemePreference(next)) {
          onValueChange(next);
        }
      }}
    >
      {OPTIONS.map(({ value: optionValue, label, Icon }) => (
        <ToggleGroupItem key={optionValue} value={optionValue} aria-label={label} title={label}>
          <Icon aria-hidden="true" />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
