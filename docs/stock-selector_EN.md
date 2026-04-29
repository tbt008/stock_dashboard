# Stock Selector Notes

## Current Endpoints

- Selector service: `src/services/stock_selector_service.py`
- Selector API: `POST /api/v1/selector/run`
- Watchlist APIs:
  - `GET /api/v1/watchlist`
  - `POST /api/v1/watchlist`
  - `DELETE /api/v1/watchlist/{stock_code}`

## Universe Resolution

The selector resolves its stock universe from:

- explicit `stock_codes`
- the database-backed watchlist tables `watchlists` / `watchlist_items`

When `include_watchlist=true` and `stock_codes` is omitted, the selector prefers the database watchlist.

## Watchlist Storage

As of 2026-04, the Web watchlist runtime is unified on:

- parent table: `watchlists`
- item table: `watchlist_items`

Compatibility notes:

- `STOCK_LIST` remains only as a DB-backed mirror for older logic
- the legacy `stock_watchlist_items` table is no longer used as a runtime source
- for historical cleanup, run the one-off migration script: `python scripts/migrate_watchlist_tables.py`

## Selector Output

`/api/v1/selector/run` returns:

- ranked candidates
- buy zone / stop-loss / take-profit
- exclusion reasons
- evaluation metadata

## Web Draft Persistence

The Web selector page now keeps a local draft and recent selector records in browser `localStorage`.

- the current stock pool input and selector parameters survive page refresh
- each successful selector run writes one recent record
- users can restore or remove recent records directly from the selector form

This persistence is browser-local only. It does not create backend database records or change the selector API contract.
