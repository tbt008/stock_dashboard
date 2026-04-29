# -*- coding: utf-8 -*-
"""Business logic for the database-backed watchlist."""

from __future__ import annotations

import logging
from typing import Dict, List, Optional, Sequence

from data_provider.base import normalize_stock_code
from src.core.config_storage import read_persisted_config_map, write_persisted_config_map
from src.repositories.watchlist_repo import WatchlistRepository
from src.services.name_to_code_resolver import resolve_name_to_code
from src.services.stock_code_utils import is_code_like, normalize_code
from src.storage import DatabaseManager

logger = logging.getLogger(__name__)


class WatchlistService:
    """CRUD + legacy sync for watchlist items."""

    def __init__(self, db_manager: Optional[DatabaseManager] = None) -> None:
        self.repo = WatchlistRepository(db_manager)

    def list_items(self) -> List[Dict[str, Optional[str]]]:
        rows = self._ensure_watchlist_synced()
        return [
            {
                "stock_code": row.symbol,
                "stock_name": row.note,
                "created_at": row.created_at.isoformat() if row.created_at else None,
                "updated_at": row.updated_at.isoformat() if row.updated_at else None,
            }
            for row in rows
        ]

    def list_codes(self) -> List[str]:
        return [item["stock_code"] for item in self.list_items() if item.get("stock_code")]

    def add_stock(self, raw_value: str, stock_name: Optional[str] = None) -> Dict[str, Optional[str]]:
        canonical_code = self._canonicalize_input(raw_value)
        if not canonical_code:
            raise ValueError(f"无法识别股票代码或名称: {raw_value}")

        row = self.repo.upsert(code=canonical_code, name=stock_name)
        self._sync_legacy_stock_list_mirror()
        return {
            "stock_code": row["code"],
            "stock_name": row["name"],
            "created_at": row["created_at"].isoformat() if row.get("created_at") else None,
            "updated_at": row["updated_at"].isoformat() if row.get("updated_at") else None,
        }

    def remove_stock(self, raw_value: str) -> int:
        canonical_code = self._canonicalize_input(raw_value)
        if not canonical_code:
            raise ValueError(f"无法识别股票代码或名称: {raw_value}")

        deleted = self.repo.delete_by_code(canonical_code)
        if deleted > 0:
            self._sync_legacy_stock_list_mirror()
        return deleted

    def _ensure_watchlist_synced(self) -> List:
        changed = bool(self.repo.reconcile_duplicates())
        rows = self.repo.list_items()
        db_codes = [row.symbol for row in rows]
        legacy_codes = self._load_legacy_codes()

        if not rows and legacy_codes:
            rows = self._import_legacy_codes(legacy_codes)
            db_codes = [row.symbol for row in rows]
            changed = True
        elif rows:
            missing_from_db = [code for code in legacy_codes if code not in db_codes]
            if missing_from_db:
                self._import_legacy_codes(missing_from_db)
                rows = self.repo.list_items()
                db_codes = [row.symbol for row in rows]
                changed = True

        if rows:
            if changed or legacy_codes != db_codes:
                self._sync_legacy_stock_list_mirror(db_codes)
        elif legacy_codes:
            self._sync_legacy_stock_list_mirror([])

        return rows

    def _import_legacy_codes(self, codes: Sequence[str]) -> List:
        for code in codes:
            canonical = self._canonicalize_input(code)
            if not canonical:
                logger.warning("Skip invalid legacy watchlist code: %s", code)
                continue
            self.repo.upsert(code=canonical)
        return self.repo.list_items()

    @staticmethod
    def _canonicalize_input(raw_value: str) -> Optional[str]:
        text = str(raw_value or "").strip().upper()
        if not text:
            return None

        if is_code_like(text):
            normalized = normalize_stock_code(text)
            return normalized if normalize_code(normalized) else None

        resolved = resolve_name_to_code(text)
        if not resolved:
            return None
        normalized = normalize_stock_code(str(resolved).strip().upper())
        return normalized if normalize_code(normalized) else None

    @staticmethod
    def _load_legacy_codes() -> List[str]:
        config_map = read_persisted_config_map()
        stock_list_str = (config_map.get("STOCK_LIST") or "").strip()
        seen = set()
        codes: List[str] = []
        for raw in stock_list_str.split(","):
            canonical = WatchlistService._canonicalize_input(raw)
            if not canonical or canonical in seen:
                continue
            seen.add(canonical)
            codes.append(canonical)
        return codes

    def _sync_legacy_stock_list_mirror(self, codes: Optional[Sequence[str]] = None) -> None:
        try:
            current_codes = list(codes) if codes is not None else [
                row.symbol for row in self.repo.list_items()
            ]
            config_map = read_persisted_config_map()
            config_map["STOCK_LIST"] = ",".join(current_codes)
            write_persisted_config_map(config_map)
        except Exception as exc:
            logger.warning("Failed to sync legacy STOCK_LIST mirror: %s", exc)
