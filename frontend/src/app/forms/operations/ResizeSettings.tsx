import { NumberField } from "@/components/form/NumberField";
import { PresetGroup } from "@/components/form/PresetGroup";
import type { PresetOption } from "@/components/form/PresetGroup";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

// 値は「幅x高さ」。幅と高さの 2 つの欄にまたがるので、NumberField の presets ではなく PresetGroup を単独で使う。
const RESOLUTION_PRESETS: readonly PresetOption[] = [
  { label: "1080p", value: "1920x1080", description: "1920×1080" },
  { label: "720p", value: "1280x720", description: "1280×720" },
  { label: "480p", value: "854x480", description: "854×480" },
];

export function ResizeSettings({ field }: SettingsProps) {
  const width = field("width_raw");
  const height = field("height_raw");
  return (
    <div className="flex flex-col gap-4">
      <PresetGroup
        label="解像度のプリセット"
        options={RESOLUTION_PRESETS}
        selectedValue={`${width.value.trim()}x${height.value.trim()}`}
        onSelect={(value) => {
          const [presetWidth = "", presetHeight = ""] = value.split("x", 2);
          width.onChange(presetWidth);
          height.onChange(presetHeight);
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField {...width} label="幅" unit="px" {...NUMBER_RANGES.dimension} />
        <NumberField {...height} label="高さ" unit="px" {...NUMBER_RANGES.dimension} />
      </div>
    </div>
  );
}
