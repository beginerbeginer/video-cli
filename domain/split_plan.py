"""動画をどこで区切り、何という名前のファイルに書き出すかの計算。

ffmpeg を動かす前に全部決める。Why not ffmpeg に長さだけを渡して任せる: 何本できるかが終わるまで分からず、
上書きの確認やキャンセルの後片付けに使えない。
"""

import math
import os
from dataclasses import dataclass

from shared.errors import ValidationError

MIN_SPLIT_COUNT = 2
# 連番が 3 桁のため。
MAX_SPLIT_COUNT = 999
SEQUENCE_DIGITS = 3

# これより短い 1 本は作らない。音声が映像より数十ミリ秒だけ長い動画はふつうにあり、
# そのまま余りにすると、中身のほとんど無いファイルが最後にできるため。
MIN_SEGMENT_SECONDS = 0.1

_MICROSECONDS = 1_000_000


def _min_segment_seconds(fps: float | None) -> float:
    # 1 フレームより短い区間には始まるフレームが無く、そこで切ってもファイルができない。
    return max(MIN_SEGMENT_SECONDS, 1 / fps) if fps else MIN_SEGMENT_SECONDS


def _floor_to_microseconds(seconds: float) -> float:
    # Why not round: 切り上がると、ちょうどその時刻のフレームを通り過ぎて 1 フレーム後ろで切れる。
    return math.floor(seconds * _MICROSECONDS) / _MICROSECONDS


@dataclass(frozen=True)
class SplitPlan:
    # 区切りの時刻（秒）。先頭の 0 と動画の終わりは含まない。
    boundaries: tuple[float, ...]

    @property
    def count(self) -> int:
        return len(self.boundaries) + 1

    @classmethod
    def by_length(cls, total_seconds: float, segment_seconds: int, fps: float | None = None) -> "SplitPlan":
        if segment_seconds <= 0:
            raise ValidationError("1 本の長さは 1 秒以上で入力してください。")
        full, rest = divmod(total_seconds, segment_seconds)
        count = int(full) + (1 if rest >= _min_segment_seconds(fps) else 0)
        if count < MIN_SPLIT_COUNT:
            raise ValidationError("1 本の長さは、動画の長さより短くしてください。")
        if count > MAX_SPLIT_COUNT:
            shortest = math.ceil(total_seconds / MAX_SPLIT_COUNT)
            raise ValidationError(
                f"{count} 本に分かれ、上限の {MAX_SPLIT_COUNT} 本を超えます。"
                f"1 本の長さを {shortest} 秒以上にしてください。"
            )
        return cls(tuple(float(segment_seconds * index) for index in range(1, count)))

    @classmethod
    def by_count(cls, total_seconds: float, count: int, fps: float | None = None) -> "SplitPlan":
        if not MIN_SPLIT_COUNT <= count <= MAX_SPLIT_COUNT:
            raise ValidationError(f"本数は {MIN_SPLIT_COUNT}〜{MAX_SPLIT_COUNT} の範囲で入力してください。")
        if total_seconds / count < _min_segment_seconds(fps):
            raise ValidationError("1 本が短くなりすぎます。本数を減らしてください。")
        return cls(tuple(_floor_to_microseconds(total_seconds * index / count) for index in range(1, count)))


def numbered_output_files(output_file: str, count: int) -> list[str]:
    stem, extension = os.path.splitext(output_file)
    return [f"{stem}_{number:0{SEQUENCE_DIGITS}d}{extension}" for number in range(1, count + 1)]
