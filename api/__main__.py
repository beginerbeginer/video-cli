import argparse
import socket
import sys
import threading
import time
import webbrowser
from collections.abc import Sequence
from urllib.parse import urlsplit

import uvicorn

from api.app import create_app

# Why not --host を受け付ける: PC 内のファイルを扱う API なので、外部に公開できる口を作らない。
HOST = "127.0.0.1"
DEFAULT_PORT = 8000
BROWSER_WAIT_SECONDS = 10.0


def ensure_port_available(host: str, port: int) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        # Why not Windows でも付ける: Windows の SO_REUSEADDR は使用中のポートにも bind できてしまい、確認にならない。
        # Linux / macOS では、直前に止めたサーバーの TIME_WAIT を「使用中」と誤判定しないよう付ける（uvicorn と同じ）。
        if sys.platform != "win32":
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((host, port))
        except OSError:
            print(
                f"ポート {port} は使われています。"
                "すでに video-gui が起動していないか確かめるか、"
                f"--port で別のポートを指定してください（例: --port {port + 1}）。",
                file=sys.stderr,
            )
            sys.exit(1)


def _wait_and_open(url: str) -> None:
    parts = urlsplit(url)
    deadline = time.monotonic() + BROWSER_WAIT_SECONDS
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((parts.hostname, parts.port), timeout=0.5):
                break
        except OSError:
            time.sleep(0.1)
    webbrowser.open(url)


def open_browser_when_ready(url: str) -> None:
    # Why not uvicorn.run の前に webbrowser.open: サーバーが待ち受ける前に開くと、ブラウザが接続エラーを出す。
    threading.Thread(target=_wait_and_open, args=(url,), daemon=True).start()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="video-gui", description="video-cli の GUI を起動する")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--no-browser", action="store_true", help="起動してもブラウザを開かない")
    args = parser.parse_args(argv)

    # Why not uvicorn に任せる: uvicorn の「address already in use」は英語のログに埋もれ、次の手が分からない。
    ensure_port_available(HOST, args.port)
    if not args.no_browser:
        open_browser_when_ready(f"http://{HOST}:{args.port}/")

    uvicorn.run(create_app(), host=HOST, port=args.port)


if __name__ == "__main__":
    main()
