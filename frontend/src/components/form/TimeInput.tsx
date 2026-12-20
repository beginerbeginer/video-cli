import { Input } from "@/components/ui/input";

import { FormField } from "./FormField";
import { formatHms, parseTimeInput } from "./time";

import type { ReactNode } from "react";

export const TIME_FORMAT_ERROR = "秒数 または HH:MM:SS で入力してください（例: 90、00:01:30）。";

export interface TimeInputProps {
  name: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  // 動画の長さ（秒）。分かっているときだけ、超えた値をエラーにする。
  durationSeconds?: number | undefined;
  description?: ReactNode;
  // API の 422 など、外から渡すエラー。入力の形のエラーがあるときはそちらを先に出す。
  error?: string | undefined;
  disabled?: boolean | undefined;
}

type TimeCheck =
  { kind: "empty" } | { kind: "invalid"; message: string } | { kind: "valid"; restated: string };

function checkTime(value: string, durationSeconds: number | undefined): TimeCheck {
  if (value.trim() === "") {
    return { kind: "empty" };
  }
  const seconds = parseTimeInput(value);
  if (seconds === undefined) {
    return { kind: "invalid", message: TIME_FORMAT_ERROR };
  }
  if (durationSeconds !== undefined && seconds > durationSeconds) {
    return {
      kind: "invalid",
      message: `動画の長さ（${formatHms(durationSeconds)}）を超えています。`,
    };
  }
  // 打った形と同じ形で言い換えても情報が増えないので、もう一方の形で返す。
  const restated = value.includes(":") ? `${String(seconds)} 秒` : formatHms(seconds);
  return { kind: "valid", restated };
}

export function TimeInput({
  name,
  label,
  value,
  onChange,
  durationSeconds,
  description = "秒数 または HH:MM:SS（例: 90、00:01:30。小数も可）",
  error,
  disabled,
}: TimeInputProps) {
  const check = checkTime(value, durationSeconds);
  const shownError = check.kind === "invalid" ? check.message : error;

  return (
    <FormField
      name={name}
      label={label}
      description={description}
      error={shownError}
      hint={
        check.kind === "valid" ? (
          <p className="font-mono text-sm text-muted-foreground">= {check.restated}</p>
        ) : undefined
      }
    >
      {(control) => (
        <Input
          {...control}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="00:00:00"
          className="font-mono"
          value={value}
          disabled={disabled}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </FormField>
  );
}
