from dataclasses import dataclass, replace

from domain.media_info import MediaInfo
from ffmpeg.commands import build_gif_command
from ffmpeg.probe import probe_media_info
from shared.formatters import format_media_info_summary
from usecases.flow_result import FlowResult
from usecases.form_validation import form_field, require_field, validate_output_path, validate_video_input_path
from usecases.shared_flow import execute_with_output, handle_generic_review, run_flow, run_generic_iteration
from usecases.ui_port import UIPort
from validation.file_validators import validate_gif_output_extension
from validation.value_validators import require_non_empty, validate_fps, validate_gif_width


@dataclass
class GifForm:
    input_file: str = "./input.mp4"
    fps_raw: str = "10"
    width_raw: str = "480"
    output_file: str = "./output.gif"


def validate_gif_input_file(input_file: str) -> MediaInfo:
    validate_video_input_path(input_file)
    with form_field("input_file"):
        return probe_media_info(input_file)


def validate_gif_fps_raw(raw: str) -> int:
    require_field(raw, "フレームレート", "fps_raw")
    with form_field("fps_raw"):
        return validate_fps(raw, "フレームレート")


def validate_gif_width_raw(raw: str) -> int:
    require_field(raw, "幅", "width_raw")
    with form_field("width_raw"):
        return validate_gif_width(raw, "幅")


def validate_gif_output_file(output_file: str) -> None:
    require_field(output_file, "出力ファイル", "output_file")
    with form_field("output_file"):
        validate_gif_output_extension(output_file)
    validate_output_path(output_file)


def validate_gif_form(form: GifForm) -> MediaInfo:
    media_info = validate_gif_input_file(form.input_file)
    validate_gif_fps_raw(form.fps_raw)
    validate_gif_width_raw(form.width_raw)
    validate_gif_output_file(form.output_file)
    return media_info


def build_gif_command_from_form(form: GifForm) -> list[str]:
    return build_gif_command(
        input_file=form.input_file,
        output_file=form.output_file,
        fps=validate_gif_fps_raw(form.fps_raw),
        width=validate_gif_width_raw(form.width_raw),
    )


def collect_gif_input(form: GifForm, ui: UIPort):
    # validate_gif_form を最後にまとめて呼ばないのは、CLI では入力ファイルの誤りを
    # フレームレートを聞く前に知らせたいため。段階ごとの検証関数を聞いた直後に呼ぶ。
    input_file = ui.ask_text("対象の動画ファイルを入力してください\n例: ./input/video.mp4", default=form.input_file)
    media_info = validate_gif_input_file(input_file)
    print("\n入力動画情報:")
    print(format_media_info_summary(media_info))
    print()

    fps_raw = ui.ask_text(
        "フレームレートを入力してください\n整数: 1〜60（数値が高いほど滑らか・ファイルサイズ大）\n例: 10",
        default=form.fps_raw,
    )
    validate_gif_fps_raw(fps_raw)

    width_raw = ui.ask_text("幅を入力してください（高さは自動調整）\n整数: 16〜1920\n例: 480", default=form.width_raw)
    validate_gif_width_raw(width_raw)

    output_file = ui.ask_text("出力ファイル名を入力してください\n例: ./output/animation.gif", default=form.output_file)
    validate_gif_output_file(output_file)

    return (
        replace(form, input_file=input_file, fps_raw=fps_raw, width_raw=width_raw, output_file=output_file),
        media_info,
    )


def build_gif_summary(form: GifForm, media_info) -> str:
    source_info = "不明"
    if media_info.video:
        source_info = f"{media_info.video.width}x{media_info.video.height}"
    return "\n".join(
        [
            "実行内容:",
            "- 操作: GIF変換",
            f"- 入力: {form.input_file}",
            f"- 元サイズ: {source_info}",
            f"- フレームレート: {form.fps_raw}fps",
            f"- 出力幅: {form.width_raw}px（高さ自動）",
            f"- 出力: {form.output_file}",
        ]
    )


def edit_gif_form(form: GifForm, ui: UIPort) -> GifForm:
    field = ui.ask_menu(
        "修正したい項目を選んでください",
        [
            ("入力ファイル", "input_file"),
            ("フレームレート", "fps_raw"),
            ("幅", "width_raw"),
            ("出力ファイル", "output_file"),
        ],
    )

    prompts = {
        "input_file": ("入力ファイルを再入力してください", "入力ファイル"),
        "fps_raw": ("フレームレートを再入力してください", "フレームレート"),
        "width_raw": ("幅を再入力してください", "幅"),
        "output_file": ("出力ファイルを再入力してください", "出力ファイル"),
    }
    prompt, label = prompts[field]
    value = require_non_empty(ui.ask_text(prompt, default=getattr(form, field)), label)
    return replace(form, **{field: value})


def handle_gif_review(form: GifForm, ui: UIPort) -> FlowResult:
    return handle_generic_review(form, GifForm, lambda f: edit_gif_form(f, ui), ui)


def execute_gif(form: GifForm, dry_run: bool = False) -> None:
    execute_with_output(build_gif_command_from_form(form), form.output_file, dry_run)


def run_gif_iteration(form: GifForm, ui: UIPort) -> FlowResult:
    return run_generic_iteration(
        form,
        collect_gif_input,
        build_gif_summary,
        GifForm,
        edit_gif_form,
        execute_gif,
        ui,
    )


def run_gif_flow(ui: UIPort) -> None:
    run_flow(GifForm(), run_gif_iteration, ui)
