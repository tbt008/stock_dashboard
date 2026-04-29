import apiClient from './index';

export type ExtractItem = {
  code?: string | null;
  name?: string | null;
  confidence: string;
};

export type ExtractFromImageResponse = {
  codes: string[];
  items?: ExtractItem[];
  rawText?: string;
};

export type MonitorGranularity = 'time' | '1m' | '5m' | 'day' | 'week';

export type StockQuoteResponse = {
  stockCode: string;
  stockName?: string | null;
  currentPrice: number;
  change?: number | null;
  changePercent?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  prevClose?: number | null;
  volume?: number | null;
  amount?: number | null;
  updateTime?: string | null;
};

export type StockMonitorPoint = {
  timestamp: string;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | null;
  amount?: number | null;
  average?: number | null;
};

export type StockMonitorResponse = {
  stockCode: string;
  stockName?: string | null;
  market: string;
  granularity: MonitorGranularity;
  source?: string | null;
  quote?: StockQuoteResponse | null;
  data: StockMonitorPoint[];
  updateTime?: string | null;
};

const monitorResponseCache = new Map<string, { timestamp: number; data: StockMonitorResponse }>();
const pendingMonitorRequests = new Map<string, Promise<StockMonitorResponse>>();
const quoteResponseCache = new Map<string, { timestamp: number; data: StockQuoteResponse }>();
const pendingQuoteRequests = new Map<string, Promise<StockQuoteResponse>>();
const MONITOR_RESPONSE_CACHE_TTL_MS = 5_000;
const QUOTE_RESPONSE_CACHE_TTL_MS = 5_000;

function normalizeQuoteResponse(data: {
  stock_code: string;
  stock_name?: string | null;
  current_price: number;
  change?: number | null;
  change_percent?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  prev_close?: number | null;
  volume?: number | null;
  amount?: number | null;
  update_time?: string | null;
}): StockQuoteResponse {
  return {
    stockCode: data.stock_code,
    stockName: data.stock_name,
    currentPrice: data.current_price,
    change: data.change,
    changePercent: data.change_percent,
    open: data.open,
    high: data.high,
    low: data.low,
    prevClose: data.prev_close,
    volume: data.volume,
    amount: data.amount,
    updateTime: data.update_time,
  };
}

export type StockIntradayPoint = {
  timestamp: string;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close: number;
  volume?: number | null;
  amount?: number | null;
  averagePrice?: number | null;
  changePercent?: number | null;
};

export type StockIntradayResponse = {
  stockCode: string;
  stockName?: string | null;
  market: 'cn' | 'hk' | 'us';
  period: string;
  source?: string | null;
  sessionDate?: string | null;
  baselinePrice?: number | null;
  updateTime?: string | null;
  points: StockIntradayPoint[];
};

type RawStockIntradayPoint = {
  timestamp: string;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close: number;
  volume?: number | null;
  amount?: number | null;
  average_price?: number | null;
  change_percent?: number | null;
};

type RawStockIntradayResponse = {
  stock_code: string;
  stock_name?: string | null;
  market: 'cn' | 'hk' | 'us';
  period: string;
  source?: string | null;
  session_date?: string | null;
  baseline_price?: number | null;
  update_time?: string | null;
  points?: RawStockIntradayPoint[];
};

