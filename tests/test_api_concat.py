import json
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.app import create_app
from api.paths import ROOT_ENV
from domain import operations
from ffmpeg.runner import ProgressInfo, RunResult
from shared.errors import FfmpegCancelledError, FfmpegExecutionError


def _ffprobe_output(width=1920, height=1080, rate="30/1", duration="10", audio=True) -> dict:
    streams = [{"codec_type": "video", "codec_name": "h264", "width": width, "height": height, "avg_frame_rate": rate}]
    if audio:
        streams.append({"codec_type": "audio", "codec_name": "aac"})
    return {"format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": duration}, "streams": streams}


WAIT_SECONDS = 5.0
TERMINAL = {"succeeded", "failed", "cancelled"}


class _ConcatApiTestCase(unittest.TestCase):
    """root/ を参照範囲にし、a.mp4・b.mp4・c.mp4 を置く。範囲外に outside/ を置く。

    モックするのは外部プロセスの境界だけ: ffmpeg の実行（api.jobs.run_ffmpeg）と ffprobe の実行。
    ffprobe の結果はファイル名ごとに self.probes で変えられる。
    """

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        base = Path(self._tmp.name).resolve()
        self.root = base / "root"
        self.outside = base / "outside"
        self.root.mkdir()
        self.outside.mkdir()
        (self.outside / "secret.mp4").write_bytes(b"secret")
        self.inputs = []
        for name in ("a.mp4", "b.mp4", "c.mp4"):
            path = self.root / name
            path.write_bytes(b"video")
            self.inputs.append(path)
        self.output = self.root / "merged.mp4"
        self.probes: dict[str, dict] = {}

        def run_ffprobe(file_path):
            return self.probes.get(Path(file_path).name, _ffprobe_output())

        for p in (
            patch.dict(os.environ, {ROOT_ENV: str(self.root)}),
            patch("ffmpeg.probe.run_ffprobe", side_effect=run_ffprobe),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.run_ffmpeg = self._patch_run_ffmpeg(lambda command, **_: RunResult(executed=True, command=command))

        self.client = TestClient(create_app(), base_url="http://127.0.0.1:8000")
        self.addCleanup(self.client.close)

    def _patch_run_ffmpeg(self, side_effect):
        p = patch("api.jobs.run_ffmpeg", side_effect=side_effect)
        mock = p.start()
        self.addCleanup(p.stop)
        return mock

    def params(self, **overrides) -> dict:
        return {"input_files": [str(p) for p in self.inputs[:2]], "output_file": str(self.output), **overrides}

    def preview(self, **overrides):
        return self.client.post(
            f"/api/operations/{operations.CONCAT}/preview", json={"params": self.params(**overrides)}
        )

    def submit(self, overwrite: bool | None = None, **overrides):
        body = {"operation": operations.CONCAT, "params": self.params(**overrides)}
        if overwrite is not None:
            body["overwrite"] = overwrite
        return self.client.post("/api/jobs", json=body)

    def submit_ok(self, **kwargs) -> str:
        res = self.submit(**kwargs)
        self.assertEqual(res.status_code, 202, res.text)
        return res.json()["job_id"]

    def wait_for(self, job_id: str, statuses: set[str]) -> dict:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            job = self.client.get(f"/api/jobs/{job_id}").json()
            if job["status"] in statuses:
                return job
            time.sleep(0.01)
        self.fail(f"ジョブ {job_id} が {statuses} になりませんでした: {job}")

    def assert_field_error(self, res, field: str, status_code: int = 422):
        self.assertEqual(res.status_code, status_code, res.text)
        self.assertEqual([e["field"] for e in res.json()["errors"]], [field])

    def record_list_file(self, then=None):
        """ffmpeg に渡ったリストファイルのパスと、実行中に読めた中身を記録する。"""
        seen: dict = {}

        def run(command, **kwargs):
            list_file = Path(command[command.index("-i") + 1])
            seen["command"] = command
            seen["path"] = list_file
            seen["content"] = list_file.read_text(encoding="utf-8")
            if then is not None:
                return then(command, **kwargs)
            return RunResult(executed=True, command=command)

        self.run_ffmpeg.side_effect = run
        return seen


class TestConcatPreview(_ConcatApiTestCase):
    def test_互換があればコピーで結合するコマンドになる(self):
        # Act
        res = self.preview()

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        command = res.json()["command"]
        self.assertEqual(command[command.index("-c") + 1], "copy")
        self.assertEqual(command[-1], str(self.output))
        self.run_ffmpeg.assert_not_called()

    def test_互換が無ければ再エンコードで結合するコマンドになる(self):
        # Arrange
        self.probes["b.mp4"] = _ffprobe_output(width=1280, height=720)

        # Act
        res = self.preview()

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        command = res.json()["command"]
        self.assertNotIn("copy", command)
        self.assertEqual(command[command.index("-c:v") + 1], "libx264")

    def test_previewではリストファイルを作らない(self):
        # Arrange
        before = set(Path(tempfile.gettempdir()).glob("video_cli_concat_*"))

        # Act
        res = self.preview()

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(set(Path(tempfile.gettempdir()).glob("video_cli_concat_*")), before)
        command = res.json()["command"]
        self.assertFalse(Path(command[command.index("-i") + 1]).exists())

    def test_入力が1本だけなら422でfieldがinput_filesになる(self):
        # Act
        res = self.preview(input_files=[str(self.inputs[0])])

        # Assert
        self.assert_field_error(res, "input_files")

    def test_入力が配列でなければ422でfieldがinput_filesになる(self):
        # Act
        res = self.preview(input_files=str(self.inputs[0]))

        # Assert
        self.assert_field_error(res, "input_files")

    def test_存在しない入力は422でfieldがその番号の入力になる(self):
        # Act
        res = self.preview(input_files=[str(self.inputs[0]), str(self.root / "missing.mp4")])

        # Assert
        self.assert_field_error(res, "input_files.1")

    def test_CLI用のcount_rawは受け付けない(self):
        # Act
        res = self.preview(count_raw="2")

        # Assert
        self.assert_field_error(res, "count_raw")


class TestConcatPathSafety(_ConcatApiTestCase):
    def test_参照範囲の外の入力が1つでもあれば422でfieldがその番号の入力になり中身を漏らさない(self):
        # Act
        res = self.preview(input_files=[str(self.inputs[0]), str(self.inputs[1]), str(self.outside / "secret.mp4")])

        # Assert
        self.assert_field_error(res, "input_files.2")
        self.assertNotIn("outside", res.text)

    def test_参照範囲の外の入力はジョブにもならない(self):
        # Act
        res = self.submit(input_files=[str(self.outside / "secret.mp4"), str(self.inputs[0])])

        # Assert
        self.assert_field_error(res, "input_files.0")
        self.run_ffmpeg.assert_not_called()

    def test_参照範囲の外の出力は422でfieldがoutput_fileになる(self):
        # Act
        res = self.preview(output_file=str(self.outside / "merged.mp4"))

        # Assert
        self.assert_field_error(res, "output_file")

    def test_出力が2本目の入力と同じなら422でfieldがoutput_fileになる(self):
        # Act
        res = self.submit(output_file=str(self.inputs[1]), overwrite=True)

        # Assert
        self.assert_field_error(res, "output_file")
        self.run_ffmpeg.assert_not_called()

    def test_出力がどれかの入力のハードリンクなら同じ実体として拒否される(self):
        # Arrange
        link = self.root / "link.mp4"
        os.link(self.inputs[1], link)

        # Act
        res = self.submit(output_file=str(link), overwrite=True)

        # Assert
        self.assert_field_error(res, "output_file")

    def test_ハイフンで始まる相対パスの入力はどれも絶対パスにしてから使われる(self):
        # Arrange
        for name in ("-a.mp4", "-b.mp4"):
            (self.root / name).write_bytes(b"video")
        cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, cwd)
        seen = self.record_list_file()

        # Act
        job = self.wait_for(self.submit_ok(input_files=["-a.mp4", "-b.mp4"], output_file="-out.mp4"), TERMINAL)

        # Assert
        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(seen["command"][-1], str(self.root / "-out.mp4"))
        self.assertIn(f"file '{self.root / '-a.mp4'}'", seen["content"])
        self.assertIn(f"file '{self.root / '-b.mp4'}'", seen["content"])


