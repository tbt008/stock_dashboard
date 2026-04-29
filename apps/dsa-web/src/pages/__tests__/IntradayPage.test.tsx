import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import IntradayPage from '../IntradayPage';

const { getIntraday } = vi.hoisted(() => ({
  getIntraday: vi.fn(),
}));

vi.mock('../../api/stocks', () => ({
  stocksApi: {
    getIntraday,
  },
}));

vi.mock('../../components/StockAutocomplete', () => ({
  StockAutocomplete: ({
    value,
    onChange,
    onSubmit,
    disabled,
    placeholder,
  }: {
    value: string;
    onChange: (value: string) => void;
    onSubmit: (code?: string, name?: string) => void;
    disabled?: boolean;
    placeholder?: string;
  }) => (
    <div>
      <input
        aria-label="股票输入"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        placeholder={placeholder}
      />
      <button type="button" onClick={() => onSubmit(value, '测试股票')}>
        提交股票
      </button>
    </div>
  ),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ComposedChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Area: () => null,
  Line: () => null,
  Bar: () => null,
  ReferenceLine: () => null,
}));

function makeIntradayResponse(overrides: Partial<Awaited<ReturnType<typeof getIntraday>>> = {}) {
  return {
    stockCode: '600519',
    stockName: '贵州茅台',
    market: 'cn' as const,
    period: '1',
    source: 'akshare_eastmoney_cn',
    sessionDate: '2026-04-22',
    baselinePrice: 1785,
    updateTime: '2026-04-22T15:02:00',
    points: [
      {
        timestamp: '2026-04-22T09:30:00',
        close: 1787.8,
        open: 1786,
        high: 1788.2,
        low: 1785.7,
        volume: 12000,
        amount: 21453600,
        averagePrice: 1786.9,
        changePercent: 0.16,
      },
      {
        timestamp: '2026-04-22T09:31:00',
        close: 1788.2,
        open: 1787.8,
        high: 1788.5,
        low: 1787.6,
        volume: 18000,
        amount: 32200000,
        averagePrice: 1787.2,
        changePercent: 0.18,
      },
    ],
    ...overrides,
  };
}

function renderPage(initialEntry = '/intraday') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/intraday" element={<IntradayPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('IntradayPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getIntraday.mockResolvedValue(makeIntradayResponse());
  });

  it('loads intraday data from the query string and supports manual refresh', async () => {
    renderPage('/intraday?stock=600519&period=1');

    await waitFor(() => {
      expect(getIntraday).toHaveBeenCalledWith('600519', '1');
    });

    expect(await screen.findByText('贵州茅台')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '刷新分时图' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '刷新分时图' }));

    await waitFor(() => {
      expect(getIntraday).toHaveBeenCalledTimes(2);
    });
  });

  it('submits a stock from the input area and renders chart metadata', async () => {
    renderPage();

    fireEvent.change(screen.getByRole('textbox', { name: '股票输入' }), {
      target: { value: 'AAPL' },
    });
    fireEvent.click(screen.getByRole('button', { name: '提交股票' }));

    await waitFor(() => {
      expect(getIntraday).toHaveBeenCalledWith('AAPL', '1');
    });

    expect(await screen.findByText('akshare_eastmoney_cn')).toBeInTheDocument();
    expect(screen.getByText('数据说明')).toBeInTheDocument();
  });
});
