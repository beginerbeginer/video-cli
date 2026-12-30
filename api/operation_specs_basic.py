"""trim と concat 以外の操作の登録（issue #92）。

split と audio_mix のほかは「入力 1 つ・出力 1 つ・値は文字列の項目」なので、
Params を書いて OperationSpec を作るだけで済む。
共通の検証（参照範囲・同じ実体・絶対パス化・出力の有無）は prepare_operation が行う。

Why not api/operation_specs.py に直接書く: concat（#93）も同じ表に登録するため、操作の定義を
別のファイルに分けて、同じ場所を同時に書き換えないようにする。
"""

from typing import Any

from pydantic import BaseModel, ConfigDict

from api.command_plan import CommandPlan
from api.operation_specs import OPERATION_SPECS, OperationSpec
from domain import operations
from domain.media_info import MediaInfo
from usecases.audio_extract_flow import (
    AudioExtractForm,
    build_audio_extract_command_from_form,
    validate_audio_extract_form,
)
from usecases.audio_mix_flow import (
    AUDIO_MIX_MODES,
    AudioMixForm,
    AudioMixSources,
    audio_mix_output_seconds,
    build_audio_mix_command_from_form,
    validate_audio_mix_form,
)
from usecases.compress_flow import CompressForm, build_compress_command_from_form, validate_compress_form
from usecases.convert_flow import ConvertForm, build_convert_command_from_form, validate_convert_form
from usecases.crop_flow import CropForm, build_crop_command_from_form, validate_crop_form
from usecases.fps_flow import FpsForm, build_fps_command_from_form, validate_fps_form
from usecases.gif_flow import GifForm, build_gif_command_from_form, validate_gif_form
from usecases.mute_flow import MuteForm, build_mute_command_from_form, validate_mute_form
from usecases.resize_flow import ResizeForm, build_resize_command_from_form, validate_resize_form
from usecases.rotate_flow import ROTATE_DIRECTIONS, RotateForm, build_rotate_command_from_form, validate_rotate_form
from usecases.speed_flow import SpeedForm, build_speed_command_from_form, validate_speed_form, validate_speed_raw
from usecases.split_flow import (
    SPLIT_MODES,
    SplitForm,
    build_split_command_from_form,
    list_split_outputs,
    validate_split_form,
)
from usecases.thumbnail_flow import ThumbnailForm, build_thumbnail_command_from_form, validate_thumbnail_form
from usecases.volume_flow import VolumeForm, build_volume_command_from_form, validate_volume_form


class _Params(BaseModel):
    # Why not 知らない項目を無視する: ほかの操作の項目や旧 GUI の名前の取り違えに気付けない。
    model_config = ConfigDict(extra="forbid")


# Why not 数値の型（int / float）にする: 数値として読めないときに Pydantic の英語のメッセージになり、
# CLI と同じ日本語のメッセージと項目名を validate_xxx_form から返せなくなる。値の検査は Form に任せる。
class ResizeParams(_Params):
    input_file: str
    width_raw: str
    height_raw: str
    output_file: str


class VolumeParams(_Params):
    input_file: str
    volume_raw: str
    output_file: str


class SpeedParams(_Params):
    input_file: str
    speed_raw: str
    output_file: str


class FpsParams(_Params):
    input_file: str
    fps_raw: str
    output_file: str


class CompressParams(_Params):
    input_file: str
    crf_raw: str
    output_file: str


class ThumbnailParams(_Params):
    input_file: str
    timestamp_raw: str
    output_file: str


class GifParams(_Params):
    input_file: str
    fps_raw: str
    width_raw: str
    output_file: str


class CropParams(_Params):
    # Why not int だけ: CropForm の既定値は int だが、画面の入力欄は文字列で送ってくる。
    # どちらも受け、整数として読めるかは validate_crop_form に任せる（上の Why not と同じ理由）。
    input_file: str
    width: int | str
    height: int | str
    x: int | str
    y: int | str
    output_file: str


class RotateParams(_Params):
    # Why not Literal で選択肢に絞る: 選択肢に無い値のとき Pydantic の英語のメッセージになる。
    # 選べる値は /api/operations の choices で画面に渡す。
    input_file: str
    direction: str
    output_file: str


class MuteParams(_Params):
    input_file: str
    output_file: str


class ConvertParams(_Params):
    input_file: str
    output_file: str


class AudioExtractParams(_Params):
    input_file: str
    output_file: str


class SplitParams(_Params):
    input_file: str
    mode: str
    length_raw: str
    count_raw: str
    output_file: str


class AudioMixParams(_Params):
    input_file: str
    audio_file: str
    mode: str
    original_volume_raw: str
    added_volume_raw: str
    output_file: str


def _same_as_input(_form: Any, media_info: MediaInfo) -> float | None:
    return media_info.duration_seconds


