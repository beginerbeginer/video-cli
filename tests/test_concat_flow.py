import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import ANY, MagicMock, Mock, patch

from ffmpeg.commands import build_concat_copy_command, build_concat_list_content, build_concat_reencode_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.concat_flow import (
    ConcatForm,
    build_concat_command_from_form,
    collect_concat_input,
    execute_concat,
    open_concat_list_file,
    run_concat_iteration,
    validate_concat_form,
)
from usecases.flow_result import FlowResult

MEDIA_INFOS = [make_media_info("a.mp4"), make_media_info("b.mp4")]


class TestExecuteConcat(unittest.TestCase):
    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.concat_flow.choose_concat_strategy")
    @patch("usecases.concat_flow.create_concat_list_file")
    def test_execute_concat_uses_strategy_and_runs_ffmpeg(
        self,
        mock_create_concat_list_file,
        mock_choose_concat_strategy,
        mock_run_ffmpeg,
    ):
        form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )

        mock_create_concat_list_file.return_value.__enter__ = MagicMock(return_value="/tmp/list.txt")
        mock_create_concat_list_file.return_value.__exit__ = MagicMock(return_value=False)

        strategy = MagicMock()
        strategy.build.return_value = ["ffmpeg", "..."]
        mock_choose_concat_strategy.return_value = strategy

        mock_result = MagicMock()
        mock_result.executed = True
        mock_run_ffmpeg.return_value = mock_result

        execute_concat(form, MEDIA_INFOS, compatible=True)

        mock_create_concat_list_file.assert_called_once_with(["a.mp4", "b.mp4"])
        mock_choose_concat_strategy.assert_called_once_with(True)
        strategy.build.assert_called_once_with(MEDIA_INFOS, "/tmp/list.txt", "out.mp4")
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=False, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.concat_flow.choose_concat_strategy")
    @patch("usecases.concat_flow.create_concat_list_file")
    def test_execute_concat_dry_run(
        self,
        mock_create_concat_list_file,
        mock_choose_concat_strategy,
        mock_run_ffmpeg,
    ):
        form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )

        mock_create_concat_list_file.return_value.__enter__ = MagicMock(return_value="/tmp/list.txt")
        mock_create_concat_list_file.return_value.__exit__ = MagicMock(return_value=False)

        strategy = MagicMock()
        strategy.build.return_value = ["ffmpeg", "..."]
        mock_choose_concat_strategy.return_value = strategy

        mock_result = MagicMock()
        mock_result.executed = False
        mock_run_ffmpeg.return_value = mock_result

        execute_concat(form, MEDIA_INFOS, compatible=True, dry_run=True)

        mock_create_concat_list_file.assert_called_once_with(["a.mp4", "b.mp4"])
        mock_choose_concat_strategy.assert_called_once_with(True)
        strategy.build.assert_called_once_with(MEDIA_INFOS, "/tmp/list.txt", "out.mp4")
        mock_run_ffmpeg.assert_called_once_with(["ffmpeg", "..."], dry_run=True, progress_callback=ANY)

    @patch("usecases.shared_flow.run_ffmpeg")
    @patch("usecases.concat_flow.choose_concat_strategy")
    @patch("usecases.concat_flow.create_concat_list_file")
    def test_execute_concat_removes_temp_file_even_when_ffmpeg_fails(
        self,
        mock_create_concat_list_file,
        mock_choose_concat_strategy,
        mock_run_ffmpeg,
    ):
        from shared.errors import FfmpegExecutionError

        form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )

        mock_create_concat_list_file.return_value.__enter__ = MagicMock(return_value="/tmp/list.txt")
        mock_create_concat_list_file.return_value.__exit__ = MagicMock(return_value=False)

        strategy = MagicMock()
        strategy.build.return_value = ["ffmpeg", "..."]
        mock_choose_concat_strategy.return_value = strategy

        mock_run_ffmpeg.side_effect = FfmpegExecutionError("failed")

        with self.assertRaises(FfmpegExecutionError):
            execute_concat(form, MEDIA_INFOS, compatible=False)

        mock_create_concat_list_file.return_value.__exit__.assert_called_once()


