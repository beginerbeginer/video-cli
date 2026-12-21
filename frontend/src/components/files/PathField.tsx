import { FolderOpenIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface PathFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBrowse: () => void;
  placeholder?: string;
  description?: string;
  error?: string;
  disabled?: boolean;
  // 入力欄の id。フォームのエラーの一覧から、この欄へ移るときに使う（field-<API の項目名>）。省くと自動で作る。
  id?: string;
}

// 入力欄の外にいるあいだは、末尾（ファイル名）が見えるように横へ送る。
// 値を「…/videos/a.mp4」のように縮めて出す案もあるが、入力欄は直接書き換えられる場所なので、値そのものは変えない。
function showFileName(input: HTMLInputElement | null) {
  if (input !== null && input.ownerDocument.activeElement !== input) {
    input.scrollLeft = input.scrollWidth;
  }
}

export function PathField({
  label,
  value,
  onChange,
  onBrowse,
  placeholder,
  description,
  error,
  disabled = false,
  id,
}: PathFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;
  const describedBy = [
    description === undefined ? undefined : descriptionId,
    error === undefined ? undefined : errorId,
  ]
    .filter((id) => id !== undefined)
    .join(" ");

  // 描画のたびに呼ばれるコールバック ref で送る案もあるが、値と関係のない描画でも動き、
  // 何をきっかけに送るのかが読み取りにくい。値が変わったときだけ送り直す。
  useLayoutEffect(() => {
    showFileName(inputRef.current);
  }, [value]);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          id={inputId}
          type="text"
          value={value}
          placeholder={placeholder}
          title={value === "" ? undefined : value}
          disabled={disabled}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={describedBy === "" ? undefined : describedBy}
          className="font-mono"
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onBlur={(event) => {
            showFileName(event.currentTarget);
          }}
        />
        <Button type="button" variant="outline" disabled={disabled} onClick={onBrowse}>
          <FolderOpenIcon aria-hidden="true" />
          参照…
        </Button>
      </div>
      {description !== undefined && (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
      {error !== undefined && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
