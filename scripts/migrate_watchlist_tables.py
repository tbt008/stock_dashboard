#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""One-off migration for legacy stock_watchlist_items -> watchlists/watchlist_items."""

from __future__ import annotations

import argparse
import sys
from datetime import datetime
from pathlib import Path

from sqlalchemy import inspect, text

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.repositories.watchlist_repo import DEFAULT_WATCHLIST_CODE, DEFAULT_WATCHLIST_NAME
from src.services.stock_code_utils import normalize_code
from src.storage import DatabaseManager


ARCHIVE_TABLE = "stock_watchlist_items_archive"
LEGACY_TABLE = "stock_watchlist_items"


def _normalized_symbol(value: str) -> str:
    normalized = normalize_code((value or "").strip().upper())
    return normalized or (value or "").strip().upper()


def _ensure_unified_watchlist(connection) -> int:
    row = connection.execute(
        text("SELECT id FROM watchlists WHERE code = :code LIMIT 1"),
        {"code": DEFAULT_WATCHLIST_CODE},
    ).first()
    if row:
        return int(row[0])

    result = connection.execute(
        text(
            """
            INSERT INTO watchlists
                (code, name, owner_type, owner_id, source, enabled, description, created_at, updated_at)
            VALUES
                (:code, :name, 'system', NULL, 'migration', 1, 'Migrated default watchlist', NOW(), NOW())
            """
        ),
        {"code": DEFAULT_WATCHLIST_CODE, "name": DEFAULT_WATCHLIST_NAME},
    )
    inserted_id = getattr(result, "lastrowid", None)
    if inserted_id:
        return int(inserted_id)
    row = connection.execute(
        text("SELECT id FROM watchlists WHERE code = :code LIMIT 1"),
        {"code": DEFAULT_WATCHLIST_CODE},
    ).first()
    if not row:
        raise RuntimeError("Failed to create default unified watchlist")
    return int(row[0])


def _create_archive_table(connection) -> None:
    connection.execute(
        text(
            f"""
            CREATE TABLE IF NOT EXISTS {ARCHIVE_TABLE} (
                id INTEGER NOT NULL,
                code VARCHAR(32) NOT NULL,
                name VARCHAR(128) NULL,
                created_at DATETIME NULL,
                updated_at DATETIME NULL,
                archived_at DATETIME NOT NULL,
                PRIMARY KEY (id)
            )
            """
        )
    )


def _archive_legacy_rows(connection) -> int:
    rows = connection.execute(
        text(
            f"""
            SELECT l.id, l.code, l.name, l.created_at, l.updated_at
            FROM {LEGACY_TABLE} l
            LEFT JOIN {ARCHIVE_TABLE} a ON a.id = l.id
            WHERE a.id IS NULL
            ORDER BY l.id ASC
            """
        )
    ).all()
    for row in rows:
        connection.execute(
            text(
                f"""
                INSERT INTO {ARCHIVE_TABLE}
                    (id, code, name, created_at, updated_at, archived_at)
                VALUES
                    (:id, :code, :name, :created_at, :updated_at, :archived_at)
                """
            ),
            {
                "id": row.id,
                "code": row.code,
                "name": row.name,
                "created_at": row.created_at,
                "updated_at": row.updated_at,
                "archived_at": datetime.now(),
            },
        )
    return len(rows)


def _migrate_into_unified_table(connection, watchlist_id: int) -> int:
    existing_rows = connection.execute(
        text(
            """
            SELECT id, symbol, sort_order
            FROM watchlist_items
            WHERE watchlist_id = :watchlist_id
            ORDER BY sort_order ASC, id ASC
            """
        ),
        {"watchlist_id": watchlist_id},
    ).all()
    existing_symbols = {_normalized_symbol(row.symbol) for row in existing_rows}
    next_sort = max([int(row.sort_order or 0) for row in existing_rows], default=0)

    legacy_rows = connection.execute(
        text(f"SELECT id, code, name, created_at, updated_at FROM {LEGACY_TABLE} ORDER BY created_at ASC, id ASC")
    ).all()

    inserted = 0
    for row in legacy_rows:
        normalized = _normalized_symbol(row.code)
        if normalized in existing_symbols:
            continue
        next_sort += 1
        connection.execute(
            text(
                """
                INSERT INTO watchlist_items
                    (watchlist_id, symbol, market, sort_order, note, enabled, created_at, updated_at)
                VALUES
                    (:watchlist_id, :symbol, NULL, :sort_order, :note, 1, :created_at, :updated_at)
                """
            ),
            {
                "watchlist_id": watchlist_id,
                "symbol": row.code,
                "sort_order": next_sort,
                "note": row.name,
                "created_at": row.created_at,
                "updated_at": row.updated_at,
            },
        )
        existing_symbols.add(normalized)
        inserted += 1
    return inserted


