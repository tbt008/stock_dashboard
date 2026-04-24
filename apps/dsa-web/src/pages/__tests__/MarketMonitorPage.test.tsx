import { render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { systemConfigApi } from '../../api/systemConfig';
import { useStockPoolStore } from '../../stores';
import MarketMonitorPage from '../MarketMonitorPage';
import { buildIntradayChartData, resolveIntradayAxisConfig } from '../marketMonitorChart';

const { getMonitorMock, getQuoteMock } = vi.hoisted(() => ({
  getMonitorMock: vi.fn(),
  getQuoteMock: vi.fn(),
}));

vi.mock('../../api/stocks', () => ({
  stocksApi: {
    getMonitor: getMonitorMock,
    getQuote: getQuoteMock,
  },
}));

vi.mock('../../api/systemConfig', () => ({
  systemConfigApi: {
    getConfig: vi.fn(),
    update: vi.fn(),
  },
  SystemConfigConflictError: class extends Error {},
}));

vi.mock('../../components/StockAutocomplete', () => ({
  StockAutocomplete: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (value: string) => void;
  }) => (
    <input
      aria-label="股票搜索"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

vi.mock('../../hooks/useStockIndex', () => ({
  useStockIndex: vi.fn(() => ({
    index: [
      {
        canonicalCode: '600519.SH',
        displayCode: '600519',
        nameZh: '贵州茅台',
        market: 'CN',
        assetType: 'stock',
        active: true,
      },
      {
        canonicalCode: '000001.SZ',
        displayCode: '000001',
        nameZh: '平安银行',
        market: 'CN',
        assetType: 'stock',
        active: true,
      },
      {
        canonicalCode: '00700.HK',
        displayCode: '00700',
        nameZh: '腾讯控股',
        market: 'HK',
        assetType: 'stock',
        active: true,
      },
    ],
    loading: false,
    error: null,
    fallback: false,
    loaded: true,
  })),
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });

  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    value: class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

beforeEach(() => {
  getQuoteMock.mockReset();
  getMonitorMock.mockReset();
  useStockPoolStore.getState().resetDashboardState();

  vi.mocked(systemConfigApi.getConfig).mockResolvedValue({
    configVersion: 'v1',
    maskToken: '******',
    items: [{ key: 'STOCK_LIST', value: '600519,000001', rawValueExists: true, isMasked: false }],
  });

  getQuoteMock.mockResolvedValue({
    stockCode: '600519',
    stockName: '贵州茅台',
    currentPrice: 1688,
    change: 12,
    changePercent: 0.72,
    open: 1676,
    high: 1692,
    low: 1668,
    prevClose: 1676,
    volume: 1230000,
    amount: 2073000000,
    updateTime: '2026-04-22T09:35:00',
  });

  getMonitorMock.mockResolvedValue({
    stockCode: '600519',
    stockName: '贵州茅台',
    market: 'A股',
    granularity: 'time',
    source: 'yfinance:1m',
    quote: {
      stockCode: '600519',
      stockName: '贵州茅台',
      currentPrice: 1688,
      change: 12,
      changePercent: 0.72,
      open: 1676,
      high: 1692,
      low: 1668,
      prevClose: 1676,
      volume: 1230000,
      amount: 2073000000,
      updateTime: '2026-04-22T09:35:00',
    },
    data: [
      { timestamp: '2026-04-22T09:30:00', label: '09:30', open: 1676, high: 1680, low: 1675, close: 1679, volume: 100000, amount: 167900000, average: 1679 },
      { timestamp: '2026-04-22T09:31:00', label: '09:31', open: 1679, high: 1684, low: 1678, close: 1683, volume: 110000, amount: 185130000, average: 1681 },
      { timestamp: '2026-04-22T09:32:00', label: '09:32', open: 1683, high: 1689, low: 1682, close: 1688, volume: 130000, amount: 219440000, average: 1683.33 },
    ],
    updateTime: '2026-04-22T09:35:00',
  });
});

describe('MarketMonitorPage', () => {
  it('maps A-share lunch break points to distinct intraday positions', () => {
    const points = buildIntradayChartData([
      { timestamp: '2026-04-22T11:30:00', label: '11:30', open: 10, high: 10.1, low: 9.9, close: 10, volume: 1000, amount: 10000, average: 10 },
      { timestamp: '2026-04-22T13:00:00', label: '13:00', open: 10.1, high: 10.2, low: 10, close: 10.15, volume: 1200, amount: 12180, average: 10.08 },
    ], 'A股', 9.98);

    expect(points.map((item) => item.sessionMinute)).toEqual([120, 121]);
  });

  it('keeps A-share intraday axes symmetric around previous close', () => {
    const summary = {
      latest: 10.4,
      open: 10.0,
      high: 10.45,
      low: 9.92,
      previousClose: 10.0,
      change: 0.4,
      changePct: 4,
      turnoverRatio: 1,
      amplitude: 5.3,
      support: 9.95,
      resistance: 10.35,
      shortAverage: 10.22,
      longAverage: 10.1,
      volumeRatio: 1.1,
      totalVolume: 10000,
      totalAmount: 100000,
      latestAverage: 10.2,
      averageDeviationPct: 1.96,
      pricePositionPct: 90,
      latestBarVolume: 1200,
      dayRange: 0.53,
      trendLabel: '多头推进',
      trendTone: 'success' as const,
      signalLabel: '观望跟踪',
      signalTone: 'info' as const,
      commentary: '',
      executionHint: '',
    };
    const axis = resolveIntradayAxisConfig(summary, buildIntradayChartData([
      { timestamp: '2026-04-22T09:30:00', label: '09:30', open: 10, high: 10.1, low: 9.98, close: 10.02, volume: 1000, amount: 10020, average: 10.01 },
      { timestamp: '2026-04-22T09:31:00', label: '09:31', open: 10.02, high: 10.4, low: 10.01, close: 10.38, volume: 1300, amount: 13494, average: 10.18 },
    ], 'A股', 10), 'A股');

    expect(axis.priceDomain[0]).toBeLessThan(summary.previousClose);
    expect(axis.priceDomain[1]).toBeGreaterThan(summary.previousClose);
    expect(Number((summary.previousClose - Number(axis.priceDomain[0])).toFixed(6)))
      .toBe(Number((Number(axis.priceDomain[1]) - summary.previousClose).toFixed(6)));
    expect(axis.percentDomain[0]).toBeLessThan(0);
    expect(axis.percentDomain[1]).toBeGreaterThan(0);
    expect(Number(Math.abs(Number(axis.percentDomain[0])).toFixed(6)))
      .toBe(Number(Math.abs(Number(axis.percentDomain[1])).toFixed(6)));
  });

  it('renders the monitor dashboard with realtime sections', async () => {
    render(<MarketMonitorPage />);

    expect(screen.getByRole('heading', { name: '动态盯盘' })).toBeInTheDocument();
    expect(await screen.findByText('600519 · 真实行情盯盘页')).toBeInTheDocument();
    expect(screen.getByText('分时 / 日K / 周K')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '分时' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '日K' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '周K' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1分' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '5分' })).not.toBeInTheDocument();
    expect(screen.getByText('AI观察结论')).toBeInTheDocument();
    expect(screen.getByText(/市场状态/)).toBeInTheDocument();
    expect(screen.getAllByText(/接口耗时/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('成交额').length).toBeGreaterThan(0);
    expect(screen.getAllByText('均价偏离').length).toBeGreaterThan(0);
    expect(screen.getAllByText('预警提示').length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('600519')).toBeInTheDocument();
    expect(await screen.findByText('平安银行')).toBeInTheDocument();
  });

  it('shows quote feedback before monitor series finishes loading', async () => {
    getMonitorMock.mockImplementation(() => new Promise(() => {}));

    render(<MarketMonitorPage />);

    expect(await screen.findByText('1,688.00')).toBeInTheDocument();
    expect(await screen.findByText('实时行情已返回，图表加载中')).toBeInTheDocument();
  });

  it('uses homepage watchlist as the quick switch list', async () => {
    render(<MarketMonitorPage />);

    expect(await screen.findByText('首页自选')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '贵州茅台' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '平安银行' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apple' })).not.toBeInTheDocument();
  });

  it('falls back to preset quick switch items when homepage watchlist is empty', async () => {
    vi.mocked(systemConfigApi.getConfig).mockResolvedValue({
      configVersion: 'v1',
      maskToken: '******',
      items: [{ key: 'STOCK_LIST', value: '', rawValueExists: true, isMasked: false }],
    });

    render(<MarketMonitorPage />);

    expect(await screen.findByText('快捷切换')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apple' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'NVIDIA' })).toBeInTheDocument();
  });
});
