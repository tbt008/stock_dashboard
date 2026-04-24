import apiClient from './index';
import { toCamelCase } from './utils';
import type { StockSelectionRequest, StockSelectionResponse } from '../types/selector';

export const selectorApi = {
  run: async (params: StockSelectionRequest): Promise<StockSelectionResponse> => {
    const requestData: Record<string, unknown> = {
      top_n: params.topN,
      min_score: params.minScore,
      days: params.days,
      include_watchlist: params.includeWatchlist,
      include_realtime: params.includeRealtime,
    };

    if (params.stockCodes && params.stockCodes.length > 0) {
      requestData.stock_codes = params.stockCodes;
    }

    const response = await apiClient.post<Record<string, unknown>>('/api/v1/selector/run', requestData);
    return toCamelCase<StockSelectionResponse>(response.data);
  },
};
