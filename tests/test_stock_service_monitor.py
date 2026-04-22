from __future__ import annotations

import pandas as pd
from types import SimpleNamespace

from src.services.stock_service import StockService


def test_frame_to_monitor_points_builds_average_and_labels():
    service = StockService()
    df = pd.DataFrame(
        [
            {"date": "2026-04-20 09:30:00", "open": 10.0, "high": 10.5, "low": 9.9, "close": 10.2, "volume": 1000, "amount": 10200},
            {"date": "2026-04-20 09:31:00", "open": 10.2, "high": 10.6, "low": 10.1, "close": 10.4, "volume": 1200, "amount": 12480},
            {"date": "2026-04-20 09:32:00", "open": 10.4, "high": 10.7, "low": 10.3, "close": 10.5, "volume": 900, "amount": 9450},
        ]
    )

    points = service._frame_to_monitor_points(df, label_format="%H:%M", average_window=2, limit=10)

    assert len(points) == 3
    assert points[0]["label"] == "09:30"
    assert points[-1]["close"] == 10.5
    assert round(points[-1]["average"], 2) == 10.45


def test_get_daily_monitor_points_aggregates_weekly(monkeypatch):
    service = StockService()
    daily_df = pd.DataFrame(
        [
            {"date": "2026-04-06", "open": 10.0, "high": 10.6, "low": 9.8, "close": 10.4, "volume": 1000, "amount": 10400},
            {"date": "2026-04-07", "open": 10.4, "high": 10.8, "low": 10.2, "close": 10.7, "volume": 1200, "amount": 12840},
            {"date": "2026-04-13", "open": 10.8, "high": 11.0, "low": 10.5, "close": 10.9, "volume": 1400, "amount": 15260},
            {"date": "2026-04-14", "open": 10.9, "high": 11.3, "low": 10.8, "close": 11.2, "volume": 1600, "amount": 17920},
        ]
    )

    class FakeManager:
        def get_daily_data(self, stock_code: str, days: int = 260):
            return daily_df, "fake_source"

    monkeypatch.setattr("data_provider.base.DataFetcherManager", lambda: FakeManager())

    points, source = service._get_daily_monitor_points("600519", "week")

    assert source == "fake_source"
    assert len(points) == 2
    assert points[0]["open"] == 10.0
    assert points[0]["close"] == 10.7
    assert points[1]["high"] == 11.3


def test_get_a_share_intraday_monitor_points_prefers_eastmoney(monkeypatch):
    service = StockService()

    class FakeStockModule:
        @staticmethod
        def get_quote_history(**kwargs):
            assert kwargs["stock_codes"] == "600519"
            return pd.DataFrame(
                [
                    {"日期": "2026-04-22 09:30:00", "开盘": 10.0, "收盘": 10.1, "最高": 10.2, "最低": 9.9, "成交量": 1000, "成交额": 10100},
                    {"日期": "2026-04-22 09:31:00", "开盘": 10.1, "收盘": 10.3, "最高": 10.4, "最低": 10.0, "成交量": 1200, "成交额": 12360},
                ]
            )

    monkeypatch.setitem(__import__("sys").modules, "efinance", SimpleNamespace(stock=FakeStockModule()))

    points, source = service._get_a_share_intraday_monitor_points("600519", "1m")

    assert source == "eastmoney:efinance:1m"
    assert len(points) == 2
    assert points[-1]["close"] == 10.3


def test_get_a_share_intraday_time_points_keep_latest_session(monkeypatch):
    service = StockService()

    class FakeStockModule:
        @staticmethod
        def get_quote_history(**kwargs):
            return pd.DataFrame(
                [
                    {"日期": "2026-04-21 14:59:00", "开盘": 9.8, "收盘": 9.9, "最高": 10.0, "最低": 9.7, "成交量": 900, "成交额": 8910},
                    {"日期": "2026-04-21 15:00:00", "开盘": 9.9, "收盘": 10.0, "最高": 10.1, "最低": 9.9, "成交量": 950, "成交额": 9500},
                    {"日期": "2026-04-22 09:30:00", "开盘": 10.0, "收盘": 10.1, "最高": 10.2, "最低": 9.9, "成交量": 1000, "成交额": 10100},
                    {"日期": "2026-04-22 09:31:00", "开盘": 10.1, "收盘": 10.3, "最高": 10.4, "最低": 10.0, "成交量": 1200, "成交额": 12360},
                ]
            )

    monkeypatch.setitem(__import__("sys").modules, "efinance", SimpleNamespace(stock=FakeStockModule()))

    points, source = service._get_a_share_intraday_monitor_points("600519", "time")

    assert source == "eastmoney:efinance:1m"
    assert [item["label"] for item in points] == ["09:30", "09:31"]
    assert points[-1]["close"] == 10.3