export const stocksApi = {
  async extractFromImage(file: File): Promise<ExtractFromImageResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const headers: { [key: string]: string | undefined } = { 'Content-Type': undefined };
    const response = await apiClient.post('/api/v1/stocks/extract-from-image', formData, {
      headers,
      timeout: 60000,
    });

    const data = response.data as { codes?: string[]; items?: ExtractItem[]; raw_text?: string };
    return {
      codes: data.codes ?? [],
      items: data.items,
      rawText: data.raw_text,
    };
  },

  async parseImport(file?: File, text?: string): Promise<ExtractFromImageResponse> {
    if (file) {
      const formData = new FormData();
      formData.append('file', file);
      const headers: { [key: string]: string | undefined } = { 'Content-Type': undefined };
      const response = await apiClient.post('/api/v1/stocks/parse-import', formData, { headers });
      const data = response.data as { codes?: string[]; items?: ExtractItem[] };
      return { codes: data.codes ?? [], items: data.items };
    }

    if (text) {
      const response = await apiClient.post('/api/v1/stocks/parse-import', { text });
      const data = response.data as { codes?: string[]; items?: ExtractItem[] };
      return { codes: data.codes ?? [], items: data.items };
    }

    throw new Error('请提供导入文件或粘贴文本');
  },

  async getIntraday(stockCode: string, period = '1'): Promise<StockIntradayResponse> {
    const response = await apiClient.get(`/api/v1/stocks/${encodeURIComponent(stockCode)}/intraday`, {
      params: { period },
    });

    const data = response.data as RawStockIntradayResponse;
    return {
      stockCode: data.stock_code,
      stockName: data.stock_name,
      market: data.market,
      period: data.period,
      source: data.source,
      sessionDate: data.session_date,
      baselinePrice: data.baseline_price,
      updateTime: data.update_time,
      points: (data.points ?? []).map((point) => ({
        timestamp: point.timestamp,
        open: point.open,
        high: point.high,
        low: point.low,
        close: point.close,
        volume: point.volume,
        amount: point.amount,
        averagePrice: point.average_price,
        changePercent: point.change_percent,
      })),
    };
  },

  async getMonitor(stockCode: string, granularity: MonitorGranularity): Promise<StockMonitorResponse> {
    const requestKey = `${stockCode.toUpperCase()}::${granularity}`;
    const cached = monitorResponseCache.get(requestKey);
    const now = Date.now();
    if (cached && now - cached.timestamp < MONITOR_RESPONSE_CACHE_TTL_MS) {
      return cached.data;
    }

    const inflight = pendingMonitorRequests.get(requestKey);
    if (inflight) {
      return inflight;
    }

    const request = apiClient.get(`/api/v1/stocks/${encodeURIComponent(stockCode)}/monitor`, {
      params: { granularity },
    }).then((response) => {
      const data = response.data as {
        stock_code: string;
        stock_name?: string | null;
        market: string;
        granularity: MonitorGranularity;
        source?: string | null;
        quote?: {
          stock_code: string;
          stock_name?: string | null;
          current_price: number;
          change?: number | null;
          change_percent?: number | null;
          open?: number | null;
          high?: number | null;
          low?: number | null;
          prev_close?: number | null;
          volume?: number | null;
          amount?: number | null;
          update_time?: string | null;
        } | null;
        data?: Array<{
          timestamp: string;
          label: string;
          open: number;
          high: number;
          low: number;
          close: number;
          volume?: number | null;
          amount?: number | null;
          average?: number | null;
        }>;
        update_time?: string | null;
      };

      const normalized: StockMonitorResponse = {
        stockCode: data.stock_code,
        stockName: data.stock_name,
        market: data.market,
        granularity: data.granularity,
        source: data.source,
        quote: data.quote ? normalizeQuoteResponse(data.quote) : null,
        data: data.data ?? [],
        updateTime: data.update_time,
      };

      monitorResponseCache.set(requestKey, { timestamp: Date.now(), data: normalized });
      return normalized;
    }).finally(() => {
      pendingMonitorRequests.delete(requestKey);
    });

    pendingMonitorRequests.set(requestKey, request);
    return request;
  },

  async getQuote(stockCode: string): Promise<StockQuoteResponse> {
    const requestKey = stockCode.toUpperCase();
    const cached = quoteResponseCache.get(requestKey);
    const now = Date.now();
    if (cached && now - cached.timestamp < QUOTE_RESPONSE_CACHE_TTL_MS) {
      return cached.data;
    }

    const inflight = pendingQuoteRequests.get(requestKey);
    if (inflight) {
      return inflight;
    }

    const request = apiClient.get(`/api/v1/stocks/${encodeURIComponent(stockCode)}/quote`).then((response) => {
      const normalized = normalizeQuoteResponse(response.data as {
        stock_code: string;
        stock_name?: string | null;
        current_price: number;
        change?: number | null;
        change_percent?: number | null;
        open?: number | null;
        high?: number | null;
        low?: number | null;
        prev_close?: number | null;
        volume?: number | null;
        amount?: number | null;
        update_time?: string | null;
      });

      quoteResponseCache.set(requestKey, { timestamp: Date.now(), data: normalized });
      return normalized;
    }).finally(() => {
      pendingQuoteRequests.delete(requestKey);
    });

    pendingQuoteRequests.set(requestKey, request);
    return request;
  },
};
