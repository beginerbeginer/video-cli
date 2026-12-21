import { NumberField } from "@/components/form/NumberField";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

export function VolumeSettings({ field }: SettingsProps) {
  return (
    <NumberField
      {...field("volume_raw")}
      label="音量の倍率"
      unit="倍"
      description="1.0 で元の音量、2.0 で 2 倍、0 で無音"
      {...NUMBER_RANGES.volume}
    />
  );
}
