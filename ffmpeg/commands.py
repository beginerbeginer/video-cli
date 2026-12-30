import os
from collections.abc import Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Generator

from domain.audio_formats import AUDIO_CODEC_BY_EXTENSION
from domain.media_info import MediaInfo, VideoStreamInfo
from domain.split_plan import SEQUENCE_DIGITS
from domain.trim_range import TrimRange
from domain.video_containers import VIDEO_COPY_CONTAINERS
from shared.errors import ValidationError


def build_trim_command(
    input_file: str,
    output_file: str,
    trim_range: TrimRange,
) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-ss",
        str(trim_range.start_seconds),
        "-i",
        input_file,
        "-t",
        str(trim_range.duration_seconds),
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        output_file,
    ]


def _format_split_time(seconds: float) -> str:
    return f"{seconds:.6f}".rstrip("0").rstrip(".")


def _split_output_pattern(output_file: str) -> str:
    # Why not そのまま渡す: segment は出力の名前の % を連番の指定として読み、"50%.mp4" のような名前で失敗する。
    stem, extension = os.path.splitext(output_file.replace("%", "%%"))
    return f"{stem}_%0{SEQUENCE_DIGITS}d{extension}"


def build_split_command(input_file: str, output_file: str, boundaries: Sequence[float]) -> list[str]:
    """区切りの時刻で切り、output_file の名前に連番を付けたファイルに書き出す。

    Why not -c copy: 元のキーフレームでしか切れず、指定した長さにも本数にもならない。
    """
    times = ",".join(_format_split_time(boundary) for boundary in boundaries)
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "-force_key_frames",
        times,
        "-f",
        "segment",
        "-segment_times",
        times,
        # 区切りとちょうど同じ時刻のキーフレームを、ffmpeg 6.1 が見逃して次の区切りまで切らないことがある。
        "-segment_time_delta",
        "0.01",
        "-reset_timestamps",
        "1",
        "-segment_start_number",
        "1",
        _split_output_pattern(output_file),
    ]


def build_resize_command(
    input_file: str,
    output_file: str,
    width: int,
    height: int,
) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vf",
        f"scale={width}:{height}",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        output_file,
    ]


def build_atempo_filter(speed: float) -> str:
    filters = []
    s = speed
    while s > 2.0:
        filters.append("atempo=2.0")
        s /= 2.0
    while s < 0.5:
        filters.append("atempo=0.5")
        s /= 0.5
    filters.append(f"atempo={s}")
    return ",".join(filters)


def build_speed_command(
    input_file: str,
    output_file: str,
    speed: float,
) -> list[str]:
    pts_factor = round(1.0 / speed, 10)
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vf",
        f"setpts={pts_factor}*PTS",
        "-filter:a",
        build_atempo_filter(speed),
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        output_file,
    ]


def build_gif_command(
    input_file: str,
    output_file: str,
    fps: int,
    width: int,
) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vf",
        f"fps={fps},scale={width}:-1:flags=lanczos",
        output_file,
    ]


def build_thumbnail_command(
    input_file: str,
    output_file: str,
    timestamp_seconds: int,
) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-ss",
        str(timestamp_seconds),
        "-i",
        input_file,
        "-vframes",
        "1",
        output_file,
    ]


def build_convert_command(input_file: str, output_file: str) -> list[str]:
    return ["ffmpeg", "-y", "-i", input_file, "-c", "copy", output_file]


def build_crop_command(
    input_file: str,
    output_file: str,
    width: int,
    height: int,
    x: int,
    y: int,
) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vf",
        f"crop={width}:{height}:{x}:{y}",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        output_file,
    ]


ROTATE_FILTERS: dict[str, str] = {
    "right90": "transpose=1",
    "left90": "transpose=2",
    "rot180": "transpose=1,transpose=1",
    "hflip": "hflip",
    "vflip": "vflip",
}


def build_rotate_command(input_file: str, output_file: str, direction: str) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vf",
        ROTATE_FILTERS[direction],
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        output_file,
    ]


def build_mute_command(input_file: str, output_file: str) -> list[str]:
    return ["ffmpeg", "-y", "-i", input_file, "-an", "-c:v", "copy", output_file]


def build_audio_extract_command(
    input_file: str,
    output_file: str,
) -> list[str]:
    # -c:a copy にしない。copy は元の音声の形式のまま出力の入れ物に詰めるだけなので、
    # AAC の音声を .mp3 に出すと失敗し、.wav に出すと中身が AAC のままの再生できないファイルになる。
    # 元の音声が出力と同じ形式のときだけ copy にする案は、ffprobe の結果をここまで渡す必要があり
    # 変更が大きいので採らない。時間はかかるが、常に出力の拡張子に合わせて変換する。
    ext = Path(output_file).suffix.lower()
    audio_codec = AUDIO_CODEC_BY_EXTENSION.get(ext)
    if audio_codec is None:
        supported = ", ".join(sorted(AUDIO_CODEC_BY_EXTENSION))
        raise ValidationError(f"対応していない音声拡張子です: {ext}\n対応形式: {supported}")
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vn",
        "-c:a",
        audio_codec,
        output_file,
    ]


