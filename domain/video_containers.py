"""映像を再エンコードせずにコピーするとき、出力の入れ物（拡張子）ごとに何を入れられるか。

どの組み合わせができるかは、ffmpeg 6.1 で 1 つずつコピーして確かめた。
入力チェック（validation）とコマンド作成（ffmpeg）の両方がこの表を読む。
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class VideoContainer:
    # 作り直す音声のコーデック。
    audio_codec: str
    # コピーできる映像のコーデック（ffprobe の codec_name）。None は「rejected のほかはすべて」。
    # Why not どちらか片方の書き方にそろえる: mp4・webm は受け付けるものが、mov は受け付けないものが少しだけで、
    # 逆を並べると、書き漏らしたコーデックの扱いを誤る。
    accepted: frozenset[str] | None = None
    rejected: frozenset[str] = frozenset()

    def can_copy(self, codec_name: str | None) -> bool:
        # 読めなかったコーデックは止めない。できる組み合わせまで断るより、ffmpeg に試させる。
        if codec_name is None:
            return True
        if self.accepted is not None:
            return codec_name in self.accepted
        return codec_name not in self.rejected


_MP4_VIDEO_CODECS = frozenset(
    {"h264", "hevc", "av1", "vp9", "mpeg4", "mpeg2video", "mpeg1video", "mjpeg", "png", "jpeg2000"}
)

VIDEO_COPY_CONTAINERS: dict[str, VideoContainer] = {
    ".mp4": VideoContainer(audio_codec="aac", accepted=_MP4_VIDEO_CODECS),
    ".mov": VideoContainer(audio_codec="aac", rejected=frozenset({"vp8", "vp9", "av1"})),
    ".mkv": VideoContainer(audio_codec="aac"),
    ".webm": VideoContainer(audio_codec="libopus", accepted=frozenset({"vp8", "vp9", "av1"})),
}
