import unittest
from pathlib import Path

from domain.media_info import AudioStreamInfo, MediaInfo, VideoStreamInfo
from domain.trim_range import TrimRange
from ffmpeg.commands import (
    AudioMixTrack,
    build_audio_extract_command,
    build_audio_mix_command,
    build_compress_command,
    build_concat_copy_command,
    build_concat_reencode_command,
    build_convert_command,
    build_crop_command,
    build_fps_command,
    build_gif_command,
    build_mute_command,
    build_resize_command,
    build_rotate_command,
    build_speed_command,
    build_split_command,
    build_thumbnail_command,
    build_trim_command,
    build_volume_command,
    create_concat_list_file,
)
from shared.errors import ValidationError


class TestBuildAudioMixCommand(unittest.TestCase):
    ADDED = "[1:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.3"

    def build(self, input_file="in.mp4", output_file="out.mp4", original=AudioMixTrack(1.0, 2), channels=2):
        added = AudioMixTrack(0.3, channels)
        return build_audio_mix_command(input_file, "bgm.mp3", output_file, 10.5, added, original)

    def test_元の音声に重ねる(self):
        graph = (
            "[0:a:0]aresample=48000:async=1:first_pts=0,"
            "aformat=sample_fmts=fltp:channel_layouts=stereo,volume=1.0[orig];"
            f"{self.ADDED}[added];"
            "[orig][added]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95:level=false,apad[a]"
        )
        expected = ["ffmpeg", "-y", "-i", "in.mp4", "-i", "bgm.mp3", "-filter_complex", graph]
        expected += ["-map", "0:v:0", "-map", "[a]", "-t", "10.5", "-c:v", "copy", "-c:a", "aac", "out.mp4"]
        self.assertEqual(self.build(), expected)

    def test_元の音声がNoneなら足す音声だけを使う(self):
        command = self.build(original=None)
        graph = command[command.index("-filter_complex") + 1]
        self.assertEqual(graph, f"{self.ADDED},alimiter=limit=0.95:level=false,apad[a]")

    def test_モノラルの音声は小さくせずに左右へ配る(self):
        for original, channels, count in ((AudioMixTrack(1.0, 1), 2, 1), (AudioMixTrack(1.0, 1), 1, 2), (None, 1, 1)):
            with self.subTest(original=original, channels=channels):
                command = self.build(original=original, channels=channels)
                graph = command[command.index("-filter_complex") + 1]
                self.assertEqual(graph.count("pan=stereo|c0=c0|c1=c0,aformat="), count)

    def test_webmへの出力では音声をopusにする(self):
        command = self.build(output_file="out.WEBM")
        self.assertEqual(command[command.index("-c:a") + 1], "libopus")

    def test_aviの入力では抜けている表示の時刻を補う(self):
        self.assertEqual(self.build(input_file="in.AVI")[:6], ["ffmpeg", "-y", "-fflags", "+genpts", "-i", "in.AVI"])


class TestBuildTrimCommand(unittest.TestCase):
    def test_basic(self):
        command = build_trim_command(
            input_file="in.mp4",
            output_file="out.mp4",
            trim_range=TrimRange.create(10, 20),
        )
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-ss",
                "10",
                "-i",
                "in.mp4",
                "-t",
                "10",
                "-c:v",
                "libx264",
                "-c:a",
                "aac",
                "out.mp4",
            ],
        )


class TestBuildResizeCommand(unittest.TestCase):
    def test_basic(self):
        command = build_resize_command("in.mp4", "out.mp4", 1280, 720)
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-i",
                "in.mp4",
                "-vf",
                "scale=1280:720",
                "-c:v",
                "libx264",
                "-c:a",
                "aac",
                "out.mp4",
            ],
        )


class TestBuildConcatCopyCommand(unittest.TestCase):
    def test_basic(self):
        command = build_concat_copy_command("list.txt", "out.mp4")
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                "list.txt",
                "-c",
                "copy",
                "out.mp4",
            ],
        )


