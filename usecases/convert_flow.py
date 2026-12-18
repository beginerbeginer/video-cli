from dataclasses import dataclass, replace
from pathlib import Path

from domain.media_info import MediaInfo
from ffmpeg.commands import build_convert_command
from ffmpeg.probe import probe_media_info
from shared.formatters import format_media_info_summary
from usecases.flow_result import FlowResult
from usecases.form_validation import form_field, require_field, validate_output_path, validate_video_input_path
from usecases.shared_flow import execute_with_output, handle_generic_review, run_flow, run_generic_iteration
from usecases.ui_port import UIPort
from validation.file_validators import validate_different_extension, validate_video_file_extension
from validation.value_validators import require_non_empty


@dataclass
class ConvertForm:
    input_file: str = "./input.mov"
    output_file: str = "./output.mp4"


def validate_convert_input_file(input_file: str) -> MediaInfo:
    validate_video_input_path(input_file)
    with form_field("input_file"):
        return probe_media_info(input_file)


def validate_convert_output_file(input_file: str, output_file: str) -> None:
    # 拡張子の検査を validate_output_path より前に置くのは、CLI がこの順でエラーを出してきたため
    require_field(output_file, "出力ファイル", "output_file")
    with form_field("output_file"):
        validate_video_file_extension(output_file)
        validate_different_extension(input_file, output_file)
    validate_output_path(output_file)


def validate_convert_form(form: ConvertForm) -> MediaInfo:
    media_info = validate_convert_input_file(form.input_file)
    validate_convert_output_file(form.input_file, form.output_file)
    return media_info


def build_convert_command_from_form(form: ConvertForm) -> list[str]:
    return build_convert_command(input_file=form.input_file, output_file=form.output_file)


def collect_convert_input(form: ConvertForm, ui: UIPort):
    # validate_convert_form を最後にまとめて呼ばないのは、CLI では入力ファイルの誤りを
    # 出力ファイルを聞く前に知らせたいため。段階ごとの検証関数を聞いた直後に呼ぶ。
    input_file = ui.ask_text("対象の動画ファイルを入力してください\n例: ./input/video.mov", default=form.input_file)
    media_info = validate_convert_input_file(input_file)
    print("\n入力動画情報:")
    print(format_media_info_summary(media_info))
    print()

    output_file = ui.ask_text("出力ファイル名を入力してください\n例: ./output/video.mp4", default=form.output_file)
    validate_convert_output_file(input_file, output_file)

    return replace(form, input_file=input_file, output_file=output_file), media_info


def build_convert_summary(form: ConvertForm, media_info) -> str:
    in_ext = Path(form.input_file).suffix.upper().lstrip(".")
    out_ext = Path(form.output_file).suffix.upper().lstrip(".")
    return "\n".join(
        [
            "実行内容:",
            "- 操作: フォーマット変換（再エンコードなし）",
            f"- 入力: {form.input_file}",
            f"- 変換: {in_ext} → {out_ext}",
            f"- 出力: {form.output_file}",
        ]
    )


def edit_convert_form(form: ConvertForm, ui: UIPort) -> ConvertForm:
    field = ui.ask_menu(
        "修正したい項目を選んでください",
        [
            ("入力ファイル", "input_file"),
            ("出力ファイル", "output_file"),
        ],
    )
    prompts = {
        "input_file": ("入力ファイルを再入力してください", "入力ファイル"),
        "output_file": ("出力ファイルを再入力してください", "出力ファイル"),
    }
    prompt, label = prompts[field]
    value = require_non_empty(ui.ask_text(prompt, default=getattr(form, field)), label)
    return replace(form, **{field: value})


def handle_convert_review(form: ConvertForm, ui: UIPort) -> FlowResult:
    return handle_generic_review(form, ConvertForm, lambda f: edit_convert_form(f, ui), ui)


def execute_convert(form: ConvertForm, dry_run: bool = False) -> None:
    execute_with_output(build_convert_command_from_form(form), form.output_file, dry_run)


def run_convert_iteration(form: ConvertForm, ui: UIPort) -> FlowResult:
    return run_generic_iteration(
        form,
        collect_convert_input,
        build_convert_summary,
        ConvertForm,
        edit_convert_form,
        execute_convert,
        ui,
    )


def run_convert_flow(ui: UIPort) -> None:
    run_flow(ConvertForm(), run_convert_iteration, ui)
