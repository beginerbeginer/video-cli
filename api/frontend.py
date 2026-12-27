from html import escape
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import FileResponse, HTMLResponse, Response
from starlette.exceptions import HTTPException

DEFAULT_FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
INSTALL_COMMAND = "npm --prefix frontend ci"
BUILD_COMMAND = "npm --prefix frontend run build"
START_COMMAND = "uv run video-gui"
API_PREFIX = "/api"

NOT_BUILT_HTML = f"""<!doctype html>
<html lang="ja">
<head><meta charset="utf-8"><title>video-cli</title></head>
<body>
<h1>画面がまだビルドされていません</h1>
<p>起動中の video-gui を Ctrl+C で止めてから、リポジトリの直下で上から順に実行してください。</p>
<ol>
<li>画面の依存を入れる（初回だけ）: <code>{escape(INSTALL_COMMAND)}</code></li>
<li>画面をビルドする: <code>{escape(BUILD_COMMAND)}</code></li>
<li>起動する: <code>{escape(START_COMMAND)}</code></li>
</ol>
</body>
</html>
"""


def _is_api_path(path: str) -> bool:
    return path == API_PREFIX or path.startswith(f"{API_PREFIX}/")


def _find_file(dist: Path, path: str) -> Path | None:
    candidate = (dist / path.lstrip("/")).resolve()
    # Why not dist / path をそのまま返す: ".." やシンボリックリンクで dist の外のファイルを読ませない。
    if not candidate.is_relative_to(dist) or not candidate.is_file():
        return None
    return candidate


def _serves_frontend(request: Request) -> bool:
    # Why not /api でも index.html を返す: API の打ち間違いが 200 の HTML になると、
    # フロントが JSON の解析で落ちて原因が分かりにくい。
    return request.method in {"GET", "HEAD"} and not _is_api_path(request.url.path)


def register_frontend(app: FastAPI, dist: Path) -> None:
    """ビルド済みのフロントを、どのルートにも当たらなかった GET に返す。"""
    # Why not app.mount("/", StaticFiles(html=True)) や "/{path:path}" のルート: どちらも登録順で
    # 先に当たるため、create_app の後に足した /api のルートを横取りする。404 のときだけ動けば、
    # ルートの順番を気にせずに済む。
    dist = dist.resolve()
    index = dist / "index.html"

    async def _fallback(request: Request, exc: HTTPException) -> Response:
        if not _serves_frontend(request):
            return await http_exception_handler(request, exc)
        if not index.is_file():
            if request.url.path != "/":
                return await http_exception_handler(request, exc)
            return HTMLResponse(NOT_BUILT_HTML)
        return FileResponse(_find_file(dist, request.url.path) or index)

    app.add_exception_handler(404, _fallback)
