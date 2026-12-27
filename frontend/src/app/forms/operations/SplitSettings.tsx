import { ChoiceField } from "@/components/form/ChoiceField";
import { NumberField } from "@/components/form/NumberField";
import { TimeInput } from "@/components/form/TimeInput";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

// 分け方の値（API の choices.mode、usecases/split_flow.py の MODE_LENGTH）。
const MODE_LENGTH = "length";

export function SplitSettings({ field, choices, mediaInfo }: SettingsProps) {
  const mode = field("mode");
  return (
    <div className="flex flex-col gap-4">
      <ChoiceField {...mode} label="分け方" options={choices["mode"] ?? []} />
      {/* 使わないほうの欄は出さない。両方を並べると、どちらの値で分かれるのか分からなくなる。 */}
      {mode.value === MODE_LENGTH ? (
        <TimeInput
          {...field("length_raw")}
          label="1 本の長さ"
          durationSeconds={mediaInfo?.duration_seconds ?? undefined}
        />
      ) : (
        <NumberField
          {...field("count_raw")}
          label="本数"
          unit="本"
          description="同じ長さに分ける"
          {...NUMBER_RANGES.splitCount}
        />
      )}
    </div>
  );
}
