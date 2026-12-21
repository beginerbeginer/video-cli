import { parseTimeInput } from "@/components/form/time";
import { TimeInput } from "@/components/form/TimeInput";
import { TrimRangeBar } from "@/components/form/TrimRangeBar";

import type { SettingsProps } from "../form-types";

export function TrimSettings({ field, mediaInfo }: SettingsProps) {
  const start = field("start_raw");
  const end = field("end_raw");
  const duration = mediaInfo?.duration_seconds ?? undefined;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TimeInput {...start} label="開始時間" durationSeconds={duration} />
        <TimeInput {...end} label="終了時間" durationSeconds={duration} />
      </div>
      {duration === undefined ? undefined : (
        <TrimRangeBar
          durationSeconds={duration}
          startSeconds={parseTimeInput(start.value)}
          endSeconds={parseTimeInput(end.value)}
        />
      )}
    </div>
  );
}
