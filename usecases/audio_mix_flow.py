from dataclasses import dataclass, replace

from domain.media_info import MediaInfo
from ffmpeg.commands import AudioMixTrack, build_audio_mix_command
from ffmpeg.probe import probe_media_info
from shared.errors import ValidationError
from shared.formatters import format_media_info_summary, format_seconds_to_hhmmss
from usecases.flow_result import FlowResult
from usecases.form_validation import (
    form_field,
    require_field,
    validate_audio_input_path,
    validate_output_path,
    validate_video_input_path,
)
from usecases.shared_flow import execute_with_output, run_flow, run_generic_iteration
from usecases.ui_port import UIPort
from validation.file_validators import validate_outputs_differ_from_input, validate_video_copy_output
from validation.value_validators import require_non_empty, validate_volume_level

MODE_MIX = "mix"
MODE_REPLACE = "replace"

AUDIO_MIX_MODES: dict[str, str] = {
    MODE_MIX: "元の音声に重ねる",
    MODE_REPLACE: "元の音声と置き換える",
}

ORIGINAL_VOLUME_LABEL = "動画の音声の音量"
ADDED_VOLUME_LABEL = "足す音声の音量"


@dataclass
class AudioMixForm:
    input_file: str = "./input.mp4"
    audio_file: str = "./bgm.mp3"
    mode: str = MODE_MIX
    original_volume_raw: str = "1.0"
    added_volume_raw: str = "1.0"
    output_file: str = "./output-audio-mix.mp4"


@dataclass(frozen=True)
class AudioMixSources:
    """選んだ動画と音声ファイルの情報。出力の長さ・元の音声の有無・モノラルかどうかがコマンドに効く。"""

    video: MediaInfo
    audio: MediaInfo


def validate_audio_mix_input_file(input_file: str) -> MediaInfo:
    validate_video_input_path(input_file)
    with form_field("input_file"):
        media_info = probe_media_info(input_file)
        if media_info.video is None:
            raise ValidationError("映像が入っていないため、音声を追加できません。")
        if media_info.duration_seconds is None:
            raise ValidationError("動画の長さが分からないため、音声を追加できません。")
    return media_info


def validate_audio_mix_audio_file(audio_file: str) -> MediaInfo:
    validate_audio_input_path(audio_file, "audio_file")
    with form_field("audio_file"):
        audio_info = probe_media_info(audio_file)
        if audio_info.audio is None:
            raise ValidationError(f"音声が入っていません: {audio_file}")
    return audio_info


def validate_audio_mix_mode(mode: str) -> str:
    with form_field("mode"):
        if mode not in AUDIO_MIX_MODES:
            raise ValidationError("付け方は、重ねるか置き換えるかのどちらかを選んでください。")
    return mode


def uses_original_audio(form: AudioMixForm, media_info: MediaInfo) -> bool:
    return form.mode == MODE_MIX and media_info.audio is not None


def _parse_volume(raw: str, label: str, field: str) -> float:
    require_field(raw, label, field)
    with form_field(field):
        return validate_volume_level(raw, label)


def original_track(form: AudioMixForm, media_info: MediaInfo) -> AudioMixTrack | None:
    """動画の音声。使わないときは None（音量の値も確かめない）。"""
    if not uses_original_audio(form, media_info):
        return None
    volume = _parse_volume(form.original_volume_raw, ORIGINAL_VOLUME_LABEL, "original_volume_raw")
    return AudioMixTrack(volume, media_info.audio.channels)


def added_track(form: AudioMixForm, audio_info: MediaInfo) -> AudioMixTrack:
    volume = _parse_volume(form.added_volume_raw, ADDED_VOLUME_LABEL, "added_volume_raw")
    return AudioMixTrack(volume, audio_info.audio.channels)


def validate_audio_mix_output_file(form: AudioMixForm, media_info: MediaInfo) -> None:
    validate_output_path(form.output_file)
    with form_field("output_file"):
        validate_video_copy_output(form.output_file, media_info.video.codec_name)
        for source in (form.input_file, form.audio_file):
            validate_outputs_differ_from_input([form.output_file], source)


def validate_audio_mix_form(form: AudioMixForm) -> AudioMixSources:
    sources = AudioMixSources(
        video=validate_audio_mix_input_file(form.input_file),
        audio=validate_audio_mix_audio_file(form.audio_file),
    )
    validate_audio_mix_mode(form.mode)
    original_track(form, sources.video)
    added_track(form, sources.audio)
    validate_audio_mix_output_file(form, sources.video)
    return sources


def audio_mix_output_seconds(video: MediaInfo) -> float:
    # Why not いつも duration_seconds: 時刻が 0 から始まらない mkv では「終わりの時刻」なので、
    # そのまま使うと、映像が終わったあとに始まりのずれの分だけ無音が続く。
    return video.duration_seconds - video.start_offset_seconds


def build_audio_mix_command_from_form(form: AudioMixForm, sources: AudioMixSources) -> list[str]:
    return build_audio_mix_command(
        input_file=form.input_file,
        audio_file=form.audio_file,
        output_file=form.output_file,
        duration_seconds=audio_mix_output_seconds(sources.video),
        added=added_track(form, sources.audio),
        original=original_track(form, sources.video),
    )


