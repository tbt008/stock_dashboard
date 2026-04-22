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
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List

import pandas as pd

from src.repositories.stock_repo import StockRepository

logger = logging.getLogger(__name__)

_MONITOR_CACHE: Dict[tuple[str, str], tuple[float, Dict[str, Any]]] = {}
_MONITOR_CACHE_LOCK = threading.RLock()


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

    def _normalize_eastmoney_intraday_frame(self, df: pd.DataFrame) -> pd.DataFrame:
        normalized = df.copy()
        normalized = normalized.rename(columns={
            "日期": "date",
            "时间": "date",
            "开盘": "open",
            "收盘": "close",
            "最高": "high",
            "最低": "low",
            "成交量": "volume",
            "成交额": "amount",
            "均价": "average",
            "均价线": "average",
        })

        keep_columns = ["date", "open", "high", "low", "close", "volume", "amount", "average"]
        available = [column for column in keep_columns if column in normalized.columns]
        normalized = normalized[available]

        if "amount" not in normalized.columns:
            normalized["amount"] = normalized.get("volume", 0).fillna(0) * normalized.get("close", 0).fillna(0)

        return normalized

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
        from data_provider.akshare_fetcher import AkshareFetcher
        from data_provider.efinance_fetcher import EfinanceFetcher

        eastmoney_sources = [
            ("efinance", lambda: EfinanceFetcher().get_realtime_quote(stock_code)),
            ("akshare_em", lambda: AkshareFetcher().get_realtime_quote(stock_code, source="em")),
        ]

        executor = ThreadPoolExecutor(max_workers=len(eastmoney_sources))
        futures = {executor.submit(loader): source_name for source_name, loader in eastmoney_sources}

        try:
            for future in as_completed(futures):
                source_name = futures[future]
                try:
                    payload = self._quote_to_payload(future.result(), stock_code, source_name)
                    if payload is not None:
                        return payload
                except Exception as exc:
                    logger.warning(f"A股东财实时行情获取失败[{source_name}] {stock_code}: {exc}")
        finally:
            executor.shutdown(wait=False, cancel_futures=True)

        return self.get_realtime_quote(stock_code)

    def _get_a_share_intraday_monitor_points(self, stock_code: str, granularity: str) -> tuple[List[Dict[str, Any]], str]:
        end_dt = datetime.now()
        lookback_days = 3 if granularity == "time" else 5 if granularity == "1m" else 15
        start_dt = end_dt - timedelta(days=lookback_days)
        start_date = start_dt.strftime("%Y%m%d")
        end_date = end_dt.strftime("%Y%m%d")
        klt = 1 if granularity in {"time", "1m"} else 5

        def build_points(frame: pd.DataFrame) -> List[Dict[str, Any]]:
            normalized = self._normalize_eastmoney_intraday_frame(frame)
            normalized["date"] = self._normalize_datetime_series(normalized["date"])
            normalized = normalized.dropna(subset=["date", "open", "high", "low", "close"]).sort_values("date")

            if granularity == "time" and not normalized.empty:
                latest_date = normalized["date"].dt.date.max()
                normalized = normalized[normalized["date"].dt.date == latest_date]

            return self._frame_to_monitor_points(
                normalized,
                label_format="%H:%M",
                average_window=12 if granularity == "time" else 10,
                limit=240 if granularity == "time" else 180 if granularity == "1m" else 120,
            )

        # efinance and akshare both encapsulate Eastmoney endpoints for A-share minute data.
        try:
            import efinance as ef

            raw_df = ef.stock.get_quote_history(
                stock_codes=stock_code,
                beg=start_date,
                end=end_date,
                klt=klt,
                fqt=1,
            )
            points = build_points(raw_df)
            if points:
                return points, f"eastmoney:efinance:{klt}m"
        except Exception as exc:
            logger.warning(f"A股东财分钟线获取失败[efinance] {stock_code} {granularity}: {exc}")

        try:
            import akshare as ak

            raw_df = ak.stock_zh_a_hist_min_em(
                symbol=stock_code,
                start_date=start_dt.strftime("%Y-%m-%d %H:%M:%S"),
                end_date=end_dt.strftime("%Y-%m-%d %H:%M:%S"),
                period=str(klt),
                adjust="qfq",
            )
            points = build_points(raw_df)
            if points:
                return points, f"eastmoney:akshare:{klt}m"
        except Exception as exc:
            logger.warning(f"A股东财分钟线获取失败[akshare] {stock_code} {granularity}: {exc}")

        try:
            points, source = self._get_intraday_monitor_points(stock_code, granularity)
            if points:
                logger.warning(
                    f"A股分钟线已回退到 YFinance: stock_code={stock_code}, granularity={granularity}, source={source}"
                )
                return points, source
        except Exception as exc:
            logger.warning(f"A股分钟线回退 YFinance 失败 {stock_code} {granularity}: {exc}")

        raise ValueError(f"未获取到 {stock_code} 的分钟级盯盘数据")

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

        with ThreadPoolExecutor(max_workers=2) as executor:
            quote_future = executor.submit(load_quote)
            data_future = executor.submit(load_series)

            try:
                data, source = data_future.result()
            except Exception as exc:
                logger.error(f"获取盯盘数据失败: {exc}", exc_info=True)
                raise

            try:
                quote = quote_future.result()
            except Exception as exc:
                logger.warning(f"获取盯盘实时行情失败，继续返回图表数据: {stock_code} {granularity} {exc}")
                quote = None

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
