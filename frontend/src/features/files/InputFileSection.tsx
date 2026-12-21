import { useState } from "react";

import { MediaInfoPanel } from "@/components/files/MediaInfoPanel";

import { FilePickerField } from "./FilePickerField";
import { useDebouncedValue } from "./use-debounced-value";
import { useMediaInfo } from "./use-media-info";

import type { PathSource } from "./FilePickerField";

// 打ち終わったとみなすまでの時間。1 文字ごとに問い合わせると、途中のパスで「存在しません」が出続ける。
const TYPING_DELAY_MS = 400;

// 入力ファイルの欄と、そのファイルのメディア情報。各操作のフォーム（#96）ができるまで、メイン領域でファイル選択を試せるようにする。
export function InputFileSection() {
  const [path, setPath] = useState("");
  const [source, setSource] = useState<PathSource>("typed");
  const typedPath = useDebouncedValue(path, TYPING_DELAY_MS);
  // ダイアログで選んだパスは打ち終わりを待たずに問い合わせる。
  const mediaInfo = useMediaInfo((source === "browsed" ? path : typedPath).trim());

  return (
    <section aria-label="入力ファイル" className="flex flex-col gap-3">
      <FilePickerField
        label="入力ファイル"
        mode="open"
        dialogTitle="入力ファイルを選ぶ"
        placeholder="/home/user/videos/input.mp4"
        value={path}
        onChange={(value, changedBy) => {
          setPath(value);
          setSource(changedBy);
        }}
      />
      {mediaInfo !== undefined && <MediaInfoPanel state={mediaInfo} />}
    </section>
  );
}
