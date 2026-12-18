"""trim と concat 以外の 12 操作を API から使えることを確かめる（issue #92）。

モックするのは外部プロセスの境界だけ: ffmpeg の実行（api.jobs.run_ffmpeg）と、
CI に ffprobe が無いので ffprobe の実行（ffmpeg.probe.run_ffprobe）。
検証とコマンドの生成は本物を動かす。
"""

import os
import subprocess
import sys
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
from ffmpeg import commands
from ffmpeg.runner import RunResult
from usecases.audio_extract_flow import AudioExtractForm
from usecases.compress_flow import CompressForm
from usecases.convert_flow import ConvertForm
from usecases.crop_flow import CropForm
from usecases.fps_flow import FpsForm
from usecases.gif_flow import GifForm
from usecases.mute_flow import MuteForm
from usecases.resize_flow import ResizeForm
from usecases.rotate_flow import ROTATE_DIRECTIONS, RotateForm
from usecases.speed_flow import SpeedForm
from usecases.thumbnail_flow import ThumbnailForm
from usecases.volume_flow import VolumeForm

DURATION = 12.5
FFPROBE_OUTPUT = {
    "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": str(DURATION)},
    "streams": [
        {"codec_type": "video", "codec_name": "h264", "width": 1920, "height": 1080, "avg_frame_rate": "30/1"},
        {"codec_type": "audio", "codec_name": "aac"},
    ],
}
WAIT_SECONDS = 5.0

FORM_CLASSES = {
    operations.RESIZE: ResizeForm,
    operations.VOLUME: VolumeForm,
    operations.SPEED: SpeedForm,
    operations.FPS: FpsForm,
    operations.COMPRESS: CompressForm,
    operations.THUMBNAIL: ThumbnailForm,
    operations.GIF: GifForm,
    operations.CROP: CropForm,
    operations.ROTATE: RotateForm,
    operations.MUTE: MuteForm,
    operations.CONVERT: ConvertForm,
    operations.AUDIO_EXTRACT: AudioExtractForm,
}

# 操作ごとの (出力ファイル名, 入出力以外の params, 期待するコマンドの作り方)。
# 期待値は ffmpeg/commands.py の build_xxx_command に値を直接渡して作り、Form からの変換を素通りさせない。
CASES = {
    operations.RESIZE: (
        "out.mp4",
        {"width_raw": "640", "height_raw": "360"},
        lambda i, o: commands.build_resize_command(i, o, 640, 360),
    ),
    operations.VOLUME: ("out.mp4", {"volume_raw": "0.5"}, lambda i, o: commands.build_volume_command(i, o, 0.5)),
    operations.SPEED: ("out.mp4", {"speed_raw": "2.0"}, lambda i, o: commands.build_speed_command(i, o, 2.0)),
    operations.FPS: ("out.mp4", {"fps_raw": "24"}, lambda i, o: commands.build_fps_command(i, o, 24.0)),
    operations.COMPRESS: ("out.mp4", {"crf_raw": "28"}, lambda i, o: commands.build_compress_command(i, o, 28)),
    operations.THUMBNAIL: ("out.jpg", {"timestamp_raw": "3"}, lambda i, o: commands.build_thumbnail_command(i, o, 3)),
    operations.GIF: (
        "out.gif",
        {"fps_raw": "12", "width_raw": "320"},
        lambda i, o: commands.build_gif_command(i, o, 12, 320),
    ),
    operations.CROP: (
        "out.mp4",
        {"width": "640", "height": "360", "x": "10", "y": "20"},
        lambda i, o: commands.build_crop_command(i, o, 640, 360, 10, 20),
    ),
    operations.ROTATE: ("out.mp4", {"direction": "hflip"}, lambda i, o: commands.build_rotate_command(i, o, "hflip")),
    operations.MUTE: ("out.mp4", {}, commands.build_mute_command),
    operations.CONVERT: ("out.mov", {}, commands.build_convert_command),
    operations.AUDIO_EXTRACT: ("out.mp3", {}, commands.build_audio_extract_command),
}


