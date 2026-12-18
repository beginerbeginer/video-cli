import unittest
from dataclasses import replace
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import ROTATE_FILTERS, build_rotate_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.flow_result import FlowResult
from usecases.rotate_flow import (
    ROTATE_DIRECTIONS,
    RotateForm,
    build_rotate_command_from_form,
    collect_rotate_input,
    execute_rotate,
    handle_rotate_review,
    run_rotate_iteration,
    validate_rotate_form,
)


class TestHandleRotateReview(unittest.TestCase):
    def test_cancel(self):
        form = RotateForm()
        ui = Mock()
        ui.ask_menu.return_value = "cancel"
        result = handle_rotate_review(form, ui)
        self.assertEqual(result.kind, "done")

    def test_restart(self):
        form = RotateForm(input_file="in.mp4", direction="left90", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_rotate_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, RotateForm())

    def test_execute(self):
        form = RotateForm(input_file="in.mp4", direction="right90", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "execute"
        result = handle_rotate_review(form, ui)
        self.assertEqual(result.kind, "execute")

    def test_dry_run(self):
        form = RotateForm(input_file="in.mp4", direction="hflip", output_file="out.mp4")
        ui = Mock()
        ui.ask_menu.return_value = "dry_run"
        result = handle_rotate_review(form, ui)
        self.assertEqual(result.kind, "dry_run")

    @patch("usecases.rotate_flow.edit_rotate_form")
    def test_edit(self, mock_edit):
        form = RotateForm(input_file="in.mp4", direction="right90", output_file="out.mp4")
        edited = RotateForm(input_file="in.mp4", direction="left90", output_file="out.mp4")
        mock_edit.return_value = edited
        ui = Mock()
        ui.ask_menu.return_value = "edit"
        result = handle_rotate_review(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, edited)
        mock_edit.assert_called_once_with(form, ui)


class TestExecuteRotate(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.rotate_flow.build_rotate_command")
    def test_runs_command(self, mock_build, mock_run_ffmpeg):
        form = RotateForm(input_file="in.mp4", direction="right90", output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_rotate(form)
        mock_build.assert_called_once_with(input_file="in.mp4", output_file="out.mp4", direction="right90")
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.rotate_flow.build_rotate_command")
    def test_dry_run(self, mock_build, mock_run_ffmpeg):
        form = RotateForm(input_file="in.mp4", direction="hflip", output_file="out.mp4")
        mock_build.return_value = ["ffmpeg", "..."]
        execute_rotate(form, dry_run=True)
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)


class TestRunRotateIteration(unittest.TestCase):
    @patch("usecases.rotate_flow.collect_rotate_input")
    @patch("usecases.rotate_flow.build_rotate_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.rotate_flow.execute_rotate")
    def test_execute_path(self, mock_execute, mock_review, mock_summary, mock_collect):
        form = RotateForm()
        updated = RotateForm(input_file="in.mp4", direction="right90", output_file="out.mp4")
        mock_collect.return_value = (updated, object())
        mock_summary.return_value = "summary"
        mock_review.return_value = FlowResult(kind="execute", form=updated)
        ui = Mock()
        result = run_rotate_iteration(form, ui)
        self.assertEqual(result.kind, "done")
        mock_execute.assert_called_once_with(updated, dry_run=False)

    @patch("usecases.rotate_flow.collect_rotate_input")
    def test_validation_error_returns_retry(self, mock_collect):
        from shared.errors import ValidationError

        form = RotateForm(input_file="in.mp4", direction="right90", output_file="out.mp4")
        mock_collect.side_effect = ValidationError("bad")
        ui = Mock()
        result = run_rotate_iteration(form, ui)
        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


class TestCollectRotateInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = ["対象の動画ファイルを入力してください", "出力ファイル名を入力してください"]

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.rotate_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def make_ui(self, answers: list[str]):
        ui = make_ui(answers)
        ui.ask_menu.return_value = "hflip"
        return ui

    def assert_fails_after_asking(self, answers: list[str], asked: int) -> None:
        # Arrange
        ui = self.make_ui(answers)

        # Act
        with self.assertRaises(ValidationError):
            collect_rotate_input(RotateForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])

    def test_正しく答えると順に聞いてFormを返す(self):
        # Arrange
        ui = self.make_ui([self.ws.input_file, self.ws.output()])

        # Act
        form, media_info = collect_rotate_input(RotateForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(
            form, RotateForm(input_file=self.ws.input_file, direction="hflip", output_file=self.ws.output())
        )
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_入力ファイルが無いと方向を聞く前にエラーになる(self):
        # Arrange
        ui = self.make_ui([self.ws.missing_input])

        # Act
        with self.assertRaises(ValidationError):
            collect_rotate_input(RotateForm(), ui)

        # Assert
        ui.ask_menu.assert_not_called()

    def test_出力ディレクトリが無いと出力を聞いたあとでエラーになる(self):
        self.assert_fails_after_asking([self.ws.input_file, self.ws.output_in_missing_dir], asked=2)

    def test_方向の選択肢は今までと同じ表示名と順番で出す(self):
        # Arrange
        ui = self.make_ui([self.ws.input_file, self.ws.output()])

        # Act
        collect_rotate_input(RotateForm(), ui)

        # Assert
        ui.ask_menu.assert_called_once_with(
            "",
            [
                ("右に90°回転（スマホ縦動画に多い）", "right90"),
                ("左に90°回転", "left90"),
                ("180°回転", "rot180"),
                ("左右反転（水平）", "hflip"),
                ("上下反転（垂直）", "vflip"),
            ],
        )


class TestValidateRotateForm(unittest.TestCase):
    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        (self.ws.root / "in.txt").write_text("")
        patcher = patch("usecases.rotate_flow.probe_media_info", return_value=make_media_info())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> RotateForm:
        return replace(
            RotateForm(input_file=self.ws.input_file, direction="left90", output_file=self.ws.output()), **overrides
        )

    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        # Act
        media_info = validate_rotate_form(self.valid_form())

        # Assert
        self.assertEqual(media_info, self.mock_probe.return_value)
        self.mock_probe.assert_called_once_with(self.ws.input_file)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"input_file": str(self.ws.root / "in.txt")}, "input_file"),
            ({"direction": ""}, "direction"),
            ({"direction": "diagonal"}, "direction"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir.replace(".mp4", ".mp4")}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_rotate_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとfieldはinput_fileになる(self):
        # Arrange
        self.mock_probe.side_effect = ValidationError("ffprobe でメディア情報を取得できませんでした")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_rotate_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_file")


