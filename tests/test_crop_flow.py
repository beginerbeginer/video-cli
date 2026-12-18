import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_crop_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.crop_flow import (
    CropForm,
    build_crop_command_from_form,
    collect_crop_input,
    edit_crop_form,
    execute_crop,
    handle_crop_review,
    run_crop_iteration,
    validate_crop_form,
)
from usecases.flow_result import FlowResult


class TestHandleCropReview(unittest.TestCase):
    def test_cancel(self):
        form = CropForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_crop_review(form, ui)
        self.assertEqual(result.kind, "done")

    def test_restart(self):
        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_crop_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, CropForm())

    def test_execute(self):
        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_crop_review(form, ui)
        self.assertEqual(result.kind, "execute")

    def test_dry_run(self):
        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_crop_review(form, ui)
        self.assertEqual(result.kind, "dry_run")

    @patch("usecases.crop_flow.edit_crop_form")
    def test_edit(self, mock_edit):
        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        edited = CropForm(input_file="in.mp4", width=320, height=240, x=0, y=0, output_file="out.mp4")
        mock_edit.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_crop_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit.assert_called_once_with(form, ui)


class TestExecuteCrop(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.crop_flow.build_crop_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_crop(form)
        mock_build.assert_called_once_with(input_file="in.mp4", output_file="out.mp4", width=640, height=360, x=0, y=0)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.crop_flow.build_crop_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_crop(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunCropIteration(unittest.TestCase):
    @patch("usecases.crop_flow.collect_crop_input")
    @patch("usecases.crop_flow.build_crop_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.crop_flow.execute_crop")
    def test_execute_path(self, mock_execute, mock_review, mock_summary, mock_collect):
        form = CropForm()
        updated = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        mock_collect.return_value = (updated, object())
        mock_summary.return_value = "summary"
        mock_review.return_value = FlowResult(kind="execute", form=updated)
        ui = Mock()
        result = run_crop_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated, dry_run=False)

    @patch("usecases.crop_flow.collect_crop_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = CropForm(input_file="in.mp4", width=640, height=360, x=0, y=0, output_file="out.mp4")
        mock_collect.side_effect = ValidationError("bad")
        ui = Mock()
        result = run_crop_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestEditCropForm(unittest.TestCase):
    def _make_ui(self, field_choice, text_return="100"):
        ui = Mock()
        ui.ask_menu.return_value = field_choice
        ui.ask_text.return_value = text_return
        return ui

    def test_width_prompt_uses_japanese_label(self):
        ui = self._make_ui("width")
        edit_crop_form(CropForm(width=640), ui)
        ui.ask_text.assert_called_once_with("幅 を再入力してください", default="640")

    def test_height_prompt_uses_japanese_label(self):
        ui = self._make_ui("height")
        edit_crop_form(CropForm(height=360), ui)
        ui.ask_text.assert_called_once_with("高さ を再入力してください", default="360")

    def test_x_prompt_uses_japanese_label(self):
        ui = self._make_ui("x")
        edit_crop_form(CropForm(x=0), ui)
        ui.ask_text.assert_called_once_with("X座標 を再入力してください", default="0")

    def test_y_prompt_uses_japanese_label(self):
        ui = self._make_ui("y")
        edit_crop_form(CropForm(y=0), ui)
        ui.ask_text.assert_called_once_with("Y座標 を再入力してください", default="0")


class TestCollectCropInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "対象の動画ファイルを入力してください",
        "クロップ幅を入力してください（ピクセル）",
        "クロップ高さを入力してください（ピクセル）",
        "X座標（左端からのオフセット）を入力してください",
        "Y座標（上端からのオフセット）を入力してください",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.crop_flow.probe_media_info", return_value=make_media_info())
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
            collect_crop_input(CropForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると順に聞いてFormを返す(self):
        # Arrange
        ui = self.make_ui([self.ws.input_file, "640", "480", "10", "20", self.ws.output()])

        # Act
        form, media_info = collect_crop_input(CropForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(
            form,
            CropForm(input_file=self.ws.input_file, width=640, height=480, x=10, y=20, output_file=self.ws.output()),
        )
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いと幅を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.missing_input], asked=1)

    def test_幅が不正だと高さを聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "abc"], asked=2)

    def test_高さが不正だとX座標を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "640", "1"], asked=3)

    def test_X座標が不正だとY座標を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "640", "480", "-1"], asked=4)

    def test_Y座標が不正だと出力を聞く前にエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, "640", "480", "10", "abc"], asked=5)

    def test_出力ディレクトリが無いと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking(
            [self.ws.input_file, "640", "480", "10", "20", self.ws.output_in_missing_dir], asked=6
        )


class TestValidateCropForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.crop_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> CropForm:
        return replace(
            CropForm(input_file=self.ws.input_file, width=640, height=480, x=10, y=20, output_file=self.ws.output()),
            **overrides,
        )

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_crop_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"width": 1}, "width"),
            ({"width": 7681}, "width"),
            ({"height": 1}, "height"),
            ({"height": 7681}, "height"),
            ({"x": -1}, "x"),
            ({"y": -1}, "y"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir.replace(".mp4", ".mp4")}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_crop_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_crop_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildCropCommandFromForm(unittest.TestCase):
    def test_build_crop_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = CropForm(input_file="in.mp4", width=640, height=480, x=10, y=20, output_file="out.mp4")

        # Act
        command = build_crop_command_from_form(form)

        # Assert
        self.assertEqual(
            command, build_crop_command(input_file="in.mp4", output_file="out.mp4", width=640, height=480, x=10, y=20)
        )

    def test_値が不正だとその項目名がfieldに入る(self):
        # Arrange
        form = CropForm(input_file="in.mp4", width=640, height=480, x=-1, y=20, output_file="out.mp4")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            build_crop_command_from_form(form)

        # Assert
        self.assertEqual(ctx.exception.field, "x")


if __name__ == "__main__":
    unittest.main()
