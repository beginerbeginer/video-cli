from dataclasses import dataclass
from typing import ClassVar, Literal, Protocol

from domain.media_info import MediaInfo
from ffmpeg.commands import (
    build_concat_copy_command,
    build_concat_reencode_command,
)

ConcatStrategyName = Literal["copy", "reencode"]


class ConcatCommandStrategy(Protocol):
    # 画面（API の /api/concat/check）に、どちらで結合するかを伝えるための名前。
    name: ClassVar[ConcatStrategyName]

    # Why not 戦略ごとに引数を変える: 呼ぶ側が戦略を見分けずに済むよう、両方が要るものをそろえて渡す。
    # copy はリストファイルを、reencode は入力ごとのメディア情報を使う。
    def build(self, media_infos: list[MediaInfo], concat_list_file: str, output_file: str) -> list[str]: ...


@dataclass(frozen=True)
class CopyConcatStrategy:
    name: ClassVar[ConcatStrategyName] = "copy"

    def build(self, media_infos: list[MediaInfo], concat_list_file: str, output_file: str) -> list[str]:
        return build_concat_copy_command(concat_list_file, output_file)


@dataclass(frozen=True)
class ReencodeConcatStrategy:
    name: ClassVar[ConcatStrategyName] = "reencode"

    def build(self, media_infos: list[MediaInfo], concat_list_file: str, output_file: str) -> list[str]:
        return build_concat_reencode_command(media_infos, output_file)


def choose_concat_strategy(compatible: bool) -> ConcatCommandStrategy:
    return CopyConcatStrategy() if compatible else ReencodeConcatStrategy()
