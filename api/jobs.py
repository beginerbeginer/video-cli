"""ffmpeg のジョブをメモリ上で管理し、ワーカースレッド 1 本で順に実行する。"""

import os
import queue
import threading
import uuid
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, nullcontext
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from api.operation_specs import PreparedOperation
from ffmpeg.runner import ProgressInfo, run_ffmpeg
from shared.errors import FfmpegCancelledError, FfmpegExecutionError

QUEUED = "queued"
RUNNING = "running"
SUCCEEDED = "succeeded"
FAILED = "failed"
CANCELLED = "cancelled"
TERMINAL_STATUSES = frozenset({SUCCEEDED, FAILED, CANCELLED})

# キャンセル時に ffmpeg が途中まで書いた出力ファイルを残すか。
# 既定で消すのは、途中で止めた動画は末尾（mp4 の moov など）が欠けて再生できないことが多いのに、
# 名前だけは完成品と同じで、取り違えやすいため。「残す」に決まったら True にするだけでよい。
KEEP_PARTIAL_OUTPUT_ON_CANCEL = False

# Why not タイムアウトなしで待つ: 画面を閉じても気付けず、SSE を送るスレッドが残り続ける。
# コメント行を定期的に送れば、切断された時点で書き込みに失敗して終われる。
SSE_KEEPALIVE_SECONDS = 15.0

_UNEXPECTED_ERROR_MESSAGE = "ジョブの実行中に予期しないエラーが起きました。"


@dataclass
class Job:
    id: str
    operation: str
    command: list[str]
    # 書き出す予定のファイル。終わったら、このジョブが実際に書いたものだけにする。
    output_files: tuple[Path, ...]
    expected_duration: float | None
    status: str = QUEUED
    out_time_seconds: float = 0.0
    speed: str = ""
    percent: float | None = None
    output_present: bool = True
    error: dict[str, str | None] | None = None
    cancel_event: threading.Event = field(default_factory=threading.Event)
    events: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    open_command: Callable[[], AbstractContextManager[list[str]]] | None = None

    # 出力を 1 つだけ見せるときのファイル。書いたものが分からないときは、予定の先頭を見せる。
    planned_output_file: Path = field(init=False)

    def __post_init__(self) -> None:
        self.planned_output_file = self.output_files[0]

    @property
    def output_file(self) -> Path:
        return self.output_files[0] if self.output_files else self.planned_output_file

    def open_run_command(self) -> AbstractContextManager[list[str]]:
        return nullcontext(self.command) if self.open_command is None else self.open_command()

    def view(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "operation": self.operation,
            "status": self.status,
            "progress": self.progress(),
            "output_file": str(self.output_file) if self.output_present else None,
            "output_files": [str(path) for path in self.output_files] if self.output_present else [],
            "error": self.error,
        }

    def progress(self) -> dict[str, Any]:
        return {"percent": self.percent, "out_time_seconds": self.out_time_seconds, "speed": self.speed}


def compute_percent(out_time_seconds: float, expected_duration: float | None) -> float | None:
    # 予定の長さが分からない操作では % を出さない。0 % のまま止まって見えるより、不明と伝えたいため。
    if not expected_duration or expected_duration <= 0:
        return None
    return round(min(100.0, max(0.0, out_time_seconds / expected_duration * 100)), 1)


FileSignature = tuple[int, int, int]


def _file_signature(path: Path) -> FileSignature | None:
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (st.st_ino, st.st_mtime_ns, st.st_size)


def _written_since(before: dict[Path, FileSignature | None]) -> tuple[Path, ...]:
    """before を記録したあとに書かれたファイル。元からあって、まだ書き換えていないものは含めない。"""
    return tuple(
        path
        for path, signature in before.items()
        if (after := _file_signature(path)) is not None and after != signature
    )


