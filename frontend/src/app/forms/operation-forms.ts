import { AudioExtractSettings } from "./operations/AudioExtractSettings";
import { AudioMixSettings } from "./operations/AudioMixSettings";
import { CompressSettings } from "./operations/CompressSettings";
import { ConvertSettings } from "./operations/ConvertSettings";
import { CropSettings } from "./operations/CropSettings";
import { FpsSettings } from "./operations/FpsSettings";
import { GifSettings } from "./operations/GifSettings";
import { MuteSettings } from "./operations/MuteSettings";
import { ResizeSettings } from "./operations/ResizeSettings";
import { RotateSettings } from "./operations/RotateSettings";
import { SpeedSettings } from "./operations/SpeedSettings";
import { SplitSettings } from "./operations/SplitSettings";
import { ThumbnailSettings } from "./operations/ThumbnailSettings";
import { TrimSettings } from "./operations/TrimSettings";
import { VolumeSettings } from "./operations/VolumeSettings";
import { suggestConvertOutputPath, suggestCopiedVideoOutputPath } from "./output-formats";

import type { OperationFormDefinition } from "./form-types";

// 操作の id（/api/operations の id）→ フォームで違うところ。
// concat（#98）は入力が複数で、info は実行しないので、ここには載せない。
export const operationForms = {
  trim: {
    description: "動画の一部を、開始時間から終了時間まで切り出します。",
    fieldLabels: { start_raw: "開始時間", end_raw: "終了時間" },
    Settings: TrimSettings,
  },
  split: {
    description:
      "動画を、決めた長さごと、または決めた本数に分けます。ファイル名には _001 からの番号が付きます。",
    fieldLabels: { mode: "分け方", length_raw: "1 本の長さ", count_raw: "本数" },
    Settings: SplitSettings,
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
  thumbnail: {
    description: "動画の 1 コマを画像に書き出します。",
    fieldLabels: { timestamp_raw: "書き出す位置" },
    Settings: ThumbnailSettings,
  },
  gif: {
    description: "動画を GIF アニメに変換します。",
    fieldLabels: { fps_raw: "フレームレート", width_raw: "幅" },
    Settings: GifSettings,
  },
  crop: {
    description: "動画の一部の範囲（幅・高さ・位置）を切り抜きます。",
    fieldLabels: { width: "幅", height: "高さ", x: "左からの位置（X）", y: "上からの位置（Y）" },
    Settings: CropSettings,
  },
  rotate: {
    description: "動画を回転・反転します。",
    fieldLabels: { direction: "回転・反転の向き" },
    Settings: RotateSettings,
  },
  mute: {
    description: "動画から音声を取り除きます。",
    fieldLabels: {},
    Settings: MuteSettings,
  },
  convert: {
    description: "動画の形式（コンテナ）を変えます。出力ファイルの拡張子で形式が決まります。",
    fieldLabels: {},
    Settings: ConvertSettings,
    suggestOutputPath: suggestConvertOutputPath,
  },
  audio_extract: {
    description: "動画から音声だけを取り出します。出力ファイルの拡張子で形式が決まります。",
    fieldLabels: {},
    Settings: AudioExtractSettings,
  },
  audio_mix: {
    description:
      "動画に BGM や効果音を付けます。元の音声に重ねるか、置き換えるかを選べます。長さと画質は元の動画のままです。",
    fieldLabels: {
      mode: "付け方",
      original_volume_raw: "動画の音声の音量",
      added_volume_raw: "足す音声の音量",
    },
    additionalInputs: [{ name: "audio_file", label: "音声ファイル", fileKind: "audio" }],
    Settings: AudioMixSettings,
    suggestOutputPath: suggestCopiedVideoOutputPath,
  },
} as const satisfies Record<string, OperationFormDefinition>;

const definitions: ReadonlyMap<string, OperationFormDefinition> = new Map(
  Object.entries(operationForms),
);

export function formDefinitionOf(id: string): OperationFormDefinition | undefined {
  return definitions.get(id);
}
