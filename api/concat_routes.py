"""concat の画面で、結合する前に互換性と違いを確かめるための API。"""

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from api.operation_specs import absolutize_within_root
from domain.media_info import MediaInfo
from ffmpeg.concat_strategy import ConcatStrategyName, choose_concat_strategy
from usecases.concat_flow import (
    concat_input_field,
    probe_concat_inputs,
    validate_concat_input_count,
    validate_concat_input_path,
)
from validation.media_validators import (
    ConcatDifference,
    ConcatTarget,
    build_concat_compatibility_report,
    build_concat_reencode_target,
    find_concat_differences,
    find_removable_to_copy,
)

router = APIRouter(prefix="/api")


class ConcatCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input_files: list[str]


class ConcatCheckResponse(BaseModel):
    compatible: bool
    # Why not report をやめて下の項目だけにする: CLI と同じ文面を、そのまま画面にも出せるようにしておく。
    report: str
    media: list[MediaInfo]
    strategy: ConcatStrategyName
    differences: list[ConcatDifference]
    # 再エンコードのときだけ。コピーなら何にもそろえないので null。
    target: ConcatTarget | None
    removable_to_copy: list[int]


def _validated_input_files(input_files: list[str]) -> list[str]:
    validate_concat_input_count(input_files)
    # 範囲の確認を、存在の確認より先にすべての入力に行う。範囲の外にファイルがあるかどうかを教えないため。
    absolute = [absolutize_within_root(raw, concat_input_field(i)) for i, raw in enumerate(input_files)]
    for index, path in enumerate(absolute):
        validate_concat_input_path(path, index)
    return absolute


@router.post("/concat/check", response_model=ConcatCheckResponse)
def concat_check(body: ConcatCheckRequest) -> ConcatCheckResponse:
    # shared.errors.ValidationError は app.py の共通のハンドラが 422 にする。
    media_infos, compatible = probe_concat_inputs(_validated_input_files(body.input_files))
    return ConcatCheckResponse(
        compatible=compatible,
        report=build_concat_compatibility_report(media_infos),
        media=media_infos,
        strategy=choose_concat_strategy(compatible).name,
        differences=find_concat_differences(media_infos),
        target=None if compatible else build_concat_reencode_target(media_infos),
        removable_to_copy=find_removable_to_copy(media_infos),
    )
