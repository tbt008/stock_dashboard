# -*- coding: utf-8 -*-
"""
===================================
InfowayFetcher - A股实时/历史行情数据源
===================================

数据来源：Infoway HTTP API
文档：
- POST /stock/v2/batch_kline
- GET /common/basic/symbols/info
- GET /common/basic/symbols

定位：
1. 为 A 股提供一套可配置的付费实时/历史 K 线来源
2. 作为现有免费源的补充与兜底
3. 给 Web `/monitor` 提供更稳定的 A 股分钟线候选来源
"""

from __future__ import annotations

import logging
import os
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional

import pandas as pd
import requests

from .base import BaseFetcher, DataFetchError, STANDARD_COLUMNS, is_bse_code, normalize_stock_code
from .realtime_types import RealtimeSource, UnifiedRealtimeQuote, safe_float, safe_int

logger = logging.getLogger(__name__)


class InfowayFetcher(BaseFetcher):
    name = "InfowayFetcher"
    priority = int(os.getenv("INFOWAY_PRIORITY", "1"))

    _DEFAULT_BASE_URL = "https://data.infoway.io"
    _KLINE_ENDPOINT = "/stock/v2/batch_kline"
    _SYMBOL_INFO_ENDPOINT = "/common/basic/symbols/info"
    _SYMBOL_LIST_ENDPOINT = "/common/basic/symbols"

    _GRANULARITY_TO_KLINE_TYPE = {
        "time": 1,
        "1m": 1,
        "5m": 2,
        "day": 8,
        "week": 9,
    }

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        timeout: Optional[float] = None,
        session: Optional[requests.Session] = None,
    ) -> None:
        self._api_key = (api_key or os.getenv("INFOWAY_API_KEY", "")).strip()
        self._base_url = (base_url or os.getenv("INFOWAY_BASE_URL", self._DEFAULT_BASE_URL)).rstrip("/")
        self._timeout = float(timeout or os.getenv("INFOWAY_HTTP_TIMEOUT", "8"))
        self._session = session or requests.Session()
        self._stock_name_cache: Dict[str, str] = {}

    def _is_available(self) -> bool:
        return bool(self._api_key)

    @staticmethod
    def _to_infoway_symbol(stock_code: str) -> Optional[str]:
        code = normalize_stock_code(stock_code).upper()
        if not code.isdigit() or len(code) != 6:
            return None

        if is_bse_code(code):
            return f"{code}.BJ"
        if code.startswith(("600", "601", "603", "605", "688", "689", "510", "511", "512", "513", "515", "518", "588")):
            return f"{code}.SH"
        return f"{code}.SZ"

    @staticmethod
    def _normalize_percent(value: Any) -> Optional[float]:
        if value is None:
            return None
        text = str(value).strip()
        if not text:
            return None
        if text.endswith("%"):
            return safe_float(text[:-1])
        return safe_float(text)

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        json_body: Optional[Dict[str, Any]] = None,
    ) -> Any:
        if not self._is_available():
            raise DataFetchError("[InfowayFetcher] 未配置 INFOWAY_API_KEY")

        url = f"{self._base_url}{path}"
        response = self._session.request(
            method=method.upper(),
            url=url,
            params=params,
            json=json_body,
            headers={"apiKey": self._api_key},
            timeout=self._timeout,
        )
        response.raise_for_status()
        payload = response.json()
        ret = payload.get("ret")
        if ret != 200:
            raise DataFetchError(
                f"[InfowayFetcher] 请求失败: path={path}, ret={ret}, msg={payload.get('msg')}"
            )
        return payload.get("data") or []

    @classmethod
    def _extract_symbol_block(cls, data: Any, symbol: str) -> Optional[Dict[str, Any]]:
        symbol_upper = symbol.upper()
        for item in data or []:
            current_symbol = str(item.get("s") or item.get("symbol") or "").upper()
            if current_symbol == symbol_upper:
                return item
        return None

    @classmethod
    def _rows_to_frame(cls, rows: Iterable[Dict[str, Any]]) -> pd.DataFrame:
        normalized_rows: List[Dict[str, Any]] = []
        for row in rows or []:
            ts = safe_int(row.get("t") or row.get("timestamp"))
            if ts is None:
                continue
            normalized_rows.append(
                {
                    "date": datetime.fromtimestamp(ts),
                    "open": safe_float(row.get("o") or row.get("open_price")),
                    "high": safe_float(row.get("h") or row.get("high_price")),
                    "low": safe_float(row.get("l") or row.get("low_price")),
                    "close": safe_float(row.get("c") or row.get("current_close") or row.get("close_price")),
                    "volume": safe_float(row.get("v") or row.get("volume")),
                    "amount": safe_float(row.get("vm") or row.get("vw") or row.get("amount") or row.get("turnover")),
                    "pct_chg": cls._normalize_percent(row.get("pc") or row.get("change_percent")),
                }
            )

        if not normalized_rows:
            return pd.DataFrame(columns=STANDARD_COLUMNS)

        frame = pd.DataFrame(normalized_rows)
        frame = frame.dropna(subset=["date", "open", "high", "low", "close"])
        frame = frame.sort_values("date").reset_index(drop=True)
        return frame

    def _fetch_kline_frame(
        self,
        stock_code: str,
        *,
        granularity: str,
        limit: int,
        timestamp: Optional[int] = None,
    ) -> pd.DataFrame:
        symbol = self._to_infoway_symbol(stock_code)
        if symbol is None:
            raise DataFetchError(f"[InfowayFetcher] 仅支持 A 股代码: {stock_code}")

        kline_type = self._GRANULARITY_TO_KLINE_TYPE.get(granularity)
        if kline_type is None:
            raise DataFetchError(f"[InfowayFetcher] 不支持的粒度: {granularity}")

        request_body: Dict[str, Any] = {
            "klineType": kline_type,
            "klineNum": max(1, min(int(limit), 500)),
            "codes": symbol,
        }
        if timestamp is not None:
            request_body["timestamp"] = int(timestamp)

        data = self._request("POST", self._KLINE_ENDPOINT, json_body=request_body)
        symbol_block = self._extract_symbol_block(data, symbol)
        if not symbol_block:
            raise DataFetchError(f"[InfowayFetcher] 未获取到 {stock_code} 的 K 线数据")

        rows = symbol_block.get("respList") or symbol_block.get("kline_list") or []
        frame = self._rows_to_frame(rows)
        if frame.empty:
            raise DataFetchError(f"[InfowayFetcher] {stock_code} 返回的 K 线为空")
        return frame

    def _fetch_raw_data(self, stock_code: str, start_date: str, end_date: str) -> pd.DataFrame:
        # Infoway 日/周/月线支持按数量向前取数，这里按分析窗口保守多取。
        del start_date, end_date
        return self._fetch_kline_frame(stock_code, granularity="day", limit=240)

    def _normalize_data(self, df: pd.DataFrame, stock_code: str) -> pd.DataFrame:
        normalized = df.copy()
        normalized["code"] = normalize_stock_code(stock_code)
        keep_cols = ["code"] + STANDARD_COLUMNS
        existing_cols = [col for col in keep_cols if col in normalized.columns]
        return normalized[existing_cols]

    def get_intraday_data(self, stock_code: str, granularity: str = "time", limit: Optional[int] = None) -> pd.DataFrame:
        resolved_granularity = "1m" if granularity == "time" else granularity
        resolved_limit = limit or (240 if granularity == "time" else 180 if granularity == "1m" else 120)
        frame = self._fetch_kline_frame(stock_code, granularity=resolved_granularity, limit=resolved_limit)
        latest_date = pd.to_datetime(frame["date"], errors="coerce").dt.date.max()
        if granularity == "time" and latest_date is not None:
            frame = frame[pd.to_datetime(frame["date"], errors="coerce").dt.date == latest_date].copy()
        return frame.reset_index(drop=True)

    def get_realtime_quote(self, stock_code: str) -> Optional[UnifiedRealtimeQuote]:
        try:
            frame = self._fetch_kline_frame(stock_code, granularity="day", limit=2)
        except Exception as exc:
            logger.debug("[InfowayFetcher] 获取实时行情失败 %s: %s", stock_code, exc)
            return None

        if frame.empty:
            return None

        latest = frame.iloc[-1]
        previous_close = safe_float(frame.iloc[-2]["close"]) if len(frame) >= 2 else None
        price = safe_float(latest.get("close"))
        open_price = safe_float(latest.get("open"))
        high = safe_float(latest.get("high"))
        low = safe_float(latest.get("low"))
        pct = safe_float(latest.get("pct_chg"))
        change_amount = None
        if price is not None and previous_close not in (None, 0):
            change_amount = price - previous_close
            if pct is None:
                pct = (change_amount / previous_close) * 100

        name = self.get_stock_name(stock_code) or ""
        return UnifiedRealtimeQuote(
            code=normalize_stock_code(stock_code),
            name=name,
            source=RealtimeSource.INFOWAY,
            price=price,
            change_pct=pct,
            change_amount=change_amount,
            volume=safe_int(latest.get("volume")),
            amount=safe_float(latest.get("amount")),
            open_price=open_price,
            high=high,
            low=low,
            pre_close=previous_close,
            amplitude=((high - low) / previous_close * 100) if None not in (high, low, previous_close) and previous_close else None,
        )

    def get_stock_name(self, stock_code: str) -> Optional[str]:
        normalized_code = normalize_stock_code(stock_code)
        cached = self._stock_name_cache.get(normalized_code)
        if cached:
            return cached

        symbol = self._to_infoway_symbol(normalized_code)
        if symbol is None:
            return None

        try:
            data = self._request(
                "GET",
                self._SYMBOL_INFO_ENDPOINT,
                params={"type": "STOCK_CN", "symbols": symbol},
            )
        except Exception as exc:
            logger.debug("[InfowayFetcher] 获取股票名称失败 %s: %s", stock_code, exc)
            return None

        for item in data or []:
            if str(item.get("symbol", "")).upper() != symbol.upper():
                continue
            name = item.get("name_cn") or item.get("name_hk") or item.get("name_en")
            if name:
                self._stock_name_cache[normalized_code] = str(name)
                return str(name)
        return None

    def get_stock_list(self) -> Optional[pd.DataFrame]:
        try:
            data = self._request(
                "GET",
                self._SYMBOL_LIST_ENDPOINT,
                params={"type": "STOCK_CN"},
            )
        except Exception as exc:
            logger.debug("[InfowayFetcher] 获取股票列表失败: %s", exc)
            return None

        rows: List[Dict[str, Any]] = []
        for item in data or []:
            symbol = str(item.get("symbol") or "").upper()
            if not symbol:
                continue
            code = symbol.split(".", 1)[0]
            name = item.get("name_cn") or item.get("name_hk") or item.get("name_en")
            if name:
                self._stock_name_cache[code] = str(name)
            rows.append(
                {
                    "code": code,
                    "name": name,
                    "market": "CN",
                    "symbol": symbol,
                }
            )

        if not rows:
            return None
        return pd.DataFrame(rows)