def _clip(
    path: str,
    *,
    duration: float | None = 5.0,
    size: tuple[int, int] = (640, 360),
    fps: float = 30.0,
    video: bool = True,
    audio: bool = True,
    rotation: int = 0,
) -> MediaInfo:
    return MediaInfo(
        path=path,
        duration_seconds=duration,
        format_name="mov,mp4,m4a,3gp,3g2,mj2",
        video=(
            VideoStreamInfo(codec_name="h264", width=size[0], height=size[1], fps=fps, rotation=rotation)
            if video
            else None
        ),
        audio=AudioStreamInfo(codec_name="aac") if audio else None,
    )


def _filter_graph(command: list[str]) -> list[str]:
    return command[command.index("-filter_complex") + 1].split(";")


class TestBuildConcatReencodeCommand(unittest.TestCase):
    def test_入力ごとに1本目の解像度とfpsへそろえてからconcatフィルターでつなぐ(self):
        command = build_concat_reencode_command(
            [_clip("a.mp4"), _clip("b.mp4", size=(1280, 720), fps=24.0)],
            "out.mp4",
        )

        video = "fps=30,scale=640:360:force_original_aspect_ratio=decrease:force_divisible_by=2,"
        video += "pad=640:360:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuv420p,setpts=PTS-STARTPTS"
        audio = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS"
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-i",
                "a.mp4",
                "-i",
                "b.mp4",
                "-filter_complex",
                f"[0:v]{video}[v0];[0:a]{audio}[a0];"
                f"[1:v]{video}[v1];[1:a]{audio}[a1];"
                "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]",
                "-map",
                "[v]",
                "-map",
                "[a]",
                "-c:v",
                "libx264",
                "-c:a",
                "aac",
                "out.mp4",
            ],
        )

    def test_1本目に回転の情報があれば表示の向きの幅と高さにそろえる(self):
        # ffmpeg はフィルターに渡す前に回転の情報どおりに回すので、そろえる先も回したあとの大きさにする。
        command = build_concat_reencode_command([_clip("phone.mp4", rotation=90), _clip("b.mp4")], "out.mp4")

        self.assertIn("scale=360:640:", _filter_graph(command)[0])
        self.assertIn("pad=360:640:", _filter_graph(command)[0])

    def test_回転の情報がある1本目にそろえて映像の無い入力は縦の黒い映像で補う(self):
        command = build_concat_reencode_command(
            [_clip("phone.mp4", rotation=270), _clip("b.m4a", duration=2.0, video=False)], "out.mp4"
        )

        self.assertIn("color=c=black:s=360x640:r=30:d=2.0,setsar=1,format=yuv420p[v1]", _filter_graph(command))

    def test_fpsが29_97のような分数ならfpsフィルターにも分数で渡す(self):
        command = build_concat_reencode_command([_clip("a.mp4", fps=30000 / 1001), _clip("b.mp4")], "out.mp4")

        self.assertTrue(_filter_graph(command)[0].startswith("[0:v]fps=30000/1001,"))

    def test_音声の無い入力にはその長さの無音を足す(self):
        command = build_concat_reencode_command([_clip("a.mp4"), _clip("b.mp4", duration=3.5, audio=False)], "out.mp4")

        self.assertIn(
            "anullsrc=r=48000:cl=stereo:d=3.5,aformat=sample_fmts=fltp:channel_layouts=stereo[a1]",
            _filter_graph(command),
        )

    def test_映像の無い入力にはその長さの黒い映像を足す(self):
        command = build_concat_reencode_command([_clip("a.mp4"), _clip("b.mp3", duration=2.0, video=False)], "out.mp4")

        self.assertIn(
            "color=c=black:s=640x360:r=30:d=2.0,setsar=1,format=yuv420p[v1]",
            _filter_graph(command),
        )

    def test_1本目に音声が無ければ音声を出さず2本目以降の音声も使わない(self):
        command = build_concat_reencode_command([_clip("a.mp4", audio=False), _clip("b.mp4")], "out.mp4")

        graph = _filter_graph(command)
        self.assertEqual(graph[-1], "[v0][v1]concat=n=2:v=1:a=0[v]")
        self.assertFalse(any(part.startswith("[1:a]") for part in graph))
        self.assertNotIn("[a]", command)
        self.assertNotIn("-c:a", command)

    def test_1本目に映像が無ければ映像を出さない(self):
        command = build_concat_reencode_command([_clip("a.m4a", video=False), _clip("b.mp4")], "out.mp4")

        self.assertEqual(_filter_graph(command)[-1], "[a0][a1]concat=n=2:v=0:a=1[a]")
        self.assertNotIn("[v]", command)
        self.assertNotIn("-c:v", command)

    def test_足りないストリームを補う入力の長さが分からなければValidationErrorになる(self):
        with self.assertRaises(ValidationError):
            build_concat_reencode_command([_clip("a.mp4"), _clip("b.mp4", duration=None, audio=False)], "out.mp4")


