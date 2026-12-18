"""API から実行できる操作の登録表と、どの操作にも効かせる共通の検証。

操作を足すときは OperationSpec を 1 つ作り、OPERATION_SPECS に登録するだけにする。
参照範囲・同じ実体・絶対パス化・出力の有無は prepare_operation が全操作に一律で行う。
"""

import os
import shlex
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import pydantic
from pydantic import BaseModel, ConfigDict

from api.paths import PathOutsideRootError, resolve_within_root
from domain import operations
from shared.errors import ValidationError
from usecases.trim_flow import TrimForm, build_trim_command_from_form, parse_trim_range, validate_trim_form


class ParamsError(Exception):
    """params が Pydantic のモデルに合わないとき。項目ごとのエラーをまとめて返すために使う。"""

    def __init__(self, errors: list[dict[str, str | None]]) -> None:
        super().__init__("params が正しくありません。")
        self.errors = errors


@dataclass(frozen=True)
class OperationSpec:
    id: str
    # フィールド名は form_class と同じにする（tests/test_api_operation_specs.py で確かめる）。
    params_model: type[BaseModel]
    form_class: type
    # validate の戻り値（多くは MediaInfo）は、そのまま expected_duration に渡す。
    validate: Callable[[Any], Any]
    build_command: Callable[[Any], list[str]]
    expected_duration: Callable[[Any, Any], float | None]
    input_fields: tuple[str, ...] = ("input_file",)
    output_field: str = "output_file"

    def to_form(self, params: BaseModel) -> Any:
        return self.form_class(**params.model_dump())

    def defaults(self) -> dict[str, Any]:
        return asdict(self.form_class())

    @property
    def path_fields(self) -> tuple[str, ...]:
        return (*self.input_fields, self.output_field)


@dataclass(frozen=True)
class PreparedOperation:
    operation: str
    command: list[str]
    output_file: Path
    output_exists: bool
    expected_duration: float | None

    @property
    def command_text(self) -> str:
        # Why not shared.command_formatter.format_command: 空白を含むパスの区切りが分からなくなり、
        # 画面からコピーして端末で試せない。
        return shlex.join(self.command)


_PYDANTIC_MESSAGES = {
    "missing": "必須の項目です。",
    "extra_forbidden": "受け付けない項目です。",
    "string_type": "文字列で指定してください。",
}


def _parse_params(spec: OperationSpec, raw: dict[str, Any]) -> BaseModel:
    try:
        return spec.params_model.model_validate(raw)
    except pydantic.ValidationError as exc:
        raise ParamsError(
            [
                {
                    "field": str(error["loc"][0]) if error["loc"] else None,
                    "message": _PYDANTIC_MESSAGES.get(error["type"], error["msg"]),
                }
                for error in exc.errors()
            ]
        ) from exc


def _absolutize_within_root(raw: str, field: str) -> str:
    # Why not resolve() した実パスを ffmpeg に渡す: リンクをたどった先を使うと、validator の
    # 「シンボリックリンクは使わない」の確認が、たどった後のパスに対して行われて素通りしてしまう。
    # abspath は ".." を畳むだけなので、"-" で始まる名前もディレクトリ付きの絶対パスになり、
    # ffmpeg にオプションと取り違えられない。
    absolute = os.path.abspath(raw)
    try:
        resolve_within_root(absolute)
    except PathOutsideRootError as exc:
        # Why not 403（ファイル参照 API と同じ）: 画面ではフォームの項目のエラーとして横に出したい。
        raise ValidationError(str(exc), field=field) from exc
    return absolute


def _absolutize_paths(spec: OperationSpec, form: Any) -> Any:
    for field in spec.path_fields:
        raw = getattr(form, field)
        # 空のときは触らない。空の必須項目は各操作の validate が「入力してください」と返すため。
        if raw:
            setattr(form, field, _absolutize_within_root(raw, field))
    return form


def _is_same_entity(a: Path, b: Path) -> bool:
    # Why not resolve の比較だけ: ハードリンクは別のパスでも同じ実体なので、samefile でも確かめる。
    if a.resolve() == b.resolve():
        return True
    try:
        return os.path.samefile(a, b)
    except OSError:
        return False


def _reject_output_same_as_input(spec: OperationSpec, form: Any) -> None:
    output = Path(getattr(form, spec.output_field))
    for field in spec.input_fields:
        if _is_same_entity(Path(getattr(form, field)), output):
            raise ValidationError(
                "出力ファイルに入力ファイルと同じものは指定できません。元の動画が壊れるためです。",
                field=spec.output_field,
            )


def prepare_operation(spec: OperationSpec, raw_params: dict[str, Any]) -> PreparedOperation:
    form = _absolutize_paths(spec, spec.to_form(_parse_params(spec, raw_params)))
    validated = spec.validate(form)
    _reject_output_same_as_input(spec, form)
    output_file = Path(getattr(form, spec.output_field))
    return PreparedOperation(
        operation=spec.id,
        command=spec.build_command(form),
        output_file=output_file,
        output_exists=output_file.exists(),
        expected_duration=spec.expected_duration(form, validated),
    )


class TrimParams(BaseModel):
    # Why not 知らない項目を無視する: 旧 GUI の start_time のような名前の取り違えに気付けない。
    model_config = ConfigDict(extra="forbid")

    input_file: str
    start_raw: str
    end_raw: str
    output_file: str


TRIM_SPEC = OperationSpec(
    id=operations.TRIM,
    params_model=TrimParams,
    form_class=TrimForm,
    validate=validate_trim_form,
    build_command=build_trim_command_from_form,
    expected_duration=lambda form, _media_info: parse_trim_range(form.start_raw, form.end_raw).duration_seconds,
)

OPERATION_SPECS: dict[str, OperationSpec] = {spec.id: spec for spec in (TRIM_SPEC,)}

# trim と concat 以外の 12 操作は、読み込まれたときに自分で OPERATION_SPECS に足す（循環 import を避けるため）。
import api.operation_specs_basic  # noqa: E402, F401, I001


def defaults_of(operation: str) -> dict[str, Any] | None:
    spec = OPERATION_SPECS.get(operation)
    return None if spec is None else spec.defaults()
