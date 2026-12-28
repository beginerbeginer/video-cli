import type { NumberFieldProps } from "@/components/form/NumberField";

export type NumberRange = Required<Pick<NumberFieldProps, "min" | "max" | "integer">>;

/**
数値の項目の範囲。API（validation/value_validators.py）の範囲の写しを画面に持つ。
Why not /api/operations で範囲を返す: 範囲は入力欄の横の説明と、打った直後の目安のためだけに使う。
最後に判断するのは API で、範囲を外れると 422 で項目の横に API のメッセージが出るので、写しがずれても誤った値で実行はされない。
API で返すには validation/ の範囲を定数に切り出し、操作ごとの項目の表を API に足すことになり、#96 の範囲を超える。
*/
export const NUMBER_RANGES = {
  dimension: { min: 16, max: 7680, integer: true },
  volume: { min: 0, max: 10, integer: false },
  speed: { min: 0.25, max: 4, integer: false },
  fps: { min: 1, max: 120, integer: false },
  gifFps: { min: 1, max: 60, integer: true },
  gifWidth: { min: 16, max: 1920, integer: true },
  splitCount: { min: 2, max: 999, integer: true },
  cropSize: { min: 2, max: 7680, integer: true },
} as const satisfies Record<string, NumberRange>;
