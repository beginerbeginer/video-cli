import json
import threading
from collections.abc import Iterator
from typing import Any, Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

from api.jobs import JobManager
from api.operation_specs import OPERATION_SPECS, OperationSpec, ParamsError, PreparedOperation, prepare_operation

router = APIRouter(prefix="/api")

_manager_lock = threading.Lock()

OUTPUT_EXISTS_MESSAGE = "出力ファイルがすでにあります。上書きするか、別の名前にしてください。"


class PreviewRequest(BaseModel):
    params: dict[str, Any]


class PreviewResponse(BaseModel):
    command: list[str]
    command_text: str
    output_exists: bool
    # 実際にできるファイルの一覧。出力が 1 つの操作では 1 つ。
    output_files: list[str]
    # そのうち、すでにあるもの（上書きになるもの）。
    existing_output_files: list[str]


class JobRequest(BaseModel):
    operation: str
    params: dict[str, Any]
    # Why not 既定で上書きする: 既存のファイルを黙って消さないよう、利用者が選んだときだけ送らせる。
    overwrite: bool = False


class JobCreated(BaseModel):
    job_id: str


class JobProgress(BaseModel):
    percent: float | None
    out_time_seconds: float
    speed: str


class JobError(BaseModel):
    message: str
    detail: str | None


class JobView(BaseModel):
    id: str
    operation: str
    status: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    progress: JobProgress
    output_file: str | None
    # 終わる前は書き出す予定のファイル、終わったあとはこのジョブが書いたファイル。
    output_files: list[str]
    error: JobError | None


def _errors(status_code: int, errors: list[dict[str, str | None]]) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"errors": errors})


def _not_found(message: str) -> JSONResponse:
    return _errors(404, [{"field": None, "message": message}])


def _output_exists_message(prepared: PreparedOperation) -> str:
    if len(prepared.output_files) == 1:
        return OUTPUT_EXISTS_MESSAGE
    # 連番の名前は利用者が打ったものではないので、どれが重なるかを添える。
    first, *others = prepared.existing_output_files
    names = f"{first.name} ほか {len(others)} 個" if others else first.name
    return f"出力ファイルがすでにあります（{names}）。上書きするか、別の名前にしてください。"


def _job_manager(request: Request) -> JobManager:
    # Why not create_app で作る: #91 などと並行して app.py を触るため、変更をルーターの登録だけにとどめる。
    # ロックするのは、最初のリクエストが同時に来て JobManager（＝ワーカー）が 2 つできるのを防ぐため。
    state = request.app.state
    with _manager_lock:
        if not hasattr(state, "job_manager"):
            state.job_manager = JobManager()
        return state.job_manager


def _prepare(spec: OperationSpec, params: dict[str, Any]) -> PreparedOperation | JSONResponse:
    # shared.errors.ValidationError は app.py の共通のハンドラが 422 にする。
    try:
        return prepare_operation(spec, params)
    except ParamsError as exc:
        return _errors(422, exc.errors)


@router.post("/operations/{operation}/preview", response_model=PreviewResponse)
def preview(operation: str, body: PreviewRequest):
    spec = OPERATION_SPECS.get(operation)
    if spec is None:
        return _not_found(f"登録されていない操作です: {operation}")
    prepared = _prepare(spec, body.params)
    if isinstance(prepared, JSONResponse):
        return prepared
    return PreviewResponse(
        command=prepared.command,
        command_text=prepared.command_text,
        output_exists=prepared.output_exists,
        output_files=[str(path) for path in prepared.output_files],
        existing_output_files=[str(path) for path in prepared.existing_output_files],
    )


@router.post("/jobs", status_code=202, response_model=JobCreated)
def create_job(body: JobRequest, request: Request):
    spec = OPERATION_SPECS.get(body.operation)
    if spec is None:
        return _not_found(f"登録されていない操作です: {body.operation}")
    prepared = _prepare(spec, body.params)
    if isinstance(prepared, JSONResponse):
        return prepared
    if prepared.output_exists and not body.overwrite:
        return _errors(
            409,
            [
                {
                    "field": spec.output_field,
                    "message": _output_exists_message(prepared),
                }
            ],
        )
    job = _job_manager(request).submit(prepared)
    return JobCreated(job_id=job.id)


@router.get("/jobs/{job_id}", response_model=JobView)
def get_job(job_id: str, request: Request):
    manager = _job_manager(request)
    job = manager.get(job_id)
    if job is None:
        return _not_found("ジョブが見つかりません。")
    return manager.view(job)


@router.post("/jobs/{job_id}/cancel", status_code=202, response_model=JobView)
def cancel_job(job_id: str, request: Request):
    manager = _job_manager(request)
    job = manager.get(job_id)
    if job is None:
        return _not_found("ジョブが見つかりません。")
    manager.cancel(job)
    return manager.view(job)


def _format_sse(manager: JobManager, job) -> Iterator[str]:
    for item in manager.iter_events(job):
        if item is None:
            yield ": keepalive\n\n"
            continue
        event, data = item
        yield f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.get("/jobs/{job_id}/events")
def job_events(job_id: str, request: Request):
    manager = _job_manager(request)
    job = manager.get(job_id)
    if job is None:
        return _not_found("ジョブが見つかりません。")
    # Why not 新しいイベントだけを流す: 接続が遅れても queued から順に見せ、画面が途中の状態から始まらないようにする。
    return StreamingResponse(_format_sse(manager, job), media_type="text/event-stream")
