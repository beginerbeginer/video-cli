import io
import os
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from pathlib import Path
from unittest.mock import ANY, Mock, patch

from ffmpeg.commands import build_split_command
from shared.errors import ValidationError
from tests.form_test_support import FormWorkspace, asked_prompts, make_media_info, make_ui
from usecases.split_flow import (
    SplitForm,
    build_split_command_from_form,
    build_split_summary,
    collect_split_input,
    edit_split_form,
    handle_split_review,
    list_split_outputs,
    run_split_iteration,
    validate_split_form,
)


class _SplitTestCase(unittest.TestCase):
    """長さ 20 秒の動画があることにする。ffprobe だけを差し替え、ファイルの確認は本物を使う。"""

    def setUp(self):
        self.ws = FormWorkspace()
        self.addCleanup(self.ws.cleanup)
        patcher = patch("usecases.split_flow.probe_media_info", return_value=make_media_info(duration_seconds=20.0))
        self.mock_probe = patcher.start()
        self.addCleanup(patcher.stop)

    def form(self, **overrides) -> SplitForm:
        form = SplitForm(input_file=self.ws.input_file, mode="length", length_raw="6", output_file=self.ws.output())
        return replace(form, **overrides)

    def assert_field_error(self, form: SplitForm, field: str) -> str:
        with self.assertRaises(ValidationError) as ctx:
            validate_split_form(form)
        self.assertEqual(ctx.exception.field, field)
        return str(ctx.exception)


class TestValidateSplitForm(_SplitTestCase):
    def test_正しいFormを渡すと対話なしでMediaInfoが返る(self):
        for form in (self.form(), self.form(mode="count", count_raw="3")):
            with self.subTest(mode=form.mode):
                self.assertEqual(validate_split_form(form), self.mock_probe.return_value)

    def test_項目が不正だとその項目名がfieldに入る(self):
        cases = [
            ({"input_file": ""}, "input_file"),
            ({"input_file": self.ws.missing_input}, "input_file"),
            ({"mode": "size"}, "mode"),
            ({"length_raw": ""}, "length_raw"),
            ({"length_raw": "abc"}, "length_raw"),
            ({"length_raw": "0"}, "length_raw"),
            ({"length_raw": "20"}, "length_raw"),
            ({"mode": "count", "count_raw": ""}, "count_raw"),
            ({"mode": "count", "count_raw": "2.5"}, "count_raw"),
            ({"mode": "count", "count_raw": "1"}, "count_raw"),
            ({"mode": "count", "count_raw": "1000"}, "count_raw"),
            ({"output_file": ""}, "output_file"),
            ({"output_file": self.ws.output_in_missing_dir}, "output_file"),
            ({"output_file": self.ws.output("out")}, "output_file"),
            ({"output_file": self.ws.output("out.webm")}, "output_file"),
        ]
        for overrides, field in cases:
            with self.subTest(overrides=overrides):
                self.assert_field_error(self.form(**overrides), field)

    def test_選んでいない分け方の値は確かめない(self):
        validate_split_form(self.form(count_raw="abc"))
        validate_split_form(self.form(mode="count", count_raw="2", length_raw="abc"))

    def test_長さが分からない動画は分けられないのでinput_fileのエラーになる(self):
        self.mock_probe.return_value = make_media_info(duration_seconds=None)
        self.assertIn("長さ", self.assert_field_error(self.form(), "input_file"))

    def test_999本を超えるときは長さの項目のエラーになる(self):
        self.mock_probe.return_value = make_media_info(duration_seconds=3600.0)
        self.assertIn("999", self.assert_field_error(self.form(length_raw="1"), "length_raw"))

    def test_できる連番のファイルのどれかが入力と同じならoutput_fileのエラーになる(self):
        # segment は出力が入力と同じでも確かめずに書き始め、元の動画を壊す。
        source = self.ws.output("trip_002.mp4")
        Path(source).write_bytes(b"video")
        self.assert_field_error(self.form(input_file=source, output_file=self.ws.output("trip.mp4")), "output_file")

    def test_できる連番のファイルが入力のハードリンクでもエラーになる(self):
        os.link(self.ws.input_file, self.ws.output("trip_001.mp4"))
        self.assert_field_error(self.form(output_file=self.ws.output("trip.mp4")), "output_file")


class TestSplitCommandFromForm(_SplitTestCase):
    def test_長さで分けるときの区切りでコマンドを作る(self):
        form = self.form()
        self.assertEqual(
            build_split_command_from_form(form, make_media_info(duration_seconds=20.0)),
            build_split_command(form.input_file, form.output_file, (6.0, 12.0, 18.0)),
        )

    def test_本数で分けるときの区切りでコマンドを作る(self):
        form = self.form(mode="count", count_raw="4")
        self.assertEqual(
            build_split_command_from_form(form, make_media_info(duration_seconds=20.0)),
            build_split_command(form.input_file, form.output_file, (5.0, 10.0, 15.0)),
        )

    def test_音声のほうが長い動画は映像の長さで分ける(self):
        # 映像が終わったあとの時刻では切れず、予定したファイルができないため。
        media = replace(make_media_info(duration_seconds=20.0), video_end_seconds=12.0)
        self.assertEqual(len(list_split_outputs(self.form(), media)), 2)

    def test_できるファイルの一覧は連番の名前になる(self):
        self.assertEqual(
            list_split_outputs(self.form(), make_media_info(duration_seconds=20.0)),
            [self.ws.output(f"out_00{n}.mp4") for n in (1, 2, 3, 4)],
        )