class TestBuildVolumeCommand(unittest.TestCase):
    def test_basic(self):
        command = build_volume_command("in.mp4", "out.mp4", 1.5)
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-i",
                "in.mp4",
                "-filter:a",
                "volume=1.5",
                "-c:v",
                "copy",
                "out.mp4",
            ],
        )

    def test_volume_one_keeps_original(self):
        command = build_volume_command("in.mp4", "out.mp4", 1.0)
        self.assertIn("volume=1.0", command)

    def test_video_stream_is_copied(self):
        command = build_volume_command("in.mp4", "out.mp4", 2.0)
        copy_idx = command.index("copy")
        self.assertEqual(command[copy_idx - 1], "-c:v")


class TestBuildSpeedCommand(unittest.TestCase):
    def test_double_speed(self):
        command = build_speed_command("in.mp4", "out.mp4", 2.0)
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-i",
                "in.mp4",
                "-vf",
                "setpts=0.5*PTS",
                "-filter:a",
                "atempo=2.0",
                "-c:v",
                "libx264",
                "-c:a",
                "aac",
                "out.mp4",
            ],
        )

    def test_half_speed(self):
        command = build_speed_command("in.mp4", "out.mp4", 0.5)
        self.assertIn("setpts=2.0*PTS", command)
        self.assertIn("atempo=0.5", command)

    def test_4x_speed_uses_chained_atempo(self):
        # 4倍速は atempo 2段連結: atempo=2.0,atempo=2.0
        command = build_speed_command("in.mp4", "out.mp4", 4.0)
        atempo_filter = command[command.index("-filter:a") + 1]
        self.assertEqual(atempo_filter, "atempo=2.0,atempo=2.0")

    def test_025x_speed_uses_chained_atempo(self):
        # 0.25倍速は atempo 2段連結: atempo=0.5,atempo=0.5
        command = build_speed_command("in.mp4", "out.mp4", 0.25)
        atempo_filter = command[command.index("-filter:a") + 1]
        self.assertEqual(atempo_filter, "atempo=0.5,atempo=0.5")

    def test_normal_speed(self):
        command = build_speed_command("in.mp4", "out.mp4", 1.0)
        self.assertIn("setpts=1.0*PTS", command)
        self.assertIn("atempo=1.0", command)


class TestBuildGifCommand(unittest.TestCase):
    def test_basic(self):
        command = build_gif_command("in.mp4", "out.gif", 10, 480)
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-i",
                "in.mp4",
                "-vf",
                "fps=10,scale=480:-1:flags=lanczos",
                "out.gif",
            ],
        )

    def test_filter_contains_fps(self):
        command = build_gif_command("in.mp4", "out.gif", 15, 320)
        vf_idx = command.index("-vf")
        self.assertIn("fps=15", command[vf_idx + 1])

    def test_filter_contains_scale(self):
        command = build_gif_command("in.mp4", "out.gif", 10, 640)
        vf_idx = command.index("-vf")
        self.assertIn("scale=640:-1", command[vf_idx + 1])


