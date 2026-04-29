# -*- coding: utf-8 -*-
"""Unit tests for the stock selector service."""

from __future__ import annotations

from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pandas as pd

from src.services.stock_selector_service import StockSelectorService
from src.stock_analyzer import (
    BuySignal,
    MACDStatus,
    RSIStatus,
    TrendAnalysisResult,
    TrendStatus,
    VolumeStatus,
)


def _make_frame(days: int = 30) -> pd.DataFrame:
    rows = []
    for index in range(days):
        price = 100 + index
        rows.append(
            {
                "date": pd.Timestamp("2026-01-01") + pd.Timedelta(days=index),
                "open": price,
                "high": price + 1,
                "low": price - 1,
                "close": price,
                "volume": 1000 + index,
                "amount": 100000 + index,
            }
        )
    return pd.DataFrame(rows)


def _make_result(
    code: str,
    *,
    score: int,
    buy_signal: BuySignal,
    trend_status: TrendStatus = TrendStatus.BULL,
    trend_strength: float = 75.0,
    support_levels: list[float] | None = None,
    resistance_levels: list[float] | None = None,
    bias_ma5: float = 1.5,
) -> TrendAnalysisResult:
    result = TrendAnalysisResult(
        code=code,
        trend_status=trend_status,
        ma_alignment="多头排列 MA5>MA10>MA20",
        trend_strength=trend_strength,
        ma5=100.0,
        ma10=99.0,
        ma20=96.0,
        ma60=90.0,
        current_price=101.0,
        bias_ma5=bias_ma5,
        bias_ma10=2.0,
        bias_ma20=5.0,
        volume_status=VolumeStatus.SHRINK_VOLUME_DOWN,
        volume_ratio_5d=0.68,
        volume_trend="缩量回调",
        support_ma5=True,
        support_ma10=True,
        resistance_levels=list(resistance_levels or [112.0]),
        support_levels=list(support_levels or [99.0, 100.0]),
        macd_status=MACDStatus.GOLDEN_CROSS,
        macd_signal="金叉",
        rsi_6=55.0,
        rsi_12=58.0,
        rsi_24=52.0,
        rsi_status=RSIStatus.STRONG_BUY,
        rsi_signal="强势",
        buy_signal=buy_signal,
        signal_score=score,
        signal_reasons=["趋势向上", "量价配合", "接近支撑"],
        risk_factors=["短线波动"],
    )
    return result


class _FakeFetcherManager:
    def __init__(self) -> None:
        self.frames = {
            "600519": (_make_frame(), "fake-a"),
            "000001": (_make_frame(), "fake-b"),
            "300750": (_make_frame(), "fake-c"),
        }
        self.names = {
            "600519": "贵州茅台",
            "000001": "平安银行",
            "300750": "宁德时代",
        }
        self.quotes = {
            "600519": SimpleNamespace(price=102.3, change_pct=1.28, source=SimpleNamespace(value="mock")),
            "000001": SimpleNamespace(price=88.6, change_pct=0.56, source=SimpleNamespace(value="mock")),
            "300750": SimpleNamespace(price=210.5, change_pct=-0.88, source=SimpleNamespace(value="mock")),
        }

    def get_daily_data(self, stock_code: str, days: int = 120):
        return self.frames[stock_code]

    def get_stock_name(self, stock_code: str, allow_realtime: bool = True) -> str:
        return self.names[stock_code]

    def get_realtime_quote(self, stock_code: str, log_final_failure: bool = True):
        return self.quotes[stock_code]


class _FakeTrendAnalyzer:
    def __init__(self) -> None:
        self.results = {
            "600519": _make_result("600519", score=82, buy_signal=BuySignal.STRONG_BUY),
            "000001": _make_result("000001", score=71, buy_signal=BuySignal.BUY, support_levels=[86.0, 88.0]),
            "300750": _make_result("300750", score=58, buy_signal=BuySignal.HOLD, trend_strength=55.0),
        }

    def analyze(self, frame: pd.DataFrame, code: str) -> TrendAnalysisResult:
        return self.results[code]


class StockSelectorServiceTestCase(unittest.TestCase):
    def test_select_stocks_uses_watchlist_and_ranks_candidates(self) -> None:
        config = SimpleNamespace(
            stock_list=["600519", "000001", "300750"],
            refresh_stock_list=lambda: None,
        )
        watchlist_service = SimpleNamespace(list_codes=lambda: [])
        service = StockSelectorService(
            config=config,
            fetcher_manager=_FakeFetcherManager(),
            trend_analyzer=_FakeTrendAnalyzer(),
            watchlist_service=watchlist_service,
        )

        payload = service.select_stocks(
            stock_codes=None,
            top_n=2,
            min_score=60,
            days=120,
            include_watchlist=True,
            include_realtime=True,
        )

        self.assertEqual(payload["meta"]["source"], "watchlist")
        self.assertEqual(payload["meta"]["resolved_count"], 3)
        self.assertEqual(payload["meta"]["candidate_count"], 2)
        self.assertEqual([item["stock_code"] for item in payload["items"]], ["600519", "000001"])
        self.assertEqual(payload["items"][0]["buy_zone_low"], 99.0)
        self.assertEqual(payload["items"][0]["buy_zone_high"], 100.0)
        self.assertEqual(payload["items"][0]["take_profit"], 112.0)
        self.assertTrue(any("300750" == item["stock_code"] for item in payload["excluded"]))

    def test_select_stocks_resolves_names_and_records_invalid_inputs(self) -> None:
        config = SimpleNamespace(stock_list=[], refresh_stock_list=lambda: None)
        watchlist_service = SimpleNamespace(list_codes=lambda: [])
        service = StockSelectorService(
            config=config,
            fetcher_manager=_FakeFetcherManager(),
            trend_analyzer=_FakeTrendAnalyzer(),
            watchlist_service=watchlist_service,
        )

        with patch("src.services.stock_selector_service.resolve_name_to_code") as mock_resolve:
            mock_resolve.side_effect = lambda text: "600519" if text == "茅台" else None
            payload = service.select_stocks(
                stock_codes=["茅台", "???"],
                top_n=5,
                min_score=60,
                days=120,
                include_watchlist=False,
                include_realtime=False,
            )

        self.assertEqual(payload["meta"]["source"], "request")
        self.assertEqual(payload["meta"]["resolved_count"], 1)
        self.assertEqual(payload["items"][0]["stock_code"], "600519")
        self.assertTrue(any(item["input_value"] == "???" for item in payload["excluded"]))

    def test_select_stocks_raises_when_no_universe_available(self) -> None:
        config = SimpleNamespace(stock_list=[], refresh_stock_list=lambda: None)
        watchlist_service = SimpleNamespace(list_codes=lambda: [])
        service = StockSelectorService(
            config=config,
            fetcher_manager=_FakeFetcherManager(),
            trend_analyzer=_FakeTrendAnalyzer(),
            watchlist_service=watchlist_service,
        )

        with self.assertRaises(ValueError):
            service.select_stocks(
                stock_codes=None,
                include_watchlist=False,
            )
