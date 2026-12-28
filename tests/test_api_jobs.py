import json
import os
import shlex
import tempfile
import threading
import time
import unittest
from dataclasses import asdict
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.app import create_app
from api.operation_specs import OPERATION_SPECS
from api.paths import ROOT_ENV
from domain import operations
from ffmpeg.runner import ProgressInfo, RunResult
from shared.errors import FfmpegCancelledError, FfmpegExecutionError
from usecases.trim_flow import TrimForm

FFPROBE_OUTPUT = {
    "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": "12.5"},
    "streams": [
        {"codec_type": "video", "codec_name": "h264", "width": 1920, "height": 1080, "avg_frame_rate": "30/1"},
        {"codec_type": "audio", "codec_name": "aac"},
    ],
}

WAIT_SECONDS = 5.0
TERMINAL = {"succeeded", "failed", "cancelled"}


class _JobsApiTestCase(unittest.TestCase):
    """root/ を参照範囲にし、その隣に範囲外の outside/ を置く。

    モックするのは外部プロセスの境界だけ: ffmpeg の実行（api.jobs.run_ffmpeg）と、
    CI に ffprobe が無いので ffprobe の実行（ffmpeg.probe.run_ffprobe）。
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
        self.input = self.root / "in.mp4"
        self.input.write_bytes(b"video")
        self.output = self.root / "out.mp4"

        for p in (
            patch.dict(os.environ, {ROOT_ENV: str(self.root)}),
            patch("ffmpeg.probe.run_ffprobe", return_value=FFPROBE_OUTPUT),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.run_ffmpeg = self._patch_run_ffmpeg(lambda command, **_: RunResult(executed=True, command=command))

        self.app = create_app()
        self.client = TestClient(self.app, base_url="http://127.0.0.1:8000")
        self.addCleanup(self.client.close)

    def _patch_run_ffmpeg(self, side_effect):
        p = patch("api.jobs.run_ffmpeg", side_effect=side_effect)
        mock = p.start()
        self.addCleanup(p.stop)
        return mock

    def params(self, **overrides) -> dict:
        return {
            "input_file": str(self.input),
            "start_raw": "1",
            "end_raw": "5",
            "output_file": str(self.output),
            **overrides,
        }

    def preview(self, **overrides):
        return self.client.post(f"/api/operations/{operations.TRIM}/preview", json={"params": self.params(**overrides)})

    def submit(self, overwrite: bool | None = None, **overrides):
        body = {"operation": operations.TRIM, "params": self.params(**overrides)}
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


def _blocking_until_cancel(started: threading.Event, before_wait=None):
    """キャンセルされるまで ffmpeg が動き続けているふりをする。"""

    def run(command, cancel_event=None, **_):
        if before_wait is not None:
            before_wait(command)
        started.set()
        if not cancel_event.wait(WAIT_SECONDS):
            raise AssertionError("キャンセルされませんでした")
        raise FfmpegCancelledError("FFmpeg の実行はキャンセルされました。")

    return run


class TestOperationsDefaults(_JobsApiTestCase):
    def test_登録済みの操作にはFormの既定値がdefaultsとして付く(self):
        # Act
        res = self.client.get("/api/operations")

        # Assert
        by_id = {item["id"]: item for item in res.json()}
        self.assertEqual(by_id[operations.TRIM]["defaults"], asdict(TrimForm()))

    def test_未登録の操作のdefaultsはnullになる(self):
        # Arrange
        # Why not 未登録の操作を名指しする: 操作の登録が進むと（#92・#93）、未登録の操作が無くなる。
        unregistered = patch.dict(OPERATION_SPECS, clear=True)
        unregistered.start()
        self.addCleanup(unregistered.stop)

        # Act
        res = self.client.get("/api/operations")

        # Assert
        by_id = {item["id"]: item for item in res.json()}
        self.assertIsNone(by_id[operations.CONCAT]["defaults"])


class TestPreview(_JobsApiTestCase):
    def test_正しい入力ならffmpegのコマンドが返り実行はされない(self):
        # Act
        res = self.preview()

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(body["command"][0], "ffmpeg")
        self.assertIn(str(self.input), body["command"])
        self.assertEqual(body["command"][-1], str(self.output))
        self.assertEqual(body["command_text"], shlex.join(body["command"]))
        self.assertFalse(body["output_exists"])
        self.run_ffmpeg.assert_not_called()

    def test_出力ファイルがすでにあるとoutput_existsがtrueになる(self):
        # Arrange
        self.output.write_bytes(b"old")

        # Act
        res = self.preview()

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        self.assertTrue(res.json()["output_exists"])
        self.assertEqual(res.json()["existing_output_files"], [str(self.output)])

    def test_出力が1つの操作のoutput_filesは出力ファイル1つになる(self):
        self.assertEqual(self.preview().json()["output_files"], [str(self.output)])

    def test_終了時間が動画の長さを超えると422でfieldがend_rawになる(self):
        # Act
        res = self.preview(end_raw="20")

        # Assert
        self.assert_field_error(res, "end_raw")

    def test_開始時間が時刻として読めないと422でfieldがstart_rawになる(self):
        # Act
        res = self.preview(start_raw="abc")

        # Assert
        self.assert_field_error(res, "start_raw")

    def test_パラメータが欠けていると422でfieldがその項目名になる(self):
        # Arrange
        params = self.params()
        del params["end_raw"]

        # Act
        res = self.client.post(f"/api/operations/{operations.TRIM}/preview", json={"params": params})

        # Assert
        self.assert_field_error(res, "end_raw")

    def test_知らない項目を送ると422でfieldがその項目名になる(self):
        # Act
        res = self.preview(start_time="1")

        # Assert
        self.assert_field_error(res, "start_time")

    def test_登録されていない操作は404になる(self):
        # Act
        res = self.client.post("/api/operations/no_such_op/preview", json={"params": {}})

        # Assert
        self.assertEqual(res.status_code, 404)


class TestPathSafety(_JobsApiTestCase):
    def test_参照範囲の外の入力は422でfieldがinput_fileになり中身を漏らさない(self):
        # Act
        res = self.preview(input_file=str(self.outside / "secret.mp4"))

        # Assert
        self.assert_field_error(res, "input_file")
        self.assertNotIn("outside", res.text)

    def test_参照範囲の外の出力は422でfieldがoutput_fileになる(self):
        # Act
        res = self.preview(output_file=str(self.outside / "out.mp4"))

        # Assert
        self.assert_field_error(res, "output_file")

    def test_dotdotで参照範囲の外に出る出力も拒否される(self):
        # Act
        res = self.preview(output_file=str(self.root / ".." / "outside" / "out.mp4"))

        # Assert
        self.assert_field_error(res, "output_file")

    def test_参照範囲の外のパスはジョブにもならない(self):
        # Act
        res = self.submit(input_file=str(self.outside / "secret.mp4"))

        # Assert
        self.assert_field_error(res, "input_file")
        self.run_ffmpeg.assert_not_called()

    def test_出力が入力と同じパスなら422でfieldがoutput_fileになる(self):
        # Act
        res = self.submit(output_file=str(self.input), overwrite=True)

        # Assert
        self.assert_field_error(res, "output_file")
        self.run_ffmpeg.assert_not_called()

    def test_出力が入力のハードリンクなら同じ実体として拒否される(self):
        # Arrange
        link = self.root / "link.mp4"
        os.link(self.input, link)

        # Act
        res = self.submit(output_file=str(link), overwrite=True)

        # Assert
        self.assert_field_error(res, "output_file")

    def test_出力が入力と同じ実体でもdotで書き方を変えれば通るわけではない(self):
        # Act
        res = self.preview(output_file=str(self.root / "." / "in.mp4"))

        # Assert
        self.assert_field_error(res, "output_file")

    def test_ハイフンで始まる相対パスは絶対パスにしてからffmpegに渡る(self):
        # Arrange
        (self.root / "-in.mp4").write_bytes(b"video")
        cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, cwd)

        # Act
        res = self.preview(input_file="-in.mp4", output_file="-out.mp4")

        # Assert
        self.assertEqual(res.status_code, 200, res.text)
        command = res.json()["command"]
        self.assertIn(str(self.root / "-in.mp4"), command)
        self.assertEqual(command[-1], str(self.root / "-out.mp4"))
        self.assertNotIn("-in.mp4", command)
        self.assertNotIn("-out.mp4", command)


class TestSubmitJob(_JobsApiTestCase):
    def test_正しい入力なら202でjob_idが返り成功まで進む(self):
        # Act
        job_id = self.submit_ok()
        job = self.wait_for(job_id, TERMINAL)

        # Assert
        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(job["operation"], operations.TRIM)
        self.assertEqual(job["output_file"], str(self.output))
        self.assertIsNone(job["error"])
        self.assertEqual(job["progress"]["percent"], 100.0)

    def test_ffmpegには検証済みのコマンドとcallbackとcancel_eventが渡る(self):
        # Arrange
        expected = self.preview().json()["command"]

        # Act
        self.wait_for(self.submit_ok(), TERMINAL)

        # Assert
        self.run_ffmpeg.assert_called_once()
        args, kwargs = self.run_ffmpeg.call_args
        self.assertEqual(args[0], expected)
        self.assertTrue(callable(kwargs["progress_callback"]))
        self.assertTrue(callable(kwargs["log_callback"]))
        self.assertIsInstance(kwargs["cancel_event"], threading.Event)

    def test_検証エラーなら422でジョブは作られない(self):
        # Act
        res = self.submit(end_raw="20")

        # Assert
        self.assert_field_error(res, "end_raw")
        self.run_ffmpeg.assert_not_called()

    def test_登録されていない操作は404になる(self):
        # Act
        res = self.client.post("/api/jobs", json={"operation": "no_such_op", "params": {}})

        # Assert
        self.assertEqual(res.status_code, 404)

    def test_出力がすでにありoverwriteが無ければ409でジョブは作られない(self):
        # Arrange
        self.output.write_bytes(b"old")

        # Act
        res = self.submit()

        # Assert
        self.assert_field_error(res, "output_file", status_code=409)
        self.assertEqual(
            res.json()["errors"][0]["message"],
            "出力ファイルがすでにあります。上書きするか、別の名前にしてください。",
        )
        self.run_ffmpeg.assert_not_called()
        self.assertEqual(self.output.read_bytes(), b"old")

    def test_出力がすでにありoverwriteがfalseでも409になる(self):
        # Arrange
        self.output.write_bytes(b"old")

        # Act
        res = self.submit(overwrite=False)

        # Assert
        self.assertEqual(res.status_code, 409)

    def test_出力がすでにあってもoverwriteがtrueなら実行される(self):
        # Arrange
        self.output.write_bytes(b"old")

        # Act
        job = self.wait_for(self.submit_ok(overwrite=True), TERMINAL)

        # Assert
        self.assertEqual(job["status"], "succeeded")


class TestJobProgressAndFailure(_JobsApiTestCase):
    def test_進捗は予定の長さに対する出力済みの秒数の割合になる(self):
        # Arrange
        reported = threading.Event()
        release = threading.Event()

        def run(command, progress_callback=None, **_):
            progress_callback(ProgressInfo(out_time_seconds=1.0, speed="2.0x"))
            reported.set()
            release.wait(WAIT_SECONDS)
            return RunResult(executed=True, command=command)

        self._patch_run_ffmpeg(run)
        job_id = self.submit_ok()
        self.assertTrue(reported.wait(WAIT_SECONDS))

        # Act
        job = self.client.get(f"/api/jobs/{job_id}").json()
        release.set()

        # Assert: 1 秒〜5 秒の切り出しなので予定の長さは 4 秒
        self.assertEqual(job["status"], "running")
        self.assertEqual(job["progress"], {"percent": 25.0, "out_time_seconds": 1.0, "speed": "2.0x"})

    def test_ffmpegが失敗するとfailedになりmessageとdetailが返る(self):
        # Arrange
        self._patch_run_ffmpeg(FfmpegExecutionError("FFmpeg の実行に失敗しました。", detail="終了コード: 1"))

        # Act
        job = self.wait_for(self.submit_ok(), TERMINAL)

        # Assert
        self.assertEqual(job["status"], "failed")
        self.assertEqual(job["error"], {"message": "FFmpeg の実行に失敗しました。", "detail": "終了コード: 1"})

    def test_想定外の例外でもfailedになり次のジョブは動く(self):
        # Arrange
        self._patch_run_ffmpeg([OSError("boom"), RunResult(executed=True, command=[])])

        # Act
        first = self.wait_for(self.submit_ok(), TERMINAL)
        second = self.wait_for(self.submit_ok(overwrite=True), TERMINAL)

        # Assert
        self.assertEqual(first["status"], "failed")
        self.assertEqual(second["status"], "succeeded")

    def test_存在しないジョブは404になる(self):
        # Act
        res = self.client.get("/api/jobs/no-such-job")

        # Assert
        self.assertEqual(res.status_code, 404)


class TestCancel(_JobsApiTestCase):
    def test_実行中のジョブをキャンセルするとcancelledになる(self):
        # Arrange
        started = threading.Event()
        self._patch_run_ffmpeg(_blocking_until_cancel(started))
        job_id = self.submit_ok()
        self.assertTrue(started.wait(WAIT_SECONDS))

        # Act
        res = self.client.post(f"/api/jobs/{job_id}/cancel", json={})
        job = self.wait_for(job_id, TERMINAL)

        # Assert
        self.assertEqual(res.status_code, 202)
        self.assertEqual(job["status"], "cancelled")
        self.assertIsNone(job["error"])

    def test_キャンセルすると途中まで書かれた出力ファイルは消される(self):
        # Arrange
        started = threading.Event()
        self._patch_run_ffmpeg(_blocking_until_cancel(started, lambda cmd: Path(cmd[-1]).write_bytes(b"partial")))
        job_id = self.submit_ok()
        self.assertTrue(started.wait(WAIT_SECONDS))

        # Act
        self.client.post(f"/api/jobs/{job_id}/cancel", json={})
        job = self.wait_for(job_id, TERMINAL)

        # Assert
        self.assertFalse(self.output.exists())
        self.assertIsNone(job["output_file"])

    def test_ffmpegが書き始める前にキャンセルされたら元からある出力ファイルは消さない(self):
        # Arrange
        self.output.write_bytes(b"old")
        started = threading.Event()
        self._patch_run_ffmpeg(_blocking_until_cancel(started))
        job_id = self.submit_ok(overwrite=True)
        self.assertTrue(started.wait(WAIT_SECONDS))

        # Act
        self.client.post(f"/api/jobs/{job_id}/cancel", json={})
        self.wait_for(job_id, TERMINAL)

        # Assert
        self.assertEqual(self.output.read_bytes(), b"old")

    def test_待ち行列にあるジョブをキャンセルするとffmpegを動かさずにcancelledになる(self):
        # Arrange
        started = threading.Event()
        run_ffmpeg = self._patch_run_ffmpeg(_blocking_until_cancel(started))
        first = self.submit_ok()
        self.assertTrue(started.wait(WAIT_SECONDS))
        second = self.submit_ok(output_file=str(self.root / "out2.mp4"))

        # Act
        self.client.post(f"/api/jobs/{second}/cancel", json={})
        second_job = self.wait_for(second, TERMINAL)
        self.client.post(f"/api/jobs/{first}/cancel", json={})
        self.wait_for(first, TERMINAL)

        # Assert
        self.assertEqual(second_job["status"], "cancelled")
        self.assertEqual(run_ffmpeg.call_count, 1)

    def test_ffmpegは同時に1つだけ動き後のジョブはqueuedのまま待つ(self):
        # Arrange
        started = threading.Event()
        run_ffmpeg = self._patch_run_ffmpeg(_blocking_until_cancel(started))
        first = self.submit_ok()
        self.assertTrue(started.wait(WAIT_SECONDS))

        # Act
        second = self.submit_ok(output_file=str(self.root / "out2.mp4"))
        time.sleep(0.1)
        second_job = self.client.get(f"/api/jobs/{second}").json()
        for job_id in (second, first):
            self.client.post(f"/api/jobs/{job_id}/cancel", json={})

        # Assert
        self.assertEqual(second_job["status"], "queued")
        self.assertEqual(run_ffmpeg.call_count, 1)

    def test_終わったジョブをキャンセルしても状態は変わらない(self):
        # Arrange
        job_id = self.submit_ok()
        self.wait_for(job_id, TERMINAL)

        # Act
        res = self.client.post(f"/api/jobs/{job_id}/cancel", json={})

        # Assert
        self.assertEqual(res.status_code, 202)
        self.assertEqual(res.json()["status"], "succeeded")

    def test_存在しないジョブのキャンセルは404になる(self):
        # Act
        res = self.client.post("/api/jobs/no-such-job/cancel", json={})

        # Assert
        self.assertEqual(res.status_code, 404)


def _parse_sse(text: str) -> list[tuple[str, dict]]:
    events = []
    for block in text.strip().split("\n\n"):
        fields = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((fields["event"], json.loads(fields["data"])))
    return events


class TestJobEvents(_JobsApiTestCase):
    def test_SSEで状態と標準エラーと進捗が起きた順に流れ終わると閉じる(self):
        # Arrange
        def run(command, progress_callback=None, log_callback=None, **_):
            log_callback("ffmpeg version 7")
            progress_callback(ProgressInfo(out_time_seconds=2.0, speed="1.0x"))
            return RunResult(executed=True, command=command)

        self._patch_run_ffmpeg(run)
        job_id = self.submit_ok()

        # Act
        with self.client.stream("GET", f"/api/jobs/{job_id}/events") as res:
            content_type = res.headers["content-type"]
            events = _parse_sse(res.read().decode())

        # Assert
        self.assertTrue(content_type.startswith("text/event-stream"))
        self.assertEqual(
            events,
            [
                ("status", {"status": "queued"}),
                ("status", {"status": "running"}),
                ("log", {"line": "ffmpeg version 7"}),
                ("progress", {"percent": 50.0, "out_time_seconds": 2.0, "speed": "1.0x"}),
                ("status", {"status": "succeeded", "output_files": []}),
            ],
        )

    def test_キャンセルされたジョブのSSEはcancelledで閉じる(self):
        # Arrange
        started = threading.Event()
        self._patch_run_ffmpeg(_blocking_until_cancel(started))
        job_id = self.submit_ok()
        self.assertTrue(started.wait(WAIT_SECONDS))
        self.client.post(f"/api/jobs/{job_id}/cancel", json={})

        # Act
        with self.client.stream("GET", f"/api/jobs/{job_id}/events") as res:
            events = _parse_sse(res.read().decode())

        # Assert
        self.assertEqual(events[-1], ("status", {"status": "cancelled"}))

    def test_存在しないジョブのSSEは404になる(self):
        # Act
        res = self.client.get("/api/jobs/no-such-job/events")

        # Assert
        self.assertEqual(res.status_code, 404)


class TestJobsWithBuiltFrontend(_JobsApiTestCase):
    def setUp(self):
        super().setUp()
        dist = self.root / "dist"
        dist.mkdir()
        (dist / "index.html").write_text("<html>app</html>")
        self.client = TestClient(create_app(frontend_dist=dist), base_url="http://127.0.0.1:8000")
        self.addCleanup(self.client.close)

    def test_画面を配信していてもジョブのAPIは横取りされない(self):
        # Act
        job_id = self.submit_ok()
        job = self.wait_for(job_id, TERMINAL)
        missing = self.client.get("/api/jobs/no-such-job")

        # Assert
        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(missing.status_code, 404)
        self.assertIn("errors", missing.json())