class JobManager:
    def __init__(self) -> None:
        self._cond = threading.Condition()
        self._jobs: dict[str, Job] = {}
        self._queue: queue.Queue[Job] = queue.Queue()
        self._worker: threading.Thread | None = None

    def submit(self, prepared: PreparedOperation) -> Job:
        job = Job(
            id=uuid.uuid4().hex,
            operation=prepared.operation,
            command=prepared.command,
            output_files=prepared.output_files,
            expected_duration=prepared.expected_duration,
            percent=compute_percent(0.0, prepared.expected_duration),
            # Why not ここで一時ファイルを作る: 待ち行列のままキャンセルされると、消す機会が無い。
            # 実行を始めるときに開き、終わったら（失敗・キャンセルでも）閉じる。
            open_command=prepared.open_run_command,
        )
        with self._cond:
            self._jobs[job.id] = job
            self._emit(job, "status", {"status": QUEUED})
            self._ensure_worker()
        self._queue.put(job)
        return job

    def get(self, job_id: str) -> Job | None:
        with self._cond:
            return self._jobs.get(job_id)

    def view(self, job: Job) -> dict[str, Any]:
        with self._cond:
            return job.view()

    def cancel(self, job: Job) -> None:
        with self._cond:
            if job.status in TERMINAL_STATUSES:
                return
            job.cancel_event.set()
            # 実行中なら ffmpeg の終了をワーカーが見届けて cancelled にする。ここでは待ち行列の分だけ片付ける。
            if job.status == QUEUED:
                job.output_present = False
                self._set_status(job, CANCELLED)

    def iter_events(self, job: Job) -> Iterator[tuple[str, dict[str, Any]] | None]:
        """起きた順にイベントを返し、終わったら止まる。None は待ち時間切れ（keepalive を送る合図）。"""
        sent = 0
        while True:
            with self._cond:
                self._cond.wait_for(lambda: len(job.events) > sent, timeout=SSE_KEEPALIVE_SECONDS)
                pending = job.events[sent:]
                sent += len(pending)
                finished = job.status in TERMINAL_STATUSES and sent == len(job.events)
            if not pending:
                yield None
            yield from pending
            if finished:
                return

    def _ensure_worker(self) -> None:
        # Why not create_app で起動する: テストや probe だけの利用でも、使われないスレッドが立ち上がる。
        if self._worker is None:
            self._worker = threading.Thread(target=self._work, name="ffmpeg-job-worker", daemon=True)
            self._worker.start()

    def _emit(self, job: Job, event: str, data: dict[str, Any]) -> None:
        job.events.append((event, data))
        self._cond.notify_all()

    def _set_status(self, job: Job, status: str) -> None:
        job.status = status
        data: dict[str, Any] = {"status": status}
        if job.error is not None:
            data["error"] = job.error
        # Why not GET だけで返す: 予定より少なくできることがあり、始めに GET した画面には予定の一覧が残る。
        if status == SUCCEEDED:
            data["output_files"] = [str(path) for path in job.output_files]
        self._emit(job, "status", data)

    def _work(self) -> None:
        while True:
            self._run(self._queue.get())

    def _start(self, job: Job) -> bool:
        with self._cond:
            if job.status != QUEUED:
                return False
            self._set_status(job, RUNNING)
            return True

    def _run(self, job: Job) -> None:
        before = {path: _file_signature(path) for path in job.output_files}
        if not self._start(job):
            return
        try:
            with job.open_run_command() as command:
                run_ffmpeg(
                    command,
                    progress_callback=lambda info: self._on_progress(job, info),
                    log_callback=lambda line: self._on_log(job, line),
                    cancel_event=job.cancel_event,
                )
        except FfmpegCancelledError:
            self._finish_cancelled(job, before)
        except FfmpegExecutionError as exc:
            self._finish_failed(job, before, {"message": str(exc), "detail": exc.detail})
        except Exception as exc:
            # Why not ワーカーごと落とす: 次のジョブが永遠に queued のままになる。
            self._finish_failed(job, before, {"message": _UNEXPECTED_ERROR_MESSAGE, "detail": repr(exc)})
        else:
            written = _written_since(before)
            with self._cond:
                job.output_files = written
                job.percent = 100.0
                self._set_status(job, SUCCEEDED)

    def _on_progress(self, job: Job, info: ProgressInfo) -> None:
        with self._cond:
            job.out_time_seconds = info.out_time_seconds
            job.speed = info.speed
            job.percent = compute_percent(info.out_time_seconds, job.expected_duration)
            self._emit(job, "progress", job.progress())

    def _on_log(self, job: Job, line: str) -> None:
        with self._cond:
            self._emit(job, "log", {"line": line})

    def _finish_failed(self, job: Job, before: dict[Path, FileSignature | None], error: dict[str, str | None]) -> None:
        written = _written_since(before)
        with self._cond:
            job.output_files = written
            job.error = error
            self._set_status(job, FAILED)

    def _finish_cancelled(self, job: Job, before: dict[Path, FileSignature | None]) -> None:
        remaining = _settle_partial_outputs(_written_since(before))
        with self._cond:
            job.output_files = remaining
            job.output_present = bool(remaining)
            self._set_status(job, CANCELLED)


def _settle_partial_outputs(written: tuple[Path, ...]) -> tuple[Path, ...]:
    """キャンセルしたジョブが書いたファイルを片付け、残したものを返す。"""
    if KEEP_PARTIAL_OUTPUT_ON_CANCEL:
        return written
    # Why not 書きかけの 1 つだけを消す: 出力が複数のとき、書き終えた分だけが残ると、
    # 途中で止めたことを忘れたあとに、全部そろった結果と取り違えやすい。
    for path in written:
        path.unlink(missing_ok=True)
    return ()
