import { formatResolution } from "@/components/files/format";
import { NumberField } from "@/components/form/NumberField";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

export function CropSettings({ field, mediaInfo }: SettingsProps) {
  const video = mediaInfo?.video ?? undefined;
  return (
    <div className="flex flex-col gap-4">
      {video === undefined ? undefined : (
        <p className="text-sm text-muted-foreground">
          元の解像度: {formatResolution(video.width, video.height)}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField {...field("width")} label="幅" unit="px" {...NUMBER_RANGES.cropSize} />
        <NumberField {...field("height")} label="高さ" unit="px" {...NUMBER_RANGES.cropSize} />
        {/* 位置の上限は元の解像度しだいなので、範囲は下限だけにする。超えたときは ffmpeg のエラーになる。 */}
        <NumberField {...field("x")} label="左からの位置（X）" unit="px" min={0} integer />
        <NumberField {...field("y")} label="上からの位置（Y）" unit="px" min={0} integer />
      </div>
    </div>
  );
}