class _BasicOperationsTestCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name).resolve() / "root"
        self.root.mkdir()
        self.input = self.root / "in.mp4"
        self.input.write_bytes(b"video")

        for p in (
            patch.dict(os.environ, {ROOT_ENV: str(self.root)}),
            patch("ffmpeg.probe.run_ffprobe", return_value=FFPROBE_OUTPUT),
        ):
            p.start()
            self.addCleanup(p.stop)
        run_ffmpeg = patch(
            "api.jobs.run_ffmpeg", side_effect=lambda command, **_: RunResult(executed=True, command=command)
        )
        self.run_ffmpeg = run_ffmpeg.start()
        self.addCleanup(run_ffmpeg.stop)

        self.client = TestClient(create_app(), base_url="http://127.0.0.1:8000")
        self.addCleanup(self.client.close)

    def params(self, operation: str, **overrides) -> dict:
        output_name, extra, _ = CASES[operation]
        return {
            "input_file": str(self.input),
            **extra,
            "output_file": str(self.root / output_name),
            **overrides,
        }

    def expected_command(self, operation: str) -> list[str]:
        output_name, _, build = CASES[operation]
        return build(str(self.input), str(self.root / output_name))

    def preview(self, operation: str, **overrides):
        return self.client.post(
            f"/api/operations/{operation}/preview", json={"params": self.params(operation, **overrides)}
        )

    def wait_for_terminal(self, job_id: str) -> dict:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            job = self.client.get(f"/api/jobs/{job_id}").json()
            if job["status"] in {"succeeded", "failed", "cancelled"}:
                return job
            time.sleep(0.01)
        self.fail(f"ジョブ {job_id} が終わりませんでした: {job}")

    def assert_field_error(self, res, field: str):
        self.assertEqual(res.status_code, 422, res.text)
        self.assertEqual([e["field"] for e in res.json()["errors"]], [field])


class TestRegistration(_BasicOperationsTestCase):
    def test_12操作すべてが登録されFormが対応している(self):
        for operation, form_class in FORM_CLASSES.items():
            with self.subTest(operation=operation):
                self.assertIs(OPERATION_SPECS[operation].form_class, form_class)

    def test_12操作すべてにFormの既定値がdefaultsとして付く(self):
        # Act
        res = self.client.get("/api/operations")

        # Assert
        by_id = {item["id"]: item for item in res.json()}
        for operation, form_class in FORM_CLASSES.items():
            with self.subTest(operation=operation):
                self.assertEqual(by_id[operation]["defaults"], asdict(form_class()))

    def test_rotateの向きの選択肢が値と表示名でchoicesとして付く(self):
        # Act
        res = self.client.get("/api/operations")

        # Assert
        by_id = {item["id"]: item for item in res.json()}
        self.assertEqual(
            by_id[operations.ROTATE]["choices"],
            {"direction": [{"value": value, "label": label} for value, label in ROTATE_DIRECTIONS.items()]},
        )

    def test_選択肢の無い操作のchoicesは空になる(self):
        # Act
        res = self.client.get("/api/operations")

        # Assert
        by_id = {item["id"]: item for item in res.json()}
        self.assertEqual(by_id[operations.RESIZE]["choices"], {})
        self.assertEqual(by_id[operations.TRIM]["choices"], {})

    def test_operation_specs_basicを先にimportしても循環importにならず登録される(self):
        # Why subprocess: このプロセスでは api.operation_specs がもう読み込まれていて、import の順を試せない。
        code = (
            "import api.operation_specs_basic\n"
            "from api.operation_specs import OPERATION_SPECS\n"
            "assert 'resize' in OPERATION_SPECS and 'trim' in OPERATION_SPECS\n"
        )
        result = subprocess.run(
            [sys.executable, "-c", code], cwd=Path(__file__).parent.parent, capture_output=True, text=True
        )
        self.assertEqual(result.returncode, 0, result.stderr)


class TestPreview(_BasicOperationsTestCase):
    def test_12操作すべてでpreviewが検証済みのffmpegのコマンドを返す(self):
        for operation in CASES:
            with self.subTest(operation=operation):
                # Act
                res = self.preview(operation)

                # Assert
                self.assertEqual(res.status_code, 200, res.text)
                self.assertEqual(res.json()["command"], self.expected_command(operation))
                self.assertFalse(res.json()["output_exists"])
        self.run_ffmpeg.assert_not_called()