class TestRunConcatIteration(unittest.TestCase):
    @patch("usecases.concat_flow.collect_concat_input")
    @patch("usecases.concat_flow.build_concat_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.concat_flow.execute_concat")
    def test_run_concat_iteration_execute_path(
        self,
        mock_execute_concat,
        mock_handle_concat_review,
        mock_build_concat_summary,
        mock_collect_concat_input,
    ):
        form = ConcatForm()
        updated_form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )
        media_infos = [object(), object()]

        mock_collect_concat_input.return_value = (updated_form, media_infos, True)
        mock_build_concat_summary.return_value = "summary"
        mock_handle_concat_review.return_value = FlowResult(kind="execute", form=updated_form)

        ui = Mock()
        result = run_concat_iteration(form, ui)

        self.assertEqual(result.kind, "done")
        self.assertEqual(result.form, updated_form)
        mock_execute_concat.assert_called_once_with(updated_form, media_infos, True, dry_run=False)

    @patch("usecases.concat_flow.collect_concat_input")
    @patch("usecases.concat_flow.build_concat_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.concat_flow.execute_concat")
    def test_run_concat_iteration_dry_run_path(
        self,
        mock_execute_concat,
        mock_handle_concat_review,
        mock_build_concat_summary,
        mock_collect_concat_input,
    ):
        form = ConcatForm()
        updated_form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )
        media_infos = [object(), object()]

        mock_collect_concat_input.return_value = (updated_form, media_infos, True)
        mock_build_concat_summary.return_value = "summary"
        mock_handle_concat_review.return_value = FlowResult(kind="dry_run", form=updated_form)

        ui = Mock()
        result = run_concat_iteration(form, ui)

        self.assertEqual(result.kind, "done")
        self.assertEqual(result.form, updated_form)
        mock_execute_concat.assert_called_once_with(updated_form, media_infos, True, dry_run=True)

    @patch("usecases.concat_flow.collect_concat_input")
    @patch("usecases.concat_flow.build_concat_summary")
    @patch("usecases.shared_flow.handle_generic_review")
    @patch("usecases.concat_flow.execute_concat")
    def test_run_concat_iteration_retry_path(
        self,
        mock_execute_concat,
        mock_handle_concat_review,
        mock_build_concat_summary,
        mock_collect_concat_input,
    ):
        form = ConcatForm()
        updated_form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )
        media_infos = [object(), object()]

        mock_collect_concat_input.return_value = (updated_form, media_infos, False)
        mock_build_concat_summary.return_value = "summary"
        mock_handle_concat_review.return_value = FlowResult(kind="retry", form=updated_form)

        ui = Mock()
        result = run_concat_iteration(form, ui)

        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, updated_form)
        mock_execute_concat.assert_not_called()

    @patch("usecases.concat_flow.collect_concat_input")
    def test_run_concat_iteration_validation_error_returns_retry(self, mock_collect_concat_input):
        from shared.errors import ValidationError

        form = ConcatForm(
            count_raw="2",
            input_files=["a.mp4", "b.mp4"],
            output_file="out.mp4",
        )
        mock_collect_concat_input.side_effect = ValidationError("bad input")

        ui = Mock()
        result = run_concat_iteration(form, ui)

        self.assertEqual(result.kind, "retry")
        self.assertEqual(result.form, form)


def make_probe_by_path(**overrides_by_name):
    """入力ごとに MediaInfo を返す probe の代わり。名前を指定したものだけ中身を変える。"""

    def probe(path: str):
        override = overrides_by_name.get(Path(path).name)
        if isinstance(override, Exception):
            raise override
        return override or make_media_info(path=path)

    return probe


class ConcatWorkspace(FormWorkspace):
    def __init__(self) -> None:
        super().__init__()
        self.second_input = str(self.root / "in2.mp4")
        Path(self.second_input).write_bytes(b"")
        (self.root / "in.txt").write_text("")

    @property
    def text_file(self) -> str:
        return str(self.root / "in.txt")


class TestCollectConcatInput(unittest.TestCase):
    """CLI の質問の順番と、エラーを出すタイミングを固定する。"""

    PROMPTS = [
        "何本の動画を結合しますか？",
        "結合する動画ファイル 1 を入力してください",
        "結合する動画ファイル 2 を入力してください",
        "出力ファイル名を入力してください",
    ]

    def setUp(self):
        self.ws = ConcatWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.concat_flow.probe_media_info", side_effect=make_probe_by_path())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def assert_fails_after_asking(self, answers: list[str], asked: int) -> ValidationError:
        # Arrange
        ui = make_ui(answers)

        # Act
        with self.assertRaises(ValidationError) as ctx:
            collect_concat_input(ConcatForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS[:asked])
        return ctx.exception

    def test_正しく答えると本数_各入力_出力の順に聞きFormとMediaInfoと互換性を返す(self):
        # Arrange
        ui = make_ui(["2", self.ws.input_file, self.ws.second_input, self.ws.output()])

        # Act
        form, media_infos, compatible = collect_concat_input(ConcatForm(), ui)

        # Assert
        self.assertEqual(asked_prompts(ui), self.PROMPTS)
        self.assertEqual(
            form,
            ConcatForm(
                count_raw="2", input_files=[self.ws.input_file, self.ws.second_input], output_file=self.ws.output()
            ),
        )
        self.assertEqual([m.path for m in media_infos], [self.ws.input_file, self.ws.second_input])
        self.assertTrue(compatible)

    def test_本数が2未満だと入力ファイルを聞く前にエラーになる(self):
        error = self.assert_fails_after_asking(["1"], asked=1)
        self.assertEqual(error.field, "count_raw")

    def test_入力ファイル1が無いと入力ファイル2を聞く前にエラーになる(self):
        error = self.assert_fails_after_asking(["2", self.ws.missing_input], asked=2)
        self.assertEqual(error.field, "input_files.0")

    def test_入力ファイル2が動画でないと出力を聞く前にエラーになる(self):
        error = self.assert_fails_after_asking(["2", self.ws.input_file, self.ws.text_file], asked=3)
        self.assertEqual(error.field, "input_files.1")

    def test_出力ディレクトリが無いとprobeする前にエラーになる(self):
        self.assert_fails_after_asking(
            ["2", self.ws.input_file, self.ws.second_input, self.ws.output_in_missing_dir], asked=4
        )
        self.mock_probe.assert_not_called()

    def test_probeは出力を聞いたあとで行う(self):
        # Arrange
        self.mock_probe.side_effect = make_probe_by_path(**{"in2.mp4": ValidationError("ffprobe 失敗")})

        # Act
        error = self.assert_fails_after_asking(
            ["2", self.ws.input_file, self.ws.second_input, self.ws.output()], asked=4
        )

        # Assert
        self.assertEqual(error.field, "input_files.1")


