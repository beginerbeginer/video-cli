import { formatDurationJa, formatHms } from "./time";

export interface TrimRangeBarProps {
  durationSeconds: number;
  // 入力が読めないときは undefined を渡す。そのときは帯を出さない。
  startSeconds?: number | undefined;
  endSeconds?: number | undefined;
}

const toPercent = (value: number, total: number) => `${String((value / total) * 100)}%`;

// Why not 範囲が正しくないときも帯を描いて赤くする: 正しくない範囲を形にすると、
// 「この範囲で切り出される」と読み違えやすい。エラーの文言は TimeInput 側に任せる。
export function TrimRangeBar({ durationSeconds, startSeconds, endSeconds }: TrimRangeBarProps) {
  const isValid =
    startSeconds !== undefined &&
    endSeconds !== undefined &&
    durationSeconds > 0 &&
    startSeconds >= 0 &&
    startSeconds < endSeconds &&
    endSeconds <= durationSeconds;

  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="img"
        aria-label={
          isValid
            ? `${formatDurationJa(durationSeconds)} の動画のうち ${formatHms(startSeconds)} から ${formatHms(endSeconds)} まで`
            : `${formatDurationJa(durationSeconds)} の動画。切り出す範囲はまだ決まっていません`
        }
        className="relative h-3 w-full overflow-hidden rounded-full bg-muted"
      >
        {isValid ? (
          <div
            data-testid="trim-range-band"
            className="absolute inset-y-0 rounded-full bg-primary"
            style={{
              left: toPercent(startSeconds, durationSeconds),
              width: toPercent(endSeconds - startSeconds, durationSeconds),
            }}
          />
        ) : undefined}
      </div>
      <div className="flex items-baseline justify-between gap-2 font-mono text-xs text-muted-foreground">
        <span>{formatHms(0)}</span>
        {isValid ? (
          <span className="font-sans text-sm text-foreground">
            切り出す長さ {formatDurationJa(endSeconds - startSeconds)}
          </span>
        ) : undefined}
        <span>{formatHms(durationSeconds)}</span>
      </div>
    </div>
  );
}
