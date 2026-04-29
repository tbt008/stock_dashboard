# -*- coding: utf-8 -*-
"""
===================================
选股服务层
===================================

职责：
1. 对一批股票执行批量技术筛选
2. 复用现有趋势分析器输出综合评分
3. 生成候选列表、买点区间与排除原因
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Iterable, List, Optional, Tuple

from data_provider import DataFetcherManager
from src.config import Config, get_config
from src.services.name_to_code_resolver import resolve_name_to_code
from src.services.stock_code_utils import is_code_like, normalize_code
from src.services.watchlist_service import WatchlistService
from src.stock_analyzer import BuySignal, StockTrendAnalyzer

logger = logging.getLogger(__name__)


class StockSelectorService:
    """Batch stock selector built on top of the existing trend analyzer."""

    def __init__(
        self,
        *,
        config: Optional[Config] = None,
        fetcher_manager: Optional[DataFetcherManager] = None,
        trend_analyzer: Optional[StockTrendAnalyzer] = None,
        watchlist_service: Optional[WatchlistService] = None,
    ) -> None:
        self.config = config or get_config()
        self.fetcher_manager = fetcher_manager or DataFetcherManager()
        self.trend_analyzer = trend_analyzer or StockTrendAnalyzer()
        self.watchlist_service = watchlist_service or WatchlistService()

    def select_stocks(
        self,
        *,
        stock_codes: Optional[List[str]] = None,
        top_n: int = 10,
        min_score: int = 60,
        days: int = 120,
        include_watchlist: bool = True,
        include_realtime: bool = True,
    ) -> Dict[str, Any]:
        """Select candidate stocks from the given universe."""

        requested_count = len(stock_codes or [])
        universe, source, excluded = self._resolve_universe(
            stock_codes=stock_codes,
            include_watchlist=include_watchlist,
        )
        if not universe:
            raise ValueError("未提供可筛选的股票池，请传入 stock_codes 或启用 include_watchlist")

        evaluated_items: List[Tuple[Dict[str, Any], float]] = []
        for code in universe:
            try:
                candidate = self._evaluate_stock(
                    code=code,
                    days=days,
                    include_realtime=include_realtime,
                )
            except Exception as exc:
                logger.warning("选股评估失败 %s: %s", code, exc, exc_info=True)
                excluded.append(
                    {
                        "input_value": code,
                        "stock_code": code,
                        "reason": f"评估失败: {exc}",
                    }
                )
                continue

            if candidate.get("excluded_reason"):
                excluded.append(
                    {
                        "input_value": code,
                        "stock_code": code,
                        "reason": candidate["excluded_reason"],
                    }
                )
                continue

            bias_distance = abs(float(candidate.get("bias_ma5") or 0.0))
            evaluated_items.append((candidate, bias_distance))

        sorted_candidates = sorted(
            evaluated_items,
            key=lambda item: (
                -int(item[0].get("score") or 0),
                -float(item[0].get("trend_strength") or 0.0),
                item[1],
                str(item[0].get("stock_code") or ""),
            ),
        )

        items: List[Dict[str, Any]] = []
        for candidate, _ in sorted_candidates:
            score = int(candidate.get("score") or 0)
            buy_signal = str(candidate.get("buy_signal") or "")
            if score < min_score:
                excluded.append(
                    {
                        "input_value": candidate.get("stock_code"),
                        "stock_code": candidate.get("stock_code"),
                        "reason": f"综合评分 {score} 低于阈值 {min_score}",
                    }
                )
                continue
            if buy_signal not in {BuySignal.BUY.value, BuySignal.STRONG_BUY.value}:
                excluded.append(
                    {
                        "input_value": candidate.get("stock_code"),
                        "stock_code": candidate.get("stock_code"),
                        "reason": f"当前买入信号为 {buy_signal}，暂不纳入买入候选",
                    }
                )
                continue
            if len(items) < top_n:
                items.append(candidate)
                continue
            excluded.append(
                {
                    "input_value": candidate.get("stock_code"),
                    "stock_code": candidate.get("stock_code"),
                    "reason": f"候选位次超出 top_n={top_n}",
                }
            )

        return {
            "meta": {
                "source": source,
                "requested_count": requested_count,
                "resolved_count": len(universe),
                "evaluated_count": len(evaluated_items),
                "candidate_count": len(items),
                "excluded_count": len(excluded),
                "top_n": top_n,
                "min_score": min_score,
            },
            "items": items,
            "excluded": excluded,
        }

    def _resolve_universe(
        self,
        *,
        stock_codes: Optional[List[str]],
        include_watchlist: bool,
    ) -> Tuple[List[str], str, List[Dict[str, Any]]]:
        source = "request"
        excluded: List[Dict[str, Any]] = []
        raw_inputs = [str(code or "").strip() for code in (stock_codes or []) if str(code or "").strip()]

        if not raw_inputs and include_watchlist:
            source = "watchlist"
            raw_inputs = self.watchlist_service.list_codes()
            if not raw_inputs:
                refresh = getattr(self.config, "refresh_stock_list", None)
                if callable(refresh):
                    refresh()
                raw_inputs = list(getattr(self.config, "stock_list", []) or [])

        deduped: List[str] = []
        seen = set()
        for raw in raw_inputs:
            normalized = self._resolve_single_input(raw)
            if not normalized:
                excluded.append(
                    {
                        "input_value": raw,
                        "stock_code": None,
                        "reason": "无法解析为有效股票代码",
                    }
                )
                continue
            if normalized in seen:
                continue
            seen.add(normalized)
            deduped.append(normalized)
        return deduped, source, excluded

    def _resolve_single_input(self, raw: str) -> Optional[str]:
        text = str(raw or "").strip()
        if not text:
            return None
        if is_code_like(text):
            return normalize_code(text)
        resolved = resolve_name_to_code(text)
        if not resolved:
            return None
        return normalize_code(resolved)

    def _evaluate_stock(self, *, code: str, days: int, include_realtime: bool) -> Dict[str, Any]:
        frame, daily_source = self.fetcher_manager.get_daily_data(code, days=max(days, 60))
        if frame is None or frame.empty:
            return {"excluded_reason": "未获取到历史日线数据"}
        if len(frame) < 20:
            return {"excluded_reason": f"历史数据不足，仅获取到 {len(frame)} 个交易日"}

        result = self.trend_analyzer.analyze(frame, code)
        quote = None
        if include_realtime:
            try:
                quote = self.fetcher_manager.get_realtime_quote(code, log_final_failure=False)
            except Exception as exc:
                logger.debug("实时行情补充失败 %s: %s", code, exc)

        stock_name = self.fetcher_manager.get_stock_name(code, allow_realtime=include_realtime) or code
        current_price = self._pick_current_price(result.current_price, quote)
        support_levels = self._normalize_levels(result.support_levels)
        resistance_levels = self._normalize_levels(result.resistance_levels)
        buy_zone_low, buy_zone_high = self._build_buy_zone(
            current_price=current_price,
            support_levels=support_levels,
        )
        stop_loss = round(buy_zone_low * 0.97, 2) if buy_zone_low is not None else None
        take_profit = resistance_levels[0] if resistance_levels else None

        return {
            "stock_code": code,
            "stock_name": stock_name,
            "score": int(result.signal_score),
            "recommendation": self._build_recommendation_label(int(result.signal_score)),
            "buy_signal": result.buy_signal.value,
            "trend_status": result.trend_status.value,
            "trend_strength": float(result.trend_strength),
            "ma_alignment": result.ma_alignment,
            "current_price": current_price,
            "change_pct": round(float(getattr(quote, "change_pct", None)), 2) if getattr(quote, "change_pct", None) is not None else None,
            "bias_ma5": round(float(result.bias_ma5), 2) if result.bias_ma5 is not None else None,
            "volume_ratio_5d": round(float(result.volume_ratio_5d), 2) if result.volume_ratio_5d is not None else None,
            "buy_zone_low": buy_zone_low,
            "buy_zone_high": buy_zone_high,
            "stop_loss": stop_loss,
            "take_profit": take_profit,
            "support_levels": support_levels,
            "resistance_levels": resistance_levels,
            "reasons": list(result.signal_reasons[:3]),
            "risks": list(result.risk_factors[:3]),
            "daily_source": daily_source,
            "realtime_source": self._resolve_realtime_source(quote),
        }

    @staticmethod
    def _pick_current_price(fallback_price: Optional[float], quote: Any) -> Optional[float]:
        realtime_price = getattr(quote, "price", None)
        if realtime_price is not None:
            try:
                return round(float(realtime_price), 2)
            except (TypeError, ValueError):
                pass
        if fallback_price is None:
            return None
        return round(float(fallback_price), 2)

    @staticmethod
    def _normalize_levels(levels: Iterable[float]) -> List[float]:
        cleaned = sorted(
            {
                round(float(level), 2)
                for level in (levels or [])
                if level is not None
            }
        )
        return cleaned

    @staticmethod
    def _build_buy_zone(
        *,
        current_price: Optional[float],
        support_levels: List[float],
    ) -> Tuple[Optional[float], Optional[float]]:
        if not support_levels:
            return None, None

        if current_price is None:
            if len(support_levels) == 1:
                return support_levels[0], support_levels[0]
            return support_levels[-2], support_levels[-1]

        nearby_supports = [
            level for level in support_levels
            if level <= current_price * 1.02
        ]
        if not nearby_supports:
            nearby_supports = support_levels

        if len(nearby_supports) == 1:
            return nearby_supports[0], nearby_supports[0]
        return nearby_supports[-2], nearby_supports[-1]

    @staticmethod
    def _resolve_realtime_source(quote: Any) -> Optional[str]:
        source = getattr(quote, "source", None)
        if source is None:
            return None
        return getattr(source, "value", str(source))

    @staticmethod
    def _build_recommendation_label(score: int) -> str:
        if score >= 80:
            return "优先关注"
        if score >= 70:
            return "重点跟踪"
        return "候选观察"
