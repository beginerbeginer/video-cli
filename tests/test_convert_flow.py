import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_convert_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.convert_flow import (
    ConvertForm,
    build_convert_command_from_form,
    collect_convert_input,
    execute_convert,
    handle_convert_review,
    run_convert_iteration,
    validate_convert_form,
)
from usecases.flow_result import FlowResult


class TestHandleConvertReview(unittest.TestCase):
    def test_cancel(self):
        form = ConvertForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_convert_review(form, ui)
        self.assertEqual(result.kind, "done")

    def test_restart(self):
        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_convert_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, ConvertForm())

    def test_execute(self):
        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_convert_review(form, ui)
        self.assertEqual(result.kind, "execute")

    def test_dry_run(self):
        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_convert_review(form, ui)
        self.assertEqual(result.kind, "dry_run")

    @patch("usecases.convert_flow.edit_convert_form")
    def test_edit(self, mock_edit):
        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        edited = ConvertForm(input_file="in.mov", output_file="out.mkv")
        mock_edit.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_convert_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit.assert_called_once_with(form, ui)


class TestExecuteConvert(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.convert_flow.build_convert_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_convert(form)
        mock_build.assert_called_once_with(input_file="in.mov", output_file="out.mp4")
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.convert_flow.build_convert_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_convert(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunConvertIteration(unittest.TestCase):
    @patch("usecases.convert_flow.collect_convert_input")
    @patch("usecases.convert_flow.build_convert_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.convert_flow.execute_convert")
    def test_execute_path(self, mock_execute, mock_review, mock_summary, mock_collect):
        form = ConvertForm()
        updated = ConvertForm(input_file="in.mov", output_file="out.mp4")
        mock_collect.return_value = (updated, object())
        mock_summary.return_value = "summary"
        mock_review.return_value = FlowResult(kind="execute", form=updated)
        ui = Mock()
        result = run_convert_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated, dry_run=False)

    @patch("usecases.convert_flow.collect_convert_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = ConvertForm(input_file="in.mov", output_file="out.mp4")
        mock_collect.side_effect = ValidationError("bad")
        ui = Mock()
        result = run_convert_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestCollectConvertInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "対象の動画ファイルを入力してください",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.convert_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def assert_fails_after_asking(self, answers: list[str], asked: int) -> None:
        # Arrange
        ui = make_ui(answers)

        # Act
        with self.assertRaises(ValidationError):
            collect_convert_input(ConvertForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると入力_出力の順に聞いてFormを返す(self):
        # Arrange
        ui = make_ui([self.ws.input_file, self.ws.output("out.mkv")])

        # Act
        form, media_info = collect_convert_input(ConvertForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(form, ConvertForm(input_file=self.ws.input_file, output_file=self.ws.output("out.mkv")))
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いと出力を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.missing_input], asked=1)

    def test_出力ディレクトリが無いと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking(
            [self.ws.input_file, self.ws.output_in_missing_dir.replace(".mp4", ".mkv")], asked=2
        )


class TestValidateConvertForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.convert_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> ConvertForm:
        return replace(ConvertForm(input_file=self.ws.input_file, output_file=self.ws.output("out.mkv")), **overrides)

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_convert_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir.replace(".mp4", ".mkv")}, "output_file"),
            ({"output_file": self.ws.output("out.txt")}, "output_file"),
            ({"output_file": self.ws.output("out.mp4")}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_convert_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_convert_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildConvertCommandFromForm(unittest.TestCase):
    def test_build_convert_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = ConvertForm(input_file="in.mp4", output_file="out.mkv")

        # Act
        command = build_convert_command_from_form(form)

        # Assert
        self.assertEqual(command, build_convert_command(input_file="in.mp4", output_file="out.mkv"))


if __name__ == "__main__":
    unittest.main()
