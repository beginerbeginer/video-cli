from fractions import Fraction

from domain.media_info import AudioStreamInfo, MediaInfo, VideoStreamInfo


def parse_fps(rate: str | None) -> float | None:
    if rate is None or rate == "0/0":
        return None

    try:
        return float(Fraction(rate))
    except (ValueError, ZeroDivisionError):
        return None


def find_stream(streams: list[dict], codec_type: str) -> dict | None:
    return next((s for s in streams if s.get("codec_type") == codec_type), None)


def _to_degrees(raw: object) -> int | None:
    try:
        return round(float(raw)) % 360
    except (TypeError, ValueError):
        return None


def extract_rotation(stream: dict) -> int:
    """回転の情報を 0〜359 度で返す。無い・読めないときは 0 度。"""
    # 今の ffprobe は side data の Display Matrix に、古い動画や古い ffprobe は tags.rotate に書く。
    for side_data in stream.get("side_data_list", []):
        degrees = _to_degrees(side_data.get("rotation"))
        if degrees is not None:
            return degrees
    return _to_degrees(stream.get("tags", {}).get("rotate")) or 0


def extract_video_info(stream: dict | None) -> VideoStreamInfo | None:
    if stream is None:
        return None

    return VideoStreamInfo(
        codec_name=stream.get("codec_name"),
        width=stream.get("width"),
        height=stream.get("height"),
        fps=parse_fps(stream.get("avg_frame_rate")),
        rotation=extract_rotation(stream),
    )


def extract_audio_info(stream: dict | None) -> AudioStreamInfo | None:
    if stream is None:
        return None

    return AudioStreamInfo(codec_name=stream.get("codec_name"))


def extract_duration(format_info: dict) -> float | None:
    raw = format_info.get("duration")
    if raw is None:
        return None
    return float(raw)


def split_ffprobe_output(ffprobe_output: dict) -> tuple[dict, list[dict]]:
    return ffprobe_output.get("format", {}), ffprobe_output.get("streams", [])


def build_media_info(file_path: str, ffprobe_output: dict) -> MediaInfo:
    format_info, streams = split_ffprobe_output(ffprobe_output)

    return MediaInfo(
        path=file_path,
        duration_seconds=extract_duration(format_info),
        format_name=format_info.get("format_name"),
        video=extract_video_info(find_stream(streams, "video")),
        audio=extract_audio_info(find_stream(streams, "audio")),
    )