class TestValidateConcatForm(unittest.TestCase):
    def setUp(self):
        self.ws = ConcatWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.concat_flow.probe_media_info", side_effect=make_probe_by_path())
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def valid_form(self, **overrides) -> ConcatForm:
        form = ConcatForm(input_files=[self.ws.input_file, self.ws.second_input], output_file=self.ws.output())
        return replace(form, **overrides)

    def test_正しいFormを渡すと対話なしで各入力のMediaInfoと互換性が返る(self):
        # Act
        media_infos, compatible = validate_concat_form(self.valid_form())

        # Assert
        self.assertEqual([m.path for m in media_infos], [self.ws.input_file, self.ws.second_input])
        self.assertTrue(compatible)

    def test_形式の違う入力があると互換性はFalseになる(self):
        # Arrange
        different = make_media_info(path=self.ws.second_input)
        different = replace(different, video=replace(different.video, width=1280, height=720))
        self.mock_probe.side_effect = make_probe_by_path(**{"in2.mp4": different})

        # Act
        _, compatible = validate_concat_form(self.valid_form())

        # Assert
        self.assertFalse(compatible)

    def test_本数はcount_rawではなくinput_filesの長さで決まる(self):
        # Arrange
        three_files = [self.ws.input_file, self.ws.second_input, self.ws.input_file]
        form = self.valid_form(count_raw="abc", input_files=three_files)

        # Act
        media_infos, _ = validate_concat_form(form)

        # Assert
        self.assertEqual(len(media_infos), 3)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_files": []}, "input_files"),
            ({"input_files": [self.ws.input_file]}, "input_files"),
            ({"input_files": ["", self.ws.second_input]}, "input_files.0"),
            ({"input_files": [self.ws.missing_input, self.ws.second_input]}, "input_files.0"),
            ({"input_files": [self.ws.input_file, self.ws.text_file]}, "input_files.1"),
            ({"input_files": [self.ws.input_file, self.ws.second_input, " "]}, "input_files.2"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir}, "output_file"),
        ]
        for overrides, expected_field in cases:
            with self.subTest(overrides=overrides):
                with self.assertRaises(ValidationError) as ctx:
                    validate_concat_form(self.valid_form(**overrides))
                self.assertEqual(ctx.exception.field, expected_field)

    def test_probeに失敗するとその入力の項目名がfieldに入る(self):
        # Arrange
        self.mock_probe.side_effect = make_probe_by_path(**{"in2.mp4": ValidationError("ffprobe 失敗")})

        # Act
        with self.assertRaises(ValidationError) as ctx:
            validate_concat_form(self.valid_form())

        # Assert
        self.assertEqual(ctx.exception.field, "input_files.1")


class TestOpenConcatListFile(unittest.TestCase):
    def test_開いている間だけ入力の一覧を書いたリストファイルがある(self):
        # Arrange
        form = ConcatForm(input_files=["a.mp4", "b.mp4"], output_file="out.mp4")

        # Act
        with open_concat_list_file(form) as concat_list_file:
            content = Path(concat_list_file).read_text(encoding="utf-8")

        # Assert
        self.assertEqual(content, build_concat_list_content(["a.mp4", "b.mp4"]))
        self.assertFalse(Path(concat_list_file).exists())


class TestBuildConcatCommandFromForm(unittest.TestCase):
    def test_互換性があればcopyのコマンドになる(self):
        # Arrange
        form = ConcatForm(input_files=["a.mp4", "b.mp4"], output_file="out.mp4")

        # Act
        command = build_concat_command_from_form(form, MEDIA_INFOS, True, "/tmp/list.txt")

        # Assert
        self.assertEqual(command, build_concat_copy_command("/tmp/list.txt", "out.mp4"))

    def test_互換性が無ければ再エンコードのコマンドになる(self):
        # Arrange
        form = ConcatForm(input_files=["a.mp4", "b.mp4"], output_file="out.mp4")

        # Act
        command = build_concat_command_from_form(form, MEDIA_INFOS, False, "/tmp/list.txt")

        # Assert
        self.assertEqual(command, build_concat_reencode_command(MEDIA_INFOS, "out.mp4"))


if __name__ == "__main__":
    unittest.main()