def ask_audio_mix_mode(ui: UIPort) -> str:
    return ui.ask_menu("音声の付け方を選んでください", [(label, mode) for mode, label in AUDIO_MIX_MODES.items()])


def _ask_volume(ui: UIPort, label: str, default: str) -> str:
    message = f"{label}を倍率で入力してください\n数値: 0.0〜10.0（1.0=元の音量、2.0=2倍、0.5=半分）\n例: 0.3"
    return ui.ask_text(message, default=default)


def _collect_input_files(form: AudioMixForm, ui: UIPort) -> tuple[AudioMixForm, AudioMixSources]:
    input_file = ui.ask_text("対象の動画ファイルを入力してください\n例: ./input/video.mp4", default=form.input_file)
    media_info = validate_audio_mix_input_file(input_file)
    print("\n入力動画情報:")
    print(format_media_info_summary(media_info))
    print()

    audio_file = ui.ask_text("足す音声ファイルを入力してください\n例: ./input/bgm.mp3", default=form.audio_file)
    audio_info = validate_audio_mix_audio_file(audio_file)
    if audio_info.duration_seconds is not None:
        print(f"\n足す音声の長さ: {format_seconds_to_hhmmss(audio_info.duration_seconds)}\n")
    return replace(form, input_file=input_file, audio_file=audio_file), AudioMixSources(media_info, audio_info)


def _collect_volumes(form: AudioMixForm, sources: AudioMixSources, ui: UIPort) -> AudioMixForm:
    if uses_original_audio(form, sources.video):
        raw = _ask_volume(ui, ORIGINAL_VOLUME_LABEL, form.original_volume_raw)
        form = replace(form, original_volume_raw=raw)
        original_track(form, sources.video)
    elif form.mode == MODE_MIX:
        print("\nこの動画には音声がありません。足す音声だけを付けます。\n")
    form = replace(form, added_volume_raw=_ask_volume(ui, ADDED_VOLUME_LABEL, form.added_volume_raw))
    added_track(form, sources.audio)
    return form


def collect_audio_mix_input(form: AudioMixForm, ui: UIPort) -> tuple[AudioMixForm, AudioMixSources]:
    # validate_audio_mix_form を最後にまとめて呼ばないのは、CLI では前の項目の誤りを
    # 次の項目を聞く前に知らせたいため。段階ごとの検証関数を聞いた直後に呼ぶ。
    updated, sources = _collect_input_files(form, ui)
    updated = _collect_volumes(replace(updated, mode=ask_audio_mix_mode(ui)), sources, ui)
    output_file = ui.ask_text(
        "出力ファイル名を入力してください\n例: ./output/with-bgm.mp4", default=updated.output_file
    )
    updated = replace(updated, output_file=output_file)
    validate_audio_mix_output_file(updated, sources.video)
    return updated, sources


def build_audio_mix_summary(form: AudioMixForm, sources: AudioMixSources) -> str:
    original_volume = (
        [f"- {ORIGINAL_VOLUME_LABEL}: {form.original_volume_raw}"] if uses_original_audio(form, sources.video) else []
    )
    return "\n".join(
        [
            "実行内容:",
            "- 操作: 音声の追加・ミックス",
            f"- 入力: {form.input_file}",
            f"- 音声ファイル: {form.audio_file}",
            f"- 付け方: {AUDIO_MIX_MODES[form.mode]}",
            *original_volume,
            f"- {ADDED_VOLUME_LABEL}: {form.added_volume_raw}",
            f"- 出力: {form.output_file}",
        ]
    )


def edit_audio_mix_form(form: AudioMixForm, ui: UIPort) -> AudioMixForm:
    labels = {
        "input_file": "入力ファイル",
        "audio_file": "音声ファイル",
        "mode": "付け方",
        "original_volume_raw": ORIGINAL_VOLUME_LABEL,
        "added_volume_raw": ADDED_VOLUME_LABEL,
        "output_file": "出力ファイル",
    }
    choices = [
        (label, field) for field, label in labels.items() if field != "original_volume_raw" or form.mode == MODE_MIX
    ]
    field = ui.ask_menu("修正したい項目を選んでください", choices)
    if field == "mode":
        return replace(form, mode=ask_audio_mix_mode(ui))
    label = labels[field]
    value = require_non_empty(ui.ask_text(f"{label}を再入力してください", default=getattr(form, field)), label)
    return replace(form, **{field: value})


def execute_audio_mix(form: AudioMixForm, sources: AudioMixSources, dry_run: bool = False) -> None:
    execute_with_output(build_audio_mix_command_from_form(form, sources), form.output_file, dry_run)


def run_audio_mix_iteration(form: AudioMixForm, ui: UIPort) -> FlowResult:
    # 出力の長さと、元の音声を使うかは動画の情報で決まる。読んだ情報を実行まで持つ。
    probed: dict[str, AudioMixSources] = {}

    def collect_with_capture(f, u):
        updated, probed["sources"] = collect_audio_mix_input(f, u)
        return updated, probed["sources"]

    return run_generic_iteration(
        form,
        collect_with_capture,
        build_audio_mix_summary,
        AudioMixForm,
        edit_audio_mix_form,
        lambda f, dry_run: execute_audio_mix(f, probed["sources"], dry_run=dry_run),
        ui,
    )


def run_audio_mix_flow(ui: UIPort) -> None:
    run_flow(AudioMixForm(), run_audio_mix_iteration, ui)
