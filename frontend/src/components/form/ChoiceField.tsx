import { cn } from "@/lib/utils";

import { fieldErrorId, fieldId } from "./field-id";

export interface ChoiceOption {
  value: string;
  label: string;
}

export interface ChoiceFieldProps {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  // 選択肢は API の /api/operations の choices をそのまま渡せる形にする。
  options: readonly ChoiceOption[];
  error?: string | undefined;
  disabled?: boolean | undefined;
}

// 本物のラジオボタンを使う理由は RotateDirectionPicker と同じ（矢印キーとフォーカスをブラウザに任せる）。
// Why not RotateDirectionPicker をこの部品に置き換える: あちらはアイコンと向きの説明を持ち、選択肢の形が違う。
export function ChoiceField({
  name,
  label,
  value,
  onChange,
  options,
  error,
  disabled,
}: ChoiceFieldProps) {
  return (
    <fieldset
      id={fieldId(name)}
      aria-describedby={error === undefined ? undefined : fieldErrorId(name)}
      disabled={disabled}
      className="flex min-w-0 flex-col gap-2"
    >
      <legend className="mb-1.5 text-sm leading-none font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              className="peer sr-only"
              onChange={() => {
                onChange(option.value);
              }}
            />
            <span
              className={cn(
                "flex cursor-pointer items-center rounded-md border bg-background px-4 py-2 text-sm shadow-xs transition-colors hover:bg-accent",
                "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground",
                "peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {error === undefined ? undefined : (
        <p id={fieldErrorId(name)} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
