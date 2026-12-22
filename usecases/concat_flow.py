from contextlib import AbstractContextManager
from dataclasses import dataclass, field, replace

from domain.media_info import MediaInfo
from ffmpeg.commands import create_concat_list_file
from ffmpeg.concat_strategy import choose_concat_strategy
from ffmpeg.probe import probe_media_info
from shared.errors import ValidationError
from shared.formatters import format_media_info_summary
from usecases.flow_result import FlowResult
from usecases.form_validation import form_field, require_field, validate_output_path, validate_video_input_path
from usecases.shared_flow import execute_with_output, run_flow, run_generic_iteration
from usecases.ui_port import UIPort
from validation.media_validators import (
    are_concat_streams_compatible,
    build_concat_compatibility_report,
)
from validation.value_validators import require_non_empty


@dataclass
class ConcatForm:
    count_raw: str = "2"
    input_files: list[str] = field(default_factory=list)
    output_file: str = "./output-merged.mp4"


MIN_CONCAT_COUNT = 2


def parse_concat_count(count_raw: str) -> int:
    with form_field("count_raw"):
        try:
            count = int(count_raw)
        except ValueError as exc:
            raise ValidationError("結合本数は 2 以上の整数で入力してください。") from exc
        if count < MIN_CONCAT_COUNT:
            raise ValidationError("結合本数は 2 以上の整数で入力してください。")
    return count


def concat_input_field(index: int) -> str:
    # "input_files.0" の形にするのは、フロントの react-hook-form が配列の項目をこの名前で扱うため
    return f"input_files.{index}"


def validate_concat_input_count(input_files: list[str]) -> None:
    # API では count_raw を受け取らず、本数は input_files の長さで決まるので、こちらを見る
    if len(input_files) < MIN_CONCAT_COUNT:
        raise ValidationError("結合する動画は 2 本以上指定してください。", field="input_files")


def validate_concat_input_path(file_path: str, index: int) -> None:
    field_name = concat_input_field(index)
    require_field(file_path, f"入力ファイル{index + 1}", field_name)
    validate_video_input_path(file_path, field=field_name)


def validate_concat_output_file(output_file: str) -> None:
    validate_output_path(output_file)


def probe_concat_inputs(input_files: list[str]) -> tuple[list[MediaInfo], bool]:
    media_infos = []
    for index, path in enumerate(input_files):
        with form_field(concat_input_field(index)):
            media_infos.append(probe_media_info(path))
    return media_infos, are_concat_streams_compatible(media_infos)


def validate_concat_form(form: ConcatForm) -> tuple[list[MediaInfo], bool]:
    validate_concat_input_count(form.input_files)
    for index, path in enumerate(form.input_files):
        validate_concat_input_path(path, index)
    validate_concat_output_file(form.output_file)
    return probe_concat_inputs(form.input_files)


def open_concat_list_file(form: ConcatForm) -> AbstractContextManager[str]:
    # パスを返すだけの関数にしないのは、消し忘れを防ぐため。API はジョブの間この context に入っておけば、
    # ジョブが終わるかキャンセルされたときにリストファイルが消える。
    return create_concat_list_file(form.input_files)


def build_concat_command_from_form(
    form: ConcatForm, media_infos: list[MediaInfo], compatible: bool, concat_list_file: str
) -> list[str]:
    # リストファイルを中で作らないのは、作ったファイルを消す時機をコマンドを動かす側が決めるため
    strategy = choose_concat_strategy(compatible)
    return strategy.build(media_infos, concat_list_file, form.output_file)


def collect_concat_files(form: ConcatForm, count: int, ui: UIPort) -> list[str]:
    input_files: list[str] = []
    for index in range(count):
        default_value = form.input_files[index] if index < len(form.input_files) else None
        file_path = ui.ask_text(
            f"結合する動画ファイル {index + 1} を入力してください\n例: ./videos/part{index + 1}.mp4",
            default=default_value,
        )
        validate_concat_input_path(file_path, index)
        input_files.append(file_path)
    return input_files


