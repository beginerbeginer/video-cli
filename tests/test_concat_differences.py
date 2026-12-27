import unittest
from dataclasses import replace

from domain.media_info import AudioStreamInfo, MediaInfo, VideoStreamInfo
from ffmpeg.commands import build_concat_reencode_command
from validation.media_validators import (
    ConcatDifference,
    ConcatTarget,
    are_concat_streams_compatible,
    build_concat_reencode_target,
    find_concat_differences,
    find_removable_to_copy,
)


def _media(
    path: str = "a.mp4",
    format_name: str = "mov,mp4,m4a,3gp,3g2,mj2",
    width: int = 1920,
    height: int = 1080,
    fps: float = 30.0,
    v_codec: str = "h264",
    a_codec: str = "aac",
    rotation: int = 0,
) -> MediaInfo:
    return MediaInfo(
        path=path,
        duration_seconds=10.0,
        format_name=format_name,
        video=VideoStreamInfo(codec_name=v_codec, width=width, height=height, fps=fps, rotation=rotation),
        audio=AudioStreamInfo(codec_name=a_codec),
    )


class TestFindConcatDifferences(unittest.TestCase):
    def test_すべて互換があれば違いは空(self):
        # Arrange
        medias = [_media("a.mp4"), _media("b.mp4"), _media("c.mp4")]

        # Act
        differences = find_concat_differences(medias)

        # Assert
        self.assertEqual(differences, [])

    def test_1本だけ解像度とfpsが違うとその2件が1本目を基準に出る(self):
        # Arrange
        medias = [_media("a.mp4"), _media("b.mp4", width=1080, height=1920, fps=29.97), _media("c.mp4")]

        # Act
        differences = find_concat_differences(medias)

        # Assert
        self.assertEqual(
            differences,
            [
                ConcatDifference(index=1, path="b.mp4", field="resolution", value="1080x1920", expected="1920x1080"),
                ConcatDifference(index=1, path="b.mp4", field="fps", value="29.97", expected="30"),
            ],
        )

    def test_音声が無いファイルはhas_audioの違いだけが出る(self):
        # Arrange
        medias = [_media("a.mp4"), replace(_media("b.mp4"), audio=None)]

        # Act
        differences = find_concat_differences(medias)

        # Assert
        self.assertEqual(
            differences,
            [ConcatDifference(index=1, path="b.mp4", field="has_audio", value="なし", expected="あり")],
        )

    def test_映像が無いファイルはhas_videoの違いだけが出る(self):
        # Arrange
        medias = [_media("a.mp4"), replace(_media("b.mp4"), video=None)]

        # Act
        differences = find_concat_differences(medias)

        # Assert
        self.assertEqual(
            differences,
            [ConcatDifference(index=1, path="b.mp4", field="has_video", value="なし", expected="あり")],
        )

    def test_コンテナとコーデックの違いはその項目名で出る(self):
        # Arrange
        medias = [_media("a.mp4"), _media("b.mkv", format_name="matroska,webm", v_codec="hevc", a_codec="opus")]

        # Act
        fields = [(d.field, d.value, d.expected) for d in find_concat_differences(medias)]

        # Assert
        self.assertEqual(
            fields,
            [
                ("container", "matroska,webm", "mov,mp4,m4a,3gp,3g2,mj2"),
                ("video_codec", "hevc", "h264"),
                ("audio_codec", "opus", "aac"),
            ],
        )

    def test_fpsは互換の判定と同じく小数3桁で丸めて比べる(self):
        # Arrange
        medias = [_media("a.mp4", fps=29.97002997), _media("b.mp4", fps=29.97)]

        # Act / Assert
        self.assertTrue(are_concat_streams_compatible(medias))
        self.assertEqual(find_concat_differences(medias), [])

    def test_縦と横の違いは利用者が見ている向きの解像度で出る(self):
        # 帯の説明も画面は resolution の違いで出すので、回転の違いだけにせず解像度として出す。
        differences = find_concat_differences([_media("phone.mp4", rotation=90), _media("wide.mp4")])

        self.assertEqual(
            differences,
            [ConcatDifference(index=1, path="wide.mp4", field="resolution", value="1920x1080", expected="1080x1920")],
        )

    def test_見えている解像度が同じなら回転の違いとして出る(self):
        cases = {
            "90度と270度": (_media(rotation=90), _media(rotation=270), "270", "90"),
            "0度と180度": (_media(), _media(rotation=180), "180", "0"),
            "回転ありと中身が縦": (_media(rotation=90), _media(width=1080, height=1920), "0", "90"),
        }
        for name, (first, second, value, expected) in cases.items():
            with self.subTest(name):
                found = [(d.field, d.value, d.expected) for d in find_concat_differences([first, second])]
                self.assertEqual(found, [("rotation", value, expected)])

    def test_違いが無いことと互換があることは一致する(self):
        cases = {
            "同じ": [_media(), _media()],
            "解像度": [_media(), _media(width=1280)],
            "音声なし": [_media(), replace(_media(), audio=None)],
            "両方音声なし": [replace(_media(), audio=None), replace(_media(), audio=None)],
            "コーデック不明": [_media(), _media(a_codec=None)],
            "縦と横": [_media(rotation=90), _media()],
            "縦どうし": [_media(rotation=90), _media(rotation=90)],
            "90度と270度": [_media(rotation=90), _media(rotation=270)],
            "0度と180度": [_media(), _media(rotation=180)],
            "回転ありと中身が縦": [_media(rotation=90), _media(width=1080, height=1920)],
            "正方形": [_media(width=720, height=720), _media(width=720, height=720, rotation=90)],
        }
        for name, medias in cases.items():
            with self.subTest(name):
                self.assertEqual(find_concat_differences(medias) == [], are_concat_streams_compatible(medias))


