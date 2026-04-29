import apiClient from './index';

export type MarketIndexItem = {
  code: string;
  name: string;
  current: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  amount: number;
  amplitude: number;
};

export type MarketSectorItem = {
  name: string;
  changePct: number;
};

export type MarketInsight = {
  sentimentScore: number;
  sentimentLabel: string;
  stance: 'offensive' | 'balanced' | 'defensive';
  entryAdvice: string;
  positionHint: string;
  dominantSector?: string | null;
  summary: string;
  signals: string[];
};

export type MarketOverviewResponse = {
  date: string;
  region: string;
  updateTime: string;
  indices: MarketIndexItem[];
  upCount: number;
  downCount: number;
  flatCount: number;
  limitUpCount: number;
  brokenBoardCount?: number | null;
  limitDownCount: number;
  totalAmount: number;
  topSectors: MarketSectorItem[];
  bottomSectors: MarketSectorItem[];
  insight: MarketInsight;
};

type RawMarketOverviewResponse = {
  date: string;
  region: string;
  update_time: string;
  indices?: Array<{
    code: string;
    name: string;
    current: number;
    change: number;
    change_pct: number;
    open: number;
    high: number;
    low: number;
    volume: number;
    amount: number;
    amplitude: number;
  }>;
  up_count: number;
  down_count: number;
  flat_count: number;
  limit_up_count: number;
  broken_board_count?: number | null;
  limit_down_count: number;
  total_amount: number;
  top_sectors?: Array<{ name: string; change_pct: number }>;
  bottom_sectors?: Array<{ name: string; change_pct: number }>;
  insight: {
    sentiment_score: number;
    sentiment_label: string;
    stance: 'offensive' | 'balanced' | 'defensive';
    entry_advice: string;
    position_hint: string;
    dominant_sector?: string | null;
    summary: string;
    signals?: string[];
  };
};

export const marketApi = {
  async getOverview(region = 'cn'): Promise<MarketOverviewResponse> {
    const response = await apiClient.get('/api/v1/market/overview', { params: { region } });
    const data = response.data as RawMarketOverviewResponse;

    return {
      date: data.date,
      region: data.region,
      updateTime: data.update_time,
      indices: (data.indices ?? []).map((item) => ({
        code: item.code,
        name: item.name,
        current: item.current,
        change: item.change,
        changePct: item.change_pct,
        open: item.open,
        high: item.high,
        low: item.low,
        volume: item.volume,
        amount: item.amount,
        amplitude: item.amplitude,
      })),
      upCount: data.up_count,
      downCount: data.down_count,
      flatCount: data.flat_count,
      limitUpCount: data.limit_up_count,
      brokenBoardCount: data.broken_board_count,
      limitDownCount: data.limit_down_count,
      totalAmount: data.total_amount,
      topSectors: (data.top_sectors ?? []).map((item) => ({
        name: item.name,
        changePct: item.change_pct,
      })),
      bottomSectors: (data.bottom_sectors ?? []).map((item) => ({
        name: item.name,
        changePct: item.change_pct,
      })),
      insight: {
        sentimentScore: data.insight.sentiment_score,
        sentimentLabel: data.insight.sentiment_label,
        stance: data.insight.stance,
        entryAdvice: data.insight.entry_advice,
        positionHint: data.insight.position_hint,
        dominantSector: data.insight.dominant_sector,
        summary: data.insight.summary,
        signals: data.insight.signals ?? [],
      },
    };
  },
};
