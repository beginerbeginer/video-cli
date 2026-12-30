import unittest

from ffmpeg.probe_parser import (
    build_media_info,
    extract_audio_info,
    extract_duration,
    extract_video_end,
    extract_video_info,
    find_stream,
    parse_fps,
    split_ffprobe_output,
)


class TestParseFps(unittest.TestCase):
    def test_fraction(self):
        self.assertAlmostEqual(parse_fps("30000/1001"), 29.97, places=1)

    def test_integer_fraction(self):
        self.assertAlmostEqual(parse_fps("30/1"), 30.0)

    def test_zero_over_zero(self):
        self.assertIsNone(parse_fps("0/0"))

    def test_none(self):
        self.assertIsNone(parse_fps(None))

    def test_invalid(self):
        self.assertIsNone(parse_fps("not_a_number"))

    def test_zero_denominator(self):
        self.assertIsNone(parse_fps("1/0"))


class TestFindStream(unittest.TestCase):
    def test_find_video(self):
        streams = [
            {"codec_type": "audio", "codec_name": "aac"},
            {"codec_type": "video", "codec_name": "h264"},
        ]
        result = find_stream(streams, "video")
        self.assertEqual(result["codec_name"], "h264")

    def test_not_found(self):
        streams = [{"codec_type": "audio", "codec_name": "aac"}]
        self.assertIsNone(find_stream(streams, "video"))


class TestExtractVideoInfo(unittest.TestCase):
    def test_valid_stream(self):
        stream = {
            "codec_type": "video",
            "codec_name": "h264",
            "width": 1920,
            "height": 1080,
            "avg_frame_rate": "30/1",
        }
        result = extract_video_info(stream)
        self.assertIsNotNone(result)
        self.assertEqual(result.codec_name, "h264")
        self.assertEqual(result.width, 1920)
        self.assertEqual(result.height, 1080)
        self.assertAlmostEqual(result.fps, 30.0)

    def test_none_input(self):
        self.assertIsNone(extract_video_info(None))


def _video_stream(**extra) -> dict:
    return {"codec_type": "video", "codec_name": "h264", "width": 640, "height": 360, **extra}


class TestExtractRotation(unittest.TestCase):
    def test_回転の情報が無ければ0度(self):
        self.assertEqual(extract_video_info(_video_stream()).rotation, 0)

    def test_side_dataのrotationを読む(self):
        stream = _video_stream(side_data_list=[{"side_data_type": "Display Matrix", "rotation": 90}])

        self.assertEqual(extract_video_info(stream).rotation, 90)

    def test_負の角度は0から359度に直す(self):
        stream = _video_stream(side_data_list=[{"side_data_type": "Display Matrix", "rotation": -90}])

        self.assertEqual(extract_video_info(stream).rotation, 270)

    def test_古い動画のtagsのrotateも読む(self):
        self.assertEqual(extract_video_info(_video_stream(tags={"rotate": "270"})).rotation, 270)

    def test_読めない値は0度として扱う(self):
        self.assertEqual(extract_video_info(_video_stream(tags={"rotate": "abc"})).rotation, 0)


class TestExtractAudioInfo(unittest.TestCase):
    def test_valid_stream(self):
        stream = {"codec_type": "audio", "codec_name": "aac"}
        result = extract_audio_info(stream)
        self.assertIsNotNone(result)
        self.assertEqual(result.codec_name, "aac")

    def test_none_input(self):
        self.assertIsNone(extract_audio_info(None))


class TestExtractDuration(unittest.TestCase):
    def test_present(self):
        self.assertAlmostEqual(extract_duration({"duration": "120.5"}), 120.5)

    def test_missing(self):
        self.assertIsNone(extract_duration({}))


class TestExtractVideoEnd(unittest.TestCase):
    def test_映像の始まりと長さから終わりの時刻を出す(self):
        stream = _video_stream(start_time="3.000000", duration="20.000000")

        self.assertEqual(extract_video_end(stream, {"start_time": "1.000000"}), 22.0)

    def test_mkvはtagsのDURATIONを読む(self):
        stream = _video_stream(start_time="0.023000", tags={"DURATION": "01:00:20.523000000"})

        self.assertAlmostEqual(extract_video_end(stream, {"start_time": "0.000000"}), 3620.523)

    def test_時刻が0から始まらないmkvは始まりのずれを引く(self):
        stream = _video_stream(start_time="3.000000", tags={"DURATION": "00:00:23.000000000"})

        self.assertAlmostEqual(extract_video_end(stream, {"start_time": "2.977000"}), 20.023)

    def test_映像が無いか長さが分からなければNone(self):
        for stream in (None, _video_stream(), _video_stream(tags={"DURATION": "abc"})):
            with self.subTest(stream=stream):
                self.assertIsNone(extract_video_end(stream, {}))


class TestSplitFfprobeOutput(unittest.TestCase):
    def test_split_output(self):
        data = {"format": {"duration": "120.5"}, "streams": [{"codec_type": "video"}]}
        format_info, streams = split_ffprobe_output(data)
        self.assertEqual(format_info, {"duration": "120.5"})
        self.assertEqual(streams, [{"codec_type": "video"}])


class TestBuildMediaInfo(unittest.TestCase):
    def test_mkvとwebmは時刻が0から始まらないときのずれを持つ(self):
        # 長さを「終わりの時刻」で書く形式だけ。mp4 などの長さには、ずれが入っていない。
        for format_name, expected in (("matroska,webm", 100.0), ("mov,mp4,m4a,3gp,3g2,mj2", 0.0)):
            with self.subTest(format_name=format_name):
                format_info = {"format_name": format_name, "duration": "120.0", "start_time": "100.0"}
                media = build_media_info("in", {"format": format_info, "streams": []})
                self.assertEqual((media.duration_seconds, media.start_offset_seconds), (120.0, expected))

    def test_build_media_info(self):
        data = {
            "format": {"duration": "120.5", "format_name": "mov,mp4"},
            "streams": [
                {
                    "codec_type": "video",
                    "codec_name": "h264",
                    "width": 1920,
                    "height": 1080,
                    "avg_frame_rate": "30/1",
                    "duration": "119.0",
                },
                {
                    "codec_type": "audio",
                    "codec_name": "aac",
                },
            ],
        }
        media = build_media_info("test.mp4", data)
        self.assertEqual(media.path, "test.mp4")
        self.assertEqual(media.format_name, "mov,mp4")
        self.assertAlmostEqual(media.duration_seconds, 120.5)
        self.assertAlmostEqual(media.video_end_seconds, 119.0)
        self.assertEqual(media.video.codec_name, "h264")
        self.assertEqual(media.audio.codec_name, "aac")


if __name__ == "__main__":
    unittest.main()
