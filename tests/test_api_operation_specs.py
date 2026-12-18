import os
import tempfile
import unittest
from dataclasses import dataclass, field, fields
from pathlib import Path
from unittest.mock import patch

from pydantic import BaseModel, ConfigDict

from api.jobs import compute_percent
from api.operation_specs import OPERATION_SPECS, OperationSpec, ParamsError, prepare_operation
from api.paths import ROOT_ENV
from shared.errors import ValidationError


class TestRegisteredSpecs(unittest.TestCase):
    def test_登録済みの操作はparams_modelの項目名がFormの項目名と同じ(self):
        # Form にだけある項目は CLI 用のもの（concat の count_raw）で、API では受け付けない。
        for operation, spec in OPERATION_SPECS.items():
            with self.subTest(operation=operation):
                form_fields = [f.name for f in fields(spec.form_class)]
                self.assertEqual(
                    list(spec.params_model.model_fields),
                    [name for name in form_fields if name in spec.params_model.model_fields],
                )
                self.assertLessEqual(set(spec.params_model.model_fields), set(form_fields))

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


@dataclass
class _JoinForm:
    sources: list[str] = field(default_factory=list)
    destination: str = ""


class _JoinParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sources: list[str]
    destination: str


# 入力が配列の操作（concat など）の代わり。どの入力にも同じ決まりが効くことを確かめる。
_JOIN_SPEC = OperationSpec(
    id="join",
    params_model=_JoinParams,
    form_class=_JoinForm,
    validate=lambda form: None,
    build_command=lambda form: ["ffmpeg", *form.sources, form.destination],
    expected_duration=lambda form, _: None,
    input_fields=("sources",),
    output_field="destination",
)


class TestPrepareOperationForMultipleInputs(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "root"
        self.root.mkdir()
        self.sources = [self.root / "a.mp4", self.root / "b.mp4"]
        for source in self.sources:
            source.write_bytes(b"video")
        env = patch.dict(os.environ, {ROOT_ENV: str(self.root)})
        env.start()
        self.addCleanup(env.stop)

    def _prepare(self, **params):
        return prepare_operation(
            _JOIN_SPEC,
            {"sources": [str(s) for s in self.sources], "destination": str(self.root / "out.mp4"), **params},
        )

    def test_範囲外の入力が1つでもあればその番号付きの項目名でエラーになる(self):
        with self.assertRaises(ValidationError) as ctx:
            self._prepare(sources=[str(self.sources[0]), str(self.root.parent / "x.mp4")])
        self.assertEqual(ctx.exception.field, "sources.1")

    def test_どれかの入力と同じ出力は出力の項目名でエラーになる(self):
        with self.assertRaises(ValidationError) as ctx:
            self._prepare(destination=str(self.sources[1]))
        self.assertEqual(ctx.exception.field, "destination")

    def test_どの入力も絶対パスになる(self):
        cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, cwd)

        prepared = self._prepare(sources=["a.mp4", "./b.mp4"])

        self.assertEqual(prepared.command[1:3], [str(s) for s in self.sources])

    def test_defaultsはparamsで受け付ける項目だけになる(self):
        self.assertEqual(_JOIN_SPEC.defaults(), {"sources": [], "destination": ""})


class TestComputePercent(unittest.TestCase):
    def test_予定の長さに対する割合を小数1桁で返す(self):
        self.assertEqual(compute_percent(1.0, 3.0), 33.3)

    def test_予定の長さを超えても100で止まる(self):
        self.assertEqual(compute_percent(5.0, 4.0), 100.0)

    def test_予定の長さが分からなければNoneを返す(self):
        self.assertIsNone(compute_percent(1.0, None))
        self.assertIsNone(compute_percent(1.0, 0.0))