class TestBuildRotateCommandFromForm(unittest.TestCase):
    def test_build_rotate_commandを直接呼んだときと同じコマンドが返る(self):
        # Arrange
        form = RotateForm(input_file="in.mp4", direction="vflip", output_file="out.mp4")

        # Act
        command = build_rotate_command_from_form(form)

        # Assert
        self.assertEqual(command, build_rotate_command(input_file="in.mp4", output_file="out.mp4", direction="vflip"))

    def test_値が不正だとその項目名がfieldに入る(self):
        # Arrange
        form = RotateForm(input_file="in.mp4", direction="diagonal", output_file="out.mp4")

        # Act
        with self.assertRaises(ValidationError) as ctx:
            build_rotate_command_from_form(form)

        # Assert
        self.assertEqual(ctx.exception.field, "direction")


class TestRotateDirections(unittest.TestCase):
    def test_向きの一覧はROTATE_FILTERSのキーと同じ順で表示名を持つ(self):
        self.assertEqual(list(ROTATE_DIRECTIONS), list(ROTATE_FILTERS))

    def test_向きの表示名はレビュー画面と同じ(self):
        self.assertEqual(
            ROTATE_DIRECTIONS,
            {
                "right90": "右に90°回転",
                "left90": "左に90°回転",
                "rot180": "180°回転",
                "hflip": "左右反転（水平）",
                "vflip": "上下反転（垂直）",
            },
        )


if __name__ == "__main__":
    unittest.main()
