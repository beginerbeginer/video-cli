"""実際の ffmpeg で再エンコードの結合を動かし、出力の長さ・fps・解像度を確かめる（issue #163）。

Why not コマンドの組み立てのテストだけにする: 崩れるのは ffmpeg が書き出すタイムスタンプで、
引数の並びが正しく見えても、出力の長さは実際に動かさないと分からない。
"""

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from ffmpeg.probe_parser import extract_rotation
from tests.form_test_support import make_ui
from usecases.concat_flow import ConcatForm, run_concat_iteration

HAS_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None
# CI では ffmpeg を入れてこの値を立てる。Why not いつもスキップに任せる: 入れ忘れたときに
# 黙ってスキップされ、確かめたつもりになる。立っていれば、ffmpeg が無いとテストが失敗する。
REQUIRE_FFMPEG = os.environ.get("VIDEO_CLI_REQUIRE_FFMPEG") == "1"


def make_clip(path: Path, *, seconds: float, size: str, rate: int, audio: bool = True) -> str:
    command = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        f"testsrc=duration={seconds}:size={size}:rate={rate}",
    ]
    if audio:
        command += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}", "-c:a", "aac", "-shortest"]
    command += ["-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)]
    subprocess.run(command, check=True)
    return str(path)


def with_display_rotation(source: str, path: Path, degrees: int) -> str:
    """中身は変えずに回転の情報だけを付ける。スマホで縦に撮った動画と同じ形になる。"""
    command = ["ffmpeg", "-y", "-v", "error", "-display_rotation", str(degrees), "-i", source, "-c", "copy", str(path)]
    subprocess.run(command, check=True)
    return str(path)


def probe_streams(path: str) -> dict[str, dict]:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-of", "json", path],
        capture_output=True,
        text=True,
        check=True,
    )
    return {stream["codec_type"]: stream for stream in json.loads(result.stdout)["streams"]}


def left_edge_brightness(path: str, at_seconds: float) -> int:
    """指定の時刻のフレームの左端（幅 40 px）の、いちばん明るい画素の値（0〜255）を返す。"""
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(at_seconds), "-i", path, "-frames:v", "1"]
        + ["-vf", "crop=40:ih:0:0,format=gray", "-f", "rawvideo", "-"],
        capture_output=True,
        check=True,
    )
    return max(result.stdout)


def gray_frame(path: str, at_seconds: float, size: tuple[int, int]) -> bytes:
    """指定の時刻のフレームを、利用者が見る向き（回転の情報どおり）で size に収めた白黒の画素にする。"""
    width, height = size
    # Why not format=gray を最後だけに書く: 帯の黒まで白黒の値域で塗られ、同じ黒が 0 と 16 にずれる。
    scale = f"scale={width}:{height}:force_original_aspect_ratio=decrease"
    pad = f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2"
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(at_seconds), "-i", path, "-frames:v", "1"]
        + ["-vf", f"{scale},format=yuv420p,{pad},format=gray", "-f", "rawvideo", "-"],
        capture_output=True,
        check=True,
    )
    return result.stdout


def frame_difference(a: bytes, b: bytes) -> float:
    """画素の差の平均（0〜255）。同じ絵なら圧縮の誤差だけなので小さく、向きが違えば大きい。"""
    assert len(a) == len(b) > 0
    return sum(abs(x - y) for x, y in zip(a, b, strict=True)) / len(a)


def concat_with_cli_flow(input_files: list[str], output_file: str) -> None:
    # UI だけを差し替え、本数・入力・出力を答えて「実行する」を選ぶ。ffmpeg も ffprobe も本物を使う。
    ui = make_ui([str(len(input_files)), *input_files, output_file])
    ui.ask_menu.return_value = "execute"
    result = run_concat_iteration(ConcatForm(), ui)
    assert result.kind == "done", result


