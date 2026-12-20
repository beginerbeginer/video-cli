import { CircleAlert } from "lucide-react";

import { cn } from "@/lib/utils";

import { fieldDescriptionId, fieldErrorId, fieldId } from "./field-id";

import type { ReactNode } from "react";

export interface FieldControlProps {
  id: string;
  name: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
}

export interface FormFieldProps {
  // API の params の項目名（422 の errors[].field と同じ）。入力欄の id もここから作る。
  name: string;
  label: ReactNode;
  description?: ReactNode;
  error?: string | undefined;
  // 入力欄の横や下に添える補足（言い換え・範囲など）。説明と違い、読み上げの対象にはしない。
  hint?: ReactNode;
  className?: string;
  // Why not 子要素に aria 属性を cloneElement で差し込む: 子が自作の部品だと属性が届いたか型で確かめられない。
  children: (control: FieldControlProps) => ReactNode;
}

export function FormField({
  name,
  label,
  description,
  error,
  hint,
  className,
  children,
}: FormFieldProps) {
  const hasError = error !== undefined && error !== "";
  const describedBy = [
    description === undefined ? undefined : fieldDescriptionId(name),
    hasError ? fieldErrorId(name) : undefined,
  ]
    .filter((id) => id !== undefined)
    .join(" ");

  return (
    <div data-field={name} className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={fieldId(name)} className="text-sm leading-none font-medium">
        {label}
      </label>
      {description === undefined ? undefined : (
        <p id={fieldDescriptionId(name)} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {children({
        id: fieldId(name),
        name,
        "aria-invalid": hasError ? true : undefined,
        "aria-describedby": describedBy === "" ? undefined : describedBy,
      })}
      {hint}
      {hasError ? (
        <p id={fieldErrorId(name)} className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : undefined}
    </div>
  );
}
