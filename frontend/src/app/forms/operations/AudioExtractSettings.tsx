import { AUDIO_FORMATS } from "../output-formats";
import { OutputFormatPicker } from "./OutputFormatPicker";

import type { SettingsProps } from "../form-types";

export function AudioExtractSettings({ field }: SettingsProps) {
  return <OutputFormatPicker field={field} formats={AUDIO_FORMATS} />;
}
