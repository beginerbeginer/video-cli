import { useQuery } from "@tanstack/react-query";

import { fsListQuery } from "@/api/queries";
import { OutputExistsWarning } from "@/components/form/OutputExistsWarning";

import { directoryOf } from "./output-name";

// 出力ファイルがすでにあるときの警告。操作のフォーム（OperationForm）と concat のフォーム（ConcatForm）で使う。
export function OutputWarning({
  path,
  existingPaths,
  isOverwriteChosen,
  onOverwrite,
  onRename,
  onUndo,
}: {
  path: string;
  // 実際に重なるファイル。出力が複数になる操作でだけ渡す。
  existingPaths?: readonly string[] | undefined;
  isOverwriteChosen: boolean;
  onOverwrite: () => void;
  onRename: (path: string) => void;
  onUndo: () => void;
}) {
  // preview はファイルがあるかだけを返すので、サイズと更新日時はフォルダの一覧から引く。
  // Why not preview の応答に足す: 一覧の API がすでに同じ情報を返しており、API を変えずに済む。
  const folder = useQuery({ ...fsListQuery(directoryOf(path)), retry: false });
  // 複数のファイルが重なるときは、1 つだけのサイズを出しても読み違えるので引かない。
  const [shownPath, ...others] = existingPaths ?? [path];
  const entry =
    others.length > 0 ? undefined : folder.data?.entries.find((item) => item.path === shownPath);
  return (
    <OutputExistsWarning
      path={path}
      existingPaths={existingPaths}
      sizeBytes={entry?.size ?? undefined}
      modifiedAt={entry === undefined ? undefined : new Date(entry.modified)}
      decision={isOverwriteChosen ? "overwrite" : "pending"}
      onOverwrite={onOverwrite}
      onRename={onRename}
      onUndo={onUndo}
    />
  );
}
