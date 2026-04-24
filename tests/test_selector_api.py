# -*- coding: utf-8 -*-
"""API contract tests for the selector endpoint."""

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


class SelectorApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp_dir.name)
        self.env_path = self.data_dir / ".env"
        self.env_path.write_text(
            "\n".join(
                [
                    "STOCK_LIST=600519,000001",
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

    def test_run_selector_returns_candidates(self) -> None:
        payload = {
            "meta": {
                "source": "request",
                "requested_count": 2,
                "resolved_count": 2,
                "evaluated_count": 2,
                "candidate_count": 1,
                "excluded_count": 1,
                "top_n": 10,
                "min_score": 60,
            },
            "items": [
                {
                    "stock_code": "600519",
                    "stock_name": "贵州茅台",
                    "score": 81,
                    "recommendation": "优先关注",
                    "buy_signal": "强烈买入",
                    "trend_status": "强势多头",
                    "trend_strength": 90.0,
                    "ma_alignment": "多头排列",
                    "current_price": 102.5,
                    "change_pct": 1.23,
                    "bias_ma5": 1.4,
                    "volume_ratio_5d": 0.7,
                    "buy_zone_low": 99.0,
                    "buy_zone_high": 100.0,
                    "stop_loss": 96.03,
                    "take_profit": 112.0,
                    "support_levels": [99.0, 100.0],
                    "resistance_levels": [112.0],
                    "reasons": ["趋势向上"],
                    "risks": ["短线波动"],
                    "daily_source": "fake-a",
                    "realtime_source": "mock",
                }
            ],
            "excluded": [
                {
                    "input_value": "000001",
                    "stock_code": "000001",
                    "reason": "综合评分 55 低于阈值 60",
                }
            ],
        }

        with patch("api.v1.endpoints.selector.StockSelectorService.select_stocks", return_value=payload):
            response = self.client.post(
                "/api/v1/selector/run",
                json={
                    "stock_codes": ["600519", "000001"],
                    "top_n": 10,
                    "min_score": 60,
                    "days": 120,
                    "include_watchlist": True,
                    "include_realtime": True,
                },
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["meta"]["candidate_count"], 1)
        self.assertEqual(body["items"][0]["stock_code"], "600519")

    def test_run_selector_requires_universe(self) -> None:
        response = self.client.post(
            "/api/v1/selector/run",
            json={
                "top_n": 10,
                "min_score": 60,
                "days": 120,
                "include_watchlist": False,
                "include_realtime": True,
            },
        )

        self.assertEqual(response.status_code, 400)
        body = response.json()
        self.assertEqual(body["error"], "validation_error")