class TestBuildThumbnailCommand(unittest.TestCase):
    def test_basic(self):
        command = build_thumbnail_command("in.mp4", "out.jpg", 10)
        self.assertEqual(
            command,
            [
                "ffmpeg",
                "-y",
                "-ss",
                "10",
                "-i",
                "in.mp4",
                "-vframes",
                "1",
                "out.jpg",
            ],
        )

    def test_timestamp_zero(self):
        command = build_thumbnail_command("in.mp4", "out.jpg", 0)
        self.assertIn("0", command)

    def test_single_frame(self):
        command = build_thumbnail_command("in.mp4", "out.png", 5)
        vframes_idx = command.index("-vframes")
        self.assertEqual(command[vframes_idx + 1], "1")


class TestBuildAudioExtractCommand(unittest.TestCase):
    def _audio_codec(self, command):
        return command[command.index("-c:a") + 1]

    def test_mp3に出すとlibmp3lameで変換するコマンドになる(self):
        command = build_audio_extract_command("in.mp4", "out.mp3")
        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mp4", "-vn", "-c:a", "libmp3lame", "out.mp3"],
        )

    def test_wavに出すとpcm_s16leで変換する(self):
        command = build_audio_extract_command("in.mp4", "out.wav")
        self.assertEqual(self._audio_codec(command), "pcm_s16le")

    def test_aacに出すとaacで変換する(self):
        command = build_audio_extract_command("in.mp4", "out.aac")
        self.assertEqual(self._audio_codec(command), "aac")

    def test_m4aに出すとaacで変換する(self):
        command = build_audio_extract_command("in.mp4", "out.m4a")
        self.assertEqual(self._audio_codec(command), "aac")

    def test_拡張子が大文字でも同じ形式で変換する(self):
        command = build_audio_extract_command("in.mp4", "OUT.MP3")
        self.assertEqual(self._audio_codec(command), "libmp3lame")

    def test_どの形式でも音声をそのままコピーしない(self):
        for output_file in ("out.mp3", "out.wav", "out.aac", "out.m4a"):
            with self.subTest(output_file=output_file):
                command = build_audio_extract_command("in.webm", output_file)
                self.assertNotIn("copy", command)

    def test_対応していない拡張子ならValidationErrorになる(self):
        with self.assertRaises(ValidationError):
            build_audio_extract_command("in.mp4", "out.ogg")

    def test_映像を含めない(self):
        command = build_audio_extract_command("in.mp4", "out.aac")
        self.assertIn("-vn", command)


class TestBuildConvertCommand(unittest.TestCase):
    def test_basic(self):
        command = build_convert_command("in.mov", "out.mp4")
        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mov", "-c", "copy", "out.mp4"],
        )

    def test_no_reencode(self):
        command = build_convert_command("in.mov", "out.mp4")
        copy_idx = command.index("copy")
        self.assertEqual(command[copy_idx - 1], "-c")


class TestBuildMuteCommand(unittest.TestCase):
    def test_basic(self):
        command = build_mute_command("in.mp4", "out.mp4")
        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mp4", "-an", "-c:v", "copy", "out.mp4"],
        )

    def test_no_audio_flag(self):
        command = build_mute_command("in.mp4", "out.mp4")
        self.assertIn("-an", command)

    def test_video_stream_copied(self):
        command = build_mute_command("in.mp4", "out.mp4")
        copy_idx = command.index("copy")
        self.assertEqual(command[copy_idx - 1], "-c:v")

    def test_video_stream_preserved(self):
        command = build_mute_command("in.mp4", "out.mp4")
        self.assertNotIn("-vn", command)


