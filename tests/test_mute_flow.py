import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_mute_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.flow_result import FlowResult
from usecases.mute_flow import (
    MuteForm,
    build_mute_command_from_form,
    collect_mute_input,
    execute_mute,
    handle_mute_review,
    run_mute_iteration,
    validate_mute_form,
)


class TestHandleMuteReview(unittest.TestCase):
    def test_cancel(self):
        form = MuteForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_mute_review(form, ui)
        self.assertEqual(result.kind, "done")
        self.assertEqual(result.form, form)

    def test_restart(self):
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_mute_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, MuteForm())

    def test_execute(self):
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_mute_review(form, ui)
        self.assertEqual(result.kind, "execute")
        self.assertEqual(result.form, form)

    def test_dry_run(self):
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_mute_review(form, ui)
        self.assertEqual(result.kind, "dry_run")
        self.assertEqual(result.form, form)

    @patch("usecases.mute_flow.edit_mute_form")
    def test_edit(self, mock_edit_form):
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        edited = MuteForm(input_file="in.mp4", output_file="other.mp4")
        mock_edit_form.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_mute_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit_form.assert_called_once_with(form, ui)


class TestExecuteMute(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.mute_flow.build_mute_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_mute(form)
        mock_build.assert_called_once_with(input_file="in.mp4", output_file="out.mp4")
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.mute_flow.build_mute_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_mute(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunMuteIteration(unittest.TestCase):
    @patch("usecases.mute_flow.collect_mute_input")
    @patch("usecases.mute_flow.build_mute_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.mute_flow.execute_mute")
    def test_execute_path(self, mock_execute, mock_review, mock_summary, mock_collect):
        form = MuteForm()
        updated = MuteForm(input_file="in.mp4", output_file="out.mp4")
        mock_collect.return_value = (updated, object())
        mock_summary.return_value = "summary"
        mock_review.return_value = FlowResult(kind="execute", form=updated)
        ui = Mock()
        result = run_mute_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated, dry_run=False)

    @patch("usecases.mute_flow.collect_mute_input")
    @patch("usecases.mute_flow.build_mute_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.mute_flow.execute_mute")
    def test_dry_run_path(self, mock_execute, mock_review, mock_summary, mock_collect):
        form = MuteForm()
        updated = MuteForm(input_file="in.mp4", output_file="out.mp4")
        mock_collect.return_value = (updated, object())
        mock_summary.return_value = "summary"
        mock_review.return_value = FlowResult(kind="dry_run", form=updated)
        ui = Mock()
        result = run_mute_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated, dry_run=True)

    @patch("usecases.mute_flow.collect_mute_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = MuteForm(input_file="in.mp4", output_file="out.mp4")
        mock_collect.side_effect = ValidationError("bad")
        ui = Mock()
        result = run_mute_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestCollectMuteInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "対象の動画ファイルを入力してください",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.mute_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def assert_fails_after_asking(self, answers: list[str], asked: int) -> None:
        # Arrange
        ui = make_ui(answers)

        # Act
        with self.assertRaises(ValidationError):
            collect_mute_input(MuteForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると入力_出力の順に聞いてFormを返す(self):
        # Arrange
        ui = make_ui([self.ws.input_file, self.ws.output()])

        # Act
        form, media_info = collect_mute_input(MuteForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(form, MuteForm(input_file=self.ws.input_file, output_file=self.ws.output()))
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いと出力を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.missing_input], asked=1)

    def test_出力ディレクトリが無いと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, self.ws.output_in_missing_dir], asked=2)


class TestValidateMuteForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.mute_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> MuteForm:
        return replace(MuteForm(input_file=self.ws.input_file, output_file=self.ws.output()), **overrides)

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_mute_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_mute_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_mute_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildMuteCommandFromForm(unittest.TestCase):
    def test_build_mute_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = MuteForm(input_file="in.mp4", output_file="out.mp4")

        # Act
        command = build_mute_command_from_form(form)

        # Assert
        self.assertEqual(command, build_mute_command(input_file="in.mp4", output_file="out.mp4"))


if __name__ == "__main__":
    unittest.main()
