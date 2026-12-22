import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_audio_extract_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.audio_extract_flow import (
    AudioExtractForm,
    build_audio_extract_command_from_form,
    build_audio_extract_summary,
    collect_audio_extract_input,
    execute_audio_extract,
    handle_audio_extract_review,
    run_audio_extract_iteration,
    validate_audio_extract_form,
)
from usecases.flow_result import FlowResult


class TestHandleAudioExtractReview(unittest.TestCase):
    def test_cancel(self):
        form = AudioExtractForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_audio_extract_review(form, ui)
        self.assertEqual(result.kind, "done")
        self.assertEqual(result.form, form)

    def test_restart(self):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_audio_extract_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, AudioExtractForm())

    def test_execute(self):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_audio_extract_review(form, ui)
        self.assertEqual(result.kind, "execute")
        self.assertEqual(result.form, form)

    def test_dry_run(self):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_audio_extract_review(form, ui)
        self.assertEqual(result.kind, "dry_run")
        self.assertEqual(result.form, form)

    @patch("usecases.audio_extract_flow.edit_audio_extract_form")
    def test_edit(self, mock_edit_form):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        edited = AudioExtractForm(input_file="in.mp4", output_file="out.aac")
        mock_edit_form.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_audio_extract_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit_form.assert_called_once_with(form, ui)


class TestExecuteAudioExtract(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.audio_extract_flow.build_audio_extract_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_audio_extract(form)
        mock_build.assert_called_once_with(input_file="in.mp4", output_file="out.mp3")
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.audio_extract_flow.build_audio_extract_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_audio_extract(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunAudioExtractIteration(unittest.TestCase):
    @patch("usecases.audio_extract_flow.collect_audio_extract_input")
    @patch("usecases.audio_extract_flow.build_audio_extract_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.audio_extract_flow.execute_audio_extract")
    def test_execute_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = AudioExtractForm()
        updated_form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="execute", form=updated_form)
        ui = Mock()
        result = run_audio_extract_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated_form, dry_run=False)

    @patch("usecases.audio_extract_flow.collect_audio_extract_input")
    @patch("usecases.audio_extract_flow.build_audio_extract_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.audio_extract_flow.execute_audio_extract")
    def test_dry_run_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = AudioExtractForm()
        updated_form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="dry_run", form=updated_form)
        ui = Mock()
        result = run_audio_extract_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated_form, dry_run=True)

    @patch("usecases.audio_extract_flow.collect_audio_extract_input")
    @patch("usecases.audio_extract_flow.build_audio_extract_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.audio_extract_flow.execute_audio_extract")
    def test_retry_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = AudioExtractForm()
        updated_form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="retry", form=updated_form)
        ui = Mock()
        result = run_audio_extract_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        mock_execute.assert_not_called()

    @patch("usecases.audio_extract_flow.collect_audio_extract_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")
        mock_collect.side_effect = ValidationError("bad input")
        ui = Mock()
        result = run_audio_extract_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestCollectAudioExtractInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "対象の動画ファイルを入力してください",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.audio_extract_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def assert_fails_after_asking(self, answers: list[str], asked: int) -> None:
        # Arrange
        ui = make_ui(answers)

        # Act
        with self.assertRaises(ValidationError):
            collect_audio_extract_input(AudioExtractForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると入力_出力の順に聞いてFormを返す(self):
        # Arrange
        ui = make_ui([self.ws.input_file, self.ws.output("out.mp3")])

        # Act
        form, media_info = collect_audio_extract_input(AudioExtractForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(form, AudioExtractForm(input_file=self.ws.input_file, output_file=self.ws.output("out.mp3")))
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いと出力を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.missing_input], asked=1)

    def test_出力ディレクトリが無いと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking(
            [self.ws.input_file, self.ws.output_in_missing_dir.replace(".mp4", ".mp3")], asked=2
        )


class TestValidateAudioExtractForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.audio_extract_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> AudioExtractForm:
        return replace(
            AudioExtractForm(input_file=self.ws.input_file, output_file=self.ws.output("out.mp3")), **overrides
        )

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_audio_extract_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir.replace(".mp4", ".mp3")}, "output_file"),
            ({"output_file": self.ws.output("out.mp4")}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_audio_extract_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_audio_extract_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildAudioExtractCommandFromForm(unittest.TestCase):
    def test_build_audio_extract_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")

        # Act
        command = build_audio_extract_command_from_form(form)

        # Assert
        self.assertEqual(command, build_audio_extract_command(input_file="in.mp4", output_file="out.mp3"))


class TestBuildAudioExtractSummary(unittest.TestCase):
    def test_確認画面に出力の形式に合わせて音声を変換することと時間がかかることが出る(self):
        form = AudioExtractForm(input_file="in.mp4", output_file="out.mp3")

        summary = build_audio_extract_summary(form, make_media_info())

        self.assertIn("出力の形式に合わせて音声を変換します", summary)
        self.assertIn("時間がかかります", summary)


if __name__ == "__main__":
    unittest.main()
