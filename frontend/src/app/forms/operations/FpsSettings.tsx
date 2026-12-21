import { formatFps } from "@/components/files/format";
import { NumberField } from "@/components/form/NumberField";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

export function FpsSettings({ field, mediaInfo }: SettingsProps) {
  const sourceFps = mediaInfo?.video?.fps ?? undefined;
  return (
    <NumberField
      {...field("fps_raw")}
      label="フレームレート"
      unit="fps"
      description="1 秒あたりのコマ数"
      estimate={sourceFps === undefined ? undefined : `元の動画: ${formatFps(sourceFps)}`}
      {...NUMBER_RANGES.fps}
    />
  );
}
