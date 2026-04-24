from __future__ import annotations

import pandas as pd

from data_provider.infoway_fetcher import InfowayFetcher
from data_provider.realtime_types import RealtimeSource


class _DummyResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload


class _DummySession:
    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = []

    def request(self, method, url, params=None, json=None, headers=None, timeout=None):
        self.calls.append(
            {
                "method": method,
                "url": url,
                "params": params,
                "json": json,
                "headers": headers,
                "timeout": timeout,
            }
        )
        return _DummyResponse(self._responses.pop(0))


def test_to_infoway_symbol_supports_a_share_suffixes():
    assert InfowayFetcher._to_infoway_symbol("600519") == "600519.SH"
    assert InfowayFetcher._to_infoway_symbol("000001") == "000001.SZ"
    assert InfowayFetcher._to_infoway_symbol("920748") == "920748.BJ"
    assert InfowayFetcher._to_infoway_symbol("AAPL") is None


def test_get_realtime_quote_from_daily_kline():
    session = _DummySession(
        [
            {
                "ret": 200,
                "data": [
                    {
                        "s": "600519.SH",
                        "respList": [
                            {"t": 1713744000, "o": 1670, "h": 1688, "l": 1665, "c": 1675, "v": 100000, "vw": 167500000, "pc": "0.60"},
                            {"t": 1713830400, "o": 1680, "h": 1696, "l": 1678, "c": 1690, "v": 120000, "vw": 202800000, "pc": "0.90"},
                        ],
                    }
                ],
            },
            {
                "ret": 200,
                "data": [
                    {"symbol": "600519.SH", "name_cn": "贵州茅台"},
                ],
            },
        ]
    )
    fetcher = InfowayFetcher(api_key="test-key", session=session)

    quote = fetcher.get_realtime_quote("600519")

    assert quote is not None
    assert quote.code == "600519"
    assert quote.name == "贵州茅台"
    assert quote.source == RealtimeSource.INFOWAY
    assert quote.price == 1690
    assert quote.pre_close == 1675
    assert quote.change_amount == 15
    assert quote.change_pct == 0.9


def test_get_intraday_data_keeps_latest_session_for_time_mode():
    session = _DummySession(
        [
            {
                "ret": 200,
                "data": [
                    {
                        "s": "000001.SZ",
                        "respList": [
                            {"t": 1713778200, "o": 10.0, "h": 10.2, "l": 9.9, "c": 10.1, "v": 1000, "vw": 10100, "pc": "0.5"},
                            {"t": 1713864600, "o": 10.1, "h": 10.3, "l": 10.0, "c": 10.2, "v": 1200, "vw": 12240, "pc": "1.0"},
                            {"t": 1713864660, "o": 10.2, "h": 10.4, "l": 10.1, "c": 10.3, "v": 1500, "vw": 15450, "pc": "1.5"},
                        ],
                    }
                ],
            }
        ]
    )
    fetcher = InfowayFetcher(api_key="test-key", session=session)

    frame = fetcher.get_intraday_data("000001", granularity="time")

    assert isinstance(frame, pd.DataFrame)
    assert len(frame) == 2
    assert frame.iloc[0]["close"] == 10.2
    assert frame.iloc[-1]["close"] == 10.3


def test_get_stock_list_uses_cn_symbol_endpoint():
    session = _DummySession(
        [
            {
                "ret": 200,
                "data": [
                    {"symbol": "000001.SZ", "name_cn": "平安银行"},
                    {"symbol": "600519.SH", "name_cn": "贵州茅台"},
                ],
            }
        ]
    )
    fetcher = InfowayFetcher(api_key="test-key", session=session)

    stock_list = fetcher.get_stock_list()

    assert stock_list is not None
    assert list(stock_list["code"]) == ["000001", "600519"]
    assert list(stock_list["name"]) == ["平安银行", "贵州茅台"]
    assert session.calls[0]["params"] == {"type": "STOCK_CN"}