def build_compress_command(
    input_file: str,
    output_file: str,
    crf: int = 23,
) -> list[str]:
    # -c:a copy ではなく aac を使う。
    # copy だと WebM(Opus) 入力を MP4 に格納したとき QuickTime・iOS 等が音声を再生できない。
    # AAC に変換することで主要プレイヤーとの互換性を保証する。
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-c:v",
        "libx264",
        "-crf",
        str(crf),
        "-c:a",
        "aac",
        output_file,
    ]


def build_fps_command(
    input_file: str,
    output_file: str,
    fps: float,
) -> list[str]:
    # 出力が WebM → Opus 必須（WebM は Vorbis/Opus のみ許容）。
    # 入力が WebM かつ出力が MP4/MOV → Opus を copy 不可なので AAC に再エンコード。
    # MKV 等 Opus を格納できるコンテナへの変換は copy で十分（不要な再エンコードを避ける）。
    out_webm = output_file.lower().endswith(".webm")
    in_webm = input_file.lower().endswith(".webm")
    out_mp4_family = output_file.lower().endswith((".mp4", ".m4v", ".mov"))
    if out_webm:
        audio_codec = "libopus"
    elif in_webm and out_mp4_family:
        audio_codec = "aac"
    else:
        audio_codec = "copy"
    fps_str = f"{fps:g}"
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-vf",
        f"fps={fps_str}",
        "-c:a",
        audio_codec,
        output_file,
    ]


def build_volume_command(
    input_file: str,
    output_file: str,
    volume_level: float,
) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-i",
        input_file,
        "-filter:a",
        f"volume={volume_level}",
        "-c:v",
        "copy",
        output_file,
    ]


AUDIO_MIX_FORMAT = "aformat=sample_fmts=fltp:channel_layouts=stereo"
# 足した音が大きくなりすぎたときの音割れを防ぐ。level=false は、小さい音まで持ち上げさせないため。
AUDIO_MIX_LIMITER = "alimiter=limit=0.95:level=false"


# モノラルを左右に同じ大きさで配る。
# Why not aformat に任せる: モノラルをステレオにするとき 0.707 倍にするので、音が 3 dB 小さくなる。
MONO_TO_STEREO = "pan=stereo|c0=c0|c1=c0"


@dataclass(frozen=True)
class AudioMixTrack:
    volume: float
    # 分からないときは None。
    channels: int | None = None

    @property
    def filters(self) -> str:
        spread = f"{MONO_TO_STEREO}," if self.channels == 1 else ""
        return f"{spread}{AUDIO_MIX_FORMAT},volume={self.volume}"


def _audio_mix_filter_graph(added: AudioMixTrack, original: AudioMixTrack | None) -> str:
    added_chain = f"[1:a:0]aresample=48000,{added.filters}"
    if original is None:
        return f"{added_chain},{AUDIO_MIX_LIMITER},apad[a]"
    # first_pts=0 が無いと、途中から音声が始まる動画で、元の音声が前にずれる。
    original_chain = f"[0:a:0]aresample=48000:async=1:first_pts=0,{original.filters}"
    # Why not amix の既定: 本数で割るので、元の音声の大きさが半分になる（normalize=0 で止める）。
    mix = f"amix=inputs=2:duration=longest:normalize=0,{AUDIO_MIX_LIMITER},apad"
    return f"{original_chain}[orig];{added_chain}[added];[orig][added]{mix}[a]"


def build_audio_mix_command(
    input_file: str,
    audio_file: str,
    output_file: str,
    duration_seconds: float,
    added: AudioMixTrack,
    original: AudioMixTrack | None,
) -> list[str]:
    """動画に音声を足す。original が None なら、元の音声を使わずに置き換える。"""
    # avi は表示の時刻を持たない。補わずに B フレームのある映像をコピーすると、
    # mkv には書き出せず、mp4 では表示の順番が乱れる。
    input_options = ["-fflags", "+genpts"] if input_file.lower().endswith(".avi") else []
    audio_codec = VIDEO_COPY_CONTAINERS[Path(output_file).suffix.lower()].audio_codec
    return [
        "ffmpeg",
        "-y",
        *input_options,
        "-i",
        input_file,
        "-i",
        audio_file,
        "-filter_complex",
        _audio_mix_filter_graph(added, original),
        "-map",
        "0:v:0",
        "-map",
        "[a]",
        # Why not -shortest: 足す音声のほうが短いとき、そこで動画まで切れる。
        "-t",
        str(duration_seconds),
        "-c:v",
        "copy",
        "-c:a",
        audio_codec,
        output_file,
    ]


def escape_concat_file_path(file_path: str) -> str:
    return Path(file_path).resolve().as_posix().replace("'", r"'\''")


def build_concat_list_content(input_files: list[str]) -> str:
    lines = []
    for file_path in input_files:
        escaped_path = escape_concat_file_path(file_path)
        lines.append(f"file '{escaped_path}'\n")
    return "".join(lines)


