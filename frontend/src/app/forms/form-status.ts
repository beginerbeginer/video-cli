import type { PreviewState } from "./use-command-preview";

// 操作のフォーム（OperationForm）と concat のフォーム（ConcatForm）で共通の、preview の状態から出す文言。

export function waitingReason(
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

export function unavailableReasonOf(
  preview: PreviewState,
  missingInputLabel = "入力ファイル",
): string | undefined {
  switch (preview.status) {
    case "idle": {
      return `${missingInputLabel}を選ぶと、コマンドを表示します。`;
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

export async function copyToClipboard(text: string) {
  await navigator.clipboard.writeText(text);
}
