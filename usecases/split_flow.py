from dataclasses import dataclass, replace
from pathlib import Path

from domain.media_info import MediaInfo
from domain.split_plan import SplitPlan, numbered_output_files
from ffmpeg.commands import build_split_command
from ffmpeg.probe import probe_media_info
from shared.errors import ValidationError
from shared.formatters import format_media_info_summary, format_seconds_to_hhmmss
from usecases.flow_result import FlowResult
from usecases.form_validation import form_field, require_field, validate_output_path, validate_video_input_path
from usecases.shared_flow import execute_with_output, handle_generic_review, run_flow, run_generic_iteration
from usecases.ui_port import UIPort
from validation.file_validators import validate_compress_output_extension, validate_outputs_differ_from_input
from validation.value_validators import parse_split_count, parse_time_input, require_non_empty

MODE_LENGTH = "length"
MODE_COUNT = "count"

SPLIT_MODES: dict[str, str] = {
    MODE_LENGTH: "長さで分ける",
    MODE_COUNT: "本数で分ける",
}


@dataclass
class SplitForm:
    input_file: str = "./input.mp4"
    # Why not 長さを既定にする: どんな長さを入れておいても、それより短い動画では開いた途端にエラーになる。
    mode: str = MODE_COUNT
    length_raw: str = "60"
    count_raw: str = "2"
    output_file: str = "./output-split.mp4"


def validate_split_input_file(input_file: str) -> MediaInfo:
    validate_video_input_path(input_file)
    with form_field("input_file"):
        media_info = probe_media_info(input_file)
        if media_info.duration_seconds is None:
            raise ValidationError("動画の長さが分からないため、分割できません。")
    return media_info


def validate_split_mode(mode: str) -> str:
    with form_field("mode"):
        if mode not in SPLIT_MODES:
            raise ValidationError("分け方は、長さか本数のどちらかを選んでください。")
    return mode


def _splittable_seconds(media_info: MediaInfo) -> float:
    # Why not いつも duration_seconds: 音声のほうが長い動画では、映像が終わったあとの時刻で区切っても
    # 切れるフレームが無く、予定したファイルができない。残りの音声は最後の 1 本に入る。
    return media_info.video_end_seconds or media_info.duration_seconds


def plan_split(form: SplitForm, media_info: MediaInfo) -> SplitPlan:
    total_seconds = _splittable_seconds(media_info)
    fps = media_info.video.fps if media_info.video else None
    if validate_split_mode(form.mode) == MODE_LENGTH:
        require_field(form.length_raw, "1 本の長さ", "length_raw")
        with form_field("length_raw"):
            return SplitPlan.by_length(total_seconds, parse_time_input(form.length_raw), fps)
    require_field(form.count_raw, "本数", "count_raw")
    with form_field("count_raw"):
        return SplitPlan.by_count(total_seconds, parse_split_count(form.count_raw, "本数"), fps)


def list_split_outputs(form: SplitForm, media_info: MediaInfo) -> list[str]:
    return numbered_output_files(form.output_file, plan_split(form, media_info).count)


def validate_split_output_file(form: SplitForm, media_info: MediaInfo) -> None:
    validate_output_path(form.output_file)
    with form_field("output_file"):
        validate_compress_output_extension(form.output_file)
        validate_outputs_differ_from_input(list_split_outputs(form, media_info), form.input_file)


def validate_split_form(form: SplitForm) -> MediaInfo:
    media_info = validate_split_input_file(form.input_file)
    plan_split(form, media_info)
    validate_split_output_file(form, media_info)
    return media_info


def build_split_command_from_form(form: SplitForm, media_info: MediaInfo) -> list[str]:
    return build_split_command(form.input_file, form.output_file, plan_split(form, media_info).boundaries)


_VALUE_FIELD_OF = {MODE_LENGTH: "length_raw", MODE_COUNT: "count_raw"}

_VALUE_PROMPTS = {
    MODE_LENGTH: "1 本の長さを入力してください\n形式: HH:MM:SS または秒数\n例: 00:10:00 または 600",
    MODE_COUNT: "何本に分けるかを入力してください\n2〜999 の整数\n例: 3",
}


def ask_split_mode(ui: UIPort) -> str:
    return ui.ask_menu("分け方を選んでください", [(label, mode) for mode, label in SPLIT_MODES.items()])