class TestCollectSplitInput(_SplitTestCase):
    def test_長さで分けるときは入力_分け方_長さ_出力の順に聞く(self):
        ui = make_ui([self.ws.input_file, "6", self.ws.output()])
        ui.ask_menu.return_value = "length"

        form, media_info = collect_split_input(SplitForm(), ui)

        self.assertEqual(
            asked_prompts(ui),
            [
                "対象の動画ファイルを入力してください",
                "1 本の長さを入力してください",
                "出力ファイル名を入力してください",
            ],
        )
        self.assertEqual((form.mode, form.length_raw), ("length", "6"))
        self.assertEqual(form.output_file, self.ws.output())
        self.assertEqual(media_info, self.mock_probe.return_value)

    def test_本数で分けるときは本数を聞く(self):
        ui = make_ui([self.ws.input_file, "3", self.ws.output()])
        ui.ask_menu.return_value = "count"

        form, _ = collect_split_input(SplitForm(), ui)

        self.assertEqual(asked_prompts(ui)[1], "何本に分けるかを入力してください")
        self.assertEqual((form.mode, form.count_raw), ("count", "3"))

    def test_値が不正だと出力を聞く前にエラーになる(self):
        ui = make_ui([self.ws.input_file, "30"])
        ui.ask_menu.return_value = "length"

        with self.assertRaises(ValidationError):
            collect_split_input(SplitForm(), ui)

        self.assertEqual(len(asked_prompts(ui)), 2)

    def test_長さが分からない動画だと分け方を聞く前にエラーになる(self):
        self.mock_probe.return_value = make_media_info(duration_seconds=None)
        ui = make_ui([self.ws.input_file])

        with self.assertRaises(ValidationError):
            collect_split_input(SplitForm(), ui)

        ui.ask_menu.assert_not_called()


class TestBuildSplitSummary(_SplitTestCase):
    def test_本数とできるファイルの名前が分かる(self):
        summary = build_split_summary(self.form(), self.mock_probe.return_value)

        self.assertIn("- 本数: 4 本", summary)
        self.assertIn("out_001.mp4", summary)
        self.assertIn("out_004.mp4", summary)
        self.assertNotIn("すでに", summary)

    def test_連番のファイルが1つでもすでにあれば上書きになると知らせる(self):
        Path(self.ws.output("out_003.mp4")).write_bytes(b"old")

        summary = build_split_summary(self.form(), self.mock_probe.return_value)

        self.assertIn("すでにある 1 個のファイルを上書きします", summary)
        self.assertIn(self.ws.output("out_003.mp4"), summary)


class TestEditSplitForm(_SplitTestCase):
    def test_選んでいる分け方の値だけが修正の候補に出る(self):
        for mode, shown, hidden in (("length", "length_raw", "count_raw"), ("count", "count_raw", "length_raw")):
            with self.subTest(mode=mode):
                ui = make_ui(["9"])
                ui.ask_menu.return_value = shown
                edited = edit_split_form(self.form(mode=mode), ui)

                fields = [field for _label, field in ui.ask_menu.call_args.args[1]]
                self.assertIn(shown, fields)
                self.assertNotIn(hidden, fields)
                self.assertEqual(getattr(edited, shown), "9")

    def test_分け方はメニューから選び直す(self):
        ui = Mock()
        ui.ask_menu.side_effect = ["mode", "count"]
        self.assertEqual(edit_split_form(self.form(), ui).mode, "count")


class TestRunSplitIteration(_SplitTestCase):
    def _run(self, action: str):
        ui = make_ui([self.ws.input_file, "6", self.ws.output()])
        ui.ask_menu.side_effect = ["length", action]
        out = io.StringIO()
        with patch("usecases.shared_flow.run_ffmpeg") as run_ffmpeg, redirect_stdout(out):
            result = run_split_iteration(SplitForm(), ui)
        return result, run_ffmpeg, out.getvalue()

    def test_実行を選ぶと確かめた区切りのコマンドを動かし何本できたかを出す(self):
        result, run_ffmpeg, output = self._run("execute")

        self.assertEqual(result.kind, "done")
        run_ffmpeg.assert_called_once_with(
            build_split_command(self.ws.input_file, self.ws.output(), (6.0, 12.0, 18.0)),
            dry_run=False,
            progress_callback=ANY,
        )
        self.assertIn("完了: 4 本", output)

    def test_ドライランを選ぶと実行しない(self):
        _, run_ffmpeg, _ = self._run("dry_run")
        self.assertTrue(run_ffmpeg.call_args.kwargs["dry_run"])

    def test_中止を選ぶと動かさずに終わる(self):
        result, run_ffmpeg, _ = self._run("cancel")
        self.assertEqual(result.kind, "done")
        run_ffmpeg.assert_not_called()

    def test_検証エラーは入力し直しになる(self):
        ui = make_ui([self.ws.missing_input])
        with redirect_stdout(io.StringIO()):
            result = run_split_iteration(SplitForm(), ui)
        self.assertEqual(result.kind, "retry")


class TestHandleSplitReview(unittest.TestCase):
    def test_最初からやり直すと空のFormに戻る(self):
        ui = Mock()
        ui.ask_menu.return_value = "restart"
        result = handle_split_review(SplitForm(input_file="x.mp4"), ui)
        self.assertEqual((result.kind, result.form), ("retry", SplitForm()))


if __name__ == "__main__":
    unittest.main()
