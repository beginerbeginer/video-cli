import { PresetGroup } from "@/components/form/PresetGroup";

import { OUTPUT_FIELD } from "../form-types";
import { extensionOf, replaceExtension } from "../output-name";

import type { SettingsProps } from "../form-types";

interface OutputFormatPickerProps {
  field: SettingsProps["field"];
  formats: readonly string[];
}

// 出力ファイルの拡張子を付け替える近道（convert・audio_extract）。名前とフォルダは出力ファイルの欄のまま。
// Why not 拡張子だけの項目を API に足す: API の params は出力ファイルのパスだけで、拡張子から形式を決めている。
export function OutputFormatPicker({ field, formats }: OutputFormatPickerProps) {
  const output = field(OUTPUT_FIELD);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm leading-none font-medium">出力の形式</p>
      <PresetGroup
        label="出力の形式"
        options={formats.map((format) => ({ label: format, value: format }))}
        selectedValue={extensionOf(output.value)}
        onSelect={(format) => {
          output.onChange(replaceExtension(output.value, format));
        }}
      />
      <p className="text-sm text-muted-foreground">選ぶと、出力ファイルの拡張子を付け替えます。</p>
    </div>
  );
}
