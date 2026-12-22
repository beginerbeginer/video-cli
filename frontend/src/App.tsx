import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { healthQuery, operationGroupsQuery, operationsQuery } from "@/api/queries";
import { ConcatForm } from "@/app/forms/concat/ConcatForm";
import { INFO_OPERATION, MediaInfoView } from "@/app/forms/MediaInfoView";
import { formDefinitionOf } from "@/app/forms/operation-forms";
import { OperationForm } from "@/app/forms/OperationForm";
import { JobArea } from "@/app/job/JobArea";
import { useJobSession } from "@/app/job/use-job-session";
import { useTheme } from "@/app/use-theme";
import { AppShell } from "@/components/layout/AppShell";
import { HealthBanner } from "@/components/layout/HealthBanner";
import { OperationPlaceholder } from "@/components/layout/OperationPlaceholder";
import { OperationSidebar } from "@/components/layout/OperationSidebar";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

const FFMPEG_INSTALL_GUIDE_URL = "https://ffmpeg.org/download.html";
// concat は入力がファイルの配列なので、operation-forms の表には載せず、専用のフォーム（ConcatForm）を出す。
const CONCAT_OPERATION = "concat";

export default function App() {
  const [theme, setTheme] = useTheme();
  // URL に操作を載せる（ルーター）案もあるが、各操作の画面ができる #96 以降で要否を決める。
  // 今は選んだ操作を覚えるだけで足りる。
  const [selectedId, setSelectedId] = useState<string>();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const jobs = useJobSession();
  // 操作を切り替えても、選んだ入力ファイルは次の操作のフォームでそのまま使う。
  const [inputFile, setInputFile] = useState("");
  // 「この出力で続ける」で、入力ファイルを差し替えたフォームを作り直すための番号。
  const [formRevision, setFormRevision] = useState(0);

  const health = useQuery(healthQuery);
  const operations = useQuery(operationsQuery);
  const groups = useQuery(operationGroupsQuery);

  const isListFailed = operations.isError || groups.isError;
  const selected = operations.data?.find((operation) => operation.id === selectedId);
  const definition = selected === undefined ? undefined : formDefinitionOf(selected.id);
  // info は実行しないので、ジョブを動かしていなければ実行パネルを出さない。
  const isRunnable = selected !== undefined && selected.id !== INFO_OPERATION;
  const runDisabledReason =
    health.data?.ffmpeg === false ? "ffmpeg が見つからないため実行できません" : undefined;

  const renderMain = () => {
    if (selected?.id === CONCAT_OPERATION) {
      return (
        <ConcatForm
          key={String(formRevision)}
          operation={selected}
          onStart={jobs.start}
          initialInputFile={inputFile}
          runDisabledReason={runDisabledReason}
        />
      );
    }
    if (selected?.id === INFO_OPERATION) {
      return (
        <MediaInfoView
          key={`${selected.id}:${String(formRevision)}`}
          operation={selected}
          initialInputFile={inputFile}
          onInputFileChange={setInputFile}
        />
      );
    }
    if (selected === undefined || definition === undefined) {
      return <OperationPlaceholder operation={selected} />;
    }
    return (
      <OperationForm
        // 操作ごとに値を作り直す。key を変えないと、前の操作の値（trim の開始時間など）が残る。
        key={`${selected.id}:${String(formRevision)}`}
        operation={selected}
        definition={definition}
        onStart={jobs.start}
        initialInputFile={inputFile}
        onInputFileChange={setInputFile}
        runDisabledReason={runDisabledReason}
      />
    );
  };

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
        !isRunnable && jobs.currentJobId === undefined ? undefined : (
          <JobArea
            session={jobs}
            operations={operations.data ?? []}
            selectedOperation={selected}
            onContinueWith={(path) => {
              setInputFile(path);
              setFormRevision((revision) => revision + 1);
            }}
          />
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
      {renderMain()}
    </AppShell>
  );
}
