export interface ApiFieldError {
  // 項目に結び付かないエラー（上書きの確認や API の不調など）では無い。
  field?: string;
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toFieldError(value: unknown): ApiFieldError | undefined {
  if (!isRecord(value) || typeof value["message"] !== "string") {
    return undefined;
  }
  const { field, message } = value;
  return typeof field === "string" ? { field, message } : { message };
}

// API は入力エラー（422）と上書きの確認（409）を {"errors": [{field, message}]} で返す（#85, #89）。
// 生成した型は FastAPI の既定の 422（HTTPValidationError）のままなので、形は実行時に確かめる。
// 形が違えば空の配列を返す。何を出すか（HTTP の番号など）は呼ぶ側が決める。
export function parseFieldErrors(body: unknown): ApiFieldError[] {
  const errors = isRecord(body) && Array.isArray(body["errors"]) ? body["errors"] : [];
  return errors.map((error) => toFieldError(error)).filter((error) => error !== undefined);
}
