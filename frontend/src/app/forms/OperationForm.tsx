import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import type { ApiFieldError } from "@/api/field-errors";
import type { components } from "@/api/schema";
import { AdditionalInputSection } from "@/app/files/AdditionalInputSection";
import { FilePickerField } from "@/app/files/FilePickerField";
import type { PathSource } from "@/app/files/FilePickerField";
import { InputFileSection } from "@/app/files/InputFileSection";
import { useInputMediaInfo } from "@/app/files/use-media-info";
import type { JobRequest, StartJobResult } from "@/app/job/use-job-session";
import { CommandPreview } from "@/components/form/CommandPreview";
import { fieldId } from "@/components/form/field-id";
import { OperationFormLayout } from "@/components/form/OperationFormLayout";
import type { FormError } from "@/components/form/OperationFormLayout";
import { fileName } from "@/lib/format-job";

import { copyToClipboard, unavailableReasonOf, waitingReason } from "./form-status";
import { INPUT_FIELD, OUTPUT_FIELD } from "./form-types";
import { suggestOutputPath } from "./output-name";
import { OutputWarning } from "./OutputWarning";
import { PREVIEW_QUERY_KEY, useCommandPreview } from "./use-command-preview";

import type {
  AdditionalInput,
  FieldBinding,
  FormValues,
  OperationFormDefinition,
} from "./form-types";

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

const NO_ADDITIONAL_INPUTS: readonly AdditionalInput[] = [];

type OutputSuggester = (inputPath: string, defaultOutput: string) => string;

// 既定値は CLI の XxxForm の値（"./input.mp4" など）なので、設定の項目だけを使う。
// Why not 入力ファイルにも既定値を入れる: 画面では存在しないパスになり、開いた途端に「見つかりません」が出る。
function initialValues(
  defaults: Record<string, unknown> | null,
  initialInputFile: string,
  suggest: OutputSuggester,
  additionalInputs: readonly AdditionalInput[],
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
    ...Object.fromEntries(additionalInputs.map(({ name }) => [name, ""])),
    [INPUT_FIELD]: initialInputFile,
    [OUTPUT_FIELD]: suggest(initialInputFile, defaultOutput),
  };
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
  const additionalInputs = definition.additionalInputs ?? NO_ADDITIONAL_INPUTS;
  const form = useForm<FormValues>({
    defaultValues: initialValues(operation.defaults, initialInputFile, suggest, additionalInputs),
  });
  const watched = useWatch({ control: form.control });
  // preview と実行に送るのは、API の params の項目（既定値と同じ項目）だけにする。API は知らない項目を断る。
  const values: FormValues = Object.fromEntries(
    Object.keys(form.formState.defaultValues ?? {}).map((name) => [name, watched[name] ?? ""]),
  );
  const inputFile = values[INPUT_FIELD] ?? "";
  const outputFile = values[OUTPUT_FIELD] ?? "";
  const hasInput = inputFile.trim() !== "";
  // まだ選んでいない入力ファイルのうち、画面で先に出てくるもの。
  const missingInput = [{ name: INPUT_FIELD, label: "入力ファイル" }, ...additionalInputs].find(
    ({ name }) => (values[name] ?? "").trim() === "",
  );

  // はじめから入っている入力ファイルは、打ち終わりを待たずに問い合わせる。
  const [inputSource, setInputSource] = useState<PathSource>("browsed");
  const mediaInfo = useInputMediaInfo(inputFile, inputSource);
  const preview = useCommandPreview(operation.id, values, missingInput === undefined);
  const queryClient = useQueryClient();
  // 上書きを選んだときの、出力ファイルと重なるファイル。どちらかが変わったら、選び直してもらう。
  // Why not 出力ファイルの名前だけで覚える: 分割は、名前がそのままでも本数を増やすと重なるファイルが増える。
  const [overwriteKey, setOverwriteKey] = useState<string>();
  const [submitFailure, setSubmitFailure] = useState<SubmitFailure>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const valuesKey = JSON.stringify(values);
  const submitErrors = submitFailure?.key === valuesKey ? submitFailure.errors : [];
  const fieldErrors = [...submitErrors, ...(preview.status === "invalid" ? preview.errors : [])];
  const errorOf = (name: string) => fieldErrors.find((error) => error.field === name)?.message;
  const labels = {
    ...COMMON_LABELS,
    ...Object.fromEntries(additionalInputs.map(({ name, label }) => [name, label])),
    ...definition.fieldLabels,
  };
  const formErrors: FormError[] = fieldErrors
    .map(({ field: name, message }) =>
      name === undefined ? undefined : { field: name, label: labels[name] ?? name, message },
    )
    .filter((error) => error !== undefined);
  const outputError = errorOf(OUTPUT_FIELD);
  const generalSubmitErrors = submitErrors.filter((error) => error.field === undefined);

  const doesOutputExist = preview.status === "ready" && preview.doesOutputExist;
  const outputFiles = preview.status === "ready" ? preview.outputFiles : [];
  const existingFiles = preview.status === "ready" ? preview.existingOutputFiles : [];
  const hasManyOutputs = outputFiles.length > 1;
  const currentOverwriteKey = JSON.stringify([outputFile, ...existingFiles]);
  const isOverwriteChosen = overwriteKey === currentOverwriteKey;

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
      if (!result.ok) {
        // 確かめたあとに出力ファイルができていると 409 になる（同じ設定でもう一度実行したときなど）。
        // 確かめ直さないと、画面には警告が出ず、上書きを選べないまま止まる。
        await queryClient.invalidateQueries({ queryKey: PREVIEW_QUERY_KEY });
      }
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
        (missingInput === undefined
          ? waitingReason(preview, doesOutputExist && !isOverwriteChosen)
          : `${missingInput.label}を選ぶと実行できます`)
      }
      onSubmit={() => {
        void submit();
      }}
      input={
        <div className="flex flex-col gap-4">
          <InputFileSection
            value={inputFile}
            onChange={changeInput}
            mediaInfo={mediaInfo}
            error={errorOf(INPUT_FIELD)}
          />
          {additionalInputs.map(({ name, label, fileKind }) => (
            <AdditionalInputSection
              key={name}
              name={name}
              label={label}
              fileKind={fileKind}
              value={values[name] ?? ""}
              error={errorOf(name)}
              onChange={(path) => {
                setField(name, path);
              }}
            />
          ))}
        </div>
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
          {hasManyOutputs && (
            <p className="text-sm break-all text-muted-foreground">
              {`${String(outputFiles.length)} 個のファイルができます（${fileName(outputFiles[0] ?? "")} 〜 ${fileName(outputFiles.at(-1) ?? "")}）。`}
            </p>
          )}
          {doesOutputExist && (
            <OutputWarning
              path={outputFile}
              existingPaths={hasManyOutputs ? existingFiles : undefined}
              isOverwriteChosen={isOverwriteChosen}
              onOverwrite={() => {
                setOverwriteKey(currentOverwriteKey);
                // 409 のエラーは上書きを選べば解ける。残すと、選んでも実行できない。
                setSubmitFailure(undefined);
              }}
              onRename={(path) => {
                setField(OUTPUT_FIELD, path);
              }}
              onUndo={() => {
                setOverwriteKey(undefined);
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
            unavailableReason={unavailableReasonOf(preview, missingInput?.label)}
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
