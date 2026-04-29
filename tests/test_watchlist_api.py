# -*- coding: utf-8 -*-
"""API contract tests for the watchlist endpoint."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

try:
    import litellm  # noqa: F401
except ModuleNotFoundError:
    sys.modules["litellm"] = MagicMock()

from api.app import create_app
from src.config import Config


class WatchlistApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp_dir.name)
        self.env_path = self.data_dir / ".env"
        self.env_path.write_text(
            "\n".join(
                [
                    "GEMINI_API_KEY=test",
                    "ADMIN_AUTH_ENABLED=false",
                ]
            )
            + "\n",
            encoding="utf-8",
        )
        os.environ["ENV_FILE"] = str(self.env_path)
        Config.reset_instance()
        app = create_app(static_dir=self.data_dir / "empty-static")
        self.client = TestClient(app)

    def tearDown(self) -> None:
        Config.reset_instance()
        os.environ.pop("ENV_FILE", None)
        self.temp_dir.cleanup()

    def test_list_watchlist_returns_items(self) -> None:
        payload = [
            {
                "stock_code": "600519",
                "stock_name": "贵州茅台",
                "created_at": "2026-04-26T09:00:00",
                "updated_at": "2026-04-26T09:00:00",
            }
        ]
        with patch("api.v1.endpoints.watchlist.WatchlistService.list_items", return_value=payload):
            response = self.client.get("/api/v1/watchlist")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["total"], 1)
        self.assertEqual(body["items"][0]["stock_code"], "600519")

    def test_upsert_watchlist_item_returns_validation_error(self) -> None:
        with patch(
            "api.v1.endpoints.watchlist.WatchlistService.add_stock",
            side_effect=ValueError("无法识别股票代码或名称: ???"),
        ):
            response = self.client.post("/api/v1/watchlist", json={"stock_code": "???"})

        self.assertEqual(response.status_code, 400)
        body = response.json()
        self.assertEqual(body["error"], "validation_error")


if __name__ == "__main__":
    unittest.main()
