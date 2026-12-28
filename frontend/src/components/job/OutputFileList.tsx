import { useId } from "react";

import { fileName } from "@/lib/format-job";

export interface OutputFileListProps {
  files: readonly string[];
  selected: string;
  onSelect: (file: string) => void;
}

/**
出力が複数になる操作でできたファイルの一覧。次に使う 1 つを選ぶ。
Why not 行ごとに「コピー」「続ける」のボタンを置く: 本数の 2 倍のボタンが並び、Tab での移動も長くなる。
*/
export function OutputFileList({ files, selected, onSelect }: OutputFileListProps) {
  const groupId = useId();
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="mb-2 text-sm font-medium">{`できたファイル（${String(files.length)} 個）`}</legend>
      <div className="max-h-48 overflow-y-auto rounded-md border">
        {files.map((file) => (
          <label
            key={file}
            className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-sm hover:bg-accent has-checked:bg-accent"
          >
            <input
              type="radio"
              name={groupId}
              value={file}
              checked={file === selected}
              className="mt-1 shrink-0 accent-primary"
              onChange={() => {
                onSelect(file);
              }}
            />
            <span className="min-w-0 font-mono break-all">{fileName(file)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
