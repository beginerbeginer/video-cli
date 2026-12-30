"""実際の ffmpeg で音声の追加を動かし、音の大きさ・残る音・長さを確かめる（issue #49）。

Why not コマンドの組み立てのテストだけにする: 音量が半分になる・BGM が途中で止まるといった不具合は、
amix の既定の動きで起こり、引数の並びを見ても気付けない。
"""

import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from tests.form_test_support import make_ui
from usecases.audio_mix_flow import AudioMixForm, run_audio_mix_iteration

HAS_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None
# CI ではこの値を立て、ffmpeg の入れ忘れを黙ったスキップにしない（tests/test_concat_reencode_ffmpeg.py と同じ）。
REQUIRE_FFMPEG = os.environ.get("VIDEO_CLI_REQUIRE_FFMPEG") == "1"

ORIGINAL_HZ = 440
ADDED_HZ = 3000
# 無い音は、帯域フィルターの漏れだけになるので、鳴っている音（-20 dB くらい）よりずっと小さい。
SILENCE_DB = -50.0


def ffmpeg(*arguments: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-v", "error", *arguments], check=True)


def make_video(
    path: Path, *, seconds: float, audio_seconds: float | None = None, codec: tuple[str, ...] = (), channels: int = 1
) -> str:
    arguments = ["-f", "lavfi", "-i", f"testsrc=duration={seconds}:size=160x120:rate=30"]
    if audio_seconds is not None:
        arguments += [
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency={ORIGINAL_HZ}:duration={audio_seconds}",
            "-ac",
            str(channels),
        ]
    ffmpeg(*arguments, *(codec or ("-c:v", "libx264", "-preset", "ultrafast")), str(path))
    return str(path)


def make_audio(path: Path, *, seconds: float) -> str:
    ffmpeg("-f", "lavfi", "-i", f"sine=frequency={ADDED_HZ}:duration={seconds}", str(path))
    return str(path)


def probe(path: Path | str, entries: str, *options: str) -> str:
    command = ["ffprobe", "-v", "error", *options, "-show_entries", entries, "-of", "csv=p=0", str(path)]
    return subprocess.run(command, capture_output=True, text=True, check=True).stdout.strip()


def volume_of(path: Path | str, hz: int, start: float, seconds: float = 1.0) -> float:
    """start 秒からの 1 秒に、hz の音がどれだけの大きさで入っているか（平均、dB）。"""
    # 1 回の bandpass では隣の音が漏れるので、重ねて絞る。
    band = ",".join([f"bandpass=f={hz}:width_type=h:w=100"] * 3)
    command = ["ffmpeg", "-hide_banner", "-ss", str(start), "-t", str(seconds), "-i", str(path)]
    result = subprocess.run(
        [*command, "-map", "0:a:0", "-af", f"{band},volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(re.search(r"mean_volume: (-?[\d.]+) dB", result.stderr).group(1))


def video_hash(path: Path | str) -> str:
    # 圧縮されたままのデータを比べる。再エンコードすると、見た目が同じでも値が変わる。
    command = ["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0", "-c", "copy", "-bsf:v", "h264_mp4toannexb"]
    return subprocess.run([*command, "-f", "md5", "-"], capture_output=True, text=True, check=True).stdout


@unittest.skipUnless(HAS_FFMPEG or REQUIRE_FFMPEG, "ffmpeg と ffprobe が無い環境では動かさない")
class TestAudioMixWithFfmpeg(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)

    def run_flow(self, video: str, audio: str, *, mode: str = "mix", volumes=("1.0", "1.0"), name="out.mp4") -> Path:
        # UI だけを差し替え、「実行する」を選ぶ。ffmpeg も ffprobe も本物を使う。
        output = self.root / name
        ui = make_ui([video, audio, *volumes, str(output)])
        ui.ask_menu.side_effect = [mode, "execute"]
        result = run_audio_mix_iteration(AudioMixForm(), ui)
        self.assertEqual(result.kind, "done", result)
        return output

    def assert_seconds(self, path: Path, expected: float):
        self.assertAlmostEqual(float(probe(path, "format=duration")), expected, delta=0.1)
        # 音声が途中で終わっていないことも確かめる。
        self.assertGreater(last_audio_time(path), expected - 0.1)

    def assert_heard(self, path: Path, hz: int, start: float):
        self.assertGreater(volume_of(path, hz, start), SILENCE_DB + 15)

    def assert_not_heard(self, path: Path, hz: int, start: float):
        self.assertLess(volume_of(path, hz, start), SILENCE_DB)

    def test_音量が両方1倍のとき元の音声の大きさが変わらず映像もコピーされる(self):
        audio = make_audio(self.root / "bgm.wav", seconds=6)
        # モノラルをステレオにすると、ffmpeg は音を小さくする。どちらでも変わらないことを確かめる。
        for channels in (1, 2):
            with self.subTest(channels=channels):
                video = make_video(self.root / f"in{channels}.mp4", seconds=6, audio_seconds=6, channels=channels)
                output = self.run_flow(video, audio, name=f"out{channels}.mp4")
                for start in (0.5, 4.0):
                    original = volume_of(video, ORIGINAL_HZ, start)
                    self.assertAlmostEqual(volume_of(output, ORIGINAL_HZ, start), original, delta=0.5)
                self.assertAlmostEqual(volume_of(output, ADDED_HZ, 4), volume_of(audio, ADDED_HZ, 4), delta=0.5)
                self.assertEqual(video_hash(output), video_hash(video))

    def test_足す音声の音量を下げると足した音だけが小さくなる(self):
        video = make_video(self.root / "in.mp4", seconds=4, audio_seconds=4)
        audio = make_audio(self.root / "bgm.wav", seconds=4)
        output = self.run_flow(video, audio, volumes=("1.0", "0.5"))
        self.assertAlmostEqual(volume_of(output, ADDED_HZ, 1), volume_of(audio, ADDED_HZ, 1) - 6, delta=0.7)
        self.assertAlmostEqual(volume_of(output, ORIGINAL_HZ, 1), volume_of(video, ORIGINAL_HZ, 1), delta=0.5)

    def test_足す音声のほうが長いと動画の終わりで切る(self):
        video = make_video(self.root / "in.mp4", seconds=4, audio_seconds=4)
        self.assert_seconds(self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=9)), 4)

    def test_足す音声のほうが短いと終わったあとは元の音声だけになる(self):
        video = make_video(self.root / "in.mp4", seconds=6, audio_seconds=6)
        output = self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=2))
        self.assert_seconds(output, 6)
        self.assert_heard(output, ORIGINAL_HZ, 4)
        self.assert_not_heard(output, ADDED_HZ, 4)

    def test_元の音声が動画より短くても足す音声は続く(self):
        video = make_video(self.root / "in.mp4", seconds=6, audio_seconds=2)
        output = self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=9))
        self.assert_seconds(output, 6)
        self.assert_heard(output, ADDED_HZ, 4)

    def test_途中から音声が始まる動画でも元の音声がずれない(self):
        silent = make_video(self.root / "silent.mp4", seconds=6)
        voice = str(self.root / "voice.m4a")
        ffmpeg("-f", "lavfi", "-i", f"sine=frequency={ORIGINAL_HZ}:duration=2", voice)
        video = str(self.root / "in.mp4")
        ffmpeg("-i", silent, "-itsoffset", "3", "-i", voice, "-map", "0:v", "-map", "1:a", "-c", "copy", video)
        output = self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=6))
        self.assert_not_heard(output, ORIGINAL_HZ, 1)
        self.assert_heard(output, ORIGINAL_HZ, 3.5)

    def test_置き換えると元の音声が残らず足す音声が終わったあとは無音になる(self):
        video = make_video(self.root / "in.mp4", seconds=6, audio_seconds=6)
        audio = make_audio(self.root / "bgm.mp3", seconds=2)
        output = self.run_flow(video, audio, mode="replace", volumes=("1.0",))
        self.assert_seconds(output, 6)
        self.assert_heard(output, ADDED_HZ, 0.5)
        for start in (0.5, 4):
            self.assert_not_heard(output, ORIGINAL_HZ, start)
        self.assert_not_heard(output, ADDED_HZ, 4)

    def test_音声の無い動画でも重ねるを選んで足す音声だけを付けられる(self):
        video = make_video(self.root / "in.mp4", seconds=4)
        output = self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=2), volumes=("1.0",))
        self.assert_seconds(output, 4)
        self.assert_heard(output, ADDED_HZ, 0.5)

    def test_使える音声の形式をどれも足せる(self):
        video = make_video(self.root / "in.mp4", seconds=2)
        for extension in ("mp3", "wav", "m4a", "aac", "flac", "ogg", "opus"):
            with self.subTest(extension=extension):
                audio = make_audio(self.root / f"bgm.{extension}", seconds=2)
                output = self.run_flow(video, audio, volumes=("1.0",), name=f"{extension}.mp4")
                self.assert_heard(output, ADDED_HZ, 0.5)

    def test_カバー画像の入ったmp3でも画像が混ざらない(self):
        video = make_video(self.root / "in.mp4", seconds=2, audio_seconds=2)
        plain = make_audio(self.root / "plain.mp3", seconds=2)
        cover = self.root / "cover.png"
        ffmpeg("-f", "lavfi", "-i", "color=red:s=64x64", "-frames:v", "1", str(cover))
        audio = str(self.root / "bgm.mp3")
        ffmpeg("-i", plain, "-i", str(cover), "-map", "0", "-map", "1", "-c", "copy", audio)
        output = self.run_flow(video, audio)
        self.assertEqual(probe(output, "stream=codec_name").split(), ["h264", "aac"])

    def test_VP8のwebmはwebmのまま足せる(self):
        codec = ("-c:v", "libvpx", "-deadline", "realtime", "-c:a", "libopus")
        video = make_video(self.root / "in.webm", seconds=2, audio_seconds=2, codec=codec)
        output = self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=1), name="out.webm")
        self.assertEqual(probe(output, "stream=codec_name").split(), ["vp8", "opus"])

    def test_Bフレームのあるaviからmkvに書き出せる(self):
        codec = ("-c:v", "mpeg4", "-bf", "2", "-c:a", "libmp3lame")
        video = make_video(self.root / "in.avi", seconds=2, audio_seconds=2, codec=codec)
        output = self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=1), name="out.mkv")
        self.assert_seconds(output, 2)

    def test_時刻が0から始まらないmkvでも動画と同じ長さになる(self):
        original = make_video(self.root / "in.mp4", seconds=3, audio_seconds=3)
        video = str(self.root / "offset.mkv")
        ffmpeg("-i", original, "-c", "copy", "-output_ts_offset", "100", "-muxdelay", "0", video)
        self.assert_seconds(self.run_flow(video, make_audio(self.root / "bgm.mp3", seconds=1)), 3)


def last_audio_time(path: Path) -> float:
    """最後の音声のパケットの時刻（秒）。mkv と webm はストリームの長さを持たないので、これで確かめる。"""
    times = probe(path, "packet=pts_time", "-select_streams", "a:0").split()
    return float(times[-1].rstrip(","))


if __name__ == "__main__":
    unittest.main()
