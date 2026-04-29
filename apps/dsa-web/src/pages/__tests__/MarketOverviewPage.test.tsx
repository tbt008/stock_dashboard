import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createParsedApiError } from '../../api/error';
import { marketApi } from '../../api/market';
import MarketOverviewPage from '../MarketOverviewPage';

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../../api/market', () => ({
  marketApi: {
    getOverview: vi.fn(),
  },
}));

const overviewPayload = {
  date: '2026-04-25',
  region: 'cn',
  updateTime: '2026-04-25T10:30:00+08:00',
  indices: [
    {
      code: '000001',
      name: '上证指数',
      current: 3200.12,
      change: 25.1,
      changePct: 0.79,
      open: 3185.01,
      high: 3206.33,
      low: 3178.88,
      volume: 123456789,
      amount: 4567.89,
      amplitude: 0.86,
    },
  ],
  upCount: 3521,
  downCount: 1240,
  flatCount: 188,
  limitUpCount: 84,
  brokenBoardCount: 18,
  limitDownCount: 5,
  totalAmount: 14680,
  topSectors: [
    { name: '半导体', changePct: 4.21 },
    { name: 'AI算力', changePct: 3.88 },
  ],
  bottomSectors: [
    { name: '煤炭', changePct: -1.28 },
  ],
  insight: {
    sentimentScore: 72,
    sentimentLabel: '偏强震荡',
    stance: 'offensive' as const,
    entryAdvice: '今天可以围绕半导体前排低吸试错。',
    positionHint: '参考仓位 4-6 成，优先盯主线龙头。',
    dominantSector: '半导体',
    summary: '指数、涨停家数与主线板块共振，情绪偏强。',
    signals: ['涨停显著高于跌停', '炸板率处于可接受区间'],
  },
};

describe('MarketOverviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigateMock.mockReset();
  });

  it('renders the dashboard and jumps to analysis', async () => {
    vi.mocked(marketApi.getOverview).mockResolvedValue(overviewPayload);

    render(
      <MemoryRouter>
        <MarketOverviewPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('market-overview-page')).toBeInTheDocument();
    expect(await screen.findByText('指数、涨停家数与主线板块共振，情绪偏强。')).toBeInTheDocument();
    expect(screen.getByText('今日操作')).toBeInTheDocument();
    expect(screen.getAllByText('半导体').length).toBeGreaterThan(0);
    expect(screen.getByText('72')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: '进入分析' })[0]);
    expect(navigateMock).toHaveBeenCalledWith('/analysis');
  });

  it('renders API errors from the overview request', async () => {
    vi.mocked(marketApi.getOverview).mockRejectedValue(
      createParsedApiError({
        title: '加载失败',
        message: '市场总览暂时不可用',
      }),
    );

    render(
      <MemoryRouter>
        <MarketOverviewPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('加载失败')).toBeInTheDocument();
    expect(screen.getByText('市场总览暂时不可用')).toBeInTheDocument();

    await waitFor(() => {
      expect(marketApi.getOverview).toHaveBeenCalledTimes(1);
    });
  });

  it('shows a partial-data hint when some sections have not returned yet', async () => {
    vi.mocked(marketApi.getOverview).mockResolvedValue({
      ...overviewPayload,
      upCount: 0,
      downCount: 0,
      flatCount: 0,
      limitUpCount: 0,
      limitDownCount: 0,
      totalAmount: 0,
      topSectors: [],
      bottomSectors: [],
      brokenBoardCount: null,
      insight: {
        ...overviewPayload.insight,
        signals: [],
      },
    });

    render(
      <MemoryRouter>
        <MarketOverviewPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('先返回已拿到的数据')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '市场情绪' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '领涨板块' })).toBeInTheDocument();
  });
});
