from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from api import concat_routes, files, job_routes
from api.frontend import DEFAULT_FRONTEND_DIST, register_frontend
from api.operation_specs import defaults_of
from api.operation_specs_basic import choices_of
from api.paths import PathOutsideRootError
from domain import operations
from ffmpeg.probe import ensure_ffmpeg_installed, ensure_ffprobe_installed
from shared.errors import ValidationError

# Why not "*": PC 内のファイルを扱う API なので、Vite の dev サーバー以外のページから叩かれたくない。
DEV_CORS_ORIGINS = ["http://localhost:5173"]
# Why not 127.0.0.1 で待ち受けるだけ: DNS リバインディングで、悪意のあるサイトのドメインが
# 127.0.0.1 を指すと、ブラウザからこの API を呼べてしまう。Host を見ればそのドメイン名が分かる。
# ポートは TrustedHostMiddleware が外して比べるので、Vite 経由（localhost:5173）もこのまま通る。
ALLOWED_HOSTS = ["127.0.0.1", "localhost"]


# Why not 本文の有無で判断: 本文が空の POST（例: ジョブのキャンセル）もほかのサイトから送れてしまう。
# 書き込み系のメソッドは一律に JSON を求め、ブラウザに CORS のプリフライトを必ず挟ませる。
BODY_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


# Why not dict のまま返す: OpenAPI のスキーマが「何でも入る object」になり、画面で生成する型が役に立たない。
class HealthStatus(BaseModel):
    ffmpeg: bool
    ffprobe: bool


class Choice(BaseModel):
    value: str
    label: str


class OperationSummary(BaseModel):
    id: str
    label: str
    group: str
    defaults: dict[str, Any] | None
    choices: dict[str, list[Choice]]


class OperationGroup(BaseModel):
    id: str
    label: str
    order: int


def _is_json(content_type: str) -> bool:
    return content_type.split(";")[0].strip().lower() == "application/json"


async def _reject_non_json_body(request: Request, call_next):
    # Why not FastAPI の Body の検証に任せる: フォームや text/plain はプリフライト無しで送れるため、
    # ハンドラに届く前に断って CSRF を防ぐ。
    if request.method in BODY_METHODS and not _is_json(request.headers.get("content-type", "")):
        return JSONResponse(
            status_code=415,
            content={"errors": [{"field": None, "message": "Content-Type は application/json にしてください。"}]},
        )
    return await call_next(request)


def _is_available(ensure_installed) -> bool:
    try:
        ensure_installed()
    except ValidationError:
        return False
    return True


async def _handle_validation_error(_: Request, exc: ValidationError) -> JSONResponse:
    # Why getattr: field は #83 で ValidationError に追加されるため、まだ無い版でも動くようにする。
    field = getattr(exc, "field", None)
    return JSONResponse(status_code=422, content={"errors": [{"field": field, "message": str(exc)}]})


async def _handle_path_outside_root(_: Request, exc: PathOutsideRootError) -> JSONResponse:
    return JSONResponse(status_code=403, content={"errors": [{"field": exc.field, "message": str(exc)}]})


def create_app(frontend_dist: Path = DEFAULT_FRONTEND_DIST) -> FastAPI:
    app = FastAPI(title="video-cli API")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=DEV_CORS_ORIGINS,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.middleware("http")(_reject_non_json_body)
    # Why not 先に追加: Starlette は後に追加したミドルウェアほど外側で動く。Host の確認を一番外にする。
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
    app.add_exception_handler(ValidationError, _handle_validation_error)
    app.add_exception_handler(PathOutsideRootError, _handle_path_outside_root)

    @app.get("/api/health")
    def health() -> HealthStatus:
        return HealthStatus(
            ffmpeg=_is_available(ensure_ffmpeg_installed),
            ffprobe=_is_available(ensure_ffprobe_installed),
        )

    @app.get("/api/operations")
    def list_operations() -> list[OperationSummary]:
        return [
            OperationSummary(
                id=operation,
                label=label,
                group=operations.OPERATION_GROUP_OF[operation],
                defaults=defaults_of(operation),
                choices=choices_of(operation),
            )
            for operation, label in operations.OPERATION_LABELS.items()
            if operation != operations.EXIT
        ]

    # Why not /api/operations の各要素にまとまりの表示名まで入れる: まとまりの並び順を表せず、
    # 操作が 0 件のまとまりも返せない。サイドバーの見出しの一覧として別に返す。
    @app.get("/api/operation-groups")
    def list_operation_groups() -> list[OperationGroup]:
        return [
            OperationGroup(id=group, label=label, order=order)
            for order, (group, label) in enumerate(operations.OPERATION_GROUPS.items(), start=1)
        ]

    app.include_router(files.router)
    app.include_router(job_routes.router)
    app.include_router(concat_routes.router)
    register_frontend(app, frontend_dist)

    return app