class TestBuildCropCommand(unittest.TestCase):
    def test_basic(self):
        command = build_crop_command("in.mp4", "out.mp4", width=640, height=360, x=0, y=0)
        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mp4", "-vf", "crop=640:360:0:0", "-c:v", "libx264", "-c:a", "aac", "out.mp4"],
        )

    def test_vf_filter_format(self):
        command = build_crop_command("in.mp4", "out.mp4", width=320, height=240, x=100, y=50)
        vf_idx = command.index("-vf")
        self.assertEqual(command[vf_idx + 1], "crop=320:240:100:50")

    def test_offset_zero(self):
        command = build_crop_command("in.mp4", "out.mp4", width=1280, height=720, x=0, y=0)
        self.assertIn("crop=1280:720:0:0", command)


class TestBuildRotateCommand(unittest.TestCase):
    def test_right90(self):
        command = build_rotate_command("in.mp4", "out.mp4", "right90")
        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mp4", "-vf", "transpose=1", "-c:v", "libx264", "-c:a", "aac", "out.mp4"],
        )

    def test_left90(self):
        command = build_rotate_command("in.mp4", "out.mp4", "left90")
        vf_idx = command.index("-vf")
        self.assertEqual(command[vf_idx + 1], "transpose=2")

    def test_rot180(self):
        command = build_rotate_command("in.mp4", "out.mp4", "rot180")
        vf_idx = command.index("-vf")
        self.assertEqual(command[vf_idx + 1], "transpose=1,transpose=1")

    def test_hflip(self):
        command = build_rotate_command("in.mp4", "out.mp4", "hflip")
        vf_idx = command.index("-vf")
        self.assertEqual(command[vf_idx + 1], "hflip")

    def test_vflip(self):
        command = build_rotate_command("in.mp4", "out.mp4", "vflip")
        vf_idx = command.index("-vf")
        self.assertEqual(command[vf_idx + 1], "vflip")


class TestCreateConcatListFile(unittest.TestCase):
    def test_yields_path_with_correct_content(self):
        input_files = ["/tmp/a.mp4", "/tmp/b.mp4"]
        with create_concat_list_file(input_files) as path:
            content = Path(path).read_text()
        self.assertIn("a.mp4", content)
        self.assertIn("b.mp4", content)

    def test_deletes_file_after_with_block(self):
        input_files = ["/tmp/a.mp4"]
        with create_concat_list_file(input_files) as path:
            captured_path = path
        self.assertFalse(Path(captured_path).exists())

    def test_deletes_file_even_when_exception_raised(self):
        input_files = ["/tmp/a.mp4"]
        captured_path = None
        with self.assertRaises(RuntimeError):
            with create_concat_list_file(input_files) as path:
                captured_path = path
                raise RuntimeError("test error")
        self.assertFalse(Path(captured_path).exists())

    def test_deletes_file_when_write_raises(self):
        import tempfile
        from unittest.mock import MagicMock, patch

        real_tmp = tempfile.NamedTemporaryFile(delete=False)
        real_tmp.close()
        real_tmp_name = real_tmp.name
        self.addCleanup(Path(real_tmp_name).unlink, missing_ok=True)

        mock_file = MagicMock()
        mock_file.__enter__ = MagicMock(return_value=mock_file)
        mock_file.__exit__ = MagicMock(return_value=False)
        mock_file.write.side_effect = OSError("disk full")
        mock_file.name = real_tmp_name

        with self.assertRaises(OSError):
            with patch("ffmpeg.commands.NamedTemporaryFile", return_value=mock_file):
                with create_concat_list_file(["/tmp/a.mp4"]):
                    pass

        self.assertFalse(Path(real_tmp_name).exists())

    def test_each_line_has_ffmpeg_file_entry_format(self):
        with create_concat_list_file(["/tmp/a.mp4", "/tmp/b.mp4"]) as path:
            content = Path(path).read_text()
        lines = content.strip().split("\n")
        self.assertEqual(len(lines), 2)
        for line in lines:
            self.assertRegex(line, r"^file '.*'$")

    def test_single_quote_in_path_is_escaped(self):
        with create_concat_list_file(["/tmp/it's.mp4"]) as path:
            content = Path(path).read_text()
        self.assertIn(r"'\''", content)


