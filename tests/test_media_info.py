import unittest

from domain.media_info import VideoStreamInfo


def _video(rotation: int) -> VideoStreamInfo:
    return VideoStreamInfo(codec_name="h264", width=640, height=360, fps=30.0, rotation=rotation)


class TestDisplaySize(unittest.TestCase):
    def test_回転が無ければ幅と高さのまま(self):
        self.assertEqual(_video(0).display_size, (640, 360))

    def test_90度と270度なら幅と高さを入れ替える(self):
        for rotation in (90, 270):
            with self.subTest(rotation=rotation):
                self.assertEqual(_video(rotation).display_size, (360, 640))

    def test_180度なら向きは変わらない(self):
        self.assertEqual(_video(180).display_size, (640, 360))


if __name__ == "__main__":
    unittest.main()
