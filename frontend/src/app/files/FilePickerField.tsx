import { useState } from "react";

import type { FileKind } from "@/components/files/file-kind";
import { fileNameOf } from "@/components/files/path-utils";
import { PathField } from "@/components/files/PathField";
import type { PathFieldProps } from "@/components/files/PathField";

import { FileBrowser } from "./FileBrowser";

// 打ち込んだ値か、ダイアログで選んだ値か。打ち込んでいる途中の値でメディア情報を問い合わせないために分ける。
export type PathSource = "typed" | "browsed";

export interface FilePickerFieldProps extends Omit<PathFieldProps, "onBrowse" | "onChange"> {
  onChange: (value: string, source: PathSource) => void;
  // 開く: 既存のファイルを選ぶ（入力ファイル）。保存: フォルダを選んでファイル名を入れる（出力ファイル）。
  // 複数選択は入力欄 1 つに収まらないので、concat（#98）では FileBrowser を直接使う。
  mode: "open" | "save";
  dialogTitle: string;
  // ダイアログで、はじめに出すファイルの種類。省くと動画。
  fileKind?: FileKind;
}

// パスの入力欄と「参照」ボタン、ファイル選択のダイアログをまとめたもの。各操作のフォーム（#96 以降）から使う。
export function FilePickerField({
  mode,
  dialogTitle,
  fileKind,
  ...fieldProps
}: FilePickerFieldProps) {
  const [isBrowserOpen, setIsBrowserOpen] = useState(false);
  const { value, onChange } = fieldProps;
  const fileName = fileNameOf(value);

  return (
    <>
      <PathField
        {...fieldProps}
        onChange={(typed) => {
          onChange(typed, "typed");
        }}
        onBrowse={() => {
          setIsBrowserOpen(true);
        }}
      />
      <FileBrowser
        open={isBrowserOpen}
        onOpenChange={setIsBrowserOpen}
        mode={mode}
        title={dialogTitle}
        {...(fileKind !== undefined && { fileKind })}
        // 保存先を選び直すときは、フォルダだけ変えることが多いので、今のファイル名を残しておく。
        {...(mode === "save" && fileName !== "" && { defaultFileName: fileName })}
        onConfirm={([path]) => {
          if (path !== undefined) {
            onChange(path, "browsed");
          }
        }}
      />
    </>
  );
}
