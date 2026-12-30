import io
import os
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from pathlib import Path
from unittest.mock import ANY, patch

from domain.media_info import AudioStreamInfo, MediaInfo
from ffmpeg.commands import AudioMixTrack, build_audio_mix_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.audio_mix_flow import (
    AudioMixForm,
    AudioMixSources,
    build_audio_mix_command_from_form,
    build_audio_mix_summary,
    collect_audio_mix_input,
    edit_audio_mix_form,
    run_audio_mix_iteration,
    validate_audio_mix_form,
)

VIDEO = replace(make_media_info(duration_seconds=20.0), audio=AudioStreamInfo(codec_name="aac", channels=2))
SILENT_VIDEO = replace(VIDEO, audio=None)
BGM = MediaInfo(
    path="bgm.mp3",
    duration_seconds=5.0,
    format_name="mp3",
    video=None,
    audio=AudioStreamInfo(codec_name="mp3", channels=1),
)
SOURCES = AudioMixSources(video=VIDEO, audio=BGM)
SILENT_SOURCES = AudioMixSources(video=SILENT_VIDEO, audio=BGM)


class _AudioMixTestCase(unittest.TestCase):
    """20 秒の動画と 5 秒の音声があることにする。ffprobe だけを差し替え、ファイルの確認は本物を使う。"""

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        self.audio_file = self.file("bgm.mp3")
        self.probed = {self.ws.input_file: VIDEO, self.audio_file: BGM}
        patcher = patch("usecases.audio_mix_flow.probe_media_info", side_effect=lambda path: self.probed[path])
        patcher.start()
        self.addCleanup(patcher.stop)

    def file(self, name: str) -> str:
        path = self.ws.root / name
        path.write_bytes(b"data")
        return str(path)

    def form(self, **overrides) -> AudioMixForm:
        form = AudioMixForm(
            input_file=self.ws.input_file, audio_file=self.audio_file, output_file=self.ws.output("out.mp4")
        )
        return replace(form, **overrides)

    def use_video(self, media_info: MediaInfo) -> None:
        self.probed[self.ws.input_file] = media_info

    def use_codec(self, codec_name: str | None) -> None:
        self.use_video(replace(VIDEO, video=replace(VIDEO.video, codec_name=codec_name)))

    def assert_field_error(self, form: AudioMixForm, field: str) -> str:
        with self.assertRaises(ValidationError) as ctx:
            validate_audio_mix_form(form)
        self.assertEqual(ctx.exception.field, field)
        return str(ctx.exception)


