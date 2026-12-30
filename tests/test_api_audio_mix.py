"""入力が 2 種類ある操作（audio_mix）を API から使えることを確かめる（issue #49）。

モックするのは外部プロセスの境界だけ: ffmpeg の実行（api.jobs.run_ffmpeg）と ffprobe の実行。
"""

import os
import tempfile
import time
import unittest
from dataclasses import asdict
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.app import create_app
from api.operation_specs import OPERATION_SPECS, prepare_operation
from api.paths import ROOT_ENV
from domain import operations
from ffmpeg.commands import AudioMixTrack, build_audio_mix_command
from ffmpeg.runner import RunResult
from usecases.audio_mix_flow import AUDIO_MIX_MODES, AudioMixForm

VIDEO_STREAM = {"codec_type": "video", "codec_name": "h264", "width": 640, "height": 360, "avg_frame_rate": "30/1"}
VIDEO_PROBE = {
    "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": "20.0"},
    "streams": [VIDEO_STREAM, {"codec_type": "audio", "codec_name": "aac", "channels": 2}],
}
AUDIO_PROBE = {
    "format": {"format_name": "mp3", "duration": "5.0"},
    "streams": [{"codec_type": "audio", "codec_name": "mp3", "channels": 2}],
}
WAIT_SECONDS = 5.0


class _AudioMixApiTestCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        base = Path(self._tmp.name).resolve()
        self.root = base / "root"
        self.root.mkdir()
        self.outside = base / "outside"
        self.outside.mkdir()
        self.input = self.file(self.root / "in.mp4")
        self.audio = self.file(self.root / "bgm.mp3")
        self.output = self.root / "out.mp4"
        self.audio_probe = AUDIO_PROBE
        for p in (
            patch.dict(os.environ, {ROOT_ENV: str(self.root)}),
            patch("ffmpeg.probe.run_ffprobe", side_effect=self.probe),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.client = TestClient(create_app(), base_url="http://127.0.0.1:8000")
        self.addCleanup(self.client.close)

    def file(self, path: Path) -> Path:
        path.write_bytes(b"data")
        return path

    def probe(self, path: str) -> dict:
        return VIDEO_PROBE if path == str(self.input) else self.audio_probe

    def params(self, **overrides) -> dict:
        return {
            "input_file": str(self.input),
            "audio_file": str(self.audio),
            "mode": "mix",
            "original_volume_raw": "1.0",
            "added_volume_raw": "0.3",
            "output_file": str(self.output),
            **overrides,
        }

    def preview(self, **overrides):
        body = {"params": self.params(**overrides)}
        return self.client.post(f"/api/operations/{operations.AUDIO_MIX}/preview", json=body)

    def submit(self, overwrite: bool = False):
        body = {"operation": operations.AUDIO_MIX, "params": self.params(), "overwrite": overwrite}
        return self.client.post("/api/jobs", json=body)

    def expected(self, original: AudioMixTrack | None) -> list[str]:
        added = AudioMixTrack(0.3, 2)
        return build_audio_mix_command(str(self.input), str(self.audio), str(self.output), 20.0, added, original)

    def assert_field_error(self, res, field: str, status_code: int = 422):
        self.assertEqual(res.status_code, status_code, res.text)
        self.assertEqual([e["field"] for e in res.json()["errors"]], [field])


class TestAudioMixOperation(_AudioMixApiTestCase):
    def test_既定値と付け方の選択肢が付く(self):
        by_id = {item["id"]: item for item in self.client.get("/api/operations").json()}
        operation = by_id[operations.AUDIO_MIX]
        self.assertEqual(operation["group"], operations.GROUP_AUDIO)
        self.assertEqual(operation["defaults"], asdict(AudioMixForm()))
        expected = [{"value": value, "label": label} for value, label in AUDIO_MIX_MODES.items()]
        self.assertEqual(operation["choices"], {"mode": expected})

    def test_進捗に使う長さは出力の長さになる(self):
        prepared = prepare_operation(OPERATION_SPECS[operations.AUDIO_MIX], self.params())
        self.assertEqual(prepared.expected_duration, 20.0)


class TestAudioMixPreview(_AudioMixApiTestCase):
    def test_重ねるコマンドと置き換えるコマンドが返る(self):
        self.assertEqual(self.preview().json()["command"], self.expected(AudioMixTrack(1.0, 2)))
        self.assertEqual(self.preview(mode="replace").json()["command"], self.expected(None))

    def test_音声ファイルの誤りは音声ファイルの項目のエラーになる(self):
        memo = self.file(self.root / "memo.txt")
        outside = self.file(self.outside / "secret.mp3")
        for audio_file in ("", str(self.root / "missing.mp3"), str(memo), str(outside)):
            with self.subTest(audio_file=audio_file):
                self.assert_field_error(self.preview(audio_file=audio_file), "audio_file")

    def test_音声の入っていないファイルは音声ファイルの項目のエラーになる(self):
        self.audio_probe = {"format": AUDIO_PROBE["format"], "streams": [VIDEO_STREAM]}
        self.assert_field_error(self.preview(), "audio_file")

    def test_出力が音声ファイルと同じ実体なら422になる(self):
        os.link(self.audio, self.output)
        self.assert_field_error(self.preview(), "output_file")

    def test_映像を入れられない形式の出力は422になる(self):
        self.assert_field_error(self.preview(output_file=str(self.root / "out.webm")), "output_file")


class TestAudioMixJob(_AudioMixApiTestCase):
    def setUp(self):
        super().setUp()
        run = patch("api.jobs.run_ffmpeg", side_effect=lambda command, **_: RunResult(executed=True, command=command))
        self.run_ffmpeg = run.start()
        self.addCleanup(run.stop)

    def test_実行できて出力があるときは上書きを選ぶまで409になる(self):
        self.output.write_bytes(b"old")
        self.assert_field_error(self.submit(), "output_file", status_code=409)

        res = self.submit(overwrite=True)

        self.assertEqual(res.status_code, 202, res.text)
        deadline = time.monotonic() + WAIT_SECONDS
        while self.client.get(f"/api/jobs/{res.json()['job_id']}").json()["status"] != "succeeded":
            self.assertLess(time.monotonic(), deadline, "ジョブが終わりませんでした")
            time.sleep(0.01)
        self.assertEqual(self.run_ffmpeg.call_args.args[0], self.expected(AudioMixTrack(1.0, 2)))


if __name__ == "__main__":
    unittest.main()
