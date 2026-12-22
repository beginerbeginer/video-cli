import { useQuery } from "@tanstack/react-query";

import { fsListQuery } from "@/api/queries";
import { OutputExistsWarning } from "@/components/form/OutputExistsWarning";

import { directoryOf } from "./output-name";

// 出力ファイルがすでにあるときの警告。操作のフォーム（OperationForm）と concat のフォーム（ConcatForm）で使う。
export function OutputWarning({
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
