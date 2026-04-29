import apiClient from './index';
import { toCamelCase } from './utils';

export interface WatchlistItem {
  stockCode: string;
  stockName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

interface WatchlistListResponse {
  items: WatchlistItem[];
  total: number;
}

export const watchlistApi = {
  async list(): Promise<WatchlistItem[]> {
    const response = await apiClient.get<Record<string, unknown>>('/api/v1/watchlist');
    const data = toCamelCase<WatchlistListResponse>(response.data);
    return data.items || [];
  },

  async add(stockCode: string, stockName?: string): Promise<WatchlistItem> {
    const response = await apiClient.post<Record<string, unknown>>('/api/v1/watchlist', {
      stock_code: stockCode,
      stock_name: stockName,
    });
    return toCamelCase<WatchlistItem>(response.data);
  },

  async remove(stockCode: string): Promise<number> {
    const response = await apiClient.delete<Record<string, unknown>>(`/api/v1/watchlist/${encodeURIComponent(stockCode)}`);
    const data = toCamelCase<{ deleted?: number }>(response.data);
    return data.deleted || 0;
  },
};
