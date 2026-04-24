import type { StockIndexItem } from '../types/stockIndex';
import { normalizeQuery } from './normalizeQuery';
import { searchStocks } from './searchStocks';
import { looksLikeStockCode, validateStockCode } from './validation';

export interface ResolvedWatchlistCandidate {
  stockCode: string;
  stockName?: string;
}

export interface WatchlistDisplayItem {
  stockCode: string;
  displayCode: string;
  stockName?: string;
}

export function parseStockListValue(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
}

export function stringifyStockListValue(codes: string[]): string {
  return Array.from(
    new Set(
      codes
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean),
    ),
  ).join(',');
}

function findExactIndexMatch(query: string, index: StockIndexItem[]): StockIndexItem | undefined {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return undefined;
  }

  return index.find((item) => {
    if (normalizeQuery(item.displayCode) === normalized) {
      return true;
    }
    if (normalizeQuery(item.canonicalCode) === normalized) {
      return true;
    }
    if (normalizeQuery(item.nameZh) === normalized) {
      return true;
    }
    return (item.aliases ?? []).some((alias) => normalizeQuery(alias) === normalized);
  });
}

export function resolveWatchlistCandidate(
  query: string,
  index: StockIndexItem[],
): ResolvedWatchlistCandidate | null {
  const rawQuery = query.trim();
  if (!rawQuery) {
    return null;
  }

  const exactMatch = findExactIndexMatch(rawQuery, index);
  if (exactMatch) {
    return {
      stockCode: exactMatch.displayCode.toUpperCase(),
      stockName: exactMatch.nameZh,
    };
  }

  if (looksLikeStockCode(rawQuery)) {
    const { valid, normalized } = validateStockCode(rawQuery);
    if (!valid) {
      return null;
    }
    return { stockCode: normalized };
  }

  const suggestions = searchStocks(rawQuery, index, { limit: 2 });
  if (suggestions.length === 1 && suggestions[0].matchType === 'exact') {
    return {
      stockCode: suggestions[0].displayCode.toUpperCase(),
      stockName: suggestions[0].nameZh,
    };
  }

  return null;
}

export function resolveWatchlistDisplayItem(
  stockCode: string,
  index: StockIndexItem[],
): WatchlistDisplayItem {
  const exactMatch = findExactIndexMatch(stockCode, index);
  if (exactMatch) {
    return {
      stockCode: stockCode.toUpperCase(),
      displayCode: exactMatch.displayCode,
      stockName: exactMatch.nameZh,
    };
  }

  return {
    stockCode: stockCode.toUpperCase(),
    displayCode: stockCode.toUpperCase(),
  };
}
