import { ROTATE_DIRECTIONS } from "@/components/form/rotate-directions";
import type { RotateDirection } from "@/components/form/rotate-directions";
import { RotateDirectionPicker } from "@/components/form/RotateDirectionPicker";

import type { SettingsProps } from "../form-types";

const isRotateDirection = (value: string): value is RotateDirection =>
  ROTATE_DIRECTIONS.some((direction) => direction.value === value);

// 選べる向きは /api/operations の choices に合わせる。画面の一覧だけに頼ると、API が断る値を選べてしまう。
export function RotateSettings({ field, choices }: SettingsProps) {
  const direction = field("direction");
  const values = choices["direction"]?.map((choice) => choice.value);
  return (
    <RotateDirectionPicker
      name={direction.name}
      // 値が無い・知らない値のときは、どれも選んでいない形にせず、先頭（右 90°）を選んだ形で見せる。
      value={isRotateDirection(direction.value) ? direction.value : "right90"}
      values={values}
      onChange={direction.onChange}
    />
  );
}
