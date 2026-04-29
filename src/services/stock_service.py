# -*- coding: utf-8 -*-
"""
===================================
股票数据服务层
===================================

职责：
1. 封装股票数据获取逻辑
2. 提供实时行情和历史数据接口
"""

import logging
import re
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import datetime
from typing import Optional, Dict, Any, List, Tuple

import pandas as pd

from src.repositories.stock_repo import StockRepository

logger = logging.getLogger(__name__)

_MONITOR_CACHE: Dict[tuple[str, str], tuple[float, Dict[str, Any]]] = {}
_MONITOR_CACHE_LOCK = threading.RLock()
_MONITOR_EXECUTOR = ThreadPoolExecutor(max_workers=8, thread_name_prefix="stock-monitor")


class StockService:
    """
    股票数据服务
    
    封装股票数据获取的业务逻辑
    """
    
    def __init__(self):
        """初始化股票数据服务"""
        self.repo = StockRepository()

    @staticmethod
    def _monitor_cache_ttl_seconds(granularity: str) -> float:
        if granularity == "time":
            return 8.0
        if granularity in {"day", "week"}:
            return 45.0
        return 15.0

    def _get_cached_monitor_data(self, stock_code: str, granularity: str) -> Optional[Dict[str, Any]]:
        cache_key = (stock_code.upper(), granularity)
        ttl = self._monitor_cache_ttl_seconds(granularity)
        now = time.monotonic()

        with _MONITOR_CACHE_LOCK:
            cached = _MONITOR_CACHE.get(cache_key)
            if not cached:
                return None
            cached_at, payload = cached
            if now - cached_at > ttl:
                _MONITOR_CACHE.pop(cache_key, None)
                return None
            return payload

    def _set_cached_monitor_data(self, stock_code: str, granularity: str, payload: Dict[str, Any]) -> None:
        cache_key = (stock_code.upper(), granularity)
        with _MONITOR_CACHE_LOCK:
            _MONITOR_CACHE[cache_key] = (time.monotonic(), payload)

    @staticmethod
    def _normalize_monitor_stock_code(stock_code: str) -> str:
        code = stock_code.strip().upper()
        if code.startswith("HK") and code[2:].isdigit() and len(code[2:]) == 5:
            return code[2:]

        match = re.match(r"^(\d{5,6})\.(SH|SZ|HK|BJ)$", code)
        if match:
            return match.group(1)

        return code

    @classmethod
    def _infer_market_label(cls, stock_code: str) -> str:
        code = stock_code.strip().upper()

        if "." in code:
            suffix = code.rsplit(".", 1)[1]
            if suffix in {"SH", "SZ", "BJ"}:
                return "A股"
            if suffix == "HK":
                return "港股"

        normalized = cls._normalize_monitor_stock_code(code)
        if normalized.startswith("HK") or (normalized.isdigit() and len(normalized) == 5):
            return "港股"
        if normalized.isdigit() and len(normalized) == 6:
            return "A股"
        return "美股"

    @staticmethod
    def _normalize_datetime_series(series: pd.Series) -> pd.Series:
        dt_series = pd.to_datetime(series, errors="coerce")
        try:
            if getattr(dt_series.dt, "tz", None) is not None:
                dt_series = dt_series.dt.tz_convert(None)
        except TypeError:
            try:
                dt_series = dt_series.dt.tz_localize(None)
            except (TypeError, AttributeError):
                pass
        return dt_series

    def _frame_to_monitor_points(
        self,
        df: pd.DataFrame,
        *,
        label_format: str,
        average_window: int,
        limit: int,
    ) -> List[Dict[str, Any]]:
        normalized = df.copy()
        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        normalized = normalized.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")
        normalized["average"] = normalized["close"].rolling(window=average_window, min_periods=1).mean()

        if limit > 0:
            normalized = normalized.tail(limit)

        points: List[Dict[str, Any]] = []
        for _, row in normalized.iterrows():
            points.append({
                "timestamp": row["date"].isoformat(),
                "label": row["date"].strftime(label_format),
                "open": float(row["open"]),
                "high": float(row["high"]),
                "low": float(row["low"]),
                "close": float(row["close"]),
                "volume": float(row["volume"]) if pd.notna(row.get("volume")) else None,
                "amount": float(row["amount"]) if pd.notna(row.get("amount")) else None,
                "average": float(row["average"]) if pd.notna(row.get("average")) else None,
            })
        return points

    def _normalize_intraday_frame(self, df: pd.DataFrame, ticker: str) -> pd.DataFrame:
        normalized = df.copy()

        if isinstance(normalized.columns, pd.MultiIndex):
            ticker_level = normalized.columns.get_level_values(1)
            mask = ticker_level == ticker
            if mask.any():
                normalized = normalized.loc[:, mask].copy()
            normalized.columns = normalized.columns.get_level_values(0)

        normalized = normalized.reset_index()
        first_column = normalized.columns[0]
        normalized = normalized.rename(columns={
            first_column: "date",
            "Datetime": "date",
            "Date": "date",
            "Open": "open",
            "High": "high",
            "Low": "low",
            "Close": "close",
            "Volume": "volume",
        })

        if "amount" not in normalized.columns:
            normalized["amount"] = normalized.get("volume", 0).fillna(0) * normalized.get("close", 0).fillna(0)

        keep_columns = ["date", "open", "high", "low", "close", "volume", "amount"]
        return normalized[[column for column in keep_columns if column in normalized.columns]]

    @staticmethod
    def _monitor_granularity_to_minutes(granularity: str) -> int:
        if granularity in {"time", "1m"}:
            return 1
        if granularity == "5m":
            return 5
        raise ValueError(f"Unsupported intraday granularity: {granularity}")

    @staticmethod
    def _period_to_minutes(period: str) -> int:
        try:
            minutes = int(str(period).strip())
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Unsupported intraday period: {period}") from exc

        if minutes not in {1, 5, 15, 30, 60}:
            raise ValueError(f"Unsupported intraday period: {period}")
        return minutes

    @classmethod
    def _infer_market_tag(cls, stock_code: str) -> str:
        market_label = cls._infer_market_label(stock_code)
        if market_label == "A股":
            return "cn"
        if market_label == "港股":
            return "hk"
        return "us"

    @staticmethod
    def _safe_float(value: Any) -> Optional[float]:
        try:
            if value is None or pd.isna(value):
                return None
            return float(value)
        except (TypeError, ValueError):
            return None

    @classmethod
    def _to_a_share_minute_symbol(cls, stock_code: str) -> str:
        code = cls._normalize_monitor_stock_code(stock_code)
        if not code.isdigit() or len(code) != 6:
            raise ValueError(f"Unsupported A-share code for intraday data: {stock_code}")

        if code.startswith(("4", "8")):
            return f"bj{code}"
        if code.startswith(("5", "6", "9")):
            return f"sh{code}"
        return f"sz{code}"

    def _resolve_latest_session_date(self, stock_code: str):
        from data_provider.base import DataFetcherManager

        manager = DataFetcherManager()
        df, _ = manager.get_daily_data(stock_code, days=10)
        if df is None or df.empty or "date" not in df.columns:
            return None

        date_series = self._normalize_datetime_series(df["date"]).dropna()
        if date_series.empty:
            return None
        return date_series.dt.date.max()

    def _resolve_stock_name(self, stock_code: str, quote: Optional[Dict[str, Any]] = None) -> Optional[str]:
        if isinstance(quote, dict):
            stock_name = str(quote.get("stock_name") or "").strip()
            if stock_name:
                return stock_name

        try:
            from data_provider.base import DataFetcherManager

            return DataFetcherManager().get_stock_name(stock_code)
        except Exception:
            return None

    def _resolve_intraday_baseline_price(
        self,
        stock_code: str,
        quote: Optional[Dict[str, Any]] = None,
        session_date=None,
    ) -> Optional[float]:
        if isinstance(quote, dict):
            prev_close = self._safe_float(quote.get("prev_close"))
            if prev_close and prev_close > 0:
                return prev_close

        try:
            from data_provider.base import DataFetcherManager

            df, _ = DataFetcherManager().get_daily_data(stock_code, days=10)
            if df is None or df.empty:
                return None

            normalized = df.copy()
            normalized["date"] = self._normalize_datetime_series(normalized["date"])
            normalized = normalized.dropna(subset=["date", "close"]).sort_values("date")
            if normalized.empty:
                return None

            if session_date is not None:
                earlier = normalized[normalized["date"].dt.date < session_date]
                if not earlier.empty:
                    value = self._safe_float(earlier.iloc[-1].get("close"))
                    if value and value > 0:
                        return value

            if len(normalized) >= 2:
                value = self._safe_float(normalized.iloc[-2].get("close"))
                if value and value > 0:
                    return value

            return self._safe_float(normalized.iloc[-1].get("close"))
        except Exception:
            return None

    def _load_akshare_intraday_ticks(self, stock_code: str) -> pd.DataFrame:
        import akshare as ak

        df = ak.stock_intraday_em(symbol=stock_code)
        if df is None or df.empty:
            raise ValueError(f"No tick data for {stock_code}")

        normalized = df.rename(
            columns={
                "时间": "time",
                "成交价": "price",
                "手数": "hands",
                "买卖盘性质": "side",
            }
        ).copy()
        normalized["price"] = pd.to_numeric(normalized.get("price"), errors="coerce")
        normalized["hands"] = pd.to_numeric(normalized.get("hands"), errors="coerce")
        normalized = normalized.dropna(subset=["time", "price", "hands"])
        if normalized.empty:
            raise ValueError(f"No tick rows for {stock_code}")
        return normalized

    def _get_akshare_a_share_minute_frame(
        self,
        stock_code: str,
        period_minutes: int,
    ) -> Tuple[pd.DataFrame, str, Optional[object]]:
        import akshare as ak

        symbol = self._to_a_share_minute_symbol(stock_code)
        df = ak.stock_zh_a_minute(symbol=symbol, period=str(period_minutes))
        if df is None or df.empty:
            raise ValueError(f"No Akshare minute data for {stock_code}")

        normalized = df.rename(columns={"day": "date"}).copy()
        keep_columns = ["date", "open", "high", "low", "close", "volume", "amount"]
        normalized = normalized[[column for column in keep_columns if column in normalized.columns]]

        for column in ("open", "high", "low", "close", "volume", "amount"):
            if column in normalized.columns:
                normalized[column] = pd.to_numeric(normalized[column], errors="coerce")

        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        normalized = normalized.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")
        if normalized.empty:
            raise ValueError(f"No normalized Akshare minute rows for {stock_code}")

        session_date = normalized["date"].dt.date.max()
        if session_date is not None:
            normalized = normalized[normalized["date"].dt.date == session_date].copy()
        if normalized.empty:
            raise ValueError(f"No latest-session Akshare minute rows for {stock_code}")

        if "amount" not in normalized.columns:
            normalized["amount"] = normalized.get("close", 0).fillna(0) * normalized.get("volume", 0).fillna(0)

        return normalized.reset_index(drop=True), f"akshare:a_share_minute:{period_minutes}m", session_date

    def _aggregate_tick_frame_to_bars(
        self,
        tick_frame: pd.DataFrame,
        *,
        session_date,
        period_minutes: int,
    ) -> pd.DataFrame:
        normalized = tick_frame.copy()
        normalized["datetime"] = pd.to_datetime(
            session_date.isoformat() + " " + normalized["time"].astype(str),
            errors="coerce",
        )
        normalized = normalized.dropna(subset=["datetime", "price", "hands"]).sort_values("datetime")
        if normalized.empty:
            raise ValueError("Tick data cannot be aggregated")

        normalized["volume"] = normalized["hands"] * 100.0
        normalized["amount"] = normalized["volume"] * normalized["price"]
        normalized["bucket"] = normalized["datetime"].dt.floor(f"{period_minutes}min")

        bars = (
            normalized.groupby("bucket", as_index=False)
            .agg(
                open=("price", "first"),
                high=("price", "max"),
                low=("price", "min"),
                close=("price", "last"),
                volume=("volume", "sum"),
                amount=("amount", "sum"),
            )
            .rename(columns={"bucket": "date"})
        )
        bars = bars.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")
        if bars.empty:
            raise ValueError("No bars after tick aggregation")
        return bars.reset_index(drop=True)

    def _frame_to_intraday_points(
        self,
        df: pd.DataFrame,
        *,
        baseline_price: Optional[float],
    ) -> List[Dict[str, Any]]:
        normalized = df.copy()
        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        normalized = normalized.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")
        if normalized.empty:
            return []

        volume_cumsum = normalized["volume"].fillna(0).cumsum()
        amount_cumsum = normalized["amount"].fillna(0).cumsum()
        normalized["average_price"] = amount_cumsum.divide(volume_cumsum.where(volume_cumsum > 0))

        points: List[Dict[str, Any]] = []
        for _, row in normalized.iterrows():
            close_price = float(row["close"])
            change_percent = None
            if baseline_price is not None and baseline_price > 0:
                change_percent = round((close_price / baseline_price - 1) * 100, 2)
            points.append(
                {
                    "timestamp": row["date"].isoformat(),
                    "open": float(row["open"]),
                    "high": float(row["high"]),
                    "low": float(row["low"]),
                    "close": close_price,
                    "volume": float(row["volume"]) if pd.notna(row.get("volume")) else None,
                    "amount": float(row["amount"]) if pd.notna(row.get("amount")) else None,
                    "average_price": float(row["average_price"]) if pd.notna(row.get("average_price")) else None,
                    "change_percent": change_percent,
                }
            )
        return points

    def _get_a_share_tick_intraday_frame(
        self,
        stock_code: str,
        period_minutes: int,
    ) -> Tuple[pd.DataFrame, str, Optional[object]]:
        session_date = self._resolve_latest_session_date(stock_code)
        if session_date is None:
            raise ValueError(f"No latest session date for {stock_code}")

        tick_frame = self._load_akshare_intraday_ticks(stock_code)
        bars = self._aggregate_tick_frame_to_bars(
            tick_frame,
            session_date=session_date,
            period_minutes=period_minutes,
        )
        return bars, f"akshare:intraday_ticks:{period_minutes}m", session_date

    def _get_pytdx_intraday_frame(
        self,
        stock_code: str,
        period_minutes: int,
    ) -> Tuple[pd.DataFrame, str]:
        from data_provider.pytdx_fetcher import PytdxFetcher

        category_map = {
            5: 0,
            15: 1,
            30: 2,
            60: 3,
        }
        category = category_map.get(period_minutes)
        if category is None:
            raise ValueError(f"Pytdx does not support {period_minutes}m")

        fetcher = PytdxFetcher()
        market, code = fetcher._get_market_code(stock_code)
        with fetcher._pytdx_session() as api:
            raw = api.get_security_bars(category=category, market=market, code=code, start=0, count=240)
            if raw is None or len(raw) == 0:
                raise ValueError(f"No Pytdx intraday data for {stock_code}")
            df = api.to_df(raw)

        normalized = df.rename(
            columns={
                "datetime": "date",
                "vol": "volume",
            }
        ).copy()
        if "amount" not in normalized.columns:
            normalized["amount"] = normalized.get("close", 0).fillna(0) * normalized.get("volume", 0).fillna(0)
        keep_columns = ["date", "open", "high", "low", "close", "volume", "amount"]
        normalized = normalized[[column for column in keep_columns if column in normalized.columns]]
        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        normalized = normalized.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")
        if normalized.empty:
            raise ValueError(f"No Pytdx bars for {stock_code}")
        return normalized.reset_index(drop=True), f"pytdx:{period_minutes}m"

    def _get_yfinance_intraday_frame(
        self,
        stock_code: str,
        period_minutes: int,
    ) -> Tuple[pd.DataFrame, str, Optional[object]]:
        import yfinance as yf
        from data_provider.yfinance_fetcher import YfinanceFetcher

        interval_map = {
            1: "1m",
            5: "5m",
            15: "15m",
            30: "30m",
            60: "60m",
        }
        interval = interval_map[period_minutes]
        period = "1d" if period_minutes == 1 else "5d"
        fetcher = YfinanceFetcher()
        ticker = fetcher._convert_stock_code(stock_code)

        df = yf.download(
            tickers=ticker,
            period=period,
            interval=interval,
            progress=False,
            auto_adjust=False,
            prepost=False,
            multi_level_index=True,
        )

        if df is None or df.empty:
            raise ValueError(f"No yfinance intraday data for {stock_code}")

        normalized = self._normalize_intraday_frame(df, ticker)
        if normalized.empty:
            raise ValueError(f"No yfinance rows for {stock_code}")

        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        session_date = normalized["date"].dt.date.max()
        latest_session = normalized[normalized["date"].dt.date == session_date].copy()
        if latest_session.empty:
            latest_session = normalized.copy()
        return latest_session.reset_index(drop=True), f"yfinance:{interval}", session_date

    def _get_intraday_frame(
        self,
        stock_code: str,
        *,
        market_tag: str,
        period_minutes: int,
    ) -> Tuple[pd.DataFrame, str, Optional[object]]:
        if market_tag == "cn":
            errors: List[str] = []

            try:
                return self._get_akshare_a_share_minute_frame(stock_code, period_minutes)
            except Exception as exc:
                errors.append(str(exc))

            if period_minutes in {5, 15, 30, 60}:
                try:
                    frame, source = self._get_pytdx_intraday_frame(stock_code, period_minutes)
                    session_date = self._normalize_datetime_series(frame["date"]).dt.date.max()
                    return frame, source, session_date
                except Exception as exc:
                    errors.append(str(exc))

            if period_minutes in {1, 5}:
                try:
                    from data_provider.infoway_fetcher import InfowayFetcher

                    fetcher = InfowayFetcher()
                    if fetcher._is_available():
                        granularity = "1m" if period_minutes == 1 else "5m"
                        frame = fetcher.get_intraday_data(stock_code, granularity=granularity)
                        if frame is not None and not frame.empty:
                            session_date = self._normalize_datetime_series(frame["date"]).dt.date.max()
                            return frame, f"infoway:{granularity}", session_date
                except Exception as exc:
                    errors.append(str(exc))

            raise ValueError("; ".join(item for item in errors if item) or f"No intraday data for {stock_code}")

        return self._get_yfinance_intraday_frame(stock_code, period_minutes)

    @staticmethod
    def _quote_to_payload(quote: Any, stock_code: str, source: Optional[str] = None) -> Optional[Dict[str, Any]]:
        if quote is None or not getattr(quote, "has_basic_data", lambda: False)():
            return None

        return {
            "stock_code": getattr(quote, "code", stock_code),
            "stock_name": getattr(quote, "name", None),
            "current_price": getattr(quote, "price", 0.0) or 0.0,
            "change": getattr(quote, "change_amount", None),
            "change_percent": getattr(quote, "change_pct", None),
            "open": getattr(quote, "open_price", None),
            "high": getattr(quote, "high", None),
            "low": getattr(quote, "low", None),
            "prev_close": getattr(quote, "pre_close", None),
            "volume": getattr(quote, "volume", None),
            "amount": getattr(quote, "amount", None),
            "update_time": datetime.now().isoformat(),
            "source": source,
        }

    def _get_a_share_monitor_quote(self, stock_code: str) -> Optional[Dict[str, Any]]:
        return self.get_realtime_quote(stock_code)

    def _get_a_share_intraday_monitor_points(self, stock_code: str, granularity: str) -> tuple[List[Dict[str, Any]], str]:
        try:
            period_minutes = self._monitor_granularity_to_minutes(granularity)
            frame, source, _ = self._get_intraday_frame(
                stock_code,
                market_tag="cn",
                period_minutes=period_minutes,
            )
            points = self._frame_to_monitor_points(
                frame,
                label_format="%H:%M",
                average_window=12 if period_minutes == 1 else 10,
                limit=240 if period_minutes == 1 else 120,
            )
            if points:
                return points, source
        except Exception as exc:
            logger.warning("A股逐笔聚合分钟线获取失败 %s %s: %s", stock_code, granularity, exc)

        infoway_points, infoway_source = self._get_infoway_intraday_monitor_points(stock_code, granularity)
        if infoway_points:
            return infoway_points, infoway_source

        try:
            points, source = self._get_intraday_monitor_points(stock_code, granularity)
            if points:
                return points, source
        except Exception as exc:
            logger.warning(f"A股分钟线获取失败 {stock_code} {granularity}: {exc}")

        raise ValueError(f"未获取到 {stock_code} 的分钟级盯盘数据")

    def _get_infoway_intraday_monitor_points(self, stock_code: str, granularity: str) -> tuple[List[Dict[str, Any]], str]:
        try:
            from data_provider.infoway_fetcher import InfowayFetcher

            fetcher = InfowayFetcher()
            if not fetcher._is_available():
                return [], ""

            frame = fetcher.get_intraday_data(stock_code, granularity=granularity)
            if frame is None or frame.empty:
                return [], ""

            limit = 240 if granularity == "time" else 180 if granularity == "1m" else 120
            points = self._frame_to_monitor_points(
                frame,
                label_format="%H:%M",
                average_window=12 if granularity == "time" else 10,
                limit=limit,
            )
            if not points:
                return [], ""
            suffix = "1m" if granularity in {"time", "1m"} else "5m"
            return points, f"infoway:{suffix}"
        except Exception as exc:
            logger.warning("Infoway A股分钟线获取失败 %s %s: %s", stock_code, granularity, exc)
            return [], ""

    def _get_intraday_monitor_points(self, stock_code: str, granularity: str) -> tuple[List[Dict[str, Any]], str]:
        import yfinance as yf
        from data_provider.yfinance_fetcher import YfinanceFetcher

        interval = "1m" if granularity in {"time", "1m"} else "5m"
        period = "1d" if interval == "1m" else "5d"
        limit = 240 if granularity == "time" else 180 if granularity == "1m" else 120
        fetcher = YfinanceFetcher()
        ticker = fetcher._convert_stock_code(stock_code)

        df = yf.download(
            tickers=ticker,
            period=period,
            interval=interval,
            progress=False,
            auto_adjust=False,
            prepost=False,
            multi_level_index=True,
        )

        if df is None or df.empty:
            raise ValueError(f"未获取到 {stock_code} 的 {granularity} 实时数据")

        normalized = self._normalize_intraday_frame(df, ticker)
        if normalized.empty:
            raise ValueError(f"未获取到 {stock_code} 的 {granularity} 实时数据")

        latest_date = self._normalize_datetime_series(normalized["date"]).dt.date.max()
        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        if granularity == "time":
            normalized = normalized[normalized["date"].dt.date == latest_date]

        return (
            self._frame_to_monitor_points(
                normalized,
                label_format="%H:%M",
                average_window=12 if granularity == "time" else 10,
                limit=limit,
            ),
            f"yfinance:{interval}",
        )

    def _get_daily_monitor_points(self, stock_code: str, granularity: str) -> tuple[List[Dict[str, Any]], str]:
        from data_provider.base import DataFetcherManager

        manager = DataFetcherManager()
        days = 260 if granularity == "week" else 120
        df, source = manager.get_daily_data(stock_code, days=days)
        if df is None or df.empty:
            raise ValueError(f"未获取到 {stock_code} 的历史行情数据")

        normalized = df.copy()
        normalized["date"] = self._normalize_datetime_series(normalized["date"])
        normalized = normalized.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")

        if granularity == "week":
            weekly = (
                normalized
                .set_index("date")
                .resample("W-FRI")
                .agg({
                    "open": "first",
                    "high": "max",
                    "low": "min",
                    "close": "last",
                    "volume": "sum",
                    "amount": "sum",
                })
                .dropna(subset=["open", "high", "low", "close"])
                .reset_index()
            )
            return (
                self._frame_to_monitor_points(
                    weekly,
                    label_format="%m-%d",
                    average_window=3,
                    limit=36,
                ),
                source,
            )

        return (
            self._frame_to_monitor_points(
                normalized,
                label_format="%m-%d",
                average_window=5,
                limit=60,
            ),
            source,
        )
    
    def get_realtime_quote(self, stock_code: str) -> Optional[Dict[str, Any]]:
        """
        获取股票实时行情
        
        Args:
            stock_code: 股票代码
            
        Returns:
            实时行情数据字典
        """
        try:
            # 调用数据获取器获取实时行情
            from data_provider.base import DataFetcherManager
            
            manager = DataFetcherManager()
            quote = manager.get_realtime_quote(stock_code)
            
            if quote is None:
                logger.warning(f"获取 {stock_code} 实时行情失败")
                return None
            
            return self._quote_to_payload(quote, stock_code)
            
        except ImportError:
            logger.warning("DataFetcherManager 未找到，使用占位数据")
            return self._get_placeholder_quote(stock_code)
        except Exception as e:
            logger.error(f"获取实时行情失败: {e}", exc_info=True)
            return None
    
    def get_history_data(
        self,
        stock_code: str,
        period: str = "daily",
        days: int = 30
    ) -> Dict[str, Any]:
        """
        获取股票历史行情
        
        Args:
            stock_code: 股票代码
            period: K 线周期 (daily/weekly/monthly)
            days: 获取天数
            
        Returns:
            历史行情数据字典
            
        Raises:
            ValueError: 当 period 不是 daily 时抛出（weekly/monthly 暂未实现）
        """
        # 验证 period 参数，只支持 daily
        if period != "daily":
            raise ValueError(
                f"暂不支持 '{period}' 周期，目前仅支持 'daily'。"
                "weekly/monthly 聚合功能将在后续版本实现。"
            )
        
        try:
            # 调用数据获取器获取历史数据
            from data_provider.base import DataFetcherManager
            
            manager = DataFetcherManager()
            df, source = manager.get_daily_data(stock_code, days=days)
            
            if df is None or df.empty:
                logger.warning(f"获取 {stock_code} 历史数据失败")
                return {"stock_code": stock_code, "period": period, "data": []}
            
            # 获取股票名称
            stock_name = manager.get_stock_name(stock_code)
            
            # 转换为响应格式
            data = []
            for _, row in df.iterrows():
                date_val = row.get("date")
                if hasattr(date_val, "strftime"):
                    date_str = date_val.strftime("%Y-%m-%d")
                else:
                    date_str = str(date_val)
                
                data.append({
                    "date": date_str,
                    "open": float(row.get("open", 0)),
                    "high": float(row.get("high", 0)),
                    "low": float(row.get("low", 0)),
                    "close": float(row.get("close", 0)),
                    "volume": float(row.get("volume", 0)) if row.get("volume") else None,
                    "amount": float(row.get("amount", 0)) if row.get("amount") else None,
                    "change_percent": float(row.get("pct_chg", 0)) if row.get("pct_chg") else None,
                })
            
            return {
                "stock_code": stock_code,
                "stock_name": stock_name,
                "period": period,
                "data": data,
            }
            
        except ImportError:
            logger.warning("DataFetcherManager 未找到，返回空数据")
            return {"stock_code": stock_code, "period": period, "data": []}
        except Exception as e:
            logger.error(f"获取历史数据失败: {e}", exc_info=True)
            return {"stock_code": stock_code, "period": period, "data": []}

    def get_intraday_data(self, stock_code: str, period: str = "1") -> Dict[str, Any]:
        period_minutes = self._period_to_minutes(period)
        provider_code = self._normalize_monitor_stock_code(stock_code)
        market_tag = self._infer_market_tag(stock_code)

        quote = self.get_realtime_quote(provider_code)
        frame, source, session_date = self._get_intraday_frame(
            provider_code,
            market_tag=market_tag,
            period_minutes=period_minutes,
        )
        baseline_price = self._resolve_intraday_baseline_price(
            provider_code,
            quote=quote,
            session_date=session_date,
        )
        points = self._frame_to_intraday_points(frame, baseline_price=baseline_price)
        if not points:
            raise ValueError(f"No intraday data for {provider_code}")

        return {
            "stock_code": provider_code,
            "stock_name": self._resolve_stock_name(provider_code, quote=quote),
            "market": market_tag,
            "period": str(period_minutes),
            "source": source,
            "session_date": session_date.isoformat() if session_date else None,
            "baseline_price": baseline_price,
            "update_time": datetime.now().isoformat(),
            "points": points,
        }

    def get_monitor_data(self, stock_code: str, granularity: str = "time") -> Dict[str, Any]:
        allowed = {"time", "1m", "5m", "day", "week"}
        if granularity not in allowed:
            raise ValueError(f"不支持的盯盘粒度: {granularity}")

        provider_code = self._normalize_monitor_stock_code(stock_code)
        cached = self._get_cached_monitor_data(provider_code, granularity)
        if cached is not None:
            return cached

        market = self._infer_market_label(stock_code)

        def load_quote() -> Optional[Dict[str, Any]]:
            return self._get_a_share_monitor_quote(provider_code) if market == "A股" else self.get_realtime_quote(provider_code)

        def load_series() -> tuple[List[Dict[str, Any]], str]:
            if granularity in {"time", "1m", "5m"}:
                if market == "A股":
                    return self._get_a_share_intraday_monitor_points(provider_code, granularity)
                return self._get_intraday_monitor_points(provider_code, granularity)
            return self._get_daily_monitor_points(provider_code, granularity)

        quote = None
        quote_future = _MONITOR_EXECUTOR.submit(load_quote)
        data_future = _MONITOR_EXECUTOR.submit(load_series)

        _done, _pending = wait({quote_future, data_future}, return_when=FIRST_COMPLETED)
        data = None
        source = ""
        try:
            data, source = data_future.result()
        except Exception as exc:
            if granularity in {"time", "1m", "5m"}:
                logger.warning(
                    "鍒嗛挓绾х洴鐩樻暟鎹笉鍙敤锛屽洖閫€鍒扮湡瀹炴棩绾挎暟鎹? %s %s %s",
                    stock_code,
                    granularity,
                    exc,
                )
                data, fallback_source = self._get_daily_monitor_points(provider_code, "day")
                source = f"{fallback_source}:daily_fallback"
            else:
                logger.error(f"鑾峰彇鐩洏鏁版嵁澶辫触: {exc}", exc_info=True)
                raise

        if quote_future.done():
            try:
                quote = quote_future.result()
            except Exception as exc:
                logger.warning(f"鑾峰彇鐩洏瀹炴椂琛屾儏澶辫触锛岀户缁繑鍥炲浘琛ㄦ暟鎹? {stock_code} {granularity} {exc}")
                quote = None
        else:
            logger.info("鐩洏瀹炴椂琛屾儏浠嶅湪鍔犺浇锛屽厛杩斿洖宸插氨缁浘琛ㄦ暟鎹? %s %s", stock_code, granularity)

        stock_name = None
        if quote:
            stock_name = quote.get("stock_name")

        if not stock_name and data:
            try:
                from data_provider.base import DataFetcherManager
                stock_name = DataFetcherManager().get_stock_name(provider_code)
            except Exception:
                stock_name = None

        payload = {
            "stock_code": provider_code,
            "stock_name": stock_name,
            "market": market,
            "granularity": granularity,
            "source": quote.get("source") if isinstance(quote, dict) and quote.get("source") else source,
            "quote": quote,
            "data": data,
            "update_time": datetime.now().isoformat(),
        }
        self._set_cached_monitor_data(provider_code, granularity, payload)
        return payload
    
    def _get_placeholder_quote(self, stock_code: str) -> Dict[str, Any]:
        """
        获取占位行情数据（用于测试）
        
        Args:
            stock_code: 股票代码
            
        Returns:
            占位行情数据
        """
        return {
            "stock_code": stock_code,
            "stock_name": f"股票{stock_code}",
            "current_price": 0.0,
            "change": None,
            "change_percent": None,
            "open": None,
            "high": None,
            "low": None,
            "prev_close": None,
            "volume": None,
            "amount": None,
            "update_time": datetime.now().isoformat(),
        }
