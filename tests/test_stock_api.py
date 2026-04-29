# -*- coding: utf-8 -*-
"""API contract tests for stock data endpoints."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.app import create_app
from src.config import Config


class StockApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp_dir.name)
        self.env_path = self.data_dir / ".env"
        self.env_path.write_text("ADMIN_AUTH_ENABLED=false\n", encoding="utf-8")
        os.environ["ENV_FILE"] = str(self.env_path)
        Config.reset_instance()
        app = create_app(static_dir=self.data_dir / "empty-static")
        self.client = TestClient(app)

    def tearDown(self) -> None:
        Config.reset_instance()
        os.environ.pop("ENV_FILE", None)
        self.temp_dir.cleanup()

    def test_intraday_endpoint_returns_real_payload_shape(self) -> None:
        payload = {
            "stock_code": "600519",
            "stock_name": "贵州茅台",
            "market": "cn",
            "period": "1",
            "source": "akshare:a_share_minute:1m",
            "session_date": "2026-04-24",
            "baseline_price": 1450.0,
            "update_time": "2026-04-25T12:00:00",
            "points": [
                {
                    "timestamp": "2026-04-24T09:30:00",
                    "open": 1451.0,
                    "high": 1452.0,
                    "low": 1450.5,
                    "close": 1451.6,
                    "volume": 3200.0,
                    "amount": 4645120.0,
                    "average_price": 1451.6,
                    "change_percent": 0.11,
                }
            ],
        }

        with patch("api.v1.endpoints.stocks.StockService.get_intraday_data", return_value=payload):
            response = self.client.get("/api/v1/stocks/600519/intraday", params={"period": "1"})

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["stock_code"], "600519")
        self.assertEqual(body["market"], "cn")
        self.assertEqual(body["period"], "1")
        self.assertEqual(body["points"][0]["close"], 1451.6)
