import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { ApiFieldError } from "@/api/field-errors";
import { probeQuery } from "@/api/queries";
import type { components } from "@/api/schema";
import { FileBrowser } from "@/app/files/FileBrowser";
import { FilePickerField } from "@/app/files/FilePickerField";
import { copyToClipboard, unavailableReasonOf, waitingReason } from "@/app/forms/form-status";
import { OUTPUT_FIELD } from "@/app/forms/form-types";
import { suggestOutputPath } from "@/app/forms/output-name";
import { OutputWarning } from "@/app/forms/OutputWarning";
import { PREVIEW_QUERY_KEY, useCommandPreview } from "@/app/forms/use-command-preview";
import type { JobRequest, StartJobResult } from "@/app/job/use-job-session";
import { ConcatCompatibility } from "@/components/concat/ConcatCompatibility";
import { ConcatFileList } from "@/components/concat/ConcatFileList";
import { CommandPreview } from "@/components/form/CommandPreview";
import { fieldId } from "@/components/form/field-id";
import { OperationFormLayout } from "@/components/form/OperationFormLayout";
import type { FormError } from "@/components/form/OperationFormLayout";
import type { MediaInfo } from "@/lib/api-types";

import { concatFieldLabel, toCompatibilityProps, toConcatFileItem } from "./concat-items";
import { useConcatCheck } from "./use-concat-check";

import type { ConcatEntry } from "./concat-items";
import type { ConcatCheckState } from "./use-concat-check";

export interface ConcatFormProps {
  operation: components["schemas"]["OperationSummary"];
  // ジョブを始める（useJobSession().start）。始まると実行パネルが今のジョブを出す。
  onStart: (request: JobRequest) => Promise<StartJobResult>;
  // フォームの外の事情で実行できない理由（ffmpeg が無い など）。追加と確認はできる（#131）。
  runDisabledReason?: string | undefined;
  // はじめに一覧に入れておくファイル（前の操作で選んだもの、「この出力で続ける」の出力）。
  initialInputFile?: string | undefined;
}

const INPUT_FILES_FIELD = "input_files";
const MIN_FILES = 2;

const DESCRIPTION =
  "複数の動画を、一覧の上から順につなぎます。形式がそろっていればコピーで速く、そろっていなければ再エンコードして結合します。";

// Why not 連番: 同じファイルを 2 回つなぐこともあり、外して足し直すと番号が重なる。描き直しても変わらない id が要る。
const newEntry = (path: string): ConcatEntry => ({ id: crypto.randomUUID(), path });

function initialEntries(initialInputFile: string): ConcatEntry[] {
  return initialInputFile === "" ? [] : [newEntry(initialInputFile)];
}

// 互換性の確認と preview は同じ入力の誤りを同じ項目名で返すので、片方だけを残す。
function uniqueErrors(errors: readonly ApiFieldError[]): ApiFieldError[] {
  return errors.filter(
    (error, index) =>
      errors.findIndex(
        (other) => other.field === error.field && other.message === error.message,
      ) === index,
  );
}

const INPUT_ITEM_PREFIX = `${INPUT_FILES_FIELD}.`;

// input_files.N のエラーを、その行（ファイルの id）のエラーにする。
function errorsByEntry(
  errors: readonly ApiFieldError[],
  entries: readonly ConcatEntry[],
): Partial<Record<string, string>> {
  const byEntry: Partial<Record<string, string>> = {};
  for (const { field, message } of errors) {
    const entry =
      field?.startsWith(INPUT_ITEM_PREFIX) === true
        ? entries[Number(field.slice(INPUT_ITEM_PREFIX.length))]
        : undefined;
    if (entry !== undefined) {
      byEntry[entry.id] ??= message;
    }
  }
  return byEntry;
}

function CompatibilityArea({
  check,
  paths,
  firstMedia,
}: {
  check: ConcatCheckState;
  paths: readonly string[];
  firstMedia: MediaInfo | undefined;
}) {
  switch (check.status) {
    case "idle": {
      return (
        <p className="text-sm text-muted-foreground">
          2 本以上追加すると、結合の方法を確かめます。
        </p>
      );
    }
    case "loading": {
      return <p className="text-sm text-muted-foreground">結合の方法を確かめています…</p>;
    }
    case "invalid": {
      return (
        <p className="text-sm text-muted-foreground">
          ファイルのエラーを直すと、結合の方法を確かめます。
        </p>
      );
    }
    case "failed": {
      return (
        <p role="alert" className="text-sm text-destructive">
          {check.message}
        </p>
      );
    }
    case "ready": {
      return <ConcatCompatibility {...toCompatibilityProps(check.check, paths, firstMedia)} />;
    }
  }
}

interface SubmitFailure {
  // 失敗したときの値。値を直したら、そのときのエラーは古いので出さない。
  key: string;
  errors: ApiFieldError[];
}

