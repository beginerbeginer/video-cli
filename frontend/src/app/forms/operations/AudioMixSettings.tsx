import { ChoiceField } from "@/components/form/ChoiceField";
import { NumberField } from "@/components/form/NumberField";

import { NUMBER_RANGES } from "../number-ranges";

import type { SettingsProps } from "../form-types";

// 付け方の値（API の choices.mode、usecases/audio_mix_flow.py の MODE_MIX）。
const MODE_MIX = "mix";

export function AudioMixSettings({ field, choices, mediaInfo }: SettingsProps) {
  const mode = field("mode");
  const isMix = mode.value === MODE_MIX;
  const hasNoAudio = mediaInfo?.audio === null;
  return (
    <div className="flex flex-col gap-4">
      <ChoiceField {...mode} label="付け方" options={choices["mode"] ?? []} />
      {hasNoAudio && (
        <p className="text-sm">この動画には音声がありません。足す音声だけを付けます。</p>
      )}
      {/* 使わない音量の欄は出さない。出すと、変えても何も起きない理由が分からない。 */}
      {isMix && !hasNoAudio && (
        <NumberField
          {...field("original_volume_raw")}
          label="動画の音声の音量"
          unit="倍"
          description="1.0 で元の音量、0.5 で半分、0 で無音"
          {...NUMBER_RANGES.volume}
        />
      )}
      <NumberField
        {...field("added_volume_raw")}
        label="足す音声の音量"
        unit="倍"
        description="1.0 で元の音量、0.5 で半分、0 で無音"
        {...NUMBER_RANGES.volume}
      />
    </div>
  );
}
