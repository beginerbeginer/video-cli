import { TimeInput } from "@/components/form/TimeInput";

import type { SettingsProps } from "../form-types";

export function ThumbnailSettings({ field, mediaInfo }: SettingsProps) {
  return (
    <TimeInput
      {...field("timestamp_raw")}
      label="書き出す位置"
      durationSeconds={mediaInfo?.duration_seconds ?? undefined}
    />
  );
}
