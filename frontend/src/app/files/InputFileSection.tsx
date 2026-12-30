import type { FileKind } from "@/components/files/file-kind";
import { MediaInfoPanel } from "@/components/files/MediaInfoPanel";
import type { MediaInfoState } from "@/components/files/MediaInfoPanel";
import { fieldId } from "@/components/form/field-id";

import { FilePickerField } from "./FilePickerField";

import type { PathSource } from "./FilePickerField";

export interface InputFileSectionProps {
  value: string;
  onChange: (value: string, source: PathSource) => void;
  // useInputMediaInfo(value, source) の結果。設定の欄（trim の長さなど）も同じ情報を使うので、問い合わせは親が持つ。
  mediaInfo: MediaInfoState | undefined;
  // API の 422 でこの項目に返ったエラー。
  error?: string | undefined;
  // API の項目名と表示名。省くと、どの操作にもある 1 つ目の入力ファイル。
  name?: string | undefined;
  label?: string | undefined;
  fileKind?: FileKind | undefined;
}

const PLACEHOLDERS: Readonly<Record<FileKind, string>> = {
  video: "/home/user/videos/input.mp4",
  audio: "/home/user/music/bgm.mp3",
};

// 各操作のフォームの「1 入力ファイル」に入れる、入力ファイルの欄とそのファイルのメディア情報。
export function InputFileSection({
  value,
  onChange,
  mediaInfo,
  error,
  name = "input_file",
  label = "入力ファイル",
  fileKind = "video",
}: InputFileSectionProps) {
  return (
    <div className="flex flex-col gap-3">
      <FilePickerField
        // エラーの一覧（OperationFormLayout）から、この id で入力欄へ移る。
        id={fieldId(name)}
        label={label}
        mode="open"
        dialogTitle={`${label}を選ぶ`}
        fileKind={fileKind}
        placeholder={PLACEHOLDERS[fileKind]}
        value={value}
        {...(error !== undefined && { error })}
        onChange={onChange}
      />
      {mediaInfo !== undefined && <MediaInfoPanel state={mediaInfo} fileKind={fileKind} />}
    </div>
  );
}
