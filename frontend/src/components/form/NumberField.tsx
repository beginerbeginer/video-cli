import { Input } from "@/components/ui/input";

import { FormField } from "./FormField";
import { PresetGroup } from "./PresetGroup";

import type { PresetOption } from "./PresetGroup";
import type { ReactNode } from "react";

export interface NumberFieldProps {
  name: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  unit?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  // 整数だけを受け付ける項目（幅・高さ・fps など）。範囲の書き方も変わる（16〜7680 / 0.25〜4.0）。
  integer?: boolean | undefined;
  presets?: readonly PresetOption[] | undefined;
  // 入れた値から計算した目安（speed の出力の長さなど）。計算は画面側で行う。
  estimate?: ReactNode;
  description?: ReactNode;
  error?: string | undefined;
  disabled?: boolean | undefined;
}

const NO_PRESETS: readonly PresetOption[] = [];

const NUMBER_PATTERN = /^-?\d+(?:\.\d+)?$/;

// 小数を受け付ける項目で 4 を "4" と書くと整数だけの項目に見えるので、".0" を付けて API のメッセージとそろえる。
const formatBound = (value: number, isInteger: boolean) =>
  !isInteger && Number.isSafeInteger(value) ? value.toFixed(1) : String(value);

function rangeText(
  min: number | undefined,
  max: number | undefined,
  isInteger: boolean,
): string | undefined {
  return min === undefined || max === undefined
    ? undefined
    : `${formatBound(min, isInteger)}〜${formatBound(max, isInteger)}`;
}

function checkNumber(
  value: string,
  {
    min,
    max,
    isInteger,
  }: { min?: number | undefined; max?: number | undefined; isInteger: boolean },
): string | undefined {
  const text = value.trim();
  if (text === "") {
    return undefined;
  }
  if (!NUMBER_PATTERN.test(text)) {
    return "数値で入力してください。";
  }
  const number = Number(text);
  if (isInteger && !Number.isSafeInteger(number)) {
    return "整数で入力してください。";
  }
  const isOutOfRange = (min !== undefined && number < min) || (max !== undefined && number > max);
  const range = rangeText(min, max, isInteger);
  return isOutOfRange && range !== undefined ? `${range} の範囲で入力してください。` : undefined;
}

const isSameNumber = (a: string, b: string) => a.trim() !== "" && Number(a) === Number(b);

export function NumberField({
  name,
  label,
  value,
  onChange,
  unit,
  min,
  max,
  integer: isInteger = false,
  presets = NO_PRESETS,
  estimate,
  description,
  error,
  disabled,
}: NumberFieldProps) {
  const range = rangeText(min, max, isInteger);
  const localError = checkNumber(value, { min, max, isInteger });
  const selectedPreset = presets.find((preset) => isSameNumber(preset.value, value));
  const rangeLine =
    range === undefined ? undefined : `範囲: ${range}${unit === undefined ? "" : ` ${unit}`}`;
  const fullDescription =
    description === undefined && rangeLine === undefined ? undefined : (
      <>
        {description}
        {description === undefined || rangeLine === undefined ? undefined : "（"}
        {rangeLine}
        {description === undefined || rangeLine === undefined ? undefined : "）"}
      </>
    );

  return (
    <FormField
      name={name}
      label={label}
      description={fullDescription}
      error={localError ?? error}
      hint={
        estimate === undefined ? undefined : (
          <div className="text-sm text-muted-foreground">{estimate}</div>
        )
      }
    >
      {(control) => (
        <div className="flex flex-col gap-2">
          {presets.length > 0 ? (
            <PresetGroup
              label="プリセット"
              options={presets}
              selectedValue={selectedPreset?.value}
              onSelect={onChange}
              disabled={disabled}
            />
          ) : undefined}
          <div className="flex items-center gap-2">
            <Input
              {...control}
              type="number"
              inputMode={isInteger ? "numeric" : "decimal"}
              min={min}
              max={max}
              step={isInteger ? 1 : "any"}
              className="max-w-40 font-mono"
              value={value}
              disabled={disabled}
              onChange={(event) => {
                onChange(event.target.value);
              }}
            />
            {unit === undefined ? undefined : (
              <span className="text-sm text-muted-foreground">{unit}</span>
            )}
          </div>
        </div>
      )}
    </FormField>
  );
}
