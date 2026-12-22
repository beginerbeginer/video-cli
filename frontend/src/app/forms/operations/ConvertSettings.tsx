import { INPUT_FIELD } from "../form-types";
import { VIDEO_FORMATS } from "../output-formats";
import { extensionOf } from "../output-name";
import { OutputFormatPicker } from "./OutputFormatPicker";

import type { SettingsProps } from "../form-types";

// 入力と同じ形式は API が断る（validate_different_extension）ので、選択肢から外す。
export function ConvertSettings({ field }: SettingsProps) {
  const inputExtension = extensionOf(field(INPUT_FIELD).value);
  return (
    <OutputFormatPicker
      field={field}
      formats={VIDEO_FORMATS.filter((format) => format !== inputExtension)}
    />
  );
}
