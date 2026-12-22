import unittest

from ffmpeg.commands import build_concat_copy_command, build_concat_reencode_command
from ffmpeg.concat_strategy import (
    CopyConcatStrategy,
    ReencodeConcatStrategy,
    choose_concat_strategy,
)
from tests.form_test_support import make_media_info

MEDIA_INFOS = [make_media_info("a.mp4"), make_media_info("b.mp4")]


class TestConcatStrategy(unittest.TestCase):
    def test_choose_copy_strategy_when_compatible(self):
        strategy = choose_concat_strategy(True)
        self.assertIsInstance(strategy, CopyConcatStrategy)

    def test_choose_reencode_strategy_when_incompatible(self):
        strategy = choose_concat_strategy(False)
        self.assertIsInstance(strategy, ReencodeConcatStrategy)

    def test_copy_strategy_builds_copy_command(self):
        command = CopyConcatStrategy().build(MEDIA_INFOS, "list.txt", "out.mp4")

        self.assertEqual(command, build_concat_copy_command("list.txt", "out.mp4"))

    def test_reencode_strategy_builds_reencode_command(self):
        # リストファイルは使わない。concat フィルターは入力を -i で 1 本ずつ受け取るため。
        command = ReencodeConcatStrategy().build(MEDIA_INFOS, "list.txt", "out.mp4")

        self.assertEqual(command, build_concat_reencode_command(MEDIA_INFOS, "out.mp4"))


if __name__ == "__main__":
    unittest.main()


class TestConcatStrategyName(unittest.TestCase):
    def test_互換があればcopyという名前になる(self):
        self.assertEqual(choose_concat_strategy(True).name, "copy")

    def test_互換が無ければreencodeという名前になる(self):
        self.assertEqual(choose_concat_strategy(False).name, "reencode")
