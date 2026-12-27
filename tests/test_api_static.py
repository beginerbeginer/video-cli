import re
import tempfile
import unittest
from html import unescape
from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app

INDEX_HTML = "<!doctype html><title>video-cli</title><div id=root></div>"
README = Path(__file__).resolve().parent.parent / "README.md"


def _guide_commands(html: str) -> list[str]:
    return [unescape(command) for command in re.findall(r"<code>(.*?)</code>", html)]


def _readme_commands() -> set[str]:
    # Why not README 全体への部分一致: 文中の説明や、長いコマンドの一部に当たっても通ってしまう。
    blocks = re.findall(r"```bash\n(.*?)```", README.read_text(encoding="utf-8"), re.DOTALL)
    return {line.strip() for block in blocks for line in block.splitlines() if line.strip()}


def _client(frontend_dist: Path) -> TestClient:
    # Why not TestClient の既定（Host: testserver）: Host の確認で拒否されるため、実際の起動先にそろえる。
    return TestClient(create_app(frontend_dist=frontend_dist), base_url="http://127.0.0.1:8000")


class TestServeBuiltFrontend(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dist = Path(tmp.name) / "dist"
        (self.dist / "assets").mkdir(parents=True)
        (self.dist / "index.html").write_text(INDEX_HTML, encoding="utf-8")
        (self.dist / "assets" / "app.js").write_text("console.log('app')", encoding="utf-8")
        self.client = _client(self.dist)

    def test_ルートにアクセスするとindex_htmlが返る(self):
        # Act
        res = self.client.get("/")

        # Assert
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.text, INDEX_HTML)
        self.assertTrue(res.headers["content-type"].startswith("text/html"))

    def test_distにあるファイルはそのまま返る(self):
        # Act
        res = self.client.get("/assets/app.js")

        # Assert
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.text, "console.log('app')")

    def test_知らないパスにアクセスするとindex_htmlが返る(self):
        # Act
        res = self.client.get("/jobs/123")

        # Assert
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.text, INDEX_HTML)

    def test_api_healthはAPIのまま返る(self):
        # Act
        res = self.client.get("/api/health")

        # Assert
        self.assertEqual(res.status_code, 200)
        self.assertEqual(set(res.json()), {"ffmpeg", "ffprobe"})

    def test_apiの知らないパスはindex_htmlではなく404が返る(self):
        # Act
        res = self.client.get("/api/unknown")

        # Assert
        self.assertEqual(res.status_code, 404)
        self.assertNotEqual(res.text, INDEX_HTML)

    def test_アプリを作った後に足したapiのルートも横取りしない(self):
        # Arrange
        app = create_app(frontend_dist=self.dist)

        @app.get("/api/jobs")
        def _jobs() -> list[str]:
            return []

        client = TestClient(app, base_url="http://127.0.0.1:8000")

        # Act
        res = client.get("/api/jobs")

        # Assert
        self.assertEqual(res.json(), [])

    def test_dist_の外のファイルは返さない(self):
        # Arrange
        (self.dist.parent / "secret.txt").write_text("secret", encoding="utf-8")

        # Act
        res = self.client.get("/%2E%2E/secret.txt")

        # Assert
        self.assertNotIn("secret", res.text)

    def test_Hostがevil_exampleなら画面も400で拒否される(self):
        # Act
        res = self.client.get("/", headers={"Host": "evil.example"})

        # Assert
        self.assertEqual(res.status_code, 400)


class TestFrontendNotBuilt(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.client = _client(Path(tmp.name) / "dist")

    def test_distが無いとルートで依存の導入とビルドと起動を順に案内する(self):
        # Act
        res = self.client.get("/")

        # Assert
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            _guide_commands(res.text),
            ["npm --prefix frontend ci", "npm --prefix frontend run build", "uv run video-gui"],
        )

    def test_案内のコマンドはどれもREADMEのコマンドにある(self):
        # Act
        commands = _guide_commands(self.client.get("/").text)

        # Assert
        self.assertTrue(commands)
        self.assertEqual([c for c in commands if c not in _readme_commands()], [])

    def test_distが無くてもapi_healthは返る(self):
        # Act
        res = self.client.get("/api/health")

        # Assert
        self.assertEqual(res.status_code, 200)
