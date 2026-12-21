import { NumberField } from "@/components/form/NumberField";
import type { PresetOption } from "@/components/form/PresetGroup";
import { formatDurationJa } from "@/components/form/time";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

const SPEED_PRESETS: readonly PresetOption[] = [
  { label: "0.5x", value: "0.5" },
  { label: "1.5x", value: "1.5" },
  { label: "2x", value: "2.0" },
];

// 出力の長さの目安。API の予定の長さ（api/operation_specs_basic.py の _speed_duration）と同じく、元の長さ ÷ 倍率。
function estimateOf(speedText: string, durationSeconds: number | undefined): string | undefined {
  const speed = Number(speedText);
  const { min, max } = NUMBER_RANGES.speed;
  return durationSeconds === undefined || speedText.trim() === "" || !(speed >= min && speed <= max)
    ? undefined
    : `出力の長さ: およそ ${formatDurationJa(durationSeconds / speed)}（元は ${formatDurationJa(durationSeconds)}）`;
}

export function SpeedSettings({ field, mediaInfo }: SettingsProps) {
  const speed = field("speed_raw");
  return (
    <NumberField
      {...speed}
      label="速度の倍率"
      unit="倍"
      description="1.0 より大きいと速く（短く）、小さいと遅く（長く）なります"
      presets={SPEED_PRESETS}
      estimate={estimateOf(speed.value, mediaInfo?.duration_seconds ?? undefined)}
      {...NUMBER_RANGES.speed}
    />
  );
}
