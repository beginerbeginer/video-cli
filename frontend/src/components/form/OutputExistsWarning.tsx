import { TriangleAlert } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";

import { formatDateTime, formatFileSize, suggestAlternativeName } from "./format";

export type OutputExistsDecision = "pending" | "overwrite";

export interface OutputExistsWarningProps {
  // 出力ファイルの欄の名前。「別の名前にする」の提案はこれから作る。
  path: string;
  // 実際に重なるファイル。省くと path そのもの。連番で書き出す操作では、path と違う名前になる。
  existingPaths?: readonly string[] | undefined;
  // 画面がフォルダの一覧から引くので、読み込み中や読めなかったときは分からない。そのときは出さない。
  // Why not 分かるまで警告を出さない: 実行は「上書きするか別の名前にするか」を選ぶまで止めるので、選べる形を先に出す。
  sizeBytes?: number | undefined;
  modifiedAt?: Date | undefined;
  // "overwrite" のときだけ、画面は API に overwrite: true を送る（#89）。
  decision: OutputExistsDecision;
  onOverwrite: () => void;
  onRename: (newPath: string) => void;
  onUndo: () => void;
}

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function OutputExistsWarning({
  path,
  existingPaths,
  sizeBytes,
  modifiedAt,
  decision,
  onOverwrite,
  onRename,
  onUndo,
}: OutputExistsWarningProps) {
  const titleId = useId();
  const alternative = suggestAlternativeName(path);
  const shownPaths = existingPaths ?? [path];

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-md border border-warning/40 bg-warning/10 p-4 text-sm"
    >
      <div className="flex items-start gap-2">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={titleId} className="font-medium">
            出力ファイルがすでにあります
            {shownPaths.length > 1 && `（${String(shownPaths.length)} 個）`}
          </h3>
          {shownPaths.length > 1 ? (
            <ul
              aria-label="すでにあるファイル"
              className="max-h-32 overflow-y-auto font-mono break-all"
            >
              {shownPaths.map((existing) => (
                <li key={existing}>{existing}</li>
              ))}
            </ul>
          ) : (
            <p className="font-mono break-all">{shownPaths[0]}</p>
          )}
          {sizeBytes === undefined && modifiedAt === undefined ? undefined : (
            <dl className="flex flex-wrap gap-x-4 gap-y-1">
              {sizeBytes === undefined ? undefined : (
                <div className="flex gap-1">
                  <dt>サイズ</dt>
                  <dd>{formatFileSize(sizeBytes)}</dd>
                </div>
              )}
              {modifiedAt === undefined ? undefined : (
                <div className="flex gap-1">
                  <dt>更新日時</dt>
                  <dd>{formatDateTime(modifiedAt)}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      </div>
      {decision === "pending" ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onOverwrite}>
            上書きする
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onRename(alternative);
            }}
          >
            別の名前にする（{baseName(alternative)}）
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-medium">既存のファイルを上書きします</p>
          <Button type="button" variant="outline" size="sm" onClick={onUndo}>
            取り消す
          </Button>
        </div>
      )}
    </section>
  );
}
