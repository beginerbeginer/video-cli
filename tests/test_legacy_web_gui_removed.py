import re
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEGACY_WEB_DIR = ROOT / "ui" / "web"


def leftover_sources(directory: Path) -> list[Path]:
    """`__pycache__` の外にあるファイルを返す。.py に限らず、templates や static が戻っても見つける。"""
    if not directory.exists():
        return []
    files = (path for path in directory.rglob("*") if path.is_file())
    return sorted(path for path in files if "__pycache__" not in path.relative_to(directory).parts)


class TestLeftoverSources(unittest.TestCase):
    """旧 GUI のソースが残っているかの判定。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.web = Path(self.tmp.name) / "web"

    def test_フォルダが無ければ何も残っていない(self):
        self.assertEqual(leftover_sources(self.web), [])

    def test_pycacheだけが残っていても何も残っていないとみなす(self):
        (self.web / "__pycache__").mkdir(parents=True)
        (self.web / "__pycache__" / "server.cpython-313.pyc").write_bytes(b"")

        self.assertEqual(leftover_sources(self.web), [])

    def test_pyのファイルが戻れば見つける(self):
        self.web.mkdir()
        (self.web / "server.py").write_text("", encoding="utf-8")

        self.assertEqual(leftover_sources(self.web), [self.web / "server.py"])

    def test_pyでないファイルが戻っても見つける(self):
        (self.web / "static").mkdir(parents=True)
        (self.web / "static" / "index.html").write_text("", encoding="utf-8")

        self.assertEqual(leftover_sources(self.web), [self.web / "static" / "index.html"])


class TestLegacyWebGuiRemoved(unittest.TestCase):
    """GUI を React + FastAPI（#82）に一本化したあと、旧 Flask の GUI が戻ってこないことを固定する。"""

    def setUp(self):
        # Why not tomllib: requires-python が 3.10 からで、tomllib は 3.11 から
        self.pyproject = (ROOT / "pyproject.toml").read_text(encoding="utf-8")

    def test_旧FlaskのGUIのソースが残っていない(self):
        # Why not フォルダの有無で見る: 旧 GUI を動かした手元には、.gitignore の対象の __pycache__ が残る。
        # pull しても消えないので、ソースが無くても ui/web のフォルダは残り、テストが赤くなってしまう。
        self.assertEqual(leftover_sources(LEGACY_WEB_DIR), [])

    def test_依存にflaskが無い(self):
        self.assertIsNone(re.search(r'^\s*"flask\b', self.pyproject, re.MULTILINE | re.IGNORECASE))

    def test_optionalのwebの依存が無い(self):
        self.assertIsNone(re.search(r"^web = \[", self.pyproject, re.MULTILINE))

    def test_uvのロックファイルにflaskが無い(self):
        lock = (ROOT / "uv.lock").read_text(encoding="utf-8")
        self.assertNotIn('name = "flask"', lock)


if __name__ == "__main__":
    unittest.main()
