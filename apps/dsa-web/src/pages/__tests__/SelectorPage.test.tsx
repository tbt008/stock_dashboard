import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SelectorPage from '../SelectorPage';

const { mockRun } = vi.hoisted(() => ({
  mockRun: vi.fn(),
}));

vi.mock('../../api/selector', () => ({
  selectorApi: {
    run: mockRun,
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockRun.mockResolvedValue({
    meta: {
      source: 'request',
      requestedCount: 2,
      resolvedCount: 2,
      evaluatedCount: 2,
      candidateCount: 1,
      excludedCount: 1,
      topN: 10,
      minScore: 60,
    },
    items: [
      {
        stockCode: '600519',
        stockName: '贵州茅台',
        score: 88,
        recommendation: '高优先级',
        buySignal: '强烈买入',
        trendStatus: '上升趋势',
        trendStrength: 8.6,
        maAlignment: '多头排列',
        currentPrice: 1688.5,
        changePct: 1.8,
        biasMa5: 0.9,
        volumeRatio5d: 1.2,
        buyZoneLow: 1660,
        buyZoneHigh: 1690,
        stopLoss: 1610.2,
        takeProfit: 1750,
        supportLevels: [1660, 1620],
        resistanceLevels: [1750],
        reasons: ['趋势和量能共振'],
        risks: ['接近前高压力位'],
        dailySource: 'tushare',
        realtimeSource: 'tencent',
      },
    ],
    excluded: [
      {
        inputValue: 'TSLA',
        stockCode: 'TSLA',
        reason: '当前买入信号为观望，暂不纳入买入候选',
      },
    ],
  });
});

describe('SelectorPage', () => {
  it('renders selector controls and result sections', () => {
    render(<SelectorPage />);

    expect(screen.getByRole('heading', { name: '选股' })).toBeInTheDocument();
    expect(screen.getByLabelText('股票池')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '运行选股' })).toBeInTheDocument();
    expect(screen.getByText('候选清单')).toBeInTheDocument();
    expect(screen.getByText('排除原因')).toBeInTheDocument();
  });

  it('submits parsed stock codes and renders the selector result', async () => {
    render(<SelectorPage />);

    fireEvent.change(screen.getByLabelText('股票池'), {
      target: { value: '600519, TSLA\n600519' },
    });
    fireEvent.click(screen.getByRole('button', { name: '运行选股' }));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith({
        stockCodes: ['600519', 'TSLA'],
        topN: 10,
        minScore: 60,
        days: 120,
        includeWatchlist: true,
        includeRealtime: true,
      });
    });

    expect(await screen.findByText('贵州茅台')).toBeInTheDocument();
    expect(screen.getByText('趋势和量能共振')).toBeInTheDocument();
    expect(screen.getByText('当前买入信号为观望，暂不纳入买入候选')).toBeInTheDocument();
  });
});
