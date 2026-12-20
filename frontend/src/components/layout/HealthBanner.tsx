import { ExternalLinkIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { HealthStatus } from "@/lib/api-types";

export interface HealthBannerProps {
  health: HealthStatus;
  installGuideUrl: string;
  onRecheck: () => void;
  rechecking?: boolean;
}

function missingCommands(health: HealthStatus): string[] {
  return (["ffmpeg", "ffprobe"] as const).filter((command) => !health[command]);
}

export function HealthBanner({
  health,
  installGuideUrl,
  onRecheck,
  rechecking = false,
}: HealthBannerProps) {
  const missing = missingCommands(health);
  if (missing.length === 0) {
    // 何もそろっていれば警告は出さない。出す・出さないの判断を画面側に散らさないため、部品が決める。
    return;
  }

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm sm:flex-row sm:items-start"
    >
      <TriangleAlertIcon aria-hidden="true" className="size-5 shrink-0 text-warning" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-semibold">{missing.join(" と ")} が見つかりません</p>
        <p className="text-muted-foreground">
          入力と確認はできますが、実行はできません。ターミナルで{" "}
          {missing.map((command, index) => (
            <span key={command}>
              {index > 0 && " と "}
              <code className="rounded bg-background px-1 py-0.5 font-mono text-xs text-foreground">
                {command} -version
              </code>
            </span>
          ))}{" "}
          が動くように入れてください。
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={installGuideUrl} target="_blank" rel="noreferrer">
            入れ方を見る
            <ExternalLinkIcon aria-hidden="true" />
          </a>
        </Button>
        <Button variant="outline" size="sm" disabled={rechecking} onClick={onRecheck}>
          <RefreshCwIcon aria-hidden="true" className={rechecking ? "animate-spin" : undefined} />
          {rechecking ? "確かめています…" : "もう一度確かめる"}
        </Button>
      </div>
    </div>
  );
}
