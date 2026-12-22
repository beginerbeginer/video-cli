import { NumberField } from "@/components/form/NumberField";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

export function GifSettings({ field }: SettingsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <NumberField
        {...field("fps_raw")}
        label="フレームレート"
        unit="fps"
        description="下げるとファイルが小さくなります。"
        {...NUMBER_RANGES.gifFps}
      />
      <NumberField
        {...field("width_raw")}
        label="幅"
        unit="px"
        description="高さは縦横の比を保って決まります。"
        {...NUMBER_RANGES.gifWidth}
      />
    </div>
  );
}