class TestBuildCompressCommand(unittest.TestCase):
    def test_command_starts_with_ffmpeg(self):
        command = build_compress_command("in.mp4", "out.mp4", crf=23)
        self.assertEqual(command[0], "ffmpeg")

    def test_uses_libx264_codec(self):
        command = build_compress_command("in.mp4", "out.mp4", crf=23)
        self.assertIn("libx264", command)

    def test_default_crf_is_23(self):
        command = build_compress_command("in.mp4", "out.mp4")
        crf_idx = command.index("-crf")
        self.assertEqual(command[crf_idx + 1], "23")

    def test_custom_crf_value(self):
        command = build_compress_command("in.mp4", "out.mp4", crf=18)
        crf_idx = command.index("-crf")
        self.assertEqual(command[crf_idx + 1], "18")

    def test_audio_is_transcoded_to_aac(self):
        command = build_compress_command("in.mp4", "out.mp4", crf=23)
        ca_idx = command.index("-c:a")
        self.assertEqual(command[ca_idx + 1], "aac")

    def test_includes_input_and_output_files(self):
        command = build_compress_command("in.mp4", "out.mp4", crf=23)
        self.assertIn("in.mp4", command)
        self.assertIn("out.mp4", command)


class TestBuildFpsCommand(unittest.TestCase):
    def test_basic(self):
        command = build_fps_command("in.mp4", "out.mp4", fps=30.0)
        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mp4", "-vf", "fps=30", "-c:a", "copy", "out.mp4"],
        )

    def test_decimal_fps(self):
        command = build_fps_command("in.mp4", "out.mp4", fps=23.976)
        vf_idx = command.index("-vf")
        self.assertEqual(command[vf_idx + 1], "fps=23.976")

    def test_webm_output_uses_libopus(self):
        command = build_fps_command("in.mp4", "out.webm", fps=30.0)
        ca_idx = command.index("-c:a")
        self.assertEqual(command[ca_idx + 1], "libopus")

    def test_mp4_output_uses_copy(self):
        command = build_fps_command("in.mp4", "out.mp4", fps=30.0)
        ca_idx = command.index("-c:a")
        self.assertEqual(command[ca_idx + 1], "copy")

    def test_webm_input_mp4_output_uses_aac(self):
        command = build_fps_command("in.webm", "out.mp4", fps=30.0)
        ca_idx = command.index("-c:a")
        self.assertEqual(command[ca_idx + 1], "aac")

    def test_webm_input_mkv_output_uses_copy(self):
        command = build_fps_command("in.webm", "out.mkv", fps=30.0)
        ca_idx = command.index("-c:a")
        self.assertEqual(command[ca_idx + 1], "copy")


class TestBuildSplitCommand(unittest.TestCase):
    def test_区切りにキーフレームを入れて再エンコードし連番のファイルに書き出す(self):
        command = build_split_command("in.mp4", "/videos/out.mp4", boundaries=(6.0, 12.0, 18.0))

        self.assertEqual(
            command,
            ["ffmpeg", "-y", "-i", "in.mp4", "-c:v", "libx264", "-c:a", "aac"]
            + ["-force_key_frames", "6,12,18", "-f", "segment", "-segment_times", "6,12,18"]
            + ["-segment_time_delta", "0.01", "-reset_timestamps", "1", "-segment_start_number", "1"]
            + ["/videos/out_%03d.mp4"],
        )

    def test_端数のある区切りはマイクロ秒まで渡す(self):
        command = build_split_command("in.mp4", "out.mp4", boundaries=(6.666666, 13.333333))

        self.assertEqual(command[command.index("-segment_times") + 1], "6.666666,13.333333")

    def test_名前やフォルダのパーセントは連番の指定と読まれないよう2つにする(self):
        command = build_split_command("50%.mp4", "/a%d/50%.mp4", boundaries=(5.0,))

        self.assertEqual(command[-1], "/a%%d/50%%_%03d.mp4")
        self.assertEqual(command[command.index("-i") + 1], "50%.mp4")


if __name__ == "__main__":
    unittest.main()
