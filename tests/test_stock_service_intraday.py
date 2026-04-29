# -*- coding: utf-8 -*-
"""Focused tests for intraday service behavior."""

from __future__ import annotations

import unittest
from unittest.mock import patch

import pandas as pd

from src.services.stock_service import StockService


class StockServiceIntradayTestCase(unittest.TestCase):
    def test_akshare_a_share_minute_frame_keeps_latest_session_only(self) -> None:
        service = StockService()
        minute_frame = pd.DataFrame(
            [
                {"day": "2026-04-23 14:59:00", "open": 10.0, "high": 10.2, "low": 9.9, "close": 10.1, "volume": 100, "amount": 1010},
                {"day": "2026-04-24 09:30:00", "open": 10.2, "high": 10.4, "low": 10.1, "close": 10.3, "volume": 200, "amount": 2060},
                {"day": "2026-04-24 09:31:00", "open": 10.3, "high": 10.5, "low": 10.2, "close": 10.4, "volume": 300, "amount": 3120},
            ]
        )

        with patch("akshare.stock_zh_a_minute", return_value=minute_frame):
            frame, source, session_date = service._get_akshare_a_share_minute_frame("600519", 1)

        self.assertEqual(source, "akshare:a_share_minute:1m")
        self.assertEqual(str(session_date), "2026-04-24")
        self.assertEqual(len(frame), 2)
        self.assertEqual(frame.iloc[0]["date"].strftime("%Y-%m-%d %H:%M:%S"), "2026-04-24 09:30:00")
        self.assertEqual(float(frame.iloc[-1]["close"]), 10.4)

    def test_aggregate_tick_frame_to_bars_builds_real_ohlc(self) -> None:
        service = StockService()
        tick_frame = pd.DataFrame(
            [
                {"time": "09:30:01", "price": 10.00, "hands": 1},
                {"time": "09:30:30", "price": 10.20, "hands": 2},
                {"time": "09:31:10", "price": 10.10, "hands": 1},
                {"time": "09:31:50", "price": 10.30, "hands": 3},
            ]
        )

        bars = service._aggregate_tick_frame_to_bars(
            tick_frame,
            session_date=pd.Timestamp("2026-04-24").date(),
            period_minutes=1,
        )

        self.assertEqual(len(bars), 2)
        self.assertEqual(float(bars.iloc[0]["open"]), 10.00)
        self.assertEqual(float(bars.iloc[0]["high"]), 10.20)
        self.assertEqual(float(bars.iloc[0]["low"]), 10.00)
        self.assertEqual(float(bars.iloc[0]["close"]), 10.20)
        self.assertEqual(float(bars.iloc[0]["volume"]), 300.0)
        self.assertEqual(float(bars.iloc[1]["close"]), 10.30)

    def test_minute_monitor_falls_back_to_real_daily_points(self) -> None:
        service = StockService()
        fallback_points = [
            {
                "timestamp": "2026-04-24T00:00:00",
                "label": "04-24",
                "open": 10.0,
                "high": 10.5,
                "low": 9.8,
                "close": 10.2,
                "volume": 1000.0,
                "amount": 10200.0,
                "average": 10.2,
            }
        ]

        with patch.object(service, "_get_cached_monitor_data", return_value=None), patch.object(
            service,
            "_get_a_share_monitor_quote",
            return_value={"stock_name": "测试股票", "source": "tencent"},
        ), patch.object(
            service,
            "_get_a_share_intraday_monitor_points",
            side_effect=ValueError("minute unavailable"),
        ), patch.object(
            service,
            "_get_daily_monitor_points",
            return_value=(fallback_points, "akshare_daily"),
        ):
            payload = service.get_monitor_data("600519", "time")

        self.assertEqual(payload["source"], "tencent")
        self.assertEqual(payload["data"], fallback_points)
        self.assertEqual(payload["granularity"], "time")


if __name__ == "__main__":
    unittest.main()
