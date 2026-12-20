import { NumberField } from "./NumberField";

import type { PresetOption } from "./PresetGroup";

const CRF_MIN = 0;
const CRF_MAX = 51;
const CRF_STANDARD = 23;
// x264 の目安。CRF が 6 上がるとビットレート（≒ファイルサイズ）がおよそ半分になる。
const CRF_HALVING_STEP = 6;

const CRF_PRESETS: readonly PresetOption[] = [
  { label: "18", value: "18", description: "高画質・大きい" },
  { label: "23", value: "23", description: "標準・おすすめ" },
  { label: "28", value: "28", description: "小さい・画質はやや落ちる" },
];

export interface CrfFieldProps {
  value: string;
  onChange: (value: string) => void;
  name?: string;
  error?: string | undefined;
  disabled?: boolean | undefined;
}

function readCrf(value: string): number | undefined {
  if (!/^\d+$/.test(value.trim())) {
    return undefined;
  }
  const crf = Number(value);
  return crf >= CRF_MIN && crf <= CRF_MAX ? crf : undefined;
}

function sizeComparedToStandard(crf: number): string {
  if (crf === CRF_STANDARD) {
    return `標準（${String(CRF_STANDARD)}）と同じくらいのサイズ`;
  }
  const ratio = 2 ** ((CRF_STANDARD - crf) / CRF_HALVING_STEP);
  // 目安なので有効数字 2 桁で足りる。細かく出すと正確な予測のように読める。
  const text = ratio >= 10 ? String(Math.round(ratio)) : ratio.toPrecision(2).replace(/\.0$/, "");
  return `標準（${String(CRF_STANDARD)}）と比べて、サイズはおよそ ${text} 倍`;
}

function CrfScale({ crf }: { crf: number }) {
  return (
    <div className="flex flex-col gap-1">
      <div
        role="img"
        aria-label={`CRF ${String(crf)}（${String(CRF_MIN)}〜${String(CRF_MAX)} の目盛り）`}
        className="relative h-2 rounded-full bg-muted"
      >
        <div
          className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary"
          style={{ left: `${String((crf / CRF_MAX) * 100)}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>きれい・大きい</span>
        <span>粗い・小さい</span>
      </div>
      <p className="text-sm text-muted-foreground">{sizeComparedToStandard(crf)}</p>
    </div>
  );
}

export function CrfField({ value, onChange, name = "crf_raw", error, disabled }: CrfFieldProps) {
  const crf = readCrf(value);
  return (
    <NumberField
      name={name}
      label="CRF（画質）"
      description="小さいほどきれいで、ファイルは大きくなります。数字が 6 上がるごとに、サイズはおよそ半分"
      min={CRF_MIN}
      max={CRF_MAX}
      integer
      presets={CRF_PRESETS}
      estimate={crf === undefined ? undefined : <CrfScale crf={crf} />}
      value={value}
      onChange={onChange}
      error={error}
      disabled={disabled}
    />
  );
}
