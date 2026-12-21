import { useId } from "react";

import { Button } from "@/components/ui/button";
import type { OperationGroup, OperationSummary } from "@/lib/api-types";
import { cn } from "@/lib/utils";

import { groupOperations } from "./operation-groups";

export interface OperationSidebarProps {
  operations: readonly OperationSummary[];
  groups: readonly OperationGroup[];
  selectedId?: string | undefined;
  onSelect: (id: string) => void;
  // 一覧は API から取るので、届くまでと失敗したときの表示も部品が持つ。
  loading?: boolean;
  errorMessage?: string | undefined;
  onRetry?: () => void;
}

export function OperationSidebar({
  operations,
  groups,
  selectedId,
  onSelect,
  loading = false,
  errorMessage,
  onRetry,
}: OperationSidebarProps) {
  const baseId = useId();

  if (errorMessage !== undefined) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 p-3 text-sm">
        <p>{errorMessage}</p>
        {onRetry !== undefined && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            もう一度読み込む
          </Button>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <p role="status" className="p-3 text-sm text-muted-foreground">
        操作の一覧を読み込んでいます…
      </p>
    );
  }

  return (
    <nav aria-label="操作" className="flex flex-col gap-4 p-3">
      {groupOperations(operations, groups).map((group) => {
        const headingId = `${baseId}-${group.id}`;
        return (
          <section key={group.id} aria-labelledby={headingId}>
            <h2
              id={headingId}
              className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground"
            >
              {group.label}
            </h2>
            <ul className="flex flex-col gap-0.5">
              {group.operations.map((operation) => {
                const isSelected = operation.id === selectedId;
                return (
                  <li key={operation.id}>
                    {/* リンクにする案もあるが、URL の設計は画面側（#90）で決めるので、部品はボタンで選択だけを伝える。 */}
                    <button
                      type="button"
                      aria-current={isSelected ? "page" : undefined}
                      onClick={() => {
                        onSelect(operation.id);
                      }}
                      className={cn(
                        "flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        isSelected && "bg-accent font-medium text-accent-foreground",
                      )}
                    >
                      <span>{operation.label}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {operation.id}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}
