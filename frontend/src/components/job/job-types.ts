// API の JobView.status（api/job_routes.py）と同じ値。
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

/**
JobPanel に渡す、ジョブの今の状態。
Why not API の JobView をそのまま受け取る: 経過時間・出力の長さとサイズ・キャンセル後の片付けの文など、
画面側が SSE や probe から組み立てる値も要る。部品は「表示に要るもの」だけを状態ごとに受け取る。
*/
export type JobPanelState =
  | { status: "idle" }
  | { status: "queued" }
  | {
      status: "running";
      // 予定の長さが無い操作（API の percent が null）では渡さない。
      percent?: number;
      outTimeSeconds: number;
      expectedDurationSeconds?: number;
      speed: string;
      elapsedSeconds: number;
    }
  | {
      status: "succeeded";
      outputFile: string;
      // 出力が複数のときだけ渡す。outputFile はその先頭。
      outputFiles?: readonly string[];
      durationSeconds?: number;
      sizeBytes?: number;
      elapsedSeconds: number;
    }
  | { status: "failed"; message: string; detail?: string }
  | {
      status: "cancelled";
      percent?: number;
      // 途中まで書かれた出力ファイルをどうしたか（#89 で「消す」に決まった）。文は画面側が決める。
      partialOutputNote: string;
    };

export type JobPanelStatus = JobPanelState["status"];
