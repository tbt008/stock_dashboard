export interface StockSelectionRequest {
  stockCodes?: string[];
  topN?: number;
  minScore?: number;
  days?: number;
  includeWatchlist?: boolean;
  includeRealtime?: boolean;
}

export interface StockSelectionMeta {
  source: string;
  requestedCount: number;
  resolvedCount: number;
  evaluatedCount: number;
  candidateCount: number;
  excludedCount: number;
  topN: number;
  minScore: number;
}

export interface StockSelectionItem {
  stockCode: string;
  stockName?: string | null;
  score: number;
  recommendation: string;
  buySignal: string;
  trendStatus: string;
  trendStrength: number;
  maAlignment: string;
  currentPrice?: number | null;
  changePct?: number | null;
  biasMa5?: number | null;
  volumeRatio5d?: number | null;
  buyZoneLow?: number | null;
  buyZoneHigh?: number | null;
  stopLoss?: number | null;
  takeProfit?: number | null;
  supportLevels: number[];
  resistanceLevels: number[];
  reasons: string[];
  risks: string[];
  dailySource?: string | null;
  realtimeSource?: string | null;
}

export interface StockSelectionExcludedItem {
  inputValue?: string | null;
  stockCode?: string | null;
  reason: string;
}

export interface StockSelectionResponse {
  meta: StockSelectionMeta;
  items: StockSelectionItem[];
  excluded: StockSelectionExcludedItem[];
}
