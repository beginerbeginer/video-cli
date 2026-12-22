import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
E2E_WORKFLOW = ROOT / ".github" / "workflows" / "e2e.yml"
E2E_SPEC = ROOT / "frontend" / "e2e" / "smoke.e2e.ts"


class TestE2eWorkflow(unittest.TestCase):
    """画面から ffmpeg までを通す E2E が、CI で抜け落ちないことを固定する。"""

    def setUp(self):
        self.text = E2E_WORKFLOW.read_text(encoding="utf-8")

    def test_ffmpegをaptで入れる(self):
        self.assertIn("apt-get install -y ffmpeg", self.text)

    def test_画面をビルドしてからE2Eを動かす(self):
        build = self.text.index("npm run build")
        e2e = self.text.index("npm run e2e")
        self.assertLess(build, e2e)

    def test_Pythonの依存を入れる(self):
        # E2E は uv run video-gui で API サーバーを起動する
        self.assertIn("uv sync", self.text)

    def test_書き込みの権限を与えない(self):
        # Why not 既定値に任せる: npm ci と uv sync で外部のインストール処理が動く。読み取りだけで足りる。
        self.assertIn("contents: read", self.text)
        self.assertNotIn("write", self.text)

    def test_Secretを使わない(self):
        # PR で動くので、外部からの PR で読まれないようにする
        self.assertNotIn("secrets.", self.text)


class TestE2eSpec(unittest.TestCase):
    """issue #99 で決めた 3 つの確かめ方が、E2E から消えないことを固定する。"""

    def setUp(self):
        self.text = E2E_SPEC.read_text(encoding="utf-8")

    def test_テスト動画をffmpegのtestsrcで作る(self):
        self.assertIn("testsrc=duration=", self.text)

    def test_trimを実行して出力ファイルができるかを確かめる(self):
        self.assertIn("trim を実行すると、進捗が 100% になり出力ファイルができる", self.text)

    def test_途中でキャンセルできるかを確かめる(self):
        self.assertIn("途中でキャンセルできる", self.text)

    def test_範囲外の値で項目の横にエラーが出るかを確かめる(self):
        self.assertIn("範囲外の値を入れると、その項目の横にエラーが出る", self.text)


if __name__ == "__main__":
    unittest.main()
