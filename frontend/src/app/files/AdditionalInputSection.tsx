import { useState } from "react";

import { InputFileSection } from "./InputFileSection";
import { useInputMediaInfo } from "./use-media-info";

import type { PathSource } from "./FilePickerField";
import type { InputFileSectionProps } from "./InputFileSection";

export type AdditionalInputSectionProps = Omit<InputFileSectionProps, "mediaInfo" | "onChange"> & {
  onChange: (value: string) => void;
};

// 2 つ目以降の入力ファイルの欄。1 つ目と違い、情報は表示にしか使わないので、問い合わせもここで持つ。
// Why not OperationForm で問い合わせる: 欄の数が操作ごとに違い、フックを決まった回数だけ呼べない。
export function AdditionalInputSection({ value, onChange, ...props }: AdditionalInputSectionProps) {
  const [source, setSource] = useState<PathSource>("browsed");
  const mediaInfo = useInputMediaInfo(value, source);
  return (
    <InputFileSection
      {...props}
      value={value}
      mediaInfo={mediaInfo}
      onChange={(path, nextSource) => {
        onChange(path);
        setSource(nextSource);
      }}
    />
  );
}
