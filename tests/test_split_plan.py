import unittest

from domain.split_plan import SplitPlan, numbered_output_files
from shared.errors import ValidationError


class TestSplitByLength(unittest.TestCase):
    def test_割り切れる長さなら余りの無い本数になる(self):
        plan = SplitPlan.by_length(total_seconds=20.0, segment_seconds=5)
        self.assertEqual(plan.boundaries, (5.0, 10.0, 15.0))
        self.assertEqual(plan.count, 4)

    def test_余りが出ると最後の1本が短くなる(self):
        plan = SplitPlan.by_length(total_seconds=20.0, segment_seconds=6)
        self.assertEqual(plan.boundaries, (6.0, 12.0, 18.0))
        self.assertEqual(plan.count, 4)

    def test_余りがごく短いと1本にせず直前の1本に含める(self):
        # 音声が映像より数十ミリ秒長い動画で、中身のほとんど無いファイルを作らないため。
        plan = SplitPlan.by_length(total_seconds=20.02, segment_seconds=10)
        self.assertEqual(plan.boundaries, (10.0,))

    def test_余りが1フレームに満たないと区切りにしない(self):
        # 2 fps の動画では、19.7 秒より後ろに始まるフレームが無く、19.7 秒で切ってもファイルができない。
        plan = SplitPlan.by_length(total_seconds=20.0 + 0.3, segment_seconds=10, fps=2.0)
        self.assertEqual(plan.boundaries, (10.0,))

    def test_余りが短くても基準以上なら最後の1本にする(self):
        plan = SplitPlan.by_length(total_seconds=20.5, segment_seconds=10, fps=30.0)
        self.assertEqual(plan.count, 3)

    def test_1本の長さが動画の長さ以上だと分けられないのでエラーになる(self):
        for segment_seconds in (20, 21):
            with self.subTest(segment_seconds=segment_seconds):
                with self.assertRaises(ValidationError):
                    SplitPlan.by_length(total_seconds=20.02, segment_seconds=segment_seconds)

    def test_1本の長さが0だとエラーになる(self):
        with self.assertRaises(ValidationError):
            SplitPlan.by_length(total_seconds=20.0, segment_seconds=0)

    def test_ちょうど999本までは分けられる(self):
        self.assertEqual(SplitPlan.by_length(total_seconds=999.0, segment_seconds=1).count, 999)

    def test_999本を超えると何本になるかと直し方を添えたエラーになる(self):
        with self.assertRaises(ValidationError) as ctx:
            SplitPlan.by_length(total_seconds=2000.0, segment_seconds=1)
        self.assertIn("2000 本", str(ctx.exception))
        self.assertIn("3 秒以上", str(ctx.exception))


class TestSplitByCount(unittest.TestCase):
    def test_等分した時刻が区切りになる(self):
        self.assertEqual(SplitPlan.by_count(total_seconds=20.0, count=4).boundaries, (5.0, 10.0, 15.0))

    def test_割り切れない時刻はマイクロ秒で切り捨てる(self):
        # 切り上げると、ちょうどその時刻のフレームを通り過ぎて 1 フレーム後ろで切れるため。
        plan = SplitPlan.by_count(total_seconds=20.0, count=3)
        self.assertEqual(plan.boundaries, (6.666666, 13.333333))
        self.assertEqual(plan.count, 3)

    def test_2本から999本までのほかはエラーになる(self):
        for count in (0, 1, 1000):
            with self.subTest(count=count):
                with self.assertRaises(ValidationError):
                    SplitPlan.by_count(total_seconds=5000.0, count=count)

    def test_1本が短くなりすぎる本数はエラーになる(self):
        with self.assertRaises(ValidationError):
            SplitPlan.by_count(total_seconds=5.0, count=999)

    def test_1本が1フレームに満たない本数はエラーになる(self):
        with self.assertRaises(ValidationError):
            SplitPlan.by_count(total_seconds=2.0, count=5, fps=2.0)


class TestNumberedOutputFiles(unittest.TestCase):
    def test_拡張子の前に3桁の連番を1から付ける(self):
        self.assertEqual(
            numbered_output_files("/videos/旅行-split.mp4", 2),
            ["/videos/旅行-split_001.mp4", "/videos/旅行-split_002.mp4"],
        )

    def test_名前に点やパーセントがあってもそのまま残る(self):
        self.assertEqual(numbered_output_files("./a.b 50%.mp4", 1), ["./a.b 50%_001.mp4"])


if __name__ == "__main__":
    unittest.main()
