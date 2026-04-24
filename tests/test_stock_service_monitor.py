from __future__ import annotations

import pandas as pd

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


def test_get_a_share_intraday_monitor_points_uses_generic_intraday_source(monkeypatch):
    service = StockService()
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
                },
                {
                    "timestamp": "2026-04-22T09:31:00",
                    "label": "09:31",
                    "open": 10.1,
                    "high": 10.4,
                    "low": 10.0,
                    "close": 10.3,
                    "volume": 1200,
                    "amount": 12360,
                    "average": 10.2,
                },
            ],
            "yfinance:1m",
        ),
    )

    points, source = service._get_a_share_intraday_monitor_points("600519", "1m")

    assert source == "yfinance:1m"
    assert len(points) == 2
    assert points[-1]["close"] == 10.3


def test_get_a_share_intraday_time_points_keep_latest_session(monkeypatch):
    service = StockService()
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
                },
                {
                    "timestamp": "2026-04-22T09:31:00",
                    "label": "09:31",
                    "open": 10.1,
                    "high": 10.4,
                    "low": 10.0,
                    "close": 10.3,
                    "volume": 1200,
                    "amount": 12360,
                    "average": 10.2,
                },
            ],
            "yfinance:1m",
        ),
    )

    points, source = service._get_a_share_intraday_monitor_points("600519", "time")

    assert source == "yfinance:1m"
    assert [item["label"] for item in points] == ["09:30", "09:31"]
    assert points[-1]["close"] == 10.3


def test_get_a_share_intraday_monitor_points_raises_when_intraday_source_fails(monkeypatch):
    service = StockService()
    monkeypatch.setattr(
        service,
        "_get_intraday_monitor_points",
        lambda stock_code, granularity: (_ for _ in ()).throw(RuntimeError("intraday unavailable")),
    )

    try:
        service._get_a_share_intraday_monitor_points("600519", "time")
    except ValueError as exc:
        assert "分钟级盯盘数据" in str(exc)
    else:
        raise AssertionError("expected ValueError when generic intraday source fails")


def test_infer_market_label_supports_canonical_suffix():
    service = StockService()

    assert service._infer_market_label("600519.SH") == "A股"
    assert service._infer_market_label("002560.SZ") == "A股"
    assert service._infer_market_label("00700.HK") == "港股"
    assert service._infer_market_label("AAPL") == "美股"


def test_get_a_share_monitor_quote_delegates_to_generic_realtime_quote(monkeypatch):
    service = StockService()
    monkeypatch.setattr(
        service,
        "get_realtime_quote",
        lambda stock_code: {
            "stock_code": stock_code,
            "stock_name": "贵州茅台",
            "current_price": 1688.0,
            "change": 12.0,
            "change_percent": 0.72,
            "source": "tencent",
        },
    )

    quote = service._get_a_share_monitor_quote("600519")

    assert quote is not None
    assert quote["stock_name"] == "贵州茅台"
    assert quote["source"] == "tencent"


def test_get_monitor_data_does_not_wait_for_slow_quote(monkeypatch):
    service = StockService()
    monkeypatch.setattr(service, "_get_cached_monitor_data", lambda stock_code, granularity: None)
    monkeypatch.setattr(service, "_set_cached_monitor_data", lambda stock_code, granularity, payload: None)
    monkeypatch.setattr(service, "_infer_market_label", lambda stock_code: "A股")
    monkeypatch.setattr(service, "_get_a_share_monitor_quote", lambda stock_code: {"stock_code": stock_code, "stock_name": "平安银行"})
    monkeypatch.setattr(
        service,
        "_get_a_share_intraday_monitor_points",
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
            "infoway:1m",
        ),
    )

    class _DoneFuture:
        def result(self):
            return (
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
                "infoway:1m",
            )

        def done(self):
            return True

    class _PendingFuture:
        def result(self):
            raise AssertionError("slow quote future should not be awaited")

        def done(self):
            return False

    class _FakeExecutor:
        def __init__(self, max_workers: int):
            self.max_workers = max_workers

        def submit(self, fn):
            if fn.__name__ == "load_series":
                return _DoneFuture()
            return _PendingFuture()

        def shutdown(self, wait: bool = False, cancel_futures: bool = False):
            return None

    monkeypatch.setattr("src.services.stock_service.ThreadPoolExecutor", _FakeExecutor)

    payload = service.get_monitor_data("000001", "time")

    assert payload["source"] == "infoway:1m"
    assert payload["quote"] is None
    assert len(payload["data"]) == 1
