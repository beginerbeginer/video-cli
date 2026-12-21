import { CompressSettings } from "./operations/CompressSettings";
import { FpsSettings } from "./operations/FpsSettings";
import { ResizeSettings } from "./operations/ResizeSettings";
import { SpeedSettings } from "./operations/SpeedSettings";
import { TrimSettings } from "./operations/TrimSettings";
import { VolumeSettings } from "./operations/VolumeSettings";

import type { OperationFormDefinition } from "./form-types";

// 操作の id（/api/operations の id）→ フォームで違うところ。ここに無い操作は「準備中」のまま（#97・#98）。
export const operationForms = {
  trim: {
    description: "動画の一部を、開始時間から終了時間まで切り出します。",
    fieldLabels: { start_raw: "開始時間", end_raw: "終了時間" },
    Settings: TrimSettings,
  },
  resize: {
    description: "動画の幅と高さを変えます。",
    fieldLabels: { width_raw: "幅", height_raw: "高さ" },
    Settings: ResizeSettings,
  },
  volume: {
    description: "音声の大きさを倍率で変えます。",
    fieldLabels: { volume_raw: "音量の倍率" },
    Settings: VolumeSettings,
  },
  speed: {
    description: "再生の速さを倍率で変えます。",
    fieldLabels: { speed_raw: "速度の倍率" },
    Settings: SpeedSettings,
  },
  fps: {
    description: "1 秒あたりのコマ数（フレームレート）を変えます。",
    fieldLabels: { fps_raw: "フレームレート" },
    Settings: FpsSettings,
  },
  compress: {
    description: "画質（CRF）を選んで、ファイルを小さくします。",
    fieldLabels: { crf_raw: "CRF（画質）" },
    Settings: CompressSettings,
  },
} as const satisfies Record<string, OperationFormDefinition>;

const definitions: ReadonlyMap<string, OperationFormDefinition> = new Map(
  Object.entries(operationForms),
);

export function formDefinitionOf(id: string): OperationFormDefinition | undefined {
  return definitions.get(id);
}
