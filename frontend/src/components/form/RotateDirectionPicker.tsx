import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, Undo2 } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";

import { ROTATE_DIRECTIONS } from "./rotate-directions";

import type { RotateDirection } from "./rotate-directions";
import type { LucideIcon } from "lucide-react";

const ICONS: Record<RotateDirection, LucideIcon> = {
  right90: RotateCw,
  left90: RotateCcw,
  rot180: Undo2,
  // lucide の名前は「どの軸で折り返すか」なので、左右の入れ替えは FlipVertical2（縦の軸）になる。
  hflip: FlipVertical2,
  vflip: FlipHorizontal2,
};

export interface RotateDirectionPickerProps {
  value: RotateDirection;
  onChange: (value: RotateDirection) => void;
  name?: string;
  // 選べる向きの値（API の /api/operations の choices）。省くとすべての向きを出す。
  // 部品の知らない値はアイコンと説明が無いので出さない。
  values?: readonly string[] | undefined;
  disabled?: boolean | undefined;
}

// role="radio" のボタンで作る案もあるが、矢印キーでの移動やフォーカスの管理を自前で持つことになる。
// 本物のラジオボタンを見えなくしてラベルを押しボタン風に見せれば、ブラウザの動きをそのまま使える。
export function RotateDirectionPicker({
  value,
  onChange,
  name = "direction",
  values,
  disabled,
}: RotateDirectionPickerProps) {
  const descriptionId = useId();
  const directions =
    values === undefined
      ? ROTATE_DIRECTIONS
      : ROTATE_DIRECTIONS.filter((direction) => values.includes(direction.value));
  const selected = ROTATE_DIRECTIONS.find((direction) => direction.value === value);

  return (
    <fieldset
      aria-describedby={descriptionId}
      disabled={disabled}
      className="flex min-w-0 flex-col gap-2"
    >
      <legend className="mb-1.5 text-sm leading-none font-medium">回転・反転の向き</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {directions.map((direction) => {
          const Icon = ICONS[direction.value];
          return (
            <label key={direction.value} className="relative">
              <input
                type="radio"
                name={name}
                value={direction.value}
                checked={direction.value === value}
                className="peer sr-only"
                onChange={() => {
                  onChange(direction.value);
                }}
              />
              <span
                className={cn(
                  "flex h-full cursor-pointer flex-col items-center gap-1.5 rounded-md border bg-background px-3 py-3 text-sm shadow-xs transition-colors hover:bg-accent",
                  "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground",
                  "peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                  "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
                )}
              >
                <Icon aria-hidden className="size-5" />
                {direction.label}
              </span>
            </label>
          );
        })}
      </div>
      <p id={descriptionId} aria-live="polite" className="text-sm text-muted-foreground">
        {selected?.description}
      </p>
    </fieldset>
  );
}