class TestExpectedDuration(_BasicOperationsTestCase):
    def _expected_duration(self, operation: str, **overrides) -> float | None:
        return prepare_operation(OPERATION_SPECS[operation], self.params(operation, **overrides)).expected_duration

    def test_speedの予定の長さは元の長さを倍率で割ったものになる(self):
        self.assertEqual(self._expected_duration(operations.SPEED, speed_raw="2.0"), DURATION / 2.0)
        self.assertEqual(self._expected_duration(operations.SPEED, speed_raw="0.5"), DURATION / 0.5)

    def test_thumbnailは一瞬で終わるので予定の長さはNoneになる(self):
        self.assertIsNone(self._expected_duration(operations.THUMBNAIL))

    def test_長さを変えない操作の予定の長さは元の動画の長さになる(self):
        for operation in CASES.keys() - {operations.SPEED, operations.THUMBNAIL}:
            with self.subTest(operation=operation):
                self.assertEqual(self._expected_duration(operation), DURATION)


class TestJobs(_BasicOperationsTestCase):
    def test_12操作すべてでジョブを実行するとpreviewと同じコマンドで成功まで進む(self):
        for operation in CASES:
            with self.subTest(operation=operation):
                # Act
                res = self.client.post("/api/jobs", json={"operation": operation, "params": self.params(operation)})

                # Assert
                self.assertEqual(res.status_code, 202, res.text)
                job = self.wait_for_terminal(res.json()["job_id"])
                self.assertEqual(job["status"], "succeeded")
                self.assertEqual(self.run_ffmpeg.call_args.args[0], self.expected_command(operation))


class TestValidationErrors(_BasicOperationsTestCase):
    def test_値の項目が読めないと422でfieldがその項目名になる(self):
        cases = [
            (operations.RESIZE, "width_raw", "abc"),
            (operations.VOLUME, "volume_raw", ""),
            (operations.SPEED, "speed_raw", "0"),
            (operations.FPS, "fps_raw", "abc"),
            (operations.COMPRESS, "crf_raw", "abc"),
            (operations.GIF, "width_raw", "abc"),
            (operations.CROP, "width", "abc"),
            (operations.CROP, "x", "-1"),
        ]
        for operation, field, value in cases:
            with self.subTest(operation=operation, field=field):
                self.assert_field_error(self.preview(operation, **{field: value}), field)

    def test_thumbnailの秒数が動画の長さを超えると422でfieldがtimestamp_rawになる(self):
        self.assert_field_error(self.preview(operations.THUMBNAIL, timestamp_raw="20"), "timestamp_raw")

    def test_rotateの向きが選択肢に無いと422でfieldがdirectionになる(self):
        self.assert_field_error(self.preview(operations.ROTATE, direction="up"), "direction")

    def test_出力の拡張子が操作に合わないと422でfieldがoutput_fileになる(self):
        cases = [
            (operations.THUMBNAIL, "out.mp4"),
            (operations.GIF, "out.mp4"),
            (operations.AUDIO_EXTRACT, "out.mp4"),
            (operations.CONVERT, "out.mp4"),
        ]
        for operation, output_name in cases:
            with self.subTest(operation=operation):
                res = self.preview(operation, output_file=str(self.root / output_name))
                self.assert_field_error(res, "output_file")

    def test_ほかの操作の項目を送ると422でfieldがその項目名になる(self):
        self.assert_field_error(self.preview(operations.MUTE, volume_raw="1.0"), "volume_raw")

    def test_項目が欠けていると422でfieldがその項目名になる(self):
        params = self.params(operations.RESIZE)
        del params["height_raw"]
        res = self.client.post(f"/api/operations/{operations.RESIZE}/preview", json={"params": params})
        self.assert_field_error(res, "height_raw")

    def test_参照範囲の外の出力は12操作どれでも422でfieldがoutput_fileになる(self):
        outside = self.root.parent / "outside"
        outside.mkdir()
        for operation, (output_name, _, _) in CASES.items():
            with self.subTest(operation=operation):
                res = self.preview(operation, output_file=str(outside / output_name))
                self.assert_field_error(res, "output_file")


if __name__ == "__main__":
    unittest.main()
