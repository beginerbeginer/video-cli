"""出力が複数になる操作（split）を API から使えることを確かめる（issue #48）。

モックするのは外部プロセスの境界だけ: ffmpeg の実行（api.jobs.run_ffmpeg）と ffprobe の実行。
"""

import json
import os
import tempfile
import threading
import time
import unittest
from dataclasses import asdict
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.app import create_app
from api.paths import ROOT_ENV
from domain import operations
from ffmpeg.commands import build_split_command
from ffmpeg.runner import RunResult
from shared.errors import FfmpegCancelledError, FfmpegExecutionError
from usecases.split_flow import SPLIT_MODES, SplitForm

FFPROBE_OUTPUT = {
    "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": "20.0"},
    "streams": [
        {"codec_type": "video", "codec_name": "h264", "width": 640, "height": 360, "avg_frame_rate": "30/1"},
    ],
}
WAIT_SECONDS = 5.0


class _SplitApiTestCase(unittest.TestCase):
    """20 秒の動画を 6 秒ごとに分け、trip_001.mp4〜trip_004.mp4 の 4 本にする。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        base = Path(self._tmp.name).resolve()
        self.root = base / "root"
        self.root.mkdir()
        self.outside = base / "outside"
        self.outside.mkdir()
        self.input = self.root / "in.mp4"
        self.input.write_bytes(b"video")
        self.output = self.root / "trip.mp4"
        self.parts = [self.root / f"trip_00{n}.mp4" for n in (1, 2, 3, 4)]
        for p in (
            patch.dict(os.environ, {ROOT_ENV: str(self.root)}),
            patch("ffmpeg.probe.run_ffprobe", return_value=FFPROBE_OUTPUT),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.client = TestClient(create_app(), base_url="http://127.0.0.1:8000")
        self.addCleanup(self.client.close)

    def patch_ffmpeg(self, run):
        p = patch("api.jobs.run_ffmpeg", side_effect=run)
        self.addCleanup(p.stop)
        return p.start()

    def write_parts(self, count: int):
        """最初の count 本だけを書き出す ffmpeg のふり。"""

        def run(command, **_):
            for part in self.parts[:count]:
                part.write_bytes(b"new video")
            return RunResult(executed=True, command=command)

        return run

    def params(self, **overrides) -> dict:
        return {
            "input_file": str(self.input),
            "mode": "length",
            "length_raw": "6",
            "count_raw": "2",
            "output_file": str(self.output),
            **overrides,
        }

    def preview(self, **overrides):
        return self.client.post(
            f"/api/operations/{operations.SPLIT}/preview", json={"params": self.params(**overrides)}
        )

    def submit(self, overwrite: bool = False, **overrides):
        body = {"operation": operations.SPLIT, "params": self.params(**overrides), "overwrite": overwrite}
        return self.client.post("/api/jobs", json=body)

    def wait_for_terminal(self, job_id: str) -> dict:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            job = self.client.get(f"/api/jobs/{job_id}").json()
            if job["status"] in {"succeeded", "failed", "cancelled"}:
                return job
            time.sleep(0.01)
        self.fail(f"ジョブが終わりませんでした: {job}")

    def run_job(self, **kwargs) -> dict:
        res = self.submit(**kwargs)
        self.assertEqual(res.status_code, 202, res.text)
        return self.wait_for_terminal(res.json()["job_id"])

    def assert_field_error(self, res, field: str, status_code: int = 422):
        self.assertEqual(res.status_code, status_code, res.text)
        self.assertEqual([e["field"] for e in res.json()["errors"]], [field])


class TestSplitOperation(_SplitApiTestCase):
    def test_既定値と分け方の選択肢が付く(self):
        by_id = {item["id"]: item for item in self.client.get("/api/operations").json()}
        split = by_id[operations.SPLIT]
        self.assertEqual(split["group"], operations.GROUP_CUT_JOIN)
        self.assertEqual(split["defaults"], asdict(SplitForm()))
        self.assertEqual(
            split["choices"], {"mode": [{"value": value, "label": label} for value, label in SPLIT_MODES.items()]}
        )


class TestSplitPreview(_SplitApiTestCase):
    def test_コマンドとできるファイルの一覧が返る(self):
        body = self.preview().json()
        self.assertEqual(body["command"], build_split_command(str(self.input), str(self.output), (6.0, 12.0, 18.0)))
        self.assertEqual(body["output_files"], [str(p) for p in self.parts])
        self.assertFalse(body["output_exists"])
        self.assertEqual(body["existing_output_files"], [])

    def test_本数で分けられる(self):
        body = self.preview(mode="count", count_raw="2").json()
        self.assertEqual(body["output_files"], [str(p) for p in self.parts[:2]])

    def test_連番のファイルが1つでもあるとoutput_existsがtrueになりどれかが分かる(self):
        self.parts[2].write_bytes(b"old")
        body = self.preview().json()
        self.assertTrue(body["output_exists"])
        self.assertEqual(body["existing_output_files"], [str(self.parts[2])])

    def test_連番の付かない名前のファイルがあっても上書きにはならない(self):
        self.output.write_bytes(b"old")
        self.assertFalse(self.preview().json()["output_exists"])

    def test_長さの誤りは422でその項目のエラーになる(self):
        self.assert_field_error(self.preview(length_raw="20"), "length_raw")
        self.assert_field_error(self.preview(mode="count", count_raw="1000"), "count_raw")

    def test_連番のファイルのどれかが入力と同じなら422になる(self):
        self.parts[1].write_bytes(b"video")
        self.assert_field_error(self.preview(input_file=str(self.parts[1])), "output_file")

    def test_連番のファイルが参照範囲の外を指すリンクなら422になる(self):
        secret = self.outside / "secret.mp4"
        secret.write_bytes(b"secret")
        self.parts[3].symlink_to(secret)
        self.assert_field_error(self.preview(), "output_file")


class TestSplitJob(_SplitApiTestCase):
    def test_連番のファイルが1つでもあれば409になりどれかが分かる(self):
        self.patch_ffmpeg(self.write_parts(4))
        self.parts[2].write_bytes(b"old")

        res = self.submit()

        self.assert_field_error(res, "output_file", status_code=409)
        self.assertIn("trip_003.mp4", res.json()["errors"][0]["message"])
        self.assertEqual(self.parts[2].read_bytes(), b"old")

    def test_完了するとできたファイルの一覧が返る(self):
        self.patch_ffmpeg(self.write_parts(4))

        job = self.run_job()

        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(job["output_files"], [str(p) for p in self.parts])
        self.assertEqual(job["output_file"], str(self.parts[0]))

    def test_予定より少なくできたときは書いたファイルだけを返す(self):
        # 元からある古いファイルを、このジョブができたものとして見せない。
        self.patch_ffmpeg(self.write_parts(3))
        self.parts[3].write_bytes(b"old")

        job = self.run_job(overwrite=True)

        self.assertEqual(job["output_files"], [str(p) for p in self.parts[:3]])

    def test_SSEの成功の知らせにできたファイルの一覧が付く(self):
        self.patch_ffmpeg(self.write_parts(3))
        job = self.run_job()

        with self.client.stream("GET", f"/api/jobs/{job['id']}/events") as res:
            last = [line for line in res.read().decode().splitlines() if line.startswith("data:")][-1]

        expected = {"status": "succeeded", "output_files": [str(p) for p in self.parts[:3]]}
        self.assertEqual(json.loads(last.removeprefix("data:")), expected)

    def test_待っているあいだは予定のファイルの一覧が返る(self):
        started, release = threading.Event(), threading.Event()
        self.addCleanup(release.set)

        def run(command, **_):
            started.set()
            release.wait(WAIT_SECONDS)
            return RunResult(executed=True, command=command)

        self.patch_ffmpeg(run)
        job_id = self.submit().json()["job_id"]
        self.assertTrue(started.wait(WAIT_SECONDS))

        self.assertEqual(self.client.get(f"/api/jobs/{job_id}").json()["output_files"], [str(p) for p in self.parts])

    def test_失敗したときは途中まで書いたファイルが分かる(self):
        def run(command, **_):
            self.parts[0].write_bytes(b"new")
            raise FfmpegExecutionError("FFmpeg の実行に失敗しました。")

        self.patch_ffmpeg(run)
        job = self.run_job()
        self.assertEqual((job["status"], job["output_files"]), ("failed", [str(self.parts[0])]))

    def test_先頭のファイルができなかったときのoutput_fileは書いたうちの先頭になる(self):
        def run(command, **_):
            self.parts[1].write_bytes(b"new")
            return RunResult(executed=True, command=command)

        self.patch_ffmpeg(run)
        self.assertEqual(self.run_job()["output_file"], str(self.parts[1]))

    def test_キャンセルするとこのジョブが書いたファイルだけが全部消える(self):
        started = threading.Event()

        def run(_command, cancel_event=None, **_):
            for part in self.parts[:2]:
                part.write_bytes(b"new video")
            started.set()
            cancel_event.wait(WAIT_SECONDS)
            raise FfmpegCancelledError("FFmpeg の実行はキャンセルされました。")

        self.patch_ffmpeg(run)
        # 2 本目は書き換えたあと、4 本目はまだ書き換える前に止まる。ほかのファイルも残る。
        self.parts[1].write_bytes(b"old")
        self.parts[3].write_bytes(b"old")
        self.output.write_bytes(b"other")
        job_id = self.submit(overwrite=True).json()["job_id"]
        self.assertTrue(started.wait(WAIT_SECONDS))

        self.client.post(f"/api/jobs/{job_id}/cancel", json={})
        job = self.wait_for_terminal(job_id)

        self.assertEqual((job["status"], job["output_file"], job["output_files"]), ("cancelled", None, []))
        self.assertEqual(sorted(p.name for p in self.root.iterdir()), ["in.mp4", "trip.mp4", "trip_004.mp4"])
        self.assertEqual(self.parts[3].read_bytes(), b"old")


if __name__ == "__main__":
    unittest.main()