def _normalize_unified_table(connection) -> tuple[int, int]:
    rows = connection.execute(
        text(
            """
            SELECT id, watchlist_id, symbol, sort_order, note, created_at, updated_at
            FROM watchlist_items
            ORDER BY watchlist_id ASC, sort_order ASC, id ASC
            """
        )
    ).all()

    seen: dict[tuple[int, str], int] = {}
    updated = 0
    deleted = 0

    for row in rows:
        normalized = _normalized_symbol(row.symbol)
        dedupe_key = (int(row.watchlist_id), normalized)

        if dedupe_key in seen:
            connection.execute(
                text("DELETE FROM watchlist_items WHERE id = :id"),
                {"id": int(row.id)},
            )
            deleted += 1
            continue

        seen[dedupe_key] = int(row.id)
        if normalized != row.symbol:
            connection.execute(
                text(
                    """
                    UPDATE watchlist_items
                    SET symbol = :symbol
                    WHERE id = :id
                    """
                ),
                {"id": int(row.id), "symbol": normalized},
            )
            updated += 1

    return updated, deleted


def _drop_legacy_table(connection) -> None:
    connection.execute(text(f"DROP TABLE IF EXISTS {LEGACY_TABLE}"))


def run_migration(drop_legacy: bool, dry_run: bool) -> dict[str, int | bool]:
    db = DatabaseManager.get_instance()
    engine = db._engine
    inspector = inspect(engine)
    legacy_found = LEGACY_TABLE in inspector.get_table_names()

    if dry_run:
        with engine.begin() as connection:
            legacy_count = (
                int(connection.execute(text(f"SELECT COUNT(*) FROM {LEGACY_TABLE}")).scalar_one())
                if legacy_found
                else 0
            )
            rows = connection.execute(
                text("SELECT watchlist_id, symbol FROM watchlist_items ORDER BY watchlist_id ASC, sort_order ASC, id ASC")
            ).all()
            seen: set[tuple[int, str]] = set()
            normalize_updates = 0
            normalize_deletes = 0
            for row in rows:
                normalized = _normalized_symbol(row.symbol)
                key = (int(row.watchlist_id), normalized)
                if key in seen:
                    normalize_deletes += 1
                else:
                    seen.add(key)
                    if normalized != row.symbol:
                        normalize_updates += 1
        return {
            "legacy_found": legacy_found,
            "archived": legacy_count,
            "migrated": legacy_count,
            "normalized": normalize_updates,
            "deduped": normalize_deletes,
            "dropped": False,
        }

    with engine.begin() as connection:
        watchlist_id = _ensure_unified_watchlist(connection)
        archived = 0
        migrated = 0
        if legacy_found:
            _create_archive_table(connection)
            archived = _archive_legacy_rows(connection)
            migrated = _migrate_into_unified_table(connection, watchlist_id)
        normalized, deduped = _normalize_unified_table(connection)
        if legacy_found and drop_legacy:
            _drop_legacy_table(connection)
    return {
        "legacy_found": legacy_found,
        "archived": archived,
        "migrated": migrated,
        "normalized": normalized,
        "deduped": deduped,
        "dropped": legacy_found and drop_legacy,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Migrate legacy stock_watchlist_items into unified watchlist tables.")
    parser.add_argument("--dry-run", action="store_true", help="Inspect migration counts without changing the database.")
    parser.add_argument(
        "--keep-legacy-table",
        action="store_true",
        help="Archive and migrate rows but keep the legacy stock_watchlist_items table.",
    )
    args = parser.parse_args()

    result = run_migration(drop_legacy=not args.keep_legacy_table, dry_run=args.dry_run)
    print(result)


if __name__ == "__main__":
    main()