class TestConcatJob(_ConcatApiTestCase):
    def test_実行中はリストファイルがあり成功したら消える(self):
        # Arrange
        seen = self.record_list_file()

        # Act
        job = self.wait_for(self.submit_ok(), TERMINAL)

        # Assert
        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(seen["content"], f"file '{self.inputs[0]}'\nfile '{self.inputs[1]}'\n")
        self.assertFalse(seen["path"].exists())

    def test_ffmpegが失敗してもリストファイルは消える(self):
        # Arrange
        def fail(command, **_):
            raise FfmpegExecutionError("FFmpeg の実行に失敗しました。", detail="boom")

        seen = self.record_list_file(then=fail)

        # Act
        job = self.wait_for(self.submit_ok(), TERMINAL)

        # Assert
        self.assertEqual(job["status"], "failed")
        self.assertFalse(seen["path"].exists())

    def test_想定外の例外でもリストファイルは消える(self):
        # Arrange
        def crash(command, **_):
            raise RuntimeError("unexpected")

        seen = self.record_list_file(then=crash)

        # Act
        job = self.wait_for(self.submit_ok(), TERMINAL)

        # Assert
        self.assertEqual(job["status"], "failed")
        self.assertFalse(seen["path"].exists())

    def test_キャンセルしてもリストファイルは消える(self):
        # Arrange
        started = threading.Event()

        def block_until_cancel(command, cancel_event=None, **_):
            started.set()
            if not cancel_event.wait(WAIT_SECONDS):
                raise AssertionError("キャンセルされませんでした")
            raise FfmpegCancelledError("FFmpeg の実行はキャンセルされました。")

        seen = self.record_list_file(then=block_until_cancel)
        job_id = self.submit_ok()
        self.assertTrue(started.wait(WAIT_SECONDS))
        self.assertTrue(seen["path"].exists())

        # Act
        self.client.post(f"/api/jobs/{job_id}/cancel", json={})
        job = self.wait_for(job_id, TERMINAL)

        # Assert
        self.assertEqual(job["status"], "cancelled")
        self.assertFalse(seen["path"].exists())

    def test_互換が無ければ再エンコードのコマンドで実行される(self):
        # Arrange
        self.probes["b.mp4"] = _ffprobe_output(rate="25/1")
        seen = self.record_list_file()

        # Act
        self.wait_for(self.submit_ok(), TERMINAL)

        # Assert
        self.assertEqual(seen["command"][seen["command"].index("-c:v") + 1], "libx264")

    def test_進捗は入力の長さの合計に対する割合になる(self):
        # Arrange
        self.probes["a.mp4"] = _ffprobe_output(duration="10")
        self.probes["b.mp4"] = _ffprobe_output(duration="30")

        def run(command, progress_callback=None, **_):
            progress_callback(ProgressInfo(out_time_seconds=10.0, speed="1x"))
            return RunResult(executed=True, command=command)

        self.run_ffmpeg.side_effect = run

        # Act
        job_id = self.submit_ok()
        self.wait_for(job_id, TERMINAL)
        events = self.client.get(f"/api/jobs/{job_id}/events").text

        # Assert
        progress = [json.loads(line[len("data: ") :]) for line in events.splitlines() if '"percent"' in line]
        self.assertEqual(progress[0]["percent"], 25.0)

    def test_出力がすでにありoverwriteが無ければ409でジョブは作られない(self):
        # Arrange
        self.output.write_bytes(b"old")

        # Act
        res = self.submit()

        # Assert
        self.assert_field_error(res, "output_file", status_code=409)
        self.run_ffmpeg.assert_not_called()


