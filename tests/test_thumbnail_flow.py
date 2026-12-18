import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_thumbnail_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.flow_result import FlowResult
from usecases.thumbnail_flow import (
    ThumbnailForm,
    build_thumbnail_command_from_form,
    collect_thumbnail_input,
    execute_thumbnail,
    handle_thumbnail_review,
    run_thumbnail_iteration,
    validate_thumbnail_form,
)


class TestHandleThumbnailReview(unittest.TestCase):
    def test_cancel(self):
        form = ThumbnailForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_thumbnail_review(form, ui)
        self.assertEqual(result.kind, "done")
        self.assertEqual(result.form, form)

    def test_restart(self):
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_thumbnail_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, ThumbnailForm())

    def test_execute(self):
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_thumbnail_review(form, ui)
        self.assertEqual(result.kind, "execute")
        self.assertEqual(result.form, form)

    def test_dry_run(self):
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_thumbnail_review(form, ui)
        self.assertEqual(result.kind, "dry_run")
        self.assertEqual(result.form, form)

    @patch("usecases.thumbnail_flow.edit_thumbnail_form")
    def test_edit(self, mock_edit_form):
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        edited = ThumbnailForm(input_file="in.mp4", timestamp_raw="20", output_file="out.jpg")
        mock_edit_form.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_thumbnail_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit_form.assert_called_once_with(form, ui)


class TestExecuteThumbnail(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.thumbnail_flow.build_thumbnail_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_thumbnail(form)
        mock_build.assert_called_once_with(input_file="in.mp4", output_file="out.jpg", timestamp_seconds=10)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.thumbnail_flow.build_thumbnail_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_thumbnail(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunThumbnailIteration(unittest.TestCase):
    @patch("usecases.thumbnail_flow.collect_thumbnail_input")
    @patch("usecases.thumbnail_flow.build_thumbnail_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.thumbnail_flow.execute_thumbnail")
    def test_execute_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = ThumbnailForm()
        updated_form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="execute", form=updated_form)
        ui = Mock()
        result = run_thumbnail_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated_form, dry_run=False)

    @patch("usecases.thumbnail_flow.collect_thumbnail_input")
    @patch("usecases.thumbnail_flow.build_thumbnail_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.thumbnail_flow.execute_thumbnail")
    def test_dry_run_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = ThumbnailForm()
        updated_form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="dry_run", form=updated_form)
        ui = Mock()
        result = run_thumbnail_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated_form, dry_run=True)

    @patch("usecases.thumbnail_flow.collect_thumbnail_input")
    @patch("usecases.thumbnail_flow.build_thumbnail_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.thumbnail_flow.execute_thumbnail")
    def test_retry_path(self, mock_execute, mock_handle_review, mock_build_summary, mock_collect):
        form = ThumbnailForm()
        updated_form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        media_info = object()
        mock_collect.return_value = (updated_form, media_info)
        mock_build_summary.return_value = "summary"
        mock_handle_review.return_value = FlowResult(kind="retry", form=updated_form)
        ui = Mock()
        result = run_thumbnail_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        mock_execute.assert_not_called()

    @patch("usecases.thumbnail_flow.collect_thumbnail_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="10", output_file="out.jpg")
        mock_collect.side_effect = ValidationError("bad input")
        ui = Mock()
        result = run_thumbnail_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestCollectThumbnailInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "対象の動画ファイルを入力してください",
        "取り出す秒数を入力してください",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.thumbnail_flow.probe_media_info", return_value=make_media_info())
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
            collect_thumbnail_input(ThumbnailForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると順に聞いてFormを返す(self):
        # Arrange
        ui = self.make_ui([self.ws.input_file, "10", self.ws.output("thumb.png")])

        # Act
        form, media_info = collect_thumbnail_input(ThumbnailForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(
            form,
            ThumbnailForm(input_file=self.ws.input_file, timestamp_raw="10", output_file=self.ws.output("thumb.png")),
        )
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いと秒数を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.missing_input], asked=1)

    def test_秒数が動画の長さ以上だと出力を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "60"], asked=2)

    def test_出力が画像の拡張子でないと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "10", self.ws.output("thumb.gif")], asked=3)


class TestValidateThumbnailForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.thumbnail_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> ThumbnailForm:
        return replace(
            ThumbnailForm(input_file=self.ws.input_file, timestamp_raw="10", output_file=self.ws.output("thumb.jpg")),
            **overrides,
        )

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_thumbnail_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"timestamp_raw": " "}, "timestamp_raw"),
            ({"timestamp_raw": "abc"}, "timestamp_raw"),
            ({"timestamp_raw": "60"}, "timestamp_raw"),
            ({"timestamp_raw": "00:01:00"}, "timestamp_raw"),
            ({"output_file": self.ws.output("thumb.mp4")}, "output_file"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir.replace(".mp4", ".jpg")}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_thumbnail_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_thumbnail_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildThumbnailCommandFromForm(unittest.TestCase):
    def test_build_thumbnail_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="00:00:10", output_file="out.jpg")

        # Act
        command = build_thumbnail_command_from_form(form)

        # Assert
        self.assertEqual(
            command, build_thumbnail_command(input_file="in.mp4", output_file="out.jpg", timestamp_seconds=10)
        )

    def test_値が不正だとその項目名がfieldに入る(self):
        # Arrange
        form = ThumbnailForm(input_file="in.mp4", timestamp_raw="abc", output_file="out.jpg")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            build_thumbnail_command_from_form(form)

        # Assert
        self.assertEqual(ctx.exception.field, "timestamp_raw")


if __name__ == "__main__":
    unittest.main()
