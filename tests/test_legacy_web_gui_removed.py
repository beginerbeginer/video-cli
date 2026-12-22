import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestLegacyWebGuiRemoved(unittest.TestCase):
    """GUI を React + FastAPI（#82）に一本化したあと、旧 Flask の GUI が戻ってこないことを固定する。"""

    def setUp(self):
        # Why not tomllib: requires-python が 3.10 からで、tomllib は 3.11 から
        self.pyproject = (ROOT / "pyproject.toml").read_text(encoding="utf-8")

    def test_旧FlaskのGUIのフォルダが無い(self):
        self.assertFalse((ROOT / "ui" / "web").exists())

    def test_依存にflaskが無い(self):
        self.assertIsNone(re.search(r'^\s*"flask\b', self.pyproject, re.MULTILINE | re.IGNORECASE))

    def test_optionalのwebの依存が無い(self):
        self.assertIsNone(re.search(r"^web = \[", self.pyproject, re.MULTILINE))

    def test_uvのロックファイルにflaskが無い(self):
        lock = (ROOT / "uv.lock").read_text(encoding="utf-8")
        self.assertNotIn('name = "flask"', lock)


if __name__ == "__main__":
    unittest.main()