@contextmanager
def create_concat_list_file(input_files: list[str]) -> Generator[str, None, None]:
    temp = NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        suffix=".txt",
        prefix="video_cli_concat_",
        delete=False,
    )
    temp_path = Path(temp.name)
    try:
        with temp:
            temp.write(build_concat_list_content(input_files))
        yield str(temp_path)
    finally:
        temp_path.unlink(missing_ok=True)


def build_concat_copy_command(concat_list_file: str, output_file: str) -> list[str]:
    return [
        "ffmpeg",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concat_list_file,
        "-c",
        "copy",
        output_file,
    ]


# 再エンコードで結合するときの音声。1 本目に合わせず固定にする。
# Why not 1 本目に合わせる: MediaInfo はサンプリング周波数とチャンネル数を持たない。
# 合わせるために ffprobe の読み取りを広げるより、どの入力でも崩れない 48 kHz・ステレオにそろえる。
CONCAT_AUDIO_SAMPLE_RATE = 48000
CONCAT_AUDIO_FORMAT = "aformat=sample_fmts=fltp:channel_layouts=stereo"


def _fps_expression(fps: float | None) -> str | None:
    if not fps:
        return None
    # Why not 浮動小数のまま渡す: 29.97 などは 29.97002997 のような値で届き、少しずつずれていく。分数に戻す。
    return str(Fraction(fps).limit_denominator(1001))


def _filler_duration(media: MediaInfo) -> float:
    if media.duration_seconds is None:
        raise ValidationError(f"長さが分からないため、足りない映像や音声を補えません: {media.path}")
    return media.duration_seconds


def _concat_video_chain(index: int, media: MediaInfo, target: VideoStreamInfo) -> str:
    fps = _fps_expression(target.fps)
    # Why not target.width・height: ffmpeg は回転の情報どおりに回してからフィルターに渡すので、
    # 縦に撮った動画が 1 本目だと、回す前の大きさにそろえると横向きの出力になる。
    width, height = target.display_size
    if media.video is None:
        rate = "" if fps is None else f":r={fps}"
        return f"color=c=black:s={width}x{height}{rate}:d={_filler_duration(media)},setsar=1,format=yuv420p[v{index}]"
    size = f"{width}:{height}"
    # Why not scale=W:H だけにする: 縦横比の違う入力が引き伸ばされる。縮めて収め、余りは黒い帯で埋める。
    filters = [] if fps is None else [f"fps={fps}"]
    filters += [
        f"scale={size}:force_original_aspect_ratio=decrease:force_divisible_by=2",
        f"pad={size}:(ow-iw)/2:(oh-ih)/2:color=black",
        "setsar=1",
        "format=yuv420p",
        "setpts=PTS-STARTPTS",
    ]
    return f"[{index}:v]" + ",".join(filters) + f"[v{index}]"


def _concat_audio_chain(index: int, media: MediaInfo) -> str:
    if media.audio is None:
        silence = f"anullsrc=r={CONCAT_AUDIO_SAMPLE_RATE}:cl=stereo:d={_filler_duration(media)}"
        return f"{silence},{CONCAT_AUDIO_FORMAT}[a{index}]"
    return f"[{index}:a]aresample={CONCAT_AUDIO_SAMPLE_RATE},{CONCAT_AUDIO_FORMAT},asetpts=PTS-STARTPTS[a{index}]"


def _concat_filter_graph(media_infos: list[MediaInfo], has_video: bool, has_audio: bool) -> str:
    first_video = media_infos[0].video
    chains: list[str] = []
    labels = ""
    for index, media in enumerate(media_infos):
        if first_video is not None:
            chains.append(_concat_video_chain(index, media, first_video))
            labels += f"[v{index}]"
        if has_audio:
            chains.append(_concat_audio_chain(index, media))
            labels += f"[a{index}]"
    outputs = ("[v]" if has_video else "") + ("[a]" if has_audio else "")
    chains.append(f"{labels}concat=n={len(media_infos)}:v={int(has_video)}:a={int(has_audio)}{outputs}")
    return ";".join(chains)


def build_concat_reencode_command(media_infos: list[MediaInfo], output_file: str) -> list[str]:
    """入力ごとに 1 本目の解像度・fps（音声は 48 kHz・ステレオ）にそろえてから、concat フィルターでつなぐ。

    映像と音声を出すかどうかも 1 本目に合わせる。1 本目にあって途中の入力に無いものは、
    その入力の長さの黒い映像・無音で補う。

    Why not concat デマルチプレクサ（-f concat）: すべての入力の fps・解像度・タイムベースが
    同じことを前提にしていて、違う入力ではタイムスタンプが崩れ、映像と音声の長さがずれる（issue #163）。
    """
    has_video = media_infos[0].video is not None
    has_audio = media_infos[0].audio is not None
    command = ["ffmpeg", "-y"]
    for media in media_infos:
        command += ["-i", media.path]
    command += ["-filter_complex", _concat_filter_graph(media_infos, has_video, has_audio)]
    command += ["-map", "[v]"] if has_video else []
    command += ["-map", "[a]"] if has_audio else []
    command += ["-c:v", "libx264"] if has_video else []
    command += ["-c:a", "aac"] if has_audio else []
    return command + [output_file]
