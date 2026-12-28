"""API から実行できる操作の登録表と、どの操作にも効かせる共通の検証。

操作を足すときは OperationSpec を 1 つ作り、OPERATION_SPECS に登録するだけにする。
参照範囲・同じ実体・絶対パス化・出力の有無は prepare_operation が全操作に一律で行う。
"""

import os
import shlex
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, nullcontext
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import pydantic
from pydantic import BaseModel, ConfigDict

from api.command_plan import CommandPlan
from api.concat_spec import ConcatParams, concat_expected_duration, plan_concat_command
from api.paths import PathOutsideRootError, resolve_within_root
from domain import operations
from shared.errors import ValidationError
from usecases.concat_flow import ConcatForm, validate_concat_form
from usecases.trim_flow import TrimForm, build_trim_command_from_form, parse_trim_range, validate_trim_form
from validation.file_validators import is_same_entity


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
    # plan_command を使う操作では None にする。
    build_command: Callable[[Any], list[str]] | None
    expected_duration: Callable[[Any, Any], float | None]
    # 入力の項目の値は 1 つのパスでも、パスの配列（concat の input_files）でもよい。
    input_fields: tuple[str, ...] = ("input_file",)
    output_field: str = "output_file"
    # 実行の間だけ一時ファイルが要る操作（concat のリストファイル）で、build_command の代わりに使う。
    # Why not build_command で一時ファイルを作る: preview でもファイルが残り、待ち行列で止めたジョブの分も消し忘れる。
    plan_command: Callable[[Any, Any], CommandPlan] | None = None
    # 実際にできるファイルが output_field の名前と違う操作（split の連番など）で、全部のパスを返す。
    # 上書きの確認・入力と同じファイルの拒否・キャンセルの後片付けは、すべてこの一覧に対して行う。
    list_outputs: Callable[[Any, Any], list[str]] | None = None

    def to_form(self, params: BaseModel) -> Any:
        return self.form_class(**params.model_dump())

    def defaults(self) -> dict[str, Any]:
        # Form にだけある項目（concat の count_raw など CLI 用のもの）は API で受け付けないので出さない。
        return {k: v for k, v in asdict(self.form_class()).items() if k in self.params_model.model_fields}

    def plan(self, form: Any, validated: Any) -> CommandPlan:
        if self.plan_command is not None:
            return self.plan_command(form, validated)
        return CommandPlan.fixed(self.build_command(form))

    def output_files(self, form: Any, validated: Any) -> list[str]:
        if self.list_outputs is not None:
            return self.list_outputs(form, validated)
        return [getattr(form, self.output_field)]

    @property
    def path_fields(self) -> tuple[str, ...]:
        return (*self.input_fields, self.output_field)


@dataclass(frozen=True)
class PreparedOperation:
    operation: str
    command: list[str]
    output_files: tuple[Path, ...]
    # output_files のうち、すでにあるもの。
    existing_output_files: tuple[Path, ...]
    expected_duration: float | None
    # 実行するときはこの中に入り、渡されたコマンドを使う。抜けると一時ファイルが消える。
    open_command: Callable[[], AbstractContextManager[list[str]]] | None = None

    def open_run_command(self) -> AbstractContextManager[list[str]]:
        return nullcontext(self.command) if self.open_command is None else self.open_command()

    @property
    def output_exists(self) -> bool:
        return bool(self.existing_output_files)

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


def absolutize_within_root(raw: str, field: str) -> str:
    # 空のときは触らない。空の必須項目は各操作の validate が「入力してください」と返すため。
    return _absolutize_within_root(raw, field) if raw else raw


def _absolutize_paths(spec: OperationSpec, form: Any) -> Any:
    for field in spec.path_fields:
        raw = getattr(form, field)
        if isinstance(raw, list):
            # 項目名を "input_files.1" の形にするのは、usecases の concat_input_field やフロントの
            # react-hook-form と同じ名前で、どの入力が悪いかを伝えるため。
            setattr(form, field, [absolutize_within_root(item, f"{field}.{i}") for i, item in enumerate(raw)])
        else:
            setattr(form, field, absolutize_within_root(raw, field))
    return form


def _input_paths(spec: OperationSpec, form: Any) -> Iterator[Path]:
    for field in spec.input_fields:
        raw = getattr(form, field)
        for item in raw if isinstance(raw, list) else [raw]:
            yield Path(item)


def _reject_output_same_as_input(spec: OperationSpec, form: Any, output_files: tuple[Path, ...]) -> None:
    for input_path in _input_paths(spec, form):
        if any(is_same_entity(input_path, output) for output in output_files):
            raise ValidationError(
                "出力ファイルに入力ファイルと同じものは指定できません。元の動画が壊れるためです。",
                field=spec.output_field,
            )


def prepare_operation(spec: OperationSpec, raw_params: dict[str, Any]) -> PreparedOperation:
    form = _absolutize_paths(spec, spec.to_form(_parse_params(spec, raw_params)))
    validated = spec.validate(form)
    # Why not output_field の確認だけで済ませる: 名前は範囲の中でも、連番のファイルがすでにあり、
    # 範囲の外を指すリンクになっていることがある。
    output_files = tuple(
        Path(_absolutize_within_root(raw, spec.output_field)) for raw in spec.output_files(form, validated)
    )
    _reject_output_same_as_input(spec, form, output_files)
    plan = spec.plan(form, validated)
    return PreparedOperation(
        operation=spec.id,
        command=plan.preview,
        output_files=output_files,
        existing_output_files=tuple(path for path in output_files if path.exists()),
        expected_duration=spec.expected_duration(form, validated),
        open_command=plan.open,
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

CONCAT_SPEC = OperationSpec(
    id=operations.CONCAT,
    params_model=ConcatParams,
    form_class=ConcatForm,
    validate=validate_concat_form,
    build_command=None,
    plan_command=plan_concat_command,
    expected_duration=concat_expected_duration,
    input_fields=("input_files",),
)

OPERATION_SPECS: dict[str, OperationSpec] = {spec.id: spec for spec in (TRIM_SPEC, CONCAT_SPEC)}

# trim と concat 以外の操作は、読み込まれたときに自分で OPERATION_SPECS に足す（循環 import を避けるため）。
import api.operation_specs_basic  # noqa: E402, F401, I001


def defaults_of(operation: str) -> dict[str, Any] | None:
    spec = OPERATION_SPECS.get(operation)
    return None if spec is None else spec.defaults()