def test_get_a_share_intraday_monitor_points_falls_back_to_yfinance(monkeypatch):
    service = StockService()

    class BrokenStockModule:
        @staticmethod
        def get_quote_history(**kwargs):
            raise RuntimeError("efinance unavailable")

    class BrokenAkshareModule:
        @staticmethod
        def stock_zh_a_hist_min_em(**kwargs):
            raise RuntimeError("akshare unavailable")

    monkeypatch.setitem(__import__("sys").modules, "efinance", SimpleNamespace(stock=BrokenStockModule()))
    monkeypatch.setitem(__import__("sys").modules, "akshare", BrokenAkshareModule())
    monkeypatch.setattr(
        service,
        "_get_intraday_monitor_points",
        lambda stock_code, granularity: (
            [
                {
                    "timestamp": "2026-04-22T09:30:00",
                    "label": "09:30",
                    "open": 10.0,
                    "high": 10.2,
                    "low": 9.9,
                    "close": 10.1,
                    "volume": 1000,
                    "amount": 10100,
                    "average": 10.1,
                }
            ],
            "yfinance:1m",
        ),
    )

    points, source = service._get_a_share_intraday_monitor_points("600519", "time")

    assert source == "yfinance:1m"
    assert len(points) == 1
    assert points[0]["close"] == 10.1


def test_infer_market_label_supports_canonical_suffix():
    service = StockService()

    assert service._infer_market_label("600519.SH") == "A股"
    assert service._infer_market_label("002560.SZ") == "A股"
    assert service._infer_market_label("00700.HK") == "港股"
    assert service._infer_market_label("AAPL") == "美股"


def test_get_a_share_monitor_quote_prefers_eastmoney_fetchers(monkeypatch):
    service = StockService()

    class FakeEfinanceFetcher:
        def get_realtime_quote(self, stock_code: str):
            return SimpleNamespace(
                code=stock_code,
                name="贵州茅台",
                price=1688.0,
                change_amount=12.0,
                change_pct=0.72,
                open_price=1676.0,
                high=1692.0,
                low=1668.0,
                pre_close=1676.0,
                volume=123000,
                amount=207300000.0,
                has_basic_data=lambda: True,
            )

    class FakeAkshareFetcher:
        def get_realtime_quote(self, stock_code: str, source: str = "em"):
            raise AssertionError("should not fall back to akshare when efinance succeeds")

    monkeypatch.setattr("data_provider.efinance_fetcher.EfinanceFetcher", FakeEfinanceFetcher)
    monkeypatch.setattr("data_provider.akshare_fetcher.AkshareFetcher", FakeAkshareFetcher)

    quote = service._get_a_share_monitor_quote("600519")

    assert quote is not None
    assert quote["stock_name"] == "贵州茅台"
    assert quote["source"] == "efinance"


def test_get_a_share_monitor_quote_returns_first_available_source(monkeypatch):
    service = StockService()

    class BrokenEfinanceFetcher:
        def get_realtime_quote(self, stock_code: str):
            raise RuntimeError("efinance unavailable")

    class FastAkshareFetcher:
        def get_realtime_quote(self, stock_code: str, source: str = "em"):
            return SimpleNamespace(
                code=stock_code,
                name="贵州茅台",
                price=1688.0,
                change_amount=12.0,
                change_pct=0.72,
                open_price=1676.0,
                high=1692.0,
                low=1668.0,
                pre_close=1676.0,
                volume=123000,
                amount=207300000.0,
                has_basic_data=lambda: True,
            )

    monkeypatch.setattr("data_provider.efinance_fetcher.EfinanceFetcher", BrokenEfinanceFetcher)
    monkeypatch.setattr("data_provider.akshare_fetcher.AkshareFetcher", FastAkshareFetcher)

    quote = service._get_a_share_monitor_quote("600519")

    assert quote is not None
    assert quote["stock_name"] == "贵州茅台"
    assert quote["source"] == "akshare_em"
