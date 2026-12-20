// 入力欄の id を API の field 名（422 の errors[].field）から作る。
// エラーの一覧（OperationFormLayout）から同じ規則で id を引けば、該当する項目へ移れる。
export const fieldId = (name: string) => `field-${name}`;
export const fieldErrorId = (name: string) => `${fieldId(name)}-error`;
export const fieldDescriptionId = (name: string) => `${fieldId(name)}-description`;
