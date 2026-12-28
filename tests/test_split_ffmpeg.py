"""実際の ffmpeg で分割を動かし、本数と各ファイルの長さを確かめる（issue #48）。

Why not コマンドの組み立てのテストだけにする: どこで切れるかはキーフレームの入り方と segment の判定で決まり、
引数の並びが正しく見えても、区切りを 1 つ飛ばすことがある。
"""

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from tests.form_test_support import make_ui
from usecases.split_flow import SplitForm, run_split_iteration

HAS_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None
# CI ではこの値を立て、ffmpeg の入れ忘れを黙ったスキップにしない（tests/test_concat_reencode_ffmpeg.py と同じ）。
REQUIRE_FFMPEG = os.environ.get("VIDEO_CLI_REQUIRE_FFMPEG") == "1"


def make_clip(path: Path, *, video_seconds: float, audio_seconds: float | None = None, rate: str = "30") -> str:
    command = ["ffmpeg", "-y", "-v", "error", "-f", "lavfi"]
    command += ["-i", f"testsrc=duration={video_seconds}:size=160x120:rate={rate}"]
    if audio_seconds is not None:
        command += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={audio_seconds}", "-c:a", "aac"]
    command += ["-c:v", "libx264", "-preset", "ultrafast", str(path)]
    subprocess.run(command, check=True)
    return str(path)


def video_seconds(path: Path) -> float:
    command = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration"]
    result = subprocess.run([*command, "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True)
    return float(result.stdout)


@unittest.skipUnless(HAS_FFMPEG or REQUIRE_FFMPEG, "ffmpeg と ffprobe が無い環境では動かさない")
class TestSplitWithFfmpeg(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)
        self.output_dir = self.root / "out"
        self.output_dir.mkdir()

    def split(self, source: str, mode: str, value: str, name: str = "part.mp4") -> list[Path]:
        # UI だけを差し替え、「実行する」を選ぶ。ffmpeg も ffprobe も本物を使う。
        ui = make_ui([source, value, str(self.output_dir / name)])
        ui.ask_menu.side_effect = [mode, "execute"]
        result = run_split_iteration(SplitForm(), ui)
        self.assertEqual(result.kind, "done", result)
        return sorted(self.output_dir.iterdir())

    def assert_lengths(self, files: list[Path], expected: list[float]):
        self.assertEqual([f.name for f in files], [f"part_{n:03d}.mp4" for n in range(1, len(expected) + 1)])
        for file, seconds in zip(files, expected, strict=True):
            self.assertAlmostEqual(video_seconds(file), seconds, delta=0.05, msg=file.name)

    def test_割り切れる長さで分けると同じ長さのファイルになる(self):
        source = make_clip(self.root / "in.mp4", video_seconds=20, audio_seconds=20)
        self.assert_lengths(self.split(source, "length", "5"), [5, 5, 5, 5])

    def test_余りが出る長さで分けると最後の1本が短くなる(self):
        source = make_clip(self.root / "in.mp4", video_seconds=20, audio_seconds=20)
        self.assert_lengths(self.split(source, "length", "6"), [6, 6, 6, 2])

    def test_本数で分けて端数が出てもその本数の等しい長さになる(self):
        source = make_clip(self.root / "in.mp4", video_seconds=20, audio_seconds=20)
        self.assert_lengths(self.split(source, "count", "3"), [20 / 3] * 3)

    def test_fpsが整数でない動画も指定した長さで分かれる(self):
        source = make_clip(self.root / "in.mp4", video_seconds=20, audio_seconds=20, rate="30000/1001")
        self.assert_lengths(self.split(source, "length", "6"), [6, 6, 6, 2])

    def test_音声が少しだけ長い動画でも余分なファイルができない(self):
        source = make_clip(self.root / "in.mp4", video_seconds=12, audio_seconds=12.3)
        self.assert_lengths(self.split(source, "length", "6"), [6, 6])

    def test_音声のほうがずっと長い動画は映像の長さで分かれる(self):
        source = make_clip(self.root / "in.mp4", video_seconds=8, audio_seconds=20)
        self.assert_lengths(self.split(source, "count", "2"), [4, 4])

    def test_時刻が0から始まらないmkvも本数どおりの等しい長さになる(self):
        original = make_clip(self.root / "in.mp4", video_seconds=20, audio_seconds=20)
        source = str(self.root / "offset.mkv")
        shift = ["-c", "copy", "-output_ts_offset", "100", "-muxdelay", "0"]
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", original, *shift, source], check=True)
        self.assert_lengths(self.split(source, "count", "3"), [20 / 3] * 3)

    def test_名前にパーセントがあっても連番のファイルができる(self):
        source = make_clip(self.root / "50%.mp4", video_seconds=4)
        files = self.split(source, "count", "2", name="50%d.mp4")
        self.assertEqual([f.name for f in files], ["50%d_001.mp4", "50%d_002.mp4"])


if __name__ == "__main__":
    unittest.main()
