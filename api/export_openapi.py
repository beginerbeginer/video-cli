"""API の OpenAPI を JSON に書き出す。frontend の `npm run gen:api` から呼ぶ。"""

import argparse
import json
from collections.abc import Sequence
from pathlib import Path

from api.app import create_app

DEFAULT_OUTPUT = Path(__file__).resolve().parent.parent / "frontend" / "openapi.json"


def render_openapi() -> str:
    # Why not ensure_ascii の既定（True）: 日本語の説明が \\uXXXX になり、差分を読んで API の変化を追えなくなる。
    return json.dumps(create_app().openapi(), ensure_ascii=False, indent=2) + "\n"


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m api.export_openapi", description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args(argv)

    args.output.write_text(render_openapi(), encoding="utf-8")


if __name__ == "__main__":
    main()
