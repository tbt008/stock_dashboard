# -*- coding: utf-8 -*-
"""Database access helpers for the unified watchlist tables."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy import delete, func, select

from src.services.stock_code_utils import normalize_code
from src.storage import DatabaseManager, Watchlist, WatchlistItem


DEFAULT_WATCHLIST_CODE = "default_watchlist"
DEFAULT_WATCHLIST_NAME = "Default Watchlist"


class WatchlistRepository:
    """Thin repository around the unified watchlist tables."""

    def __init__(self, db_manager: Optional[DatabaseManager] = None) -> None:
        self.db = db_manager or DatabaseManager.get_instance()

    def _ensure_default_watchlist(self, session) -> Watchlist:
        row = session.execute(
            select(Watchlist)
            .where(Watchlist.code == DEFAULT_WATCHLIST_CODE)
            .limit(1)
        ).scalar_one_or_none()
        if row is None:
            row = Watchlist(
                code=DEFAULT_WATCHLIST_CODE,
                name=DEFAULT_WATCHLIST_NAME,
                owner_type="system",
                source="import",
                enabled=True,
            )
            session.add(row)
            session.flush()
        return row

    @staticmethod
    def _normalized_symbol(value: str) -> str:
        normalized = normalize_code((value or "").strip().upper())
        return normalized or (value or "").strip().upper()

    def _find_existing_item(self, session, *, watchlist_id: int, code: str) -> Optional[WatchlistItem]:
        target = self._normalized_symbol(code)
        rows = session.execute(
            select(WatchlistItem)
            .where(WatchlistItem.watchlist_id == watchlist_id)
            .order_by(WatchlistItem.sort_order.asc(), WatchlistItem.id.asc())
        ).scalars().all()
        for row in rows:
            if self._normalized_symbol(row.symbol) == target:
                return row
        return None

    def reconcile_duplicates(self) -> int:
        with self.db.session_scope() as session:
            watchlist = self._ensure_default_watchlist(session)
            rows = session.execute(
                select(WatchlistItem)
                .where(WatchlistItem.watchlist_id == watchlist.id)
                .order_by(WatchlistItem.sort_order.asc(), WatchlistItem.id.asc())
            ).scalars().all()
            seen: set[str] = set()
            deleted = 0
            for row in rows:
                symbol_key = self._normalized_symbol(row.symbol)
                if symbol_key in seen:
                    session.delete(row)
                    deleted += 1
                    continue
                seen.add(symbol_key)
            return deleted

    def list_items(self) -> List[WatchlistItem]:
        with self.db.get_session() as session:
            watchlist = self._ensure_default_watchlist(session)
            rows = session.execute(
                select(WatchlistItem)
                .where(
                    WatchlistItem.watchlist_id == watchlist.id,
                    WatchlistItem.enabled.is_(True),
                )
                .order_by(WatchlistItem.sort_order.asc(), WatchlistItem.id.asc())
            ).scalars().all()
            return list(rows)

    def get_by_code(self, code: str) -> Optional[WatchlistItem]:
        with self.db.get_session() as session:
            watchlist = self._ensure_default_watchlist(session)
            return self._find_existing_item(session, watchlist_id=watchlist.id, code=code)

    @staticmethod
    def _to_record(row: WatchlistItem) -> Dict[str, Any]:
        return {
            "id": row.id,
            "code": row.symbol,
            "name": row.note,
            "created_at": row.created_at,
            "updated_at": row.updated_at,
            "sort_order": row.sort_order,
        }

    def upsert(self, *, code: str, name: Optional[str] = None) -> Dict[str, Any]:
        with self.db.session_scope() as session:
            watchlist = self._ensure_default_watchlist(session)
            row = self._find_existing_item(session, watchlist_id=watchlist.id, code=code)
            if row is None:
                next_sort_order = session.execute(
                    select(func.coalesce(func.max(WatchlistItem.sort_order), 0))
                    .where(WatchlistItem.watchlist_id == watchlist.id)
                ).scalar_one()
                row = WatchlistItem(
                    watchlist_id=watchlist.id,
                    symbol=code,
                    market=None,
                    sort_order=int(next_sort_order or 0) + 1,
                    note=name,
                    enabled=True,
                )
                session.add(row)
                session.flush()
            elif name and not row.note:
                row.note = name
                session.flush()
            session.refresh(row)
            return self._to_record(row)

    def delete_by_code(self, code: str) -> int:
        with self.db.session_scope() as session:
            watchlist = self._ensure_default_watchlist(session)
            target = self._normalized_symbol(code)
            rows = session.execute(
                select(WatchlistItem).where(WatchlistItem.watchlist_id == watchlist.id)
            ).scalars().all()
            deleted = 0
            for row in rows:
                if self._normalized_symbol(row.symbol) == target:
                    session.delete(row)
                    deleted += 1
            return deleted
