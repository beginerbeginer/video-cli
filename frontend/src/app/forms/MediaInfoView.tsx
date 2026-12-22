import { useState } from "react";

import type { components } from "@/api/schema";
import type { PathSource } from "@/app/files/FilePickerField";
import { InputFileSection } from "@/app/files/InputFileSection";
import { useInputMediaInfo } from "@/app/files/use-media-info";

export const INFO_OPERATION = "info";

export interface MediaInfoViewProps {
  operation: Pick<components["schemas"]["OperationSummary"], "id" | "label">;
  initialInputFile?: string | undefined;
  onInputFileChange?: (path: string) => void;
}

/**
info の画面。ファイルを選ぶとメディア情報パネルを出すだけで、出力・コマンド・実行は無い。
Why not OperationForm に載せて「実行する」を押させる: API の info は ffprobe の結果を返すだけで、
/api/probe がファイルを選んだ時点で同じ情報を返している。押しても何も起きないボタンを置くことになる。
*/
export function MediaInfoView({
  operation,
  initialInputFile = "",
  onInputFileChange,
}: MediaInfoViewProps) {
  const [inputFile, setInputFile] = useState(initialInputFile);
  // はじめから入っている入力ファイルは、打ち終わりを待たずに問い合わせる。
  const [source, setSource] = useState<PathSource>("browsed");
  const mediaInfo = useInputMediaInfo(inputFile, source);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-xl font-semibold">{operation.label}</h2>
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
            {operation.id}
          </code>
        </div>
        <p className="text-sm text-muted-foreground">
          ファイルを選ぶと、長さ・解像度・コーデック・fps・サイズを表示します。ファイルは変更しません。
        </p>
      </header>
      {/* ほかの操作のフォーム（OperationFormLayout）の「入力ファイル」の区画と同じ形にそろえる。 */}
      <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 text-card-foreground sm:p-6">
        <legend className="px-1 text-base font-semibold">入力ファイル</legend>
        <InputFileSection
          value={inputFile}
          mediaInfo={mediaInfo}
          onChange={(path, nextSource) => {
            setInputFile(path);
            setSource(nextSource);
            onInputFileChange?.(path);
          }}
        />
      </fieldset>
    </div>
  );
}
