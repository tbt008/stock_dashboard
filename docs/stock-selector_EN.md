# Stock Selector Technical Plan

## Goal

Add a stock-universe screening layer before the existing single-stock AI analysis flow, so the system can shortlist symbols that are more suitable for buying before spending tokens on deeper analysis.

The first version intentionally keeps the scope small:

- no new environment variables
- no new database tables
- no changes to the existing scheduler flow
- backend service + API first, so Web/Desktop/Bot can integrate later

## Current Scope

### Implemented

- New service: `src/services/stock_selector_service.py`
- New endpoint: `POST /api/v1/selector/run`
- Two universe sources:
  - explicit `stock_codes`
  - current `STOCK_LIST`
- Returns:
  - ranked candidates
  - buy zone / stop-loss / take-profit
  - exclusion reasons
  - summary metadata

### Not Yet Included

- full-market scan
- scheduled selector jobs
- selector snapshot persistence
- dedicated frontend page
- fundamental/news/backtest factors in the score

## Architecture

The module follows a two-stage design:

1. Selection layer
   Reuse `src/stock_analyzer.py` to score and rank a stock universe
2. Deep-analysis layer
   Send the Top N candidates into the existing `src/core/pipeline.py` and `DecisionAgent`

Version 1 only implements stage 1 so the feature can be shipped with a small risk surface.

## Reused Building Blocks

- `DataFetcherManager`
  Existing multi-source daily bars and realtime quote routing
- `StockTrendAnalyzer`
  Existing technical scoring based on trend, bias, volume, support, MACD, and RSI
- `STOCK_LIST`
  Existing watchlist config, reused without introducing new settings

## API Contract

### Request

```json
{
  "stock_codes": ["600519", "000001", "AAPL"],
  "top_n": 10,
  "min_score": 60,
  "days": 120,
  "include_watchlist": true,
  "include_realtime": true
}
```

### Response

```json
{
  "meta": {
    "source": "request",
    "requested_count": 3,
    "resolved_count": 3,
    "evaluated_count": 3,
    "candidate_count": 2,
    "excluded_count": 1,
    "top_n": 10,
    "min_score": 60
  },
  "items": [
    {
      "stock_code": "600519",
      "score": 82,
      "buy_signal": "强烈买入",
      "buy_zone_low": 99.0,
      "buy_zone_high": 100.0
    }
  ],
  "excluded": [
    {
      "stock_code": "300750",
      "reason": "综合评分 58 低于阈值 60"
    }
  ]
}
```

## Current Selection Rules

Shortlist conditions:

- `signal_score >= min_score`
- `buy_signal` is `BUY` or `STRONG_BUY`

Ranking order:

1. Higher total score first
2. Higher trend strength first
3. Symbols closer to MA5 first

Buy-zone rules:

- Prefer existing MA5 / MA10 / MA20 support levels
- Default stop-loss is 97% of the lower buy-zone bound
- Take-profit prefers the latest 20-day resistance level

## Suggested Next Steps

- add fundamental and news signals into the weight model
- blend backtest performance into strategy ranking
- persist selector snapshots for historical comparison
- surface the ranked list in the Web UI
- support scheduled daily selector pushes
