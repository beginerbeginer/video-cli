"""concat を API のジョブとして動かすための部品。登録は api/operation_specs.py の CONCAT_SPEC で行う。"""

from collections.abc import Iterator
from contextlib import contextmanager

from pydantic import BaseModel, ConfigDict

from api.command_plan import CommandPlan
from domain.media_info import MediaInfo
from usecases.concat_flow import ConcatForm, build_concat_command_from_form, open_concat_list_file

# preview ではリストファイルを作らず、この名前で場所だけを示す。
# Why not preview でも作ってすぐ消す: 実在しないパスを本物らしく見せることになり、
# コマンドを端末に写しても動かない理由が分からない。
CONCAT_LIST_PLACEHOLDER = "<concat-list.txt>"


class ConcatParams(BaseModel):
    # Why not ConcatForm の count_raw も受け付ける: API では本数は input_files の長さで決まり、
    # 2 つの値が食い違ったときにどちらを信じるかを決めずに済ませたい。
    model_config = ConfigDict(extra="forbid")

    input_files: list[str]
    output_file: str


@contextmanager
def _open_concat_command(form: ConcatForm, media_infos: list[MediaInfo], compatible: bool) -> Iterator[list[str]]:
    with open_concat_list_file(form) as concat_list_file:
        yield build_concat_command_from_form(form, media_infos, compatible, concat_list_file)


def plan_concat_command(form: ConcatForm, validated: tuple[list[MediaInfo], bool]) -> CommandPlan:
    media_infos, compatible = validated
    return CommandPlan(
        preview=build_concat_command_from_form(form, media_infos, compatible, CONCAT_LIST_PLACEHOLDER),
        open=lambda: _open_concat_command(form, media_infos, compatible),
    )


def concat_expected_duration(_form: ConcatForm, validated: tuple[list[MediaInfo], bool]) -> float | None:
    media_infos, _compatible = validated
    durations = [media.duration_seconds for media in media_infos]
    # 1 本でも長さが分からなければ % は出さない。分かる分だけで割ると 100 % を超えて止まって見える。
    if any(duration is None for duration in durations):
        return None
    return sum(durations)