class TestFindRemovableToCopy(unittest.TestCase):
    def test_すべて互換があれば空(self):
        self.assertEqual(find_removable_to_copy([_media(), _media(), _media()]), [])

    def test_1本だけ違えばそのindexが入る(self):
        medias = [_media(), _media(width=1280, height=720, fps=25.0), _media()]
        self.assertEqual(find_removable_to_copy(medias), [1])

    def test_1本目だけが違うときも1本目を外せばよいと分かる(self):
        medias = [_media(width=1280), _media(), _media()]
        self.assertEqual(find_removable_to_copy(medias), [0])

    def test_2本以上が違うと1本を外してもコピーにならないので空(self):
        medias = [_media(), _media(width=1280), _media(fps=25.0)]
        self.assertEqual(find_removable_to_copy(medias), [])

    def test_2本だけのときは外すと結合できなくなるので空(self):
        self.assertEqual(find_removable_to_copy([_media(), _media(width=1280)]), [])


class TestBuildConcatReencodeTarget(unittest.TestCase):
    def test_解像度とfpsは1本目にそろいコーデックは再エンコードのコマンドのものになる(self):
        # Arrange
        medias = [_media(width=1280, height=720, fps=25.0), _media()]

        # Act
        target = build_concat_reencode_target(medias)

        # Assert
        self.assertEqual(target, ConcatTarget(video_codec="h264", resolution="1280x720", fps="25", audio_codec="aac"))

    def test_コーデックは再エンコードのコマンドが指定するエンコーダーと対応する(self):
        # 画面に出す値と実際に書き出す値が食い違わないよう、コマンドの側と突き合わせる。
        medias = [_media(), _media()]
        command = build_concat_reencode_command(medias, "out.mp4")
        target = build_concat_reencode_target(medias)
        encoder_to_codec = {"libx264": "h264", "aac": "aac"}

        self.assertEqual(encoder_to_codec[command[command.index("-c:v") + 1]], target.video_codec)
        self.assertEqual(encoder_to_codec[command[command.index("-c:a") + 1]], target.audio_codec)

    def test_解像度とfpsは再エンコードのコマンドがそろえる先と一致する(self):
        # 「そろえる先」に出した値で、実際に scale・fps フィルターがそろえることを突き合わせる。
        medias = [_media(width=1280, height=720, fps=25.0), _media()]
        command = build_concat_reencode_command(medias, "out.mp4")
        target = build_concat_reencode_target(medias)
        graph = command[command.index("-filter_complex") + 1]

        self.assertIn(f"scale={target.resolution.replace('x', ':')}:", graph)
        self.assertIn(f"fps={target.fps},", graph)

    def test_1本目に回転の情報があれば解像度は表示の向きで出す(self):
        # 画面と CLI の「そろえる先」を、実際に書き出す幅と高さに合わせる。
        first = replace(_media(width=1920, height=1080), video=replace(_media().video, rotation=90))

        target = build_concat_reencode_target([first, _media()])

        self.assertEqual(target.resolution, "1080x1920")

    def test_1本目に映像や音声が無ければその項目はNoneになる(self):
        # Arrange
        medias = [replace(_media(), video=None, audio=None), _media()]

        # Act
        target = build_concat_reencode_target(medias)

        # Assert
        self.assertEqual(target, ConcatTarget(video_codec=None, resolution=None, fps=None, audio_codec=None))


if __name__ == "__main__":
    unittest.main()
