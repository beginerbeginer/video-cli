import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import type { JobPanelStatus } from "./job-types";

const STATUS_VIEWS = {
  idle: { label: "未実行", variant: "outline", className: "text-muted-foreground" },
  queued: { label: "待機中", variant: "secondary", className: "" },
  running: { label: "実行中", variant: "default", className: "" },
  succeeded: {
    label: "完了",
    variant: "outline",
    className: "border-success/40 bg-success/10 text-success",
  },
  failed: { label: "失敗", variant: "destructive", className: "" },
  cancelled: { label: "キャンセル済み", variant: "outline", className: "" },
} as const satisfies Record<
  JobPanelStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className: string }
>;

export function JobStatusBadge({ status }: { status: JobPanelStatus }) {
  const view = STATUS_VIEWS[status];
  return (
    <Badge variant={view.variant} className={cn(view.className)}>
      {view.label}
    </Badge>
  );
}
