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
  // API の 422 で input_file に返ったエラー。
  error?: string | undefined;
}

// 各操作のフォームの「1 入力ファイル」に入れる、入力ファイルの欄とそのファイルのメディア情報。
export function InputFileSection({ value, onChange, mediaInfo, error }: InputFileSectionProps) {
  return (
    <div className="flex flex-col gap-3">
      {/*
        エラーの一覧（OperationFormLayout）から field-input_file へ移れるように、欄をこの id で包む。
        Why not 入力欄そのものにこの id を付ける: PathField は id を自分で作り、外から渡せない（#149 で PathField を書き直し中なので触らない）。
      */}
      <div id={fieldId("input_file")} tabIndex={-1} className="outline-none">
        <FilePickerField
          label="入力ファイル"
          mode="open"
          dialogTitle="入力ファイルを選ぶ"
          placeholder="/home/user/videos/input.mp4"
          value={value}
          {...(error !== undefined && { error })}
          onChange={onChange}
        />
      </div>
      {mediaInfo !== undefined && <MediaInfoPanel state={mediaInfo} />}
    </div>
  );
}
