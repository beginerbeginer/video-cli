import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import type { ApiFieldError } from "@/api/field-errors";
import { fsListQuery } from "@/api/queries";
import type { components } from "@/api/schema";
import { FilePickerField } from "@/app/files/FilePickerField";
import type { PathSource } from "@/app/files/FilePickerField";
import { InputFileSection } from "@/app/files/InputFileSection";
import { useInputMediaInfo } from "@/app/files/use-media-info";
import type { JobRequest, StartJobResult } from "@/app/job/use-job-session";
import { CommandPreview } from "@/components/form/CommandPreview";
import { fieldId } from "@/components/form/field-id";
import { OperationFormLayout } from "@/components/form/OperationFormLayout";
import type { FormError } from "@/components/form/OperationFormLayout";
import { OutputExistsWarning } from "@/components/form/OutputExistsWarning";

import { INPUT_FIELD, OUTPUT_FIELD } from "./form-types";
import { directoryOf, suggestOutputPath } from "./output-name";
import { useCommandPreview } from "./use-command-preview";

import type { FieldBinding, FormValues, OperationFormDefinition } from "./form-types";
import type { PreviewState } from "./use-command-preview";

export interface OperationFormProps {
  operation: components["schemas"]["OperationSummary"];
  definition: OperationFormDefinition;
  // ジョブを始める（useJobSession().start）。始まると実行パネルが今のジョブを出す。
  onStart: (request: JobRequest) => Promise<StartJobResult>;
  // フォームの外の事情で実行できない理由（ffmpeg が無い など）。入力と確認はできる（#131）。
  runDisabledReason?: string | undefined;
  // はじめに入れておく入力ファイル（前の操作で選んだもの、「この出力で続ける」の出力）。
  initialInputFile?: string | undefined;
  onInputFileChange?: (path: string) => void;
}

const COMMON_LABELS: Readonly<Record<string, string>> = {
  [INPUT_FIELD]: "入力ファイル",
  [OUTPUT_FIELD]: "出力ファイル",
};

type OutputSuggester = (inputPath: string, defaultOutput: string) => string;

// 既定値は CLI の XxxForm の値（"./input.mp4" など）なので、設定の項目だけを使う。
// Why not 入力ファイルにも既定値を入れる: 画面では存在しないパスになり、開いた途端に「見つかりません」が出る。
function initialValues(
  defaults: Record<string, unknown> | null,
  initialInputFile: string,
  suggest: OutputSuggester,
): FormValues {
  const values: FormValues = Object.fromEntries(
    Object.entries(defaults ?? {}).map(([name, value]) => [
      name,
      typeof value === "string" || typeof value === "number" ? String(value) : "",
    ]),
  );
  const defaultOutput = values[OUTPUT_FIELD] ?? "";
  return {
    ...values,
    [INPUT_FIELD]: initialInputFile,
    [OUTPUT_FIELD]: suggest(initialInputFile, defaultOutput),
  };
}

function waitingReason(
  preview: PreviewState,
  requiresOverwriteChoice: boolean,
): string | undefined {
  switch (preview.status) {
    case "idle":
    case "invalid": {
      // 入力ファイルが無い・項目のエラーがあるときの理由は OperationFormLayout が出す。
      return preview.status === "invalid" &&
        preview.errors.every((error) => error.field === undefined)
        ? "コマンドを作れないため実行できません"
        : undefined;
    }
    case "loading": {
      return "コマンドを確認しています…";
    }
    case "failed": {
      return "コマンドを作れないため実行できません";
    }
    case "ready": {
      return requiresOverwriteChoice ? "上書きするか、別の名前にしてください" : undefined;
    }
  }
}

function unavailableReasonOf(preview: PreviewState): string | undefined {
  switch (preview.status) {
    case "idle": {
      return "入力ファイルを選ぶと、コマンドを表示します。";
    }
    case "invalid": {
      return preview.errors.some((error) => error.field !== undefined)
        ? "入力のエラーを直すと、コマンドを表示します。"
        : preview.errors[0]?.message;
    }
    case "failed": {
      return preview.message;
    }
    case "loading":
    case "ready": {
      return undefined;
    }
  }
}

async function copyToClipboard(text: string) {
  await navigator.clipboard.writeText(text);
}

function OutputWarning({
  path,
  isOverwriteChosen,
  onOverwrite,
  onRename,
  onUndo,
}: {
  path: string;
  isOverwriteChosen: boolean;
  onOverwrite: () => void;
  onRename: (path: string) => void;
  onUndo: () => void;
}) {
  // preview はファイルがあるかだけを返すので、サイズと更新日時はフォルダの一覧から引く。
  // Why not preview の応答に足す: 一覧の API がすでに同じ情報を返しており、API を変えずに済む。
  const folder = useQuery({ ...fsListQuery(directoryOf(path)), retry: false });
  const entry = folder.data?.entries.find((item) => item.path === path);
  return (
    <OutputExistsWarning
      path={path}
      sizeBytes={entry?.size ?? undefined}
      modifiedAt={entry === undefined ? undefined : new Date(entry.modified)}
      decision={isOverwriteChosen ? "overwrite" : "pending"}
      onOverwrite={onOverwrite}
      onRename={onRename}
      onUndo={onUndo}
    />
  );
}

interface SubmitFailure {
  // 失敗したときの値。値を直したら、そのときのエラーは古いので出さない。
  key: string;
  errors: ApiFieldError[];
}

