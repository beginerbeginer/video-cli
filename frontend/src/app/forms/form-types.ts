import type { MediaInfo } from "@/lib/api-types";

import type { ReactNode } from "react";

// API の params と同じ項目名で、値はすべて入力欄の文字列のまま持つ。数値として読むのは API（usecases の validate_xxx_form）。
// Why not 数値の型で持つ: API は数値の項目も文字列で受け（api/operation_specs_basic.py）、
// 読めないときの日本語のメッセージを項目ごとに返す。画面で数値に直すと、その誤りを API に渡せない。
export type FormValues = Record<string, string>;

export const INPUT_FIELD = "input_file";
export const OUTPUT_FIELD = "output_file";

// 設定の欄の部品（NumberField・TimeInput・CrfField）にそのまま広げて渡せる形。
export interface FieldBinding {
  name: string;
  value: string;
  onChange: (value: string) => void;
  // API の 422・409 で、この項目に返ったエラー。
  error: string | undefined;
}

export interface SettingsProps {
  field: (name: string) => FieldBinding;
  // 入力ファイルの情報（読めたときだけ）。trim の範囲の帯や speed の出力の長さの目安に使う。
  mediaInfo: MediaInfo | undefined;
}

/**
各操作のフォームで違うところ。#97 で操作を足すときは、これを 1 つ作って operation-forms.ts に登録する。
入力ファイル・出力ファイル・コマンド・実行は OperationForm が共通で受け持つ。
*/
export interface OperationFormDefinition {
  description: ReactNode;
  // 設定の項目名 → 画面の表示名。エラーの一覧（「音量の倍率: …」）に使う。
  fieldLabels: Readonly<Record<string, string>>;
  Settings: (props: SettingsProps) => ReactNode;
}
