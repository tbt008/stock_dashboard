# -*- coding: utf-8 -*-
"""Market overview aggregation service for the Web dashboard."""

from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from dataclasses import asdict
from datetime import datetime
from typing import Any, Dict, List, Optional

from data_provider.base import DataFetcherManager
from src.market_analyzer import MarketAnalyzer, MarketOverview

logger = logging.getLogger(__name__)

_OVERVIEW_CACHE: Dict[str, tuple[float, Dict[str, Any]]] = {}
_OVERVIEW_CACHE_LOCK = threading.RLock()
_OVERVIEW_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="market-overview")


class MarketOverviewService:
    """Build a lightweight market dashboard payload for the homepage."""

    def __init__(self, data_manager: Optional[DataFetcherManager] = None):
        self.data_manager = data_manager or DataFetcherManager()

    @staticmethod
    def _cache_ttl_seconds(region: str) -> float:
        return 45.0 if region == "cn" else 60.0

    def _get_cached_overview(self, region: str) -> Optional[Dict[str, Any]]:
        now = time.monotonic()
        ttl = self._cache_ttl_seconds(region)
        with _OVERVIEW_CACHE_LOCK:
            cached = _OVERVIEW_CACHE.get(region)
            if not cached:
                return None
            cached_at, payload = cached
            if now - cached_at > ttl:
                _OVERVIEW_CACHE.pop(region, None)
                return None
            return payload

    def _set_cached_overview(self, region: str, payload: Dict[str, Any]) -> None:
        with _OVERVIEW_CACHE_LOCK:
            _OVERVIEW_CACHE[region] = (time.monotonic(), payload)

    def _build_overview_parallel(self, region: str) -> tuple[MarketOverview, Optional[int]]:
        analyzer = MarketAnalyzer(region=region)
        analyzer.data_manager = self.data_manager
        overview = MarketOverview(date=datetime.now().strftime("%Y-%m-%d"))

        executor = _OVERVIEW_EXECUTOR
        future_indices = executor.submit(analyzer._get_main_indices)
        future_stats = (
            executor.submit(self.data_manager.get_market_stats)
            if analyzer.profile.has_market_stats
            else None
        )
        future_sectors = (
            executor.submit(self.data_manager.get_sector_rankings, 5)
            if analyzer.profile.has_sector_rankings
            else None
        )
        future_broken_board = (
            executor.submit(
                self.data_manager.get_broken_board_count,
                overview.date.replace("-", ""),
            )
            if region == "cn"
            else None
        )

        try:
            overview.indices = future_indices.result(timeout=8) or []
        except TimeoutError:
            logger.warning("Timed out loading market indices for %s", region)
        except Exception as exc:
            logger.warning("Failed to load market indices for %s: %s", region, exc)

        if future_stats is not None:
            try:
                stats = future_stats.result(timeout=8) or {}
                overview.up_count = int(stats.get("up_count", 0) or 0)
                overview.down_count = int(stats.get("down_count", 0) or 0)
                overview.flat_count = int(stats.get("flat_count", 0) or 0)
                overview.limit_up_count = int(stats.get("limit_up_count", 0) or 0)
                overview.limit_down_count = int(stats.get("limit_down_count", 0) or 0)
                overview.total_amount = float(stats.get("total_amount", 0.0) or 0.0)
            except TimeoutError:
                logger.warning("Timed out loading market stats for %s", region)
            except Exception as exc:
                logger.warning("Failed to load market stats for %s: %s", region, exc)

        if future_sectors is not None:
            try:
                top_sectors, bottom_sectors = future_sectors.result(timeout=10) or ([], [])
                overview.top_sectors = top_sectors or []
                overview.bottom_sectors = bottom_sectors or []
            except TimeoutError:
                logger.warning("Timed out loading sector rankings for %s", region)
            except Exception as exc:
                logger.warning("Failed to load sector rankings for %s: %s", region, exc)

        broken_board_count = None
        if future_broken_board is not None:
            try:
                broken_board_count = future_broken_board.result(timeout=6)
            except TimeoutError:
                logger.warning("Timed out loading broken board count for %s", region)
            except Exception as exc:
                logger.warning("Failed to load broken board count for %s: %s", region, exc)
        return overview, broken_board_count

    def get_overview(self, region: str = "cn") -> Dict[str, Any]:
        cached = self._get_cached_overview(region)
        if cached is not None:
            return cached

        overview, broken_board_count = self._build_overview_parallel(region)
        payload = {
            "date": overview.date,
            "region": region,
            "update_time": datetime.now().isoformat(),
            "indices": [asdict(item) for item in overview.indices],
            "up_count": overview.up_count,
            "down_count": overview.down_count,
            "flat_count": overview.flat_count,
            "limit_up_count": overview.limit_up_count,
            "broken_board_count": broken_board_count,
            "limit_down_count": overview.limit_down_count,
            "total_amount": overview.total_amount,
            "top_sectors": self._normalize_sectors(overview.top_sectors),
            "bottom_sectors": self._normalize_sectors(overview.bottom_sectors),
            "insight": self._build_insight(overview, broken_board_count),
        }
        self._set_cached_overview(region, payload)
        return payload

    @staticmethod
    def _normalize_sectors(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        normalized: List[Dict[str, Any]] = []
        for item in items:
            name = str(item.get("name") or "").strip()
            if not name:
                continue
            try:
                change_pct = float(item.get("change_pct", 0.0))
            except (TypeError, ValueError):
                change_pct = 0.0
            normalized.append({"name": name, "change_pct": change_pct})
        return normalized

    def _build_insight(
        self,
        overview: MarketOverview,
        broken_board_count: Optional[int],
    ) -> Dict[str, Any]:
        breadth_ratio = self._calc_breadth_ratio(overview.up_count, overview.down_count)
        score = self._calc_sentiment_score(overview, broken_board_count, breadth_ratio)
        stance = self._resolve_stance(score)
        dominant_sector = overview.top_sectors[0]["name"] if overview.top_sectors else None
        focus_sectors = [item["name"] for item in overview.top_sectors[:3] if item.get("name")]

        return {
            "sentiment_score": score,
            "sentiment_label": self._resolve_sentiment_label(score),
            "stance": stance,
            "entry_advice": self._resolve_entry_advice(stance),
            "position_hint": self._resolve_position_hint(stance),
            "dominant_sector": dominant_sector,
            "summary": self._build_summary(overview, score, stance, dominant_sector),
            "signals": self._build_signals(overview, broken_board_count, breadth_ratio, focus_sectors),
        }

    @staticmethod
    def _calc_breadth_ratio(up_count: int, down_count: int) -> Optional[float]:
        total = up_count + down_count
        if total <= 0:
            return None
        return up_count / total

    def _calc_sentiment_score(
        self,
        overview: MarketOverview,
        broken_board_count: Optional[int],
        breadth_ratio: Optional[float],
    ) -> int:
        score = 52.0
        indices = overview.indices or []

        if indices:
            avg_change = sum(item.change_pct for item in indices) / len(indices)
            positive_count = sum(1 for item in indices if item.change_pct > 0)
            score += positive_count * 5
            score += max(min(avg_change * 8, 12), -12)

        if breadth_ratio is not None:
            score += (breadth_ratio - 0.5) * 40

        score += max(min((overview.limit_up_count - overview.limit_down_count) * 0.6, 14), -14)

        if overview.total_amount >= 14_000:
            score += 6
        elif 0 < overview.total_amount <= 9_000:
            score -= 6

        if overview.top_sectors:
            leader_change = float(overview.top_sectors[0].get("change_pct", 0.0))
            if leader_change >= 3:
                score += 4
            elif leader_change <= 1:
                score -= 3

        if broken_board_count is not None and overview.limit_up_count > 0:
            broken_ratio = broken_board_count / max(overview.limit_up_count, 1)
            if broken_ratio >= 0.45:
                score -= 10
            elif broken_ratio <= 0.2:
                score += 4

        return max(0, min(100, round(score)))

    @staticmethod
    def _resolve_stance(score: int) -> str:
        if score >= 67:
            return "offensive"
        if score >= 45:
            return "balanced"
        return "defensive"

    @staticmethod
    def _resolve_sentiment_label(score: int) -> str:
        if score >= 75:
            return "高热进攻"
        if score >= 60:
            return "偏暖轮动"
        if score >= 45:
            return "震荡观察"
        if score >= 30:
            return "偏冷谨慎"
        return "防守优先"

    @staticmethod
    def _resolve_entry_advice(stance: str) -> str:
        if stance == "offensive":
            return "可以围绕主线前排分批试仓，但依旧不追尾盘加速。"
        if stance == "balanced":
            return "可以小仓位试错，优先等分歧回流确认后再入手。"
        return "暂时不建议贸然入手，先等情绪修复和主线重新聚焦。"

    @staticmethod
    def _resolve_position_hint(stance: str) -> str:
        if stance == "offensive":
            return "参考仓位：4-6 成，聚焦强主线龙头。"
        if stance == "balanced":
            return "参考仓位：2-4 成，快进快出，先看确认。"
        return "参考仓位：0-2 成，以防守和观察为主。"

    @staticmethod
    def _build_summary(
        overview: MarketOverview,
        score: int,
        stance: str,
        dominant_sector: Optional[str],
    ) -> str:
        stance_text = {
            "offensive": "市场允许进攻",
            "balanced": "市场处于均衡博弈",
            "defensive": "市场更适合防守",
        }[stance]
        sector_text = f"主力资金集中在 {dominant_sector}" if dominant_sector else "主线板块尚不够聚焦"
        return (
            f"情绪分 {score}，{stance_text}。"
            f" 涨停 {overview.limit_up_count} 家、跌停 {overview.limit_down_count} 家，{sector_text}。"
        )

    @staticmethod
    def _build_signals(
        overview: MarketOverview,
        broken_board_count: Optional[int],
        breadth_ratio: Optional[float],
        focus_sectors: List[str],
    ) -> List[str]:
        signals: List[str] = []
        if breadth_ratio is not None:
            signals.append(
                f"上涨家数占比 {breadth_ratio * 100:.1f}%，市场宽度 {'偏强' if breadth_ratio >= 0.55 else '一般' if breadth_ratio >= 0.45 else '偏弱'}。"
            )
        signals.append(
            f"涨停 - 跌停 = {overview.limit_up_count - overview.limit_down_count}，短线情绪{'占优' if overview.limit_up_count >= overview.limit_down_count else '承压'}。"
        )
        if broken_board_count is not None:
            signals.append(
                f"炸板 {broken_board_count} 家，封板稳定度{'偏弱' if broken_board_count > max(overview.limit_up_count, 1) * 0.35 else '尚可'}。"
            )
        if focus_sectors:
            signals.append(f"主力关注板块：{'、'.join(focus_sectors)}。")
        return signals
