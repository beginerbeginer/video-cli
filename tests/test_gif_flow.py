import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_gif_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.flow_result import FlowResult
from usecases.gif_flow import (
    GifForm,
    build_gif_command_from_form,
    collect_gif_input,
    execute_gif,
    handle_gif_review,
    run_gif_iteration,
    validate_gif_form,
)


class TestHandleGifReview(unittest.TestCase):
    def test_cancel(self):
        form = GifForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_gif_review(form, ui)
        self.assertEqual(result.kind, "done")
        self.assertEqual(result.form, form)

    def test_restart(self):
        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_gif_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, GifForm())

    def test_execute(self):
        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_gif_review(form, ui)
        self.assertEqual(result.kind, "execute")
        self.assertEqual(result.form, form)

    def test_dry_run(self):
        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_gif_review(form, ui)
        self.assertEqual(result.kind, "dry_run")
        self.assertEqual(result.form, form)

    @patch("usecases.gif_flow.edit_gif_form")
    def test_edit(self, mock_edit_form):
        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        edited = GifForm(input_file="in.mp4", fps_raw="15", width_raw="480", output_file="out.gif")
        mock_edit_form.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_gif_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit_form.assert_called_once_with(form, ui)


class TestExecuteGif(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.gif_flow.build_gif_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_gif(form)
        mock_build.assert_called_once_with(input_file="in.mp4", output_file="out.gif", fps=10, width=480)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.gif_flow.build_gif_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_gif(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunGifIteration(unittest.TestCase):
    @patch("usecases.gif_flow.collect_gif_input")
    @patch("usecases.gif_flow.build_gif_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.gif_flow.execute_gif")
    def test_execute_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = GifForm()
        updated_form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="execute", form=updated_form)
        ui = Mock()
        result = run_gif_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated_form, dry_run=False)

    @patch("usecases.gif_flow.collect_gif_input")
    @patch("usecases.gif_flow.build_gif_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.gif_flow.execute_gif")
    def test_dry_run_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = GifForm()
        updated_form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="dry_run", form=updated_form)
        ui = Mock()
        result = run_gif_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated_form, dry_run=True)

    @patch("usecases.gif_flow.collect_gif_input")
    @patch("usecases.gif_flow.build_gif_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.gif_flow.execute_gif")
    def test_retry_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = GifForm()
        updated_form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="retry", form=updated_form)
        ui = Mock()
        result = run_gif_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        mock_execute.assert_not_called()

    @patch("usecases.gif_flow.collect_gif_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = GifForm(input_file="in.mp4", fps_raw="10", width_raw="480", output_file="out.gif")
        mock_collect.side_effect = ValidationError("bad input")
        ui = Mock()
        result = run_gif_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestCollectGifInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "対象の動画ファイルを入力してください",
        "フレームレートを入力してください",
        "幅を入力してください（高さは自動調整）",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.gif_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def make_ui(self, answers: list[str]):
        ui = make_ui(answers)
        return ui

    def assert_fails_after_asking(self, answers: list[str], asked: int) -> None:
        # Arrange
        ui = self.make_ui(answers)

        # Act
        with self.assertRaises(ValidationError):
            collect_gif_input(GifForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると順に聞いてFormを返す(self):
        # Arrange
        ui = self.make_ui([self.ws.input_file, "12", "320", self.ws.output("anim.gif")])

        # Act
        form, media_info = collect_gif_input(GifForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(
            form,
            GifForm(
                input_file=self.ws.input_file, fps_raw="12", width_raw="320", output_file=self.ws.output("anim.gif")
            ),
        )
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いとフレームレートを聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.missing_input], asked=1)

    def test_フレームレートが不正だと幅を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "61"], asked=2)

    def test_幅が不正だと出力を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "12", "15"], asked=3)

    def test_出力がgifでないと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "12", "320", self.ws.output("anim.mp4")], asked=4)


class TestValidateGifForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.gif_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> GifForm:
        return replace(
            GifForm(
                input_file=self.ws.input_file, fps_raw="12", width_raw="320", output_file=self.ws.output("anim.gif")
            ),
            **overrides,
        )

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_gif_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"fps_raw": " "}, "fps_raw"),
            ({"fps_raw": "abc"}, "fps_raw"),
            ({"fps_raw": "0"}, "fps_raw"),
            ({"fps_raw": "61"}, "fps_raw"),
            ({"width_raw": " "}, "width_raw"),
            ({"width_raw": "abc"}, "width_raw"),
            ({"width_raw": "15"}, "width_raw"),
            ({"width_raw": "1921"}, "width_raw"),
            ({"output_file": self.ws.output("anim.mp4")}, "output_file"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir.replace(".mp4", ".gif")}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_gif_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_gif_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildGifCommandFromForm(unittest.TestCase):
    def test_build_gif_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = GifForm(input_file="in.mp4", fps_raw="12", width_raw="320", output_file="out.gif")

        # Act
        command = build_gif_command_from_form(form)

        # Assert
        self.assertEqual(command, build_gif_command(input_file="in.mp4", output_file="out.gif", fps=12, width=320))

    def test_値が不正だとその項目名がfieldに入る(self):
        # Arrange
        form = GifForm(input_file="in.mp4", fps_raw="12", width_raw="abc", output_file="out.gif")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            build_gif_command_from_form(form)

        # Assert
        self.assertEqual(ctx.exception.field, "width_raw")


if __name__ == "__main__":
    unittest.main()
