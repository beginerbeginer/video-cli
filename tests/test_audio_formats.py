import unittest

from domain.audio_formats import AUDIO_CODEC_BY_EXTENSION
from validation.file_validators import SUPPORTED_AUDIO_EXTENSIONS


class TestAudioFormats(unittest.TestCase):
    def test_入力チェックで通る拡張子とコーデックの対応表の拡張子が一致する(self):
        # 片方だけに形式を足すと、入力チェックは通るのにコマンドを作れない（またはその逆）になる
        self.assertEqual(SUPPORTED_AUDIO_EXTENSIONS, set(AUDIO_CODEC_BY_EXTENSION))

    def test_4つの形式それぞれに変換先のコーデックがある(self):
        self.assertEqual(
            AUDIO_CODEC_BY_EXTENSION,
            {".mp3": "libmp3lame", ".wav": "pcm_s16le", ".aac": "aac", ".m4a": "aac"},
        )


if __name__ == "__main__":
    unittest.main()
