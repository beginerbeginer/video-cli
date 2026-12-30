from dataclasses import dataclass


@dataclass(frozen=True)
class VideoStreamInfo:
    codec_name: str | None
    width: int | None
    height: int | None
    fps: float | None
    # 回転の情報（0〜359 度）。縦に撮ったスマホの動画は、中身を横のまま持ち、これで縦に見せることが多い。
    # Why not width・height を回したあとの値にする: crop・resize・情報の表示などは中身の大きさで動いている。
    # 向きを変える影響が大きいので、表示の向きが要る所だけ display_size を使う。
    rotation: int = 0

    @property
    def display_size(self) -> tuple[int | None, int | None]:
        """回転の情報どおりに回したあとの（幅, 高さ）。ffmpeg がフィルターに渡す大きさと同じ。"""
        if self.rotation in (90, 270):
            return self.height, self.width
        return self.width, self.height


@dataclass(frozen=True)
class AudioStreamInfo:
    codec_name: str | None
    channels: int | None = None


@dataclass(frozen=True)
class MediaInfo:
    path: str
    duration_seconds: float | None
    format_name: str | None
    video: VideoStreamInfo | None
    audio: AudioStreamInfo | None
    # 映像が終わる時刻（動画の先頭からの秒）。音声のほうが長い動画では duration_seconds より短い。
    # Why not duration_seconds をこの値にする: 画面と CLI は、音声も含めたファイル全体の長さを出している。
    video_end_seconds: float | None = None
    # duration_seconds に入っている、始まりの時刻のずれ（秒）。mkv と webm は長さを「終わりの時刻」で書くため、
    # 時刻が 0 から始まらないと、実際に再生される長さより大きくなる。ほかの形式では 0。
    start_offset_seconds: float = 0.0
