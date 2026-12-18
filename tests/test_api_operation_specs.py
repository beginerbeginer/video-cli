import os
import tempfile
import unittest
from dataclasses import dataclass, fields
from pathlib import Path
from unittest.mock import patch

from pydantic import BaseModel, ConfigDict

from api.jobs import compute_percent
from api.operation_specs import OPERATION_SPECS, OperationSpec, ParamsError, prepare_operation
from api.paths import ROOT_ENV
from shared.errors import ValidationError


class TestRegisteredSpecs(unittest.TestCase):
    def test_登録済みの操作はparams_modelの項目名がFormと同じ(self):
        for operation, spec in OPERATION_SPECS.items():
            with self.subTest(operation=operation):
                self.assertEqual(list(spec.params_model.model_fields), [f.name for f in fields(spec.form_class)])

    def test_登録済みの操作はパスの項目がFormにある(self):
        for operation, spec in OPERATION_SPECS.items():
            with self.subTest(operation=operation):
                form_fields = {f.name for f in fields(spec.form_class)}
                self.assertLessEqual(set(spec.path_fields), form_fields)


@dataclass
class _CopyForm:
    source: str = ""
    destination: str = ""


class _CopyParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: str
    destination: str


# 後から足す操作の代わり。共通の検証が、登録するだけで効くことを確かめる。
_COPY_SPEC = OperationSpec(
    id="copy",
    params_model=_CopyParams,
    form_class=_CopyForm,
    validate=lambda form: None,
    build_command=lambda form: ["ffmpeg", "-i", form.source, form.destination],
    expected_duration=lambda form, _: None,
    input_fields=("source",),
    output_field="destination",
)


class TestPrepareOperationForNewSpec(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "root"
        self.root.mkdir()
        self.source = self.root / "a.mp4"
        self.source.write_bytes(b"video")
        env = patch.dict(os.environ, {ROOT_ENV: str(self.root)})
        env.start()
        self.addCleanup(env.stop)

    def _prepare(self, **params):
        return prepare_operation(
            _COPY_SPEC, {"source": str(self.source), "destination": str(self.root / "b.mp4"), **params}
        )

    def test_範囲外の出力はその操作の出力の項目名でエラーになる(self):
        with self.assertRaises(ValidationError) as ctx:
            self._prepare(destination=str(self.root.parent / "b.mp4"))
        self.assertEqual(ctx.exception.field, "destination")

    def test_入力と同じ出力はその操作の出力の項目名でエラーになる(self):
        with self.assertRaises(ValidationError) as ctx:
            self._prepare(destination=str(self.source))
        self.assertEqual(ctx.exception.field, "destination")

    def test_出力の有無と絶対パス化も共通で行われる(self):
        (self.root / "b.mp4").write_bytes(b"old")
        prepared = self._prepare(destination=str(self.root / "." / "b.mp4"))
        self.assertTrue(prepared.output_exists)
        self.assertEqual(prepared.command[-1], str(self.root / "b.mp4"))

    def test_型の違うparamsは項目ごとのエラーになる(self):
        with self.assertRaises(ParamsError) as ctx:
            prepare_operation(_COPY_SPEC, {"source": 1})
        self.assertEqual([e["field"] for e in ctx.exception.errors], ["source", "destination"])


class TestComputePercent(unittest.TestCase):
    def test_予定の長さに対する割合を小数1桁で返す(self):
        self.assertEqual(compute_percent(1.0, 3.0), 33.3)

    def test_予定の長さを超えても100で止まる(self):
        self.assertEqual(compute_percent(5.0, 4.0), 100.0)

    def test_予定の長さが分からなければNoneを返す(self):
        self.assertIsNone(compute_percent(1.0, None))
        self.assertIsNone(compute_percent(1.0, 0.0))