class TestValidateAudioMixForm(_AudioMixTestCase):
    def test_正しいFormを渡すと対話なしで動画と音声の情報が返る(self):
        for mode in ("mix", "replace"):
            with self.subTest(mode=mode):
                self.assertEqual(validate_audio_mix_form(self.form(mode=mode)), SOURCES)

    def test_既定は元の音声に重ねるで音量は両方とも1倍(self):
        form = AudioMixForm()
        self.assertEqual((form.mode, form.original_volume_raw, form.added_volume_raw), ("mix", "1.0", "1.0"))

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"audio_file": ""}, "audio_file"),
            ({"audio_file": str(self.ws.root / "missing.mp3")}, "audio_file"),
            ({"audio_file": self.file("memo.txt")}, "audio_file"),
            ({"mode": "loop"}, "mode"),
            ({"original_volume_raw": ""}, "original_volume_raw"),
            ({"original_volume_raw": "10.1"}, "original_volume_raw"),
            ({"added_volume_raw": "abc"}, "added_volume_raw"),
            ({"added_volume_raw": "-1"}, "added_volume_raw"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir}, "output_file"),
            ({"output_file": self.ws.output("out.avi")}, "output_file"),
            ({"output_file": self.ws.input_file}, "output_file"),
        ]
        for overrides, field in cases:
            with self.subTest(overrides=overrides):
                self.assert_field_error(self.form(**overrides), field)

    def test_使える音声の形式はどれも通る(self):
        for extension in (".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".MP3"):
            with self.subTest(extension=extension):
                audio_file = self.file(f"song{extension}")
                self.probed[audio_file] = BGM
                validate_audio_mix_form(self.form(audio_file=audio_file))

    def test_音声の入っていないファイルは音声ファイルのエラーになる(self):
        self.probed[self.audio_file] = replace(BGM, audio=None)
        self.assertIn("音声が入っていません", self.assert_field_error(self.form(), "audio_file"))

    def test_長さが分からない動画と映像の無い動画は入力ファイルのエラーになる(self):
        for media_info, word in ((replace(VIDEO, duration_seconds=None), "長さ"), (replace(VIDEO, video=None), "映像")):
            with self.subTest(word=word):
                self.use_video(media_info)
                self.assertIn(word, self.assert_field_error(self.form(), "input_file"))

    def test_使わない動画の音声の音量は確かめない(self):
        validate_audio_mix_form(self.form(mode="replace", original_volume_raw="abc"))
        self.use_video(SILENT_VIDEO)
        validate_audio_mix_form(self.form(original_volume_raw="abc"))

    def test_出力が音声ファイルと同じ実体ならエラーになる(self):
        os.link(self.audio_file, self.ws.output("bgm.mp4"))
        self.assert_field_error(self.form(output_file=self.ws.output("bgm.mp4")), "output_file")

    def test_映像をコピーできない出力の形式は実行の前にエラーになる(self):
        # ffmpeg 6.1 で映像をコピーして確かめた組み合わせ。
        for codec, name in (
            ("vp8", "out.mp4"),
            ("prores", "out.mp4"),
            ("vp8", "out.mov"),
            ("vp9", "out.mov"),
            ("av1", "out.mov"),
            ("h264", "out.webm"),
        ):
            with self.subTest(codec=codec, name=name):
                self.use_codec(codec)
                message = self.assert_field_error(self.form(output_file=self.ws.output(name)), "output_file")
                self.assertIn(codec, message)
                self.assertIn(".mkv", message)

    def test_映像をコピーできる出力の形式は通る(self):
        for codec, name in (
            ("h264", "out.mp4"),
            ("vp9", "out.mp4"),
            ("prores", "out.mov"),
            ("vp8", "out.mkv"),
            ("vp8", "out.webm"),
            ("av1", "out.webm"),
            (None, "out.mp4"),
        ):
            with self.subTest(codec=codec, name=name):
                self.use_codec(codec)
                validate_audio_mix_form(self.form(output_file=self.ws.output(name)))


class TestAudioMixCommandFromForm(_AudioMixTestCase):
    def command(self, sources: AudioMixSources = SOURCES, **overrides) -> list[str]:
        return build_audio_mix_command_from_form(self.form(**overrides), sources)

    def expected(self, original: AudioMixTrack | None, added: AudioMixTrack, seconds: float = 20.0) -> list[str]:
        return build_audio_mix_command(
            self.ws.input_file, self.audio_file, self.ws.output("out.mp4"), seconds, added, original
        )

    def test_重ねるときは両方の音量とチャンネル数を渡す(self):
        self.assertEqual(
            self.command(original_volume_raw="0.5", added_volume_raw="2"),
            self.expected(AudioMixTrack(0.5, 2), AudioMixTrack(2.0, 1)),
        )

    def test_置き換えるときと音声の無い動画では元の音声を使わない(self):
        added = AudioMixTrack(2.0, 1)
        self.assertEqual(self.command(mode="replace", added_volume_raw="2"), self.expected(None, added))
        self.assertEqual(self.command(SILENT_SOURCES, added_volume_raw="2"), self.expected(None, added))

    def test_時刻が0から始まらない動画は始まりのずれを除いた長さにする(self):
        shifted = replace(SOURCES, video=replace(VIDEO, duration_seconds=120.0, start_offset_seconds=100.0))
        self.assertEqual(self.command(shifted), self.command())


class TestCollectAudioMixInput(_AudioMixTestCase):
    def collect(self, answers: list[str], mode: str = "mix"):
        ui = make_ui(answers)
        ui.ask_menu.return_value = mode
        printed = io.StringIO()
        with redirect_stdout(printed):
            form, sources = collect_audio_mix_input(AudioMixForm(), ui)
        return ui, form, sources, printed.getvalue()

    def test_重ねるときは両方の音量を聞く(self):
        ui, form, sources, _ = self.collect([self.ws.input_file, self.audio_file, "0.8", "0.3", self.ws.output()])
        self.assertEqual(
            asked_prompts(ui),
            [
                "対象の動画ファイルを入力してください",
                "足す音声ファイルを入力してください",
                "動画の音声の音量を倍率で入力してください",
                "足す音声の音量を倍率で入力してください",
                "出力ファイル名を入力してください",
            ],
        )
        self.assertEqual((form.original_volume_raw, form.added_volume_raw), ("0.8", "0.3"))
        self.assertEqual(sources, SOURCES)

    def test_置き換えるときは動画の音声の音量を聞かない(self):
        ui, form, _, _ = self.collect([self.ws.input_file, self.audio_file, "0.3", self.ws.output()], mode="replace")
        self.assertNotIn("動画の音声の音量を倍率で入力してください", asked_prompts(ui))
        self.assertEqual((form.mode, form.added_volume_raw), ("replace", "0.3"))

    def test_音声の無い動画では足す音声だけになると知らせて動画の音量を聞かない(self):
        self.use_video(SILENT_VIDEO)
        ui, _, _, printed = self.collect([self.ws.input_file, self.audio_file, "0.3", self.ws.output()])
        self.assertNotIn("動画の音声の音量を倍率で入力してください", asked_prompts(ui))
        self.assertIn("足す音声だけ", printed)

    def test_足す音声の長さを見せる(self):
        _, _, _, printed = self.collect([self.ws.input_file, self.audio_file, "1", "1", self.ws.output()])
        self.assertIn("足す音声の長さ: 00:00:05", printed)

    def test_音声ファイルが不正だと付け方を聞く前にエラーになる(self):
        ui = make_ui([self.ws.input_file, str(self.ws.root / "missing.mp3")])
        with self.assertRaises(ValidationError), redirect_stdout(io.StringIO()):
            collect_audio_mix_input(AudioMixForm(), ui)
        ui.ask_menu.assert_not_called()


class TestAudioMixSummary(_AudioMixTestCase):
    def test_重ねるときは両方の音量が分かる(self):
        summary = build_audio_mix_summary(self.form(original_volume_raw="0.8", added_volume_raw="0.3"), SOURCES)
        self.assertIn(f"- 音声ファイル: {self.audio_file}", summary)
        self.assertIn("- 付け方: 元の音声に重ねる", summary)
        self.assertIn("- 動画の音声の音量: 0.8", summary)
        self.assertIn("- 足す音声の音量: 0.3", summary)

    def test_使わない動画の音声の音量は出さない(self):
        self.assertNotIn("動画の音声の音量", build_audio_mix_summary(self.form(mode="replace"), SOURCES))
        self.assertNotIn("動画の音声の音量", build_audio_mix_summary(self.form(), SILENT_SOURCES))


class TestEditAudioMixForm(_AudioMixTestCase):
    def test_選んだ項目だけを直す(self):
        ui = make_ui(["0.2"])
        ui.ask_menu.return_value = "added_volume_raw"
        self.assertEqual(edit_audio_mix_form(self.form(), ui), self.form(added_volume_raw="0.2"))

    def test_付け方はメニューから選び直す(self):
        ui = make_ui([])
        ui.ask_menu.side_effect = ["mode", "replace"]
        self.assertEqual(edit_audio_mix_form(self.form(), ui).mode, "replace")

    def test_置き換えるときは動画の音声の音量を候補に出さない(self):
        for mode, is_shown in (("mix", True), ("replace", False)):
            with self.subTest(mode=mode):
                ui = make_ui(["9"])
                ui.ask_menu.return_value = "added_volume_raw"
                edit_audio_mix_form(self.form(mode=mode), ui)
                fields = [field for _label, field in ui.ask_menu.call_args.args[1]]
                self.assertEqual("original_volume_raw" in fields, is_shown)


class TestRunAudioMixIteration(_AudioMixTestCase):
    def run_once(self, action: str):
        output = self.ws.output()
        ui = make_ui([self.ws.input_file, self.audio_file, "1.0", "0.3", output])
        ui.ask_menu.side_effect = ["mix", action]
        with patch("usecases.shared_flow.run_ffmpeg") as run_ffmpeg, redirect_stdout(io.StringIO()):
            result = run_audio_mix_iteration(AudioMixForm(), ui)
        return result, run_ffmpeg, output

    def test_実行を選ぶと入力した値のコマンドを実行する(self):
        result, run_ffmpeg, output = self.run_once("execute")
        self.assertEqual(result.kind, "done")
        command = build_audio_mix_command(
            self.ws.input_file, self.audio_file, output, 20.0, AudioMixTrack(0.3, 1), AudioMixTrack(1.0, 2)
        )
        run_ffmpeg.assert_called_once_with(command, dry_run=False, progress_callback=ANY)

    def test_中止を選ぶと実行しない(self):
        result, run_ffmpeg, _ = self.run_once("cancel")
        self.assertEqual(result.kind, "done")
        run_ffmpeg.assert_not_called()

    def test_入力の誤りがあるとやり直しになる(self):
        ui = make_ui([str(Path(self.ws.missing_input))])
        with redirect_stdout(io.StringIO()):
            self.assertEqual(run_audio_mix_iteration(AudioMixForm(), ui).kind, "retry")


if __name__ == "__main__":
    unittest.main()