class TestConcatDefaults(_ConcatApiTestCase):
    def test_concatのdefaultsはAPIで受け付ける項目だけになる(self):
        # Act
        res = self.client.get("/api/operations")

        # Assert
        by_id = {item["id"]: item for item in res.json()}
        self.assertEqual(
            by_id[operations.CONCAT]["defaults"], {"input_files": [], "output_file": "./output-merged.mp4"}
        )


class TestConcatCheck(_ConcatApiTestCase):
    def check(self, input_files):
        return self.client.post("/api/concat/check", json={"input_files": input_files})

    def test_すべて互換があればcopyで違いは空になる(self):
        # Act
        res = self.check([str(p) for p in self.inputs])

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertTrue(body["compatible"])
        self.assertEqual(body["strategy"], "copy")
        self.assertEqual(body["differences"], [])
        self.assertIsNone(body["target"])
        self.assertEqual(body["removable_to_copy"], [])
        self.assertIn("互換あり", body["report"])
        self.assertEqual([m["path"] for m in body["media"]], [str(p) for p in self.inputs])
        self.assertEqual(body["media"][0]["video"]["width"], 1920)

    def test_1本だけ解像度とfpsが違えばその2件と外せばよいindexとそろえ先が返る(self):
        # Arrange
        self.probes["b.mp4"] = _ffprobe_output(width=1080, height=1920, rate="25/1")

        # Act
        res = self.check([str(p) for p in self.inputs])

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertFalse(body["compatible"])
        self.assertEqual(body["strategy"], "reencode")
        self.assertEqual(
            body["differences"],
            [
                {
                    "index": 1,
                    "path": str(self.inputs[1]),
                    "field": "resolution",
                    "value": "1080x1920",
                    "expected": "1920x1080",
                },
                {"index": 1, "path": str(self.inputs[1]), "field": "fps", "value": "25", "expected": "30"},
            ],
        )
        self.assertEqual(body["removable_to_copy"], [1])
        self.assertEqual(
            body["target"], {"video_codec": "h264", "resolution": "1920x1080", "fps": "30", "audio_codec": "aac"}
        )

    def test_回転だけが違えばreencodeになり違いが返る(self):
        # Arrange
        upside_down = _ffprobe_output()
        upside_down["streams"][0]["side_data_list"] = [{"rotation": 180}]
        self.probes["b.mp4"] = upside_down

        # Act
        body = self.check([str(p) for p in self.inputs]).json()

        # Assert
        self.assertEqual(body["strategy"], "reencode")
        self.assertEqual(
            body["differences"],
            [{"index": 1, "path": str(self.inputs[1]), "field": "rotation", "value": "180", "expected": "0"}],
        )
        self.assertEqual(body["removable_to_copy"], [1])

    def test_音声が無いファイルがあるとhas_audioの違いが出る(self):
        # Arrange
        self.probes["c.mp4"] = _ffprobe_output(audio=False)

        # Act
        body = self.check([str(p) for p in self.inputs]).json()

        # Assert
        self.assertEqual([(d["index"], d["field"]) for d in body["differences"]], [(2, "has_audio")])

    def test_2本以上が違えば外せばよいファイルは無い(self):
        # Arrange
        self.probes["b.mp4"] = _ffprobe_output(width=1280, height=720)
        self.probes["c.mp4"] = _ffprobe_output(rate="25/1")

        # Act
        body = self.check([str(p) for p in self.inputs]).json()

        # Assert
        self.assertEqual(body["removable_to_copy"], [])

    def test_参照範囲の外の入力が1つでもあれば422でfieldがその番号の入力になる(self):
        # Act
        res = self.check([str(self.inputs[0]), str(self.outside / "secret.mp4")])

        # Assert
        self.assert_field_error(res, "input_files.1")
        self.assertNotIn("outside", res.text)

    def test_存在しない入力は422でfieldがその番号の入力になる(self):
        # Act
        res = self.check([str(self.inputs[0]), str(self.root / "missing.mp4")])

        # Assert
        self.assert_field_error(res, "input_files.1")

    def test_入力が1本だけなら422でfieldがinput_filesになる(self):
        # Act
        res = self.check([str(self.inputs[0])])

        # Assert
        self.assert_field_error(res, "input_files")

    def test_OpenAPIにレスポンスの項目が載る(self):
        # Act
        schema = self.client.get("/openapi.json").json()

        # Assert
        response_ref = schema["paths"]["/api/concat/check"]["post"]["responses"]["200"]["content"]["application/json"][
            "schema"
        ]["$ref"]
        properties = schema["components"]["schemas"][response_ref.rsplit("/", 1)[-1]]["properties"]
        self.assertLessEqual(
            {"compatible", "report", "media", "strategy", "differences", "target", "removable_to_copy"},
            set(properties),
        )


if __name__ == "__main__":
    unittest.main()
