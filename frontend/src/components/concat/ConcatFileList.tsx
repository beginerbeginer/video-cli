import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { fieldId } from "@/components/form/field-id";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fileName, formatDuration } from "@/lib/format-job";
import { cn } from "@/lib/utils";

import {
  buildFileTags,
  moveByStep,
  moveById,
  removeById,
  totalDurationSeconds,
} from "./concat-files";

import type { ConcatFileItem } from "./concat-types";
import type {
  Announcements,
  DragEndEvent,
  ScreenReaderInstructions,
  UniqueIdentifier,
} from "@dnd-kit/core";

export interface ConcatFileListProps {
  files: readonly ConcatFileItem[];
  onFilesChange: (files: readonly ConcatFileItem[]) => void;
  onAddFiles: () => void;
  // ファイルの id → そのファイルのエラー（API の 422 の input_files.N のメッセージなど）。
  errors?: Readonly<Partial<Record<string, string>>>;
}

const NO_ERRORS: Readonly<Partial<Record<string, string>>> = {};

const SCREEN_READER_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    "スペースキーで持ち上げ、上下の矢印キーで動かし、もう一度スペースキーで置きます。Esc キーで取り消します。",
};

function buildAnnouncements(files: readonly ConcatFileItem[]): Announcements {
  const nameOf = (id: UniqueIdentifier) =>
    fileName(files.find((file) => file.id === id)?.path ?? String(id));
  const positionOf = (id: UniqueIdentifier) => files.findIndex((file) => file.id === id) + 1;
  return {
    onDragStart: ({ active }) => `${nameOf(active.id)} を持ち上げました。`,
    onDragOver: ({ active, over }) =>
      over === null
        ? undefined
        : `${nameOf(active.id)} を ${String(positionOf(over.id))} 番目へ動かします。`,
    onDragEnd: ({ active, over }) =>
      over === null
        ? `${nameOf(active.id)} を元の位置に戻しました。`
        : `${nameOf(active.id)} を ${String(positionOf(over.id))} 番目に置きました。`,
    onDragCancel: ({ active }) => `${nameOf(active.id)} の並べ替えを取り消しました。`,
  };
}

// 結合するファイルの一覧。上から順に結合する。一覧の中身は親が持ち、変えたいときは onFilesChange で知らせる。
export function ConcatFileList({
  files,
  onFilesChange,
  onAddFiles,
  errors = NO_ERRORS,
}: ConcatFileListProps) {
  const headingId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const change = (next: readonly ConcatFileItem[]) => {
    if (next !== files) {
      onFilesChange(next);
    }
  };
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    change(moveById(files, String(active.id), over === null ? undefined : String(over.id)));
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id={headingId} className="font-semibold">
            結合するファイル
          </h2>
          <span className="text-sm text-muted-foreground tabular-nums">{`${String(files.length)} 本`}</span>
        </div>
        <Button variant="outline" onClick={onAddFiles}>
          動画を追加（複数選べます）
        </Button>
      </div>
      {files.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          結合する動画を追加してください。2 本以上で結合できます。
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">上から順に結合します。</p>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            accessibility={{
              announcements: buildAnnouncements(files),
              screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
            }}
          >
            <SortableContext
              items={files.map((file) => file.id)}
              strategy={verticalListSortingStrategy}
            >
              <ol className="flex flex-col gap-2">
                {files.map((file, index) => (
                  <ConcatFileRow
                    key={file.id}
                    file={file}
                    position={index + 1}
                    isFirst={index === 0}
                    isLast={index === files.length - 1}
                    error={errors[file.id]}
                    onMove={(step) => {
                      change(moveByStep(files, file.id, step));
                    }}
                    onRemove={() => {
                      change(removeById(files, file.id));
                    }}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          <TotalDuration files={files} />
        </>
      )}
    </section>
  );
}

function TotalDuration({ files }: { files: readonly ConcatFileItem[] }) {
  const { seconds, hasUnknown } = totalDurationSeconds(files);
  return (
    <p className="text-right text-sm tabular-nums">
      {`合計 ${formatDuration(seconds)}${hasUnknown ? "（長さ不明を除く）" : ""}`}
    </p>
  );
}

interface ConcatFileRowProps {
  file: ConcatFileItem;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  error: string | undefined;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}

function ConcatFileRow({
  file,
  position,
  isFirst,
  isLast,
  error,
  onMove,
  onRemove,
}: ConcatFileRowProps) {
  const errorId = useId();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: file.id,
  });
  const name = fileName(file.path);
  const tags = buildFileTags(file);
  const mismatched = tags.filter((tag) => tag.mismatch);

  return (
    <li
      ref={setNodeRef}
      data-file-name={name}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-center gap-2 rounded-md border bg-card p-2",
        mismatched.length > 0 && "border-warning/40",
        error !== undefined && "border-destructive/60",
        isDragging && "relative z-10 shadow-md",
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 cursor-grab touch-none text-muted-foreground"
        aria-label={`${name} をドラッグして並べ替え`}
        {...attributes}
        {...listeners}
        // API の 422 は項目名を input_files.N（N は結合する順）で返す。エラーの一覧（OperationFormLayout）が
        // 同じ規則で id を引いて、この行へ移れるようにする。行の中で最初に押せるつまみに付け、移った先から並べ替えや削除に進める。
        id={fieldId(`input_files.${String(position - 1)}`)}
        // dnd-kit の操作の説明は残したまま、エラーを足す。
        aria-describedby={
          error === undefined
            ? attributes["aria-describedby"]
            : `${errorId} ${attributes["aria-describedby"]}`
        }
      >
        <GripVerticalIcon />
      </Button>
      <span className="w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
        {position}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-sm font-medium" title={file.path}>
          {name}
        </span>
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <Badge
              key={tag.key}
              variant="outline"
              data-mismatch={String(tag.mismatch)}
              className={cn(
                "font-normal text-muted-foreground",
                tag.mismatch && "border-warning/40 bg-warning/10 font-medium text-warning",
              )}
            >
              {tag.label}
            </Badge>
          ))}
        </div>
        {error !== undefined && (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {mismatched.length > 0 && (
          <span className="sr-only">{`ほかのファイルと合わない項目: ${mismatched.map((tag) => tag.label).join("、")}`}</span>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${name} を上へ`}
          disabled={isFirst}
          onClick={() => {
            onMove(-1);
          }}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${name} を下へ`}
          disabled={isLast}
          onClick={() => {
            onMove(1);
          }}
        >
          <ArrowDownIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${name} を一覧から外す`}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </div>
    </li>
  );
}
