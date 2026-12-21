import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { healthQuery, operationGroupsQuery, operationsQuery } from "@/api/queries";
import { jobIdFromSearch } from "@/app/job/job-from-url";
import { JobArea } from "@/app/job/JobArea";
import { useJobSession } from "@/app/job/use-job-session";
import { useTheme } from "@/app/use-theme";
import { AppShell } from "@/components/layout/AppShell";
import { HealthBanner } from "@/components/layout/HealthBanner";
import { OperationPlaceholder } from "@/components/layout/OperationPlaceholder";
import { OperationSidebar } from "@/components/layout/OperationSidebar";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { InputFileSection } from "@/features/files/InputFileSection";

const FFMPEG_INSTALL_GUIDE_URL = "https://ffmpeg.org/download.html";

export default function App() {
  const [theme, setTheme] = useTheme();
  // URL に操作を載せる（ルーター）案もあるが、各操作の画面ができる #96 以降で要否を決める。
  // 今は選んだ操作を覚えるだけで足りる。
  const [selectedId, setSelectedId] = useState<string>();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ?job= は #96 でフォームから始められるようになるまでの仮の入り口（job-from-url.ts）。
  const jobs = useJobSession({ initialJobId: jobIdFromSearch(location.search) });

  const health = useQuery(healthQuery);
  const operations = useQuery(operationsQuery);
  const groups = useQuery(operationGroupsQuery);

  const isListFailed = operations.isError || groups.isError;
  const selected = operations.data?.find((operation) => operation.id === selectedId);

  return (
    <AppShell
      title="video-cli"
      headerActions={<ThemeToggle value={theme} onValueChange={setTheme} />}
      sidebarOpen={sidebarOpen}
      onSidebarOpenChange={setSidebarOpen}
      banner={
        health.data !== undefined && (
          <HealthBanner
            health={health.data}
            installGuideUrl={FFMPEG_INSTALL_GUIDE_URL}
            rechecking={health.isFetching}
            onRecheck={() => {
              void health.refetch();
            }}
          />
        )
      }
      aside={
        selected === undefined && jobs.currentJobId === undefined ? undefined : (
          <JobArea session={jobs} operations={operations.data ?? []} selectedOperation={selected} />
        )
      }
      sidebar={
        <OperationSidebar
          operations={operations.data ?? []}
          groups={groups.data ?? []}
          selectedId={selectedId}
          loading={operations.isPending || groups.isPending}
          errorMessage={isListFailed ? "操作の一覧を読み込めませんでした。" : undefined}
          onRetry={() => {
            void operations.refetch();
            void groups.refetch();
          }}
          onSelect={(id) => {
            setSelectedId(id);
            // スマホ幅の引き出しは、選んだら閉じて右側（メイン領域）を見せる。
            setSidebarOpen(false);
          }}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <OperationPlaceholder operation={selected} />
        {selected !== undefined && <InputFileSection />}
      </div>
    </AppShell>
  );
}
