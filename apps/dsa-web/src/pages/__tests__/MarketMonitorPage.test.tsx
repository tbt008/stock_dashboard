import { render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { systemConfigApi } from '../../api/systemConfig';
import { useStockPoolStore } from '../../stores';
import MarketMonitorPage from '../MarketMonitorPage';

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
