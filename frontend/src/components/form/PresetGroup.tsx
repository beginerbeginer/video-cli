import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PresetOption {
  label: string;
  value: string;
  // ボタンの中に小さく添える説明（CRF の「高画質・大きい」など）。
  description?: string;
}

export interface PresetGroupProps {
  label: string;
  options: readonly PresetOption[];
  selectedValue?: string | undefined;
  onSelect: (value: string) => void;
  disabled?: boolean | undefined;
  className?: string;
}

// Why not ラジオボタンにする: プリセットは「値を入れる近道」で、選んだあとに欄の数値を自由に直せる。
// どれも選ばれていない状態が普通にあるので、押しボタン（aria-pressed）として扱う。
export function PresetGroup({
  label,
  options,
  selectedValue,
  onSelect,
  disabled,
  className,
}: PresetGroupProps) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((option) => {
        const isSelected = option.value === selectedValue;
        return (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={isSelected ? "default" : "outline"}
            aria-pressed={isSelected}
            disabled={disabled}
            className={cn(option.description !== undefined && "h-auto flex-col gap-0 py-1.5")}
            onClick={() => {
              onSelect(option.value);
            }}
          >
            <span>{option.label}</span>
            {option.description === undefined ? undefined : (
              <span
                className={cn(
                  "text-xs font-normal",
                  isSelected ? "text-primary-foreground/80" : "text-muted-foreground",
                )}
              >
                {option.description}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