/**
各操作のフォームの共通の枠。入力ファイル → 設定 → 出力ファイル → コマンド → 実行 を 1 画面に並べる（#131）。
値は react-hook-form で持ち、/api/operations の既定値で始める。操作ごとの設定の欄は definition.Settings が描く。
*/
export function OperationForm({
  operation,
  definition,
  onStart,
  runDisabledReason,
  initialInputFile = "",
  onInputFileChange,
}: OperationFormProps) {
  const suggest = definition.suggestOutputPath ?? suggestOutputPath;
  const form = useForm<FormValues>({
    defaultValues: initialValues(operation.defaults, initialInputFile, suggest),
  });
  const watched = useWatch({ control: form.control });
  // preview と実行に送るのは、API の params の項目（既定値と同じ項目）だけにする。API は知らない項目を断る。
  const values: FormValues = Object.fromEntries(
    Object.keys(form.formState.defaultValues ?? {}).map((name) => [name, watched[name] ?? ""]),
  );
  const inputFile = values[INPUT_FIELD] ?? "";
  const outputFile = values[OUTPUT_FIELD] ?? "";
  const hasInput = inputFile.trim() !== "";

  // はじめから入っている入力ファイルは、打ち終わりを待たずに問い合わせる。
  const [inputSource, setInputSource] = useState<PathSource>("browsed");
  const mediaInfo = useInputMediaInfo(inputFile, inputSource);
  const preview = useCommandPreview(operation.id, values, hasInput);
  // 上書きを選んだ出力ファイル。出力ファイルを変えたら、選び直してもらう。
  const [overwritePath, setOverwritePath] = useState<string>();
  const [submitFailure, setSubmitFailure] = useState<SubmitFailure>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const valuesKey = JSON.stringify(values);
  const submitErrors = submitFailure?.key === valuesKey ? submitFailure.errors : [];
  const fieldErrors = [...submitErrors, ...(preview.status === "invalid" ? preview.errors : [])];
  const errorOf = (name: string) => fieldErrors.find((error) => error.field === name)?.message;
  const labels = { ...COMMON_LABELS, ...definition.fieldLabels };
  const formErrors: FormError[] = fieldErrors
    .map(({ field: name, message }) =>
      name === undefined ? undefined : { field: name, label: labels[name] ?? name, message },
    )
    .filter((error) => error !== undefined);
  const outputError = errorOf(OUTPUT_FIELD);
  const generalSubmitErrors = submitErrors.filter((error) => error.field === undefined);

  const doesOutputExist = preview.status === "ready" && preview.doesOutputExist;
  const isOverwriteChosen = overwritePath === outputFile;

  const setField = (name: string, value: string) => {
    form.setValue(name, value, { shouldDirty: true });
  };
  const field = (name: string): FieldBinding => ({
    name,
    value: values[name] ?? "",
    onChange: (value) => {
      setField(name, value);
    },
    error: errorOf(name),
  });

  const changeInput = (path: string, source: PathSource) => {
    const defaultOutput = operation.defaults?.[OUTPUT_FIELD];
    const fallback = typeof defaultOutput === "string" ? defaultOutput : "";
    // 提案のまま（または空）なら新しい入力に合わせて提案し直す。手で直した出力ファイルは書き換えない。
    if (outputFile === "" || outputFile === suggest(inputFile, fallback)) {
      setField(OUTPUT_FIELD, suggest(path, fallback));
    }
    setField(INPUT_FIELD, path);
    setInputSource(source);
    onInputFileChange?.(path);
  };

  const submit = async () => {
    setIsSubmitting(true);
    try {
      const result = await onStart({
        operation: operation.id,
        params: values,
        overwrite: doesOutputExist && isOverwriteChosen,
      });
      setSubmitFailure(result.ok ? undefined : { key: valuesKey, errors: result.errors });
    } finally {
      setIsSubmitting(false);
    }
  };

  const { Settings } = definition;
  return (
    <OperationFormLayout
      operationName={operation.label}
      operationId={operation.id}
      description={definition.description}
      hasInput={hasInput}
      errors={formErrors}
      submitting={isSubmitting}
      disabledReason={
        runDisabledReason ??
        (hasInput ? waitingReason(preview, doesOutputExist && !isOverwriteChosen) : undefined)
      }
      onSubmit={() => {
        void submit();
      }}
      input={
        <InputFileSection
          value={inputFile}
          onChange={changeInput}
          mediaInfo={mediaInfo}
          error={errorOf(INPUT_FIELD)}
        />
      }
      settings={
        <Settings
          field={field}
          choices={operation.choices}
          mediaInfo={mediaInfo?.status === "ready" ? mediaInfo.info : undefined}
        />
      }
      output={
        <div className="flex flex-col gap-3">
          <FilePickerField
            id={fieldId(OUTPUT_FIELD)}
            label="出力ファイル"
            mode="save"
            dialogTitle="出力ファイルの保存先を選ぶ"
            value={outputFile}
            {...(outputError !== undefined && { error: outputError })}
            onChange={(path) => {
              setField(OUTPUT_FIELD, path);
            }}
          />
          {doesOutputExist && (
            <OutputWarning
              path={outputFile}
              isOverwriteChosen={isOverwriteChosen}
              onOverwrite={() => {
                setOverwritePath(outputFile);
              }}
              onRename={(path) => {
                setField(OUTPUT_FIELD, path);
              }}
              onUndo={() => {
                setOverwritePath(undefined);
              }}
            />
          )}
        </div>
      }
      command={
        <div className="flex flex-col gap-3">
          <CommandPreview
            loading={preview.status === "loading"}
            command={preview.status === "ready" ? preview.commandText : undefined}
            unavailableReason={unavailableReasonOf(preview)}
            onCopy={copyToClipboard}
          />
          {generalSubmitErrors.map((error) => (
            <p key={error.message} role="alert" className="text-sm text-destructive">
              {error.message}
            </p>
          ))}
        </div>
      }
    />
  );
}