/**
concat（結合）のフォーム。入力がファイルの配列なので OperationForm は使わず、同じ枠（OperationFormLayout）に
結合の一覧（入力ファイル）・結合の方法（設定）・出力ファイル・コマンドを並べる。
*/
export function ConcatForm({
  operation,
  onStart,
  runDisabledReason,
  initialInputFile = "",
}: ConcatFormProps) {
  const defaultOutput = operation.defaults?.[OUTPUT_FIELD];
  const fallbackOutput = typeof defaultOutput === "string" ? defaultOutput : "";
  const [entries, setEntries] = useState(() => initialEntries(initialInputFile));
  const [outputFile, setOutputFile] = useState(() =>
    suggestOutputPath(initialInputFile, fallbackOutput),
  );
  const [isBrowserOpen, setIsBrowserOpen] = useState(false);
  const [overwritePath, setOverwritePath] = useState<string>();
  const [submitFailure, setSubmitFailure] = useState<SubmitFailure>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const paths = entries.map((entry) => entry.path);
  const canCombine = paths.length >= MIN_FILES;
  const parameters = { [INPUT_FILES_FIELD]: paths, [OUTPUT_FIELD]: outputFile };

  // 1 本でも行のタグ（長さ・解像度など）を出したいので、互換性の確認とは別にファイルごとに問い合わせる。
  // Why not /api/concat/check の media を使う: 2 本そろうまで呼べず、1 本目を足した時点では何も出せない。
  const probes = useQueries({ queries: paths.map((path) => probeQuery(path)) });
  const mediaAt = (index: number) => probes[index]?.data;
  const check = useConcatCheck(paths, canCombine);
  const preview = useCommandPreview(operation.id, parameters, canCombine);
  const queryClient = useQueryClient();

  const valuesKey = JSON.stringify(parameters);
  const submitErrors = submitFailure?.key === valuesKey ? submitFailure.errors : [];
  const fieldErrors = uniqueErrors([
    ...submitErrors,
    ...(check.status === "invalid" ? check.errors : []),
    ...(preview.status === "invalid" ? preview.errors : []),
  ]);
  const formErrors: FormError[] = fieldErrors
    .map(({ field, message }) =>
      field === undefined ? undefined : { field, label: concatFieldLabel(field), message },
    )
    .filter((error) => error !== undefined);
  const outputError = fieldErrors.find((error) => error.field === OUTPUT_FIELD)?.message;
  const generalSubmitErrors = submitErrors.filter((error) => error.field === undefined);

  const doesOutputExist = preview.status === "ready" && preview.doesOutputExist;
  const isOverwriteChosen = overwritePath === outputFile;

  const changeEntries = (next: readonly ConcatEntry[]) => {
    const suggested = suggestOutputPath(paths[0] ?? "", fallbackOutput);
    // 提案のまま（または空）なら、新しい 1 本目に合わせて提案し直す。手で直した出力ファイルは書き換えない。
    if (outputFile === "" || outputFile === suggested) {
      setOutputFile(suggestOutputPath(next[0]?.path ?? "", fallbackOutput));
    }
    setEntries(next.map(({ id, path }) => ({ id, path })));
  };

  const submit = async () => {
    setIsSubmitting(true);
    try {
      const result = await onStart({
        operation: operation.id,
        params: parameters,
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

  const readyCheck = check.status === "ready" ? check.check : undefined;
  return (
    <OperationFormLayout
      operationName={operation.label}
      operationId={operation.id}
      description={DESCRIPTION}
      hasInput={entries.length > 0}
      errors={formErrors}
      submitting={isSubmitting}
      disabledReason={
        runDisabledReason ??
        (canCombine
          ? waitingReason(preview, doesOutputExist && !isOverwriteChosen)
          : "動画を 2 本以上追加すると実行できます")
      }
      onSubmit={() => {
        void submit();
      }}
      input={
        <>
          <ConcatFileList
            files={entries.map((entry, index) =>
              toConcatFileItem(entry, index, mediaAt(index), readyCheck),
            )}
            errors={errorsByEntry(fieldErrors, entries)}
            onFilesChange={changeEntries}
            onAddFiles={() => {
              setIsBrowserOpen(true);
            }}
          />
          <FileBrowser
            open={isBrowserOpen}
            onOpenChange={setIsBrowserOpen}
            mode="multiple"
            title="結合する動画を選ぶ"
            onConfirm={(added) => {
              changeEntries([...entries, ...added.map((path) => newEntry(path))]);
            }}
          />
        </>
      }
      settings={<CompatibilityArea check={check} paths={paths} firstMedia={mediaAt(0)} />}
      output={
        <div className="flex flex-col gap-3">
          <FilePickerField
            id={fieldId(OUTPUT_FIELD)}
            label="出力ファイル"
            mode="save"
            dialogTitle="出力ファイルの保存先を選ぶ"
            value={outputFile}
            {...(outputError !== undefined && { error: outputError })}
            onChange={setOutputFile}
          />
          {doesOutputExist && (
            <OutputWarning
              path={outputFile}
              isOverwriteChosen={isOverwriteChosen}
              onOverwrite={() => {
                setOverwritePath(outputFile);
                // 409 のエラーは上書きを選べば解ける。残すと、選んでも実行できない。
                setSubmitFailure(undefined);
              }}
              onRename={setOutputFile}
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
            unavailableReason={
              canCombine
                ? unavailableReasonOf(preview)
                : "動画を 2 本以上追加すると、コマンドを表示します。"
            }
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