@unittest.skipUnless(HAS_FFMPEG or REQUIRE_FFMPEG, "ffmpeg と ffprobe が無い環境では動かさない")
class TestConcatReencodeWithFfmpeg(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.output = str(self.root / "out.mp4")

    def tearDown(self):
        self._tmp.cleanup()

    def assert_seconds(self, stream: dict, expected: float):
        self.assertAlmostEqual(float(stream["duration"]), expected, delta=0.1)

    def test_fpsの違う2本をつなぐと映像も音声も合計の9秒で1本目の30fpsになる(self):
        first = make_clip(self.root / "a30.mp4", seconds=5, size="640x360", rate=30)
        second = make_clip(self.root / "b24.mp4", seconds=4, size="640x360", rate=24)

        concat_with_cli_flow([first, second], self.output)

        streams = probe_streams(self.output)
        self.assert_seconds(streams["video"], 9.0)
        self.assert_seconds(streams["audio"], 9.0)
        self.assertEqual(streams["video"]["r_frame_rate"], "30/1")
        self.assertEqual((streams["video"]["width"], streams["video"]["height"]), (640, 360))

    def test_解像度の違う動画は1本目の解像度に縦横比を保って収まる(self):
        first = make_clip(self.root / "wide.mp4", seconds=2, size="640x360", rate=30)
        large = make_clip(self.root / "large.mp4", seconds=2, size="1280x720", rate=30)
        portrait = make_clip(self.root / "portrait.mp4", seconds=2, size="360x640", rate=30)

        concat_with_cli_flow([first, large, portrait], self.output)

        streams = probe_streams(self.output)
        self.assertEqual((streams["video"]["width"], streams["video"]["height"]), (640, 360))
        self.assertEqual(streams["video"].get("sample_aspect_ratio", "1:1"), "1:1")
        self.assert_seconds(streams["video"], 6.0)
        self.assert_seconds(streams["audio"], 6.0)
        # 縦長の 3 本目は引き伸ばさずに収めるので、左右は黒い帯になる。
        self.assertLess(left_edge_brightness(self.output, at_seconds=5.0), 32)

    def test_音声の無い動画が混ざっても失敗せず無音でつながる(self):
        first = make_clip(self.root / "with_audio.mp4", seconds=2, size="640x360", rate=30)
        silent = make_clip(self.root / "no_audio.mp4", seconds=3, size="640x360", rate=30, audio=False)

        concat_with_cli_flow([first, silent], self.output)

        streams = probe_streams(self.output)
        self.assert_seconds(streams["video"], 5.0)
        self.assert_seconds(streams["audio"], 5.0)


@unittest.skipUnless(HAS_FFMPEG or REQUIRE_FFMPEG, "ffmpeg と ffprobe が無い環境では動かさない")
class TestConcatReencodeRotatedWithFfmpeg(unittest.TestCase):
    """回転の情報を持つ動画（縦に撮ったスマホの動画）は、表示の向きの幅・高さにそろえる。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.output = str(self.root / "out.mp4")
        self.wide30 = make_clip(self.root / "a30.mp4", seconds=5, size="640x360", rate=30)
        self.wide24 = make_clip(self.root / "b24.mp4", seconds=4, size="640x360", rate=24)

    def tearDown(self):
        self._tmp.cleanup()

    def assert_output(self, size: tuple[int, int], seconds: float):
        streams = probe_streams(self.output)
        self.assertEqual((streams["video"]["width"], streams["video"]["height"]), size)
        self.assertAlmostEqual(float(streams["video"]["duration"]), seconds, delta=0.1)
        self.assertAlmostEqual(float(streams["audio"]["duration"]), seconds, delta=0.1)

    def test_1本目が縦の動画なら縦のまま結合する(self):
        phone = with_display_rotation(self.wide30, self.root / "phone.mp4", 90)

        concat_with_cli_flow([phone, self.wide24], self.output)

        self.assert_output((360, 640), 9.0)

    def test_2本目が縦の動画なら1本目の横に縦横比を保って収める(self):
        phone = with_display_rotation(self.wide24, self.root / "phone.mp4", -90)

        concat_with_cli_flow([self.wide30, phone], self.output)

        self.assert_output((640, 360), 9.0)
        self.assertLess(left_edge_brightness(self.output, at_seconds=7.0), 32)

    def test_縦の動画どうしはfpsが違っても縦のまま結合する(self):
        first = with_display_rotation(self.wide30, self.root / "phone30.mp4", 90)
        second = with_display_rotation(self.wide24, self.root / "phone24.mp4", 270)

        concat_with_cli_flow([first, second], self.output)

        self.assert_output((360, 640), 9.0)


@unittest.skipUnless(HAS_FFMPEG or REQUIRE_FFMPEG, "ffmpeg と ffprobe が無い環境では動かさない")
class TestConcatRotationOnlyDifferenceWithFfmpeg(unittest.TestCase):
    """回転の情報だけが違う動画を結合しても、どの動画も正しい向きで表示される（issue #170）。

    Why not 幅と高さだけを確かめる: 横倒しでも幅と高さは合うことがある。フレームの絵を入力と比べる。
    """

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.output = str(self.root / "out.mp4")
        self.wide = make_clip(self.root / "a30.mp4", seconds=2, size="640x360", rate=30)

    def tearDown(self):
        self._tmp.cleanup()

    def rotated(self, degrees: int) -> str:
        return with_display_rotation(self.wide, self.root / f"rotated{degrees}.mp4", degrees)

    def assert_each_shown_upright(self, inputs: list[str], size: tuple[int, int]):
        for index, path in enumerate(inputs):
            with self.subTest(入力=index + 1):
                shown = gray_frame(self.output, index * 2 + 1.0, size)
                self.assertLess(frame_difference(shown, gray_frame(path, 1.0, size)), 10)

    def assert_reencoded(self, size: tuple[int, int]):
        # 再エンコードした出力は、中身がもう正しい向きなので、回転の情報を持たない。
        video = probe_streams(self.output)["video"]
        self.assertEqual((video["width"], video["height"]), size)
        self.assertEqual(extract_rotation(video), 0)

    def test_回転だけが違えば再エンコードしてどれも正しい向きになる(self):
        phone, reverse_phone, upside_down = self.rotated(90), self.rotated(270), self.rotated(180)
        cases = {
            "縦と横": ([phone, self.wide], (360, 640)),
            "横と縦": ([self.wide, phone], (640, 360)),
            "90度と270度": ([phone, reverse_phone], (360, 640)),
            "0度と180度": ([self.wide, upside_down], (640, 360)),
        }
        for name, (inputs, size) in cases.items():
            with self.subTest(name):
                concat_with_cli_flow(inputs, self.output)

                self.assert_reencoded(size)
                self.assert_each_shown_upright(inputs, size)

    def test_回転が同じ縦の動画どうしはコピーのまま正しい向きになる(self):
        phone = self.rotated(90)

        concat_with_cli_flow([phone, phone], self.output)

        video = probe_streams(self.output)["video"]
        # コピーなので、中身は横のままで、回転の情報も残る。
        self.assertEqual((video["width"], video["height"]), (640, 360))
        self.assertEqual(extract_rotation(video), 90)
        self.assert_each_shown_upright([phone, phone], (360, 640))


if __name__ == "__main__":
    unittest.main()
