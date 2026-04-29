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

const draftStorageKey = 'dsa.selector.draft.v1';
const historyStorageKey = 'dsa.selector.history.v1';

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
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
        reason: '当前买入信号为观望，暂不纳入买入候选。',
      },
    ],
  });
});

describe('SelectorPage', () => {
  it('renders selector controls and result sections', () => {
    render(<SelectorPage />);

    expect(screen.getByRole('heading', { name: '选股' })).toBeInTheDocument();
    expect(screen.getByLabelText('股票池')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始选股' })).toBeInTheDocument();
    expect(screen.getByText('候选清单')).toBeInTheDocument();
    expect(screen.getByText('排除原因')).toBeInTheDocument();
    expect(screen.getByText('本地记录')).toBeInTheDocument();
  });

  it('restores draft from local storage on render', async () => {
    window.localStorage.setItem(draftStorageKey, JSON.stringify({
      stockInput: 'AAPL\nTSLA',
      topN: '15',
      minScore: '70',
      days: '180',
      includeWatchlist: false,
      includeRealtime: false,
    }));

    render(<SelectorPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('股票池')).toHaveValue('AAPL\nTSLA');
    });

    expect(screen.getByLabelText('返回数量')).toHaveValue(15);
    expect(screen.getByLabelText('最低评分')).toHaveValue(70);
    expect(screen.getByLabelText('回看天数')).toHaveValue(180);
  });

  it('submits parsed stock codes and stores a history record', async () => {
    render(<SelectorPage />);

    fireEvent.change(screen.getByLabelText('股票池'), {
      target: { value: '600519, TSLA\n600519' },
    });
    fireEvent.click(screen.getByRole('button', { name: '开始选股' }));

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
    expect(screen.getByText('当前买入信号为观望，暂不纳入买入候选。')).toBeInTheDocument();

    const storedHistory = JSON.parse(window.localStorage.getItem(historyStorageKey) ?? '[]');
    expect(storedHistory).toHaveLength(1);
    expect(storedHistory[0]).toMatchObject({
      stockInput: '600519, TSLA\n600519',
      topN: '10',
      minScore: '60',
      days: '120',
      includeWatchlist: true,
      includeRealtime: true,
    });
  });

  it('restores a saved record back into the form', async () => {
    window.localStorage.setItem(historyStorageKey, JSON.stringify([
      {
        id: 'selector-1',
        createdAt: '2026-04-30T09:30:00.000Z',
        stockInput: 'NVDA\nMSFT',
        topN: '6',
        minScore: '75',
        days: '150',
        includeWatchlist: true,
        includeRealtime: false,
      },
    ]));

    render(<SelectorPage />);

    fireEvent.click(await screen.findByRole('button', { name: '恢复' }));

    expect(screen.getByLabelText('股票池')).toHaveValue('NVDA\nMSFT');
    expect(screen.getByLabelText('返回数量')).toHaveValue(6);
    expect(screen.getByLabelText('最低评分')).toHaveValue(75);
    expect(screen.getByLabelText('回看天数')).toHaveValue(150);
  });
});
