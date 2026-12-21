import json
import tempfile
import unittest
from pathlib import Path

from api.app import create_app
from api.export_openapi import DEFAULT_OUTPUT, main

COMMITTED_OPENAPI = Path(__file__).resolve().parent.parent / "frontend" / "openapi.json"


class TestExportOpenApi(unittest.TestCase):
    def test_書き出したJSONを読み戻すとcreate_appのOpenAPIと一致する(self):
        # Arrange
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "openapi.json"

            # Act
            main([str(output)])

            # Assert
            self.assertEqual(json.loads(output.read_text(encoding="utf-8")), create_app().openapi())

    def test_書き出したJSONは日本語をエスケープせず末尾に改行が付く(self):
        # Arrange
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "openapi.json"

            # Act
            main([str(output)])

            # Assert
            text = output.read_text(encoding="utf-8")
            self.assertIn("video-cli API", text)
            self.assertTrue(text.endswith("}\n"))

    def test_出力先を省略するとfrontendのopenapi_jsonに書く(self):
        # Act / Assert
        self.assertEqual(DEFAULT_OUTPUT, COMMITTED_OPENAPI)


class TestCommittedOpenApi(unittest.TestCase):
    def test_コミット済みのfrontendのopenapi_jsonがcreate_appのOpenAPIと一致する(self):
        # Arrange
        committed = json.loads(COMMITTED_OPENAPI.read_text(encoding="utf-8"))

        # Act
        current = create_app().openapi()

        # Assert
        self.assertEqual(
            committed,
            current,
            "API を変えたら frontend で `npm run gen:api` を実行し、openapi.json と型を作り直してください。",
        )