def collect_split_input(form: SplitForm, ui: UIPort):
    # validate_split_form を最後にまとめて呼ばないのは、CLI では入力ファイルや長さの誤りを
    # 次の項目を聞く前に知らせたいため。段階ごとの検証関数を聞いた直後に呼ぶ。
    input_file = ui.ask_text("対象の動画ファイルを入力してください\n例: ./input/video.mp4", default=form.input_file)
    media_info = validate_split_input_file(input_file)
    print("\n入力動画情報:")
    print(format_media_info_summary(media_info))
    print()

    mode = ask_split_mode(ui)
    value_field = _VALUE_FIELD_OF[mode]
    value = ui.ask_text(_VALUE_PROMPTS[mode], default=getattr(form, value_field))
    updated = replace(form, input_file=input_file, mode=mode, **{value_field: value})
    plan_split(updated, media_info)

    output_file = ui.ask_text(
        "出力ファイル名を入力してください\n名前の後ろに _001 からの連番が付きます\n例: ./output/clip.mp4",
        default=form.output_file,
    )
    updated = replace(updated, output_file=output_file)
    validate_split_output_file(updated, media_info)
    return updated, media_info


def _describe_outputs(output_files: list[str]) -> str:
    return f"{output_files[0]} 〜 {Path(output_files[-1]).name}"


def _overwrite_lines(output_files: list[str]) -> list[str]:
    # ほかの操作と違い、連番の名前は利用者が打ったものではないので、上書きになることに気付きにくい。
    existing = [path for path in output_files if Path(path).exists()]
    if not existing:
        return []
    return [f"- 注意: すでにある {len(existing)} 個のファイルを上書きします", *(f"    {path}" for path in existing)]


def build_split_summary(form: SplitForm, media_info: MediaInfo) -> str:
    output_files = list_split_outputs(form, media_info)
    length = [f"- 1 本の長さ: {form.length_raw}"] if form.mode == MODE_LENGTH else []
    return "\n".join(
        [
            "実行内容:",
            "- 操作: 動画の分割",
            f"- 入力: {form.input_file}",
            f"- 動画長: {format_seconds_to_hhmmss(media_info.duration_seconds)}",
            f"- 分け方: {SPLIT_MODES[form.mode]}",
            *length,
            f"- 本数: {len(output_files)} 本",
            f"- 出力: {_describe_outputs(output_files)}",
            *_overwrite_lines(output_files),
        ]
    )


def edit_split_form(form: SplitForm, ui: UIPort) -> SplitForm:
    prompts = {
        "input_file": ("入力ファイルを再入力してください", "入力ファイル"),
        "length_raw": ("1 本の長さを再入力してください", "1 本の長さ"),
        "count_raw": ("本数を再入力してください", "本数"),
        "output_file": ("出力ファイルを再入力してください", "出力ファイル"),
    }
    value_field = _VALUE_FIELD_OF[form.mode]
    field = ui.ask_menu(
        "修正したい項目を選んでください",
        [
            ("入力ファイル", "input_file"),
            ("分け方", "mode"),
            (prompts[value_field][1], value_field),
            ("出力ファイル", "output_file"),
        ],
    )
    if field == "mode":
        return replace(form, mode=ask_split_mode(ui))
    prompt, label = prompts[field]
    value = require_non_empty(ui.ask_text(prompt, default=getattr(form, field)), label)
    return replace(form, **{field: value})


def handle_split_review(form: SplitForm, ui: UIPort) -> FlowResult:
    return handle_generic_review(form, SplitForm, lambda f: edit_split_form(f, ui), ui)


def execute_split(form: SplitForm, media_info: MediaInfo, dry_run: bool = False) -> None:
    output_files = list_split_outputs(form, media_info)
    completed = f"{len(output_files)} 本（{_describe_outputs(output_files)}）"
    execute_with_output(build_split_command_from_form(form, media_info), completed, dry_run)


def run_split_iteration(form: SplitForm, ui: UIPort) -> FlowResult:
    # 区切りは動画の長さで決まる。確認で見せた区切りと実行する区切りを同じにするため、読んだ情報を実行まで持つ。
    probed: dict[str, MediaInfo] = {}

    def collect_with_capture(f, u):
        updated, probed["media_info"] = collect_split_input(f, u)
        return updated, probed["media_info"]

    return run_generic_iteration(
        form,
        collect_with_capture,
        build_split_summary,
        SplitForm,
        edit_split_form,
        lambda f, dry_run: execute_split(f, probed["media_info"], dry_run=dry_run),
        ui,
    )


def run_split_flow(ui: UIPort) -> None:
    run_flow(SplitForm(), run_split_iteration, ui)
