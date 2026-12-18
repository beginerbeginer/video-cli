from collections.abc import Callable
from contextlib import AbstractContextManager, nullcontext
from dataclasses import dataclass


@dataclass(frozen=True)
class CommandPlan:
    """preview で見せるコマンドと、実行の間だけ本物のコマンドを用意する手順。

    Why not api/operation_specs.py に置く: 操作ごとのファイル（api/concat_spec.py など）が
    これを使い、operation_specs はそのファイルを登録のために読むので、循環 import になる。
    """

    preview: list[str]
    open: Callable[[], AbstractContextManager[list[str]]]

    @classmethod
    def fixed(cls, command: list[str]) -> "CommandPlan":
        return cls(preview=command, open=lambda: nullcontext(command))
