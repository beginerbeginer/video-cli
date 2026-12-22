import { CheckCircle2Icon, TriangleAlertIcon } from "lucide-react";
import { useId } from "react";

import { fileName } from "@/lib/format-job";

import { describeDifference, describeFieldValue, formatTarget } from "./concat-format";

import type { ConcatDifference, ConcatField, ConcatTarget } from "./concat-types";

/**
/api/concat/check の結果のうち、結合方法とその理由を出すのに要るもの（キーは camelCase）。
Why not compatible を受け取る: API は compatible と strategy を両方返すが、画面に出すのは結合方法なので strategy だけにする。
*/
export interface ConcatCompatibilityProps {
  strategy: "copy" | "reencode";
  // 結合する順のパス。removableToCopy の番号からファイル名を引くのに使う。
  files: readonly string[];
  // コピーで結合できるとき、全ファイルでそろっている項目（1 本目の値）。
  alignedValues: readonly { field: ConcatField; value: string }[];
  differences: readonly ConcatDifference[];
  target?: ConcatTarget;
  removableToCopy: readonly number[];
}

export function ConcatCompatibility(props: ConcatCompatibilityProps) {
  return props.strategy === "copy" ? <CopyView {...props} /> : <ReencodeView {...props} />;
}

function CopyView({ alignedValues }: Pick<ConcatCompatibilityProps, "alignedValues">) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-lg border border-success/40 bg-success/10 p-4"
    >
      <h2 id={headingId} className="flex items-center gap-2 font-semibold text-success">
        <CheckCircle2Icon className="size-4" aria-hidden="true" />
        コピーで速く結合
      </h2>
      <p className="text-sm">再エンコードせずにつなぐので、画質が落ちず、すぐに終わります。</p>
      {alignedValues.length > 0 && (
        <>
          <h3 className="text-sm font-medium">そろっている項目</h3>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {alignedValues.map(({ field, value }) => (
              <li key={field}>{describeFieldValue(field, value)}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ReencodeView({ files, differences, target, removableToCopy }: ConcatCompatibilityProps) {
  const headingId = useId();
  const reasonsId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4"
    >
      <h2 id={headingId} className="flex items-center gap-2 font-semibold text-warning">
        <TriangleAlertIcon className="size-4" aria-hidden="true" />
        再エンコードして結合（時間がかかります）
      </h2>
      <div className="flex flex-col gap-1">
        <h3 id={reasonsId} className="text-sm font-medium">
          違い
        </h3>
        <ul aria-labelledby={reasonsId} className="list-disc pl-5 text-sm">
          {differences.map((difference) => (
            <li key={`${String(difference.index)}-${difference.field}`}>
              {describeDifference(difference)}
            </li>
          ))}
        </ul>
      </div>
      {target !== undefined && (
        <p className="text-sm">
          <span className="font-medium">そろえる先: </span>
          <span>{formatTarget(target)}</span>
        </p>
      )}
      {/* Why not 解像度が同じときも出す: 映像の無い結合や、fps だけが違う結合では帯は付かないので、言うと誤解を招く。 */}
      {target?.resolution !== undefined &&
        differences.some(({ field }) => field === "resolution") && (
          <p className="text-sm text-muted-foreground">
            解像度の違う動画は、縦横比を保ったまま収め、余りを黒い帯で埋めます。
          </p>
        )}
      {removableToCopy.length > 0 && (
        <ul className="text-sm text-muted-foreground">
          {removableToCopy.map((index) => (
            <li key={index}>
              {`${String(index + 1)} 本目 ${fileName(files[index] ?? "")} を外すと、コピーで速く結合できます。`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