def _speed_duration(form: SpeedForm, media_info: MediaInfo) -> float | None:
    if media_info.duration_seconds is None:
        return None
    return media_info.duration_seconds / validate_speed_raw(form.speed_raw)


def _audio_mix_duration(_form: Any, sources: AudioMixSources) -> float:
    return audio_mix_output_seconds(sources.video)


def _instant(_form: Any, _media_info: MediaInfo) -> None:
    # Why not 1 フレーム分の長さ: 一瞬で終わるので % を出しても意味が無い。画面は % なしで表示する。
    return None


def _spec(operation, params_model, form_class, validate, build_command, expected_duration=_same_as_input):
    return OperationSpec(
        id=operation,
        params_model=params_model,
        form_class=form_class,
        validate=validate,
        build_command=build_command,
        expected_duration=expected_duration,
    )


BASIC_OPERATION_SPECS: tuple[OperationSpec, ...] = (
    _spec(operations.RESIZE, ResizeParams, ResizeForm, validate_resize_form, build_resize_command_from_form),
    _spec(operations.VOLUME, VolumeParams, VolumeForm, validate_volume_form, build_volume_command_from_form),
    _spec(
        operations.SPEED, SpeedParams, SpeedForm, validate_speed_form, build_speed_command_from_form, _speed_duration
    ),
    _spec(operations.FPS, FpsParams, FpsForm, validate_fps_form, build_fps_command_from_form),
    _spec(operations.COMPRESS, CompressParams, CompressForm, validate_compress_form, build_compress_command_from_form),
    _spec(
        operations.THUMBNAIL,
        ThumbnailParams,
        ThumbnailForm,
        validate_thumbnail_form,
        build_thumbnail_command_from_form,
        _instant,
    ),
    _spec(operations.GIF, GifParams, GifForm, validate_gif_form, build_gif_command_from_form),
    _spec(operations.CROP, CropParams, CropForm, validate_crop_form, build_crop_command_from_form),
    _spec(operations.ROTATE, RotateParams, RotateForm, validate_rotate_form, build_rotate_command_from_form),
    _spec(operations.MUTE, MuteParams, MuteForm, validate_mute_form, build_mute_command_from_form),
    _spec(operations.CONVERT, ConvertParams, ConvertForm, validate_convert_form, build_convert_command_from_form),
    _spec(
        operations.AUDIO_EXTRACT,
        AudioExtractParams,
        AudioExtractForm,
        validate_audio_extract_form,
        build_audio_extract_command_from_form,
    ),
    OperationSpec(
        id=operations.SPLIT,
        params_model=SplitParams,
        form_class=SplitForm,
        validate=validate_split_form,
        # 区切りの時刻は動画の長さで決まるので、Form だけを受け取る build_command では作れない。
        build_command=None,
        plan_command=lambda form, media_info: CommandPlan.fixed(build_split_command_from_form(form, media_info)),
        expected_duration=_same_as_input,
        list_outputs=list_split_outputs,
    ),
    OperationSpec(
        id=operations.AUDIO_MIX,
        params_model=AudioMixParams,
        form_class=AudioMixForm,
        validate=validate_audio_mix_form,
        # 出力の長さと、元の音声を使うかは動画の情報で決まるので、split と同じく plan_command を使う。
        build_command=None,
        plan_command=lambda form, sources: CommandPlan.fixed(build_audio_mix_command_from_form(form, sources)),
        expected_duration=_audio_mix_duration,
        input_fields=("input_file", "audio_file"),
    ),
)

# Why not api/operation_specs.py で BASIC_OPERATION_SPECS を import して表を作る: このファイルが
# OperationSpec を import するので循環 import になり、このファイルを先に読むと名前がまだ無く失敗する。
# こちらから表に足せば、どちらを先に読んでも登録される。
OPERATION_SPECS.update({spec.id: spec for spec in BASIC_OPERATION_SPECS})


# 値が決まった選択肢の中から選ぶ項目。/api/operations の choices として画面に渡す。
# Why not OpenAPI の enum: preview と jobs の params は操作ごとに型が違うため dict で受けており、
# OpenAPI に操作ごとの項目の型が出ない。
FIELD_CHOICES: dict[str, dict[str, list[dict[str, str]]]] = {
    operations.ROTATE: {"direction": [{"value": value, "label": label} for value, label in ROTATE_DIRECTIONS.items()]},
    operations.SPLIT: {"mode": [{"value": value, "label": label} for value, label in SPLIT_MODES.items()]},
    operations.AUDIO_MIX: {"mode": [{"value": value, "label": label} for value, label in AUDIO_MIX_MODES.items()]},
}


def choices_of(operation: str) -> dict[str, list[dict[str, str]]]:
    return FIELD_CHOICES.get(operation, {})