def collect_concat_input(form: ConcatForm, ui: UIPort):
    # validate_concat_form を最後にまとめて呼ばないのは、CLI では本数や各入力の誤りを
    # 次を聞く前に知らせたいため。段階ごとの検証関数を聞いた直後に呼ぶ。
    count_raw = require_field(
        ui.ask_text("何本の動画を結合しますか？\n2以上の整数を入力してください", default=form.count_raw),
        "結合本数",
        "count_raw",
    )
    count = parse_concat_count(count_raw)
    input_files = collect_concat_files(form, count, ui)

    output_file = ui.ask_text("出力ファイル名を入力してください\n例: ./output/merged.mp4", default=form.output_file)
    validate_concat_output_file(output_file)

    media_infos, compatible = probe_concat_inputs(input_files)

    return (
        replace(form, count_raw=count_raw, input_files=input_files, output_file=output_file),
        media_infos,
        compatible,
    )


def format_media_info_block(media_info) -> str:
    return format_media_info_summary(media_info).replace(chr(10), chr(10) + "  ")


def build_concat_summary(form: ConcatForm, media_infos, compatible: bool) -> str:
    lines = [
        "実行内容:",
        "- 操作: 動画の結合",
        f"- 入力本数: {len(form.input_files)}",
    ]
    for index, media_info in enumerate(media_infos, start=1):
        lines.extend([f"- 入力{index}: {media_info.path}", f"  {format_media_info_block(media_info)}"])
    lines.extend(
        [
            f"- 出力: {form.output_file}",
            "- 結合方式: " + ("copy" if compatible else "再エンコード"),
            "",
            build_concat_compatibility_report(media_infos),
        ]
    )
    return "\n".join(lines)


def update_concat_file(input_files: list[str], index: int, value: str) -> list[str]:
    updated = list(input_files)
    while len(updated) <= index:
        updated.append("")
    updated[index] = value
    return updated


def edit_concat_form(form: ConcatForm, ui: UIPort) -> ConcatForm:
    fields = [("結合本数", "count_raw")]
    fields.extend((f"入力ファイル{i + 1}", f"input_{i}") for i in range(max(1, len(form.input_files))))
    fields.append(("出力ファイル", "output_file"))

    field = ui.ask_menu("修正したい項目を選んでください", fields)

    if field == "count_raw":
        value = require_non_empty(ui.ask_text("結合本数を再入力してください", default=form.count_raw), "結合本数")
        return replace(form, count_raw=value)

    if field == "output_file":
        value = require_non_empty(
            ui.ask_text("出力ファイルを再入力してください", default=form.output_file), "出力ファイル"
        )
        return replace(form, output_file=value)

    index = int(field.split("_")[1])
    default_value = form.input_files[index] if index < len(form.input_files) else None
    value = require_non_empty(
        ui.ask_text(f"入力ファイル{index + 1}を再入力してください", default=default_value),
        f"入力ファイル{index + 1}",
    )
    return replace(form, input_files=update_concat_file(form.input_files, index, value))


def execute_concat(form: ConcatForm, media_infos: list[MediaInfo], compatible: bool, dry_run: bool = False) -> None:
    with open_concat_list_file(form) as concat_list_file:
        command = build_concat_command_from_form(form, media_infos, compatible, concat_list_file)
        execute_with_output(command, form.output_file, dry_run)


def run_concat_iteration(form: ConcatForm, ui: UIPort) -> FlowResult:
    probed: dict = {}

    def collect_with_capture(f, u):
        result = collect_concat_input(f, u)
        probed["media_infos"], probed["compatible"] = result[1], result[2]
        return result

    def execute_fn(f, dry_run):
        execute_concat(f, probed["media_infos"], probed["compatible"], dry_run=dry_run)

    return run_generic_iteration(
        form,
        collect_with_capture,
        build_concat_summary,
        ConcatForm,
        edit_concat_form,
        execute_fn,
        ui,
    )


def run_concat_flow(ui: UIPort) -> None:
    run_flow(ConcatForm(), run_concat_iteration, ui)
