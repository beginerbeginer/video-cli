from dataclasses import dataclass, replace

from domain.media_info import MediaInfo
from ffmpeg.commands import ROTATE_FILTERS, build_rotate_command
from ffmpeg.probe import probe_media_info
from shared.errors import ValidationError
from shared.formatters import format_media_info_summary
from usecases.flow_result import FlowResult
from usecases.form_validation import form_field, validate_output_path, validate_video_input_path
from usecases.shared_flow import execute_with_output, handle_generic_review, run_flow, run_generic_iteration
from usecases.ui_port import UIPort
from validation.value_validators import require_non_empty

# 向きの値（ROTATE_FILTERS のキー）と表示名。API とフロントも選択肢としてこれを使う。
# ROTATE_FILTERS に表示名を持たせないのは、ffmpeg/ は画面の言葉を知らない層にしておくため。
ROTATE_DIRECTIONS: dict[str, str] = {
    "right90": "右に90°回転",
    "left90": "左に90°回転",
    "rot180": "180°回転",
    "hflip": "左右反転（水平）",
    "vflip": "上下反転（垂直）",
}

# 補足を表示名に含めないのは、レビュー画面の「方向」の欄には補足を出してこなかったため
_DIRECTION_MENU_HINTS = {"right90": "（スマホ縦動画に多い）"}

_DIRECTION_LABELS = [(label + _DIRECTION_MENU_HINTS.get(key, ""), key) for key, label in ROTATE_DIRECTIONS.items()]


@dataclass
class RotateForm:
    input_file: str = "./input.mp4"
    direction: str = "right90"
    output_file: str = "./output-rotated.mp4"


def validate_rotate_input_file(input_file: str) -> MediaInfo:
    validate_video_input_path(input_file)
    with form_field("input_file"):
        return probe_media_info(input_file)


def validate_rotate_direction(direction: str) -> str:
    if direction not in ROTATE_FILTERS:
        choices = ", ".join(ROTATE_FILTERS)
        raise ValidationError(f"回転・反転の方向が不正です: {direction}\n選べる値: {choices}", field="direction")
    return direction


def validate_rotate_output_file(output_file: str) -> None:
    validate_output_path(output_file)


def validate_rotate_form(form: RotateForm) -> MediaInfo:
    media_info = validate_rotate_input_file(form.input_file)
    validate_rotate_direction(form.direction)
    validate_rotate_output_file(form.output_file)
    return media_info


def build_rotate_command_from_form(form: RotateForm) -> list[str]:
    return build_rotate_command(
        input_file=form.input_file,
        output_file=form.output_file,
        direction=validate_rotate_direction(form.direction),
    )


def ask_rotate_direction(default_value: str, ui: UIPort) -> str:
    print(f"回転・反転の方向を選択してください [current: {ROTATE_DIRECTIONS.get(default_value, default_value)}]")
    return ui.ask_menu("", _DIRECTION_LABELS)


def collect_rotate_input(form: RotateForm, ui: UIPort):
    # validate_rotate_form を最後にまとめて呼ばないのは、CLI では入力ファイルの誤りを
    # 方向を聞く前に知らせたいため。段階ごとの検証関数を聞いた直後に呼ぶ。
    input_file = ui.ask_text("対象の動画ファイルを入力してください\n例: ./input/video.mp4", default=form.input_file)
    media_info = validate_rotate_input_file(input_file)
    print("\n入力動画情報:")
    print(format_media_info_summary(media_info))
    print()

    direction = validate_rotate_direction(ask_rotate_direction(form.direction, ui))
    output_file = ui.ask_text("出力ファイル名を入力してください\n例: ./output/rotated.mp4", default=form.output_file)
    validate_rotate_output_file(output_file)

    return replace(form, input_file=input_file, direction=direction, output_file=output_file), media_info


def build_rotate_summary(form: RotateForm, media_info) -> str:
    return "\n".join(
        [
            "実行内容:",
            "- 操作: 回転・反転",
            f"- 入力: {form.input_file}",
            f"- 方向: {ROTATE_DIRECTIONS.get(form.direction, form.direction)}（{ROTATE_FILTERS[form.direction]}）",
            f"- 出力: {form.output_file}",
        ]
    )


def edit_rotate_form(form: RotateForm, ui: UIPort) -> RotateForm:
    field = ui.ask_menu(
        "修正したい項目を選んでください",
        [
            ("入力ファイル", "input_file"),
            ("方向", "direction"),
            ("出力ファイル", "output_file"),
        ],
    )
    if field == "direction":
        value = ask_rotate_direction(form.direction, ui)
    else:
        prompts = {
            "input_file": ("入力ファイルを再入力してください", "入力ファイル"),
            "output_file": ("出力ファイルを再入力してください", "出力ファイル"),
        }
        prompt, label = prompts[field]
        value = require_non_empty(ui.ask_text(prompt, default=getattr(form, field)), label)
    return replace(form, **{field: value})


def handle_rotate_review(form: RotateForm, ui: UIPort) -> FlowResult:
    return handle_generic_review(form, RotateForm, lambda f: edit_rotate_form(f, ui), ui)


def execute_rotate(form: RotateForm, dry_run: bool = False) -> None:
    execute_with_output(build_rotate_command_from_form(form), form.output_file, dry_run)


def run_rotate_iteration(form: RotateForm, ui: UIPort) -> FlowResult:
    return run_generic_iteration(
        form,
        collect_rotate_input,
        build_rotate_summary,
        RotateForm,
        edit_rotate_form,
        execute_rotate,
        ui,
    )


def run_rotate_flow(ui: UIPort) -> None:
    run_flow(RotateForm(), run_rotate_iteration, ui)
