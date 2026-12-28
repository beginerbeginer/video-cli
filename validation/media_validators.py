from dataclasses import dataclass

from domain.media_fingerprint import MediaFingerprint, VideoSignature
from domain.media_info import MediaInfo, VideoStreamInfo
from shared.errors import ValidationError


def validate_trim_end_within_duration(end_seconds: int, media_info: MediaInfo) -> None:
    if media_info.duration_seconds is None:
        return

    if end_seconds > int(media_info.duration_seconds):
        raise ValidationError("終了時間が動画の長さを超えています。")


def are_concat_streams_compatible(media_infos: list[MediaInfo]) -> bool:
    if len(media_infos) < 2:
        return True

    first = MediaFingerprint.from_media_info(media_infos[0])
    return all(MediaFingerprint.from_media_info(current) == first for current in media_infos[1:])


@dataclass(frozen=True)
class ConcatDifference:
    index: int
    path: str
    field: str
    value: str
    expected: str


@dataclass(frozen=True)
class ConcatTarget:
    video_codec: str | None
    resolution: str | None
    fps: str | None
    audio_codec: str | None


# build_concat_reencode_command の -c:v libx264 / -c:a aac が書き出すコーデック名（ffprobe の codec_name）。
# Why not ffmpeg/ から読む: validation/ は domain/ だけを参照する。食い違いはテストで突き合わせて防ぐ。
REENCODE_VIDEO_CODEC = "h264"
REENCODE_AUDIO_CODEC = "aac"

_UNKNOWN = "不明"


def _text(value: str | None) -> str:
    return _UNKNOWN if value is None else value


def _has(stream: object) -> str:
    return "なし" if stream is None else "あり"


def _display_resolution(video: VideoStreamInfo) -> str:
    # Why not video.width・video.height（互換の判定と同じ値）: 縦に撮った動画は回す前の大きさを持つが、
    # 利用者が見ているのも、再エンコードが書き出すのも、回したあとの大きさだから。
    width, height = video.display_size
    return f"{width}x{height}"


def _fps(video: VideoSignature) -> str:
    # Why not media.video.fps をそのまま出す: 互換の判定は MediaFingerprint の丸めた値で比べている。
    # 丸める前の値を出すと、違いが無いのに数字だけ違って見えることがある。
    return f"{video.fps:g}" if video.fps else _UNKNOWN


def _compare_fields(media: MediaInfo) -> list[tuple[str, str]]:
    """MediaFingerprint が比べる項目を、画面に出せる文字列にして返す。"""
    fingerprint = MediaFingerprint.from_media_info(media)
    items = [("container", _text(fingerprint.format_name)), ("has_video", _has(fingerprint.video))]
    if fingerprint.video is not None:
        items += [
            ("video_codec", _text(fingerprint.video.codec_name)),
            ("resolution", _display_resolution(media.video)),
            ("rotation", str(fingerprint.video.rotation)),
            ("fps", _fps(fingerprint.video)),
        ]
    items.append(("has_audio", _has(fingerprint.audio)))
    if fingerprint.audio is not None:
        items.append(("audio_codec", _text(fingerprint.audio.codec_name)))
    return items


def _differences_of(index: int, media: MediaInfo, expected: dict[str, str]) -> list[ConcatDifference]:
    # 片方に映像（音声）が無いときは has_video（has_audio）だけを出す。コーデックなどまで並べても、
    # 直すべきことは「映像（音声）があるか」の 1 つだけだから。
    differences = [
        ConcatDifference(index=index, path=media.path, field=name, value=value, expected=expected[name])
        for name, value in _compare_fields(media)
        if name in expected and value != expected[name]
    ]
    # 縦と横の違いは解像度に表れるので、回転まで並べない。見えている解像度が同じときだけ、回転の違いとして出す。
    if any(difference.field == "resolution" for difference in differences):
        return [difference for difference in differences if difference.field != "rotation"]
    return differences


def find_concat_differences(media_infos: list[MediaInfo]) -> list[ConcatDifference]:
    """1 本目を基準に、どのファイルのどの項目が違うかを返す。are_concat_streams_compatible と同じ基準。"""
    if len(media_infos) < 2:
        return []
    expected = dict(_compare_fields(media_infos[0]))
    return [
        difference
        for index, media in enumerate(media_infos[1:], start=1)
        for difference in _differences_of(index, media, expected)
    ]


def find_removable_to_copy(media_infos: list[MediaInfo]) -> list[int]:
    """1 本だけ外せばコピーで結合できるファイルの index を返す。すでにコピーで結合できるなら空。"""
    # 外したあとに 2 本以上残らないと結合にならないので、3 本以上のときだけ考える。
    if are_concat_streams_compatible(media_infos) or len(media_infos) < 3:
        return []
    return [
        index
        for index in range(len(media_infos))
        if are_concat_streams_compatible(media_infos[:index] + media_infos[index + 1 :])
    ]


def build_concat_reencode_target(media_infos: list[MediaInfo]) -> ConcatTarget:
    """再エンコードで結合したときに書き出される値。

    解像度と fps は 1 本目に合わせる。build_concat_reencode_command が入力ごとに fps・scale・pad で
    そろえるので、2 本目以降は縦横比を保ったまま縮め、余りは黒い帯で埋める（引き伸ばさない）。
    """
    first = MediaFingerprint.from_media_info(media_infos[0])
    return ConcatTarget(
        video_codec=None if first.video is None else REENCODE_VIDEO_CODEC,
        resolution=None if first.video is None else _display_resolution(media_infos[0].video),
        fps=None if first.video is None else _fps(first.video),
        audio_codec=None if first.audio is None else REENCODE_AUDIO_CODEC,
    )


def format_video_desc(media: MediaInfo) -> str:
    if media.video is None:
        return "なし"
    rotation = f"（回転 {media.video.rotation} 度）" if media.video.rotation else ""
    return f"{media.video.codec_name}, {_display_resolution(media.video)}{rotation}, {media.video.fps}"


def format_audio_desc(media: MediaInfo) -> str:
    if media.audio is None:
        return "なし"
    return media.audio.codec_name or "不明"


def format_compatibility_entry(index: int, media: MediaInfo) -> str:
    return (
        f"- 入力{index}: "
        f"container={media.format_name}, "
        f"video={format_video_desc(media)}, "
        f"audio={format_audio_desc(media)}"
    )


def format_compatibility_verdict(compatible: bool) -> str:
    if compatible:
        return "- 判定: 互換あり。copy 結合を試行します。"
    return "- 判定: 互換なし。再エンコード結合に切り替えます。"


def format_reencode_target_line(media_infos: list[MediaInfo]) -> list[str]:
    target = build_concat_reencode_target(media_infos)
    if target.resolution is None:
        return []
    return [f"- そろえる先: 1 本目の {target.resolution}・{target.fps} fps（縦横比を保ち、余りは黒い帯で埋めます）"]


def build_concat_compatibility_report(media_infos: list[MediaInfo]) -> str:
    entries = [format_compatibility_entry(i, m) for i, m in enumerate(media_infos, start=1)]
    compatible = are_concat_streams_compatible(media_infos)
    target = [] if compatible else format_reencode_target_line(media_infos)
    return "\n".join(["結合互換性チェック結果:"] + entries + [format_compatibility_verdict(compatible)] + target)
