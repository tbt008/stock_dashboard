import type React from 'react';
import { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BarChart3, Clock3, RefreshCw, Search, TrendingUp } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { stocksApi } from '../api/stocks';
import type { ParsedApiError } from '../api/error';
import { getParsedApiError } from '../api/error';
import { StockAutocomplete } from '../components/StockAutocomplete';
import {
  ApiErrorAlert,
  AppPage,
  Badge,
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
} from '../components/common';
import { formatDateTime } from '../utils/format';

const PERIOD_OPTIONS = [
  { value: '1', label: '1m' },
  { value: '5', label: '5m' },
  { value: '15', label: '15m' },
  { value: '30', label: '30m' },
  { value: '60', label: '60m' },
] as const;

const MARKET_LABELS = {
  cn: 'A-Share',
  hk: 'Hong Kong',
  us: 'US',
} as const;

type IntradayChartPoint = {
  timeLabel: string;
  fullTime: string;
  close: number;
  averagePrice?: number | null;
  volume?: number | null;
  amount?: number | null;
  changePercent?: number | null;
};

function formatPrice(value?: number | null): string {
  if (value == null || Number.isNaN(value)) return '--';
  return Number(value).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatPercent(value?: number | null): string {
  if (value == null || Number.isNaN(value)) return '--';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function formatCompactNumber(value?: number | null): string {
  if (value == null || Number.isNaN(value)) return '--';
  return new Intl.NumberFormat('zh-CN', {
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatTimeLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const IntradayPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCode = (searchParams.get('stock') ?? '').trim();
  const initialName = (searchParams.get('name') ?? '').trim();
  const initialPeriod = PERIOD_OPTIONS.some((item) => item.value === searchParams.get('period'))
    ? (searchParams.get('period') as string)
    : '1';

  const [query, setQuery] = useState(initialCode);
  const [selectedCode, setSelectedCode] = useState(initialCode);
  const [selectedName, setSelectedName] = useState(initialName);
  const [period, setPeriod] = useState(initialPeriod);
  const [isLoading, setIsLoading] = useState(Boolean(initialCode));
  const [error, setError] = useState<ParsedApiError | null>(null);
  const [intraday, setIntraday] = useState<Awaited<ReturnType<typeof stocksApi.getIntraday>> | null>(null);

  useEffect(() => {
    document.title = 'Intraday - DSA';
  }, []);

  useEffect(() => {
    if (!initialCode) {
      return;
    }

    void loadIntraday(initialCode, initialPeriod, initialName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function syncSearch(nextCode: string, nextName: string, nextPeriod: string) {
    const nextParams = new URLSearchParams();
    if (nextCode) nextParams.set('stock', nextCode);
    if (nextName) nextParams.set('name', nextName);
    if (nextPeriod) nextParams.set('period', nextPeriod);
    setSearchParams(nextParams, { replace: true });
  }

  async function loadIntraday(nextCode: string, nextPeriod = period, nextName = selectedName) {
    const trimmedCode = nextCode.trim();
    if (!trimmedCode) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await stocksApi.getIntraday(trimmedCode, nextPeriod);
      const resolvedName = response.stockName ?? nextName ?? '';
      setIntraday(response);
      setSelectedCode(response.stockCode);
      setSelectedName(resolvedName);
      setQuery(response.stockCode);
      setPeriod(nextPeriod);
      syncSearch(response.stockCode, resolvedName, nextPeriod);
    } catch (err) {
      setIntraday(null);
      setError(getParsedApiError(err));
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSubmit(stockCode?: string, stockName?: string) {
    const nextCode = (stockCode ?? query).trim();
    if (!nextCode) {
      return;
    }

    setSelectedCode(nextCode);
    setSelectedName(stockName ?? '');
    await loadIntraday(nextCode, period, stockName ?? '');
  }

  async function handlePeriodChange(nextPeriod: string) {
    setPeriod(nextPeriod);
    if (!selectedCode) {
      syncSearch('', selectedName, nextPeriod);
      return;
    }
    await loadIntraday(selectedCode, nextPeriod, selectedName);
  }

  const chartData: IntradayChartPoint[] = (intraday?.points ?? []).map((point) => ({
    timeLabel: formatTimeLabel(point.timestamp),
    fullTime: formatDateTime(point.timestamp),
    close: point.close,
    averagePrice: point.averagePrice,
    volume: point.volume,
    amount: point.amount,
    changePercent: point.changePercent,
  }));

  const latestPoint = chartData.length > 0 ? chartData[chartData.length - 1] : null;
  const hasAveragePrice = chartData.some((point) => point.averagePrice != null);
  const sessionHigh = chartData.length > 0 ? Math.max(...chartData.map((point) => point.close)) : null;
  const sessionLow = chartData.length > 0 ? Math.min(...chartData.map((point) => point.close)) : null;
  const sessionAmplitude = (
    sessionHigh != null
    && sessionLow != null
    && intraday?.baselinePrice != null
    && intraday.baselinePrice > 0
  )
    ? ((sessionHigh - sessionLow) / intraday.baselinePrice) * 100
    : null;
  const marketLabel = intraday ? MARKET_LABELS[intraday.market] : 'Symbol';
  const lastRefreshText = intraday?.updateTime ? formatDateTime(intraday.updateTime) : '--';

  return (
    <AppPage className="intraday-page">
      <PageHeader
        eyebrow="Intraday"
        title="Intraday Snapshot"
        description="Pull the latest available intraday session, inspect structure, range, and turnover, then refresh manually when you need a new read."
        actions={(
          <Button
            variant="secondary"
            size="sm"
            isLoading={isLoading}
            loadingText="Refreshing"
            onClick={() => void loadIntraday(selectedCode, period, selectedName)}
            disabled={!selectedCode}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        )}
      />

      <Card variant="gradient" className="overflow-hidden">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" glow>
                <Activity className="h-3.5 w-3.5" />
                Session Data
              </Badge>
              {intraday?.market ? <Badge variant="default">{marketLabel}</Badge> : null}
              <Badge variant="default">
                <Clock3 className="h-3.5 w-3.5" />
                Manual Refresh
              </Badge>
            </div>

            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-secondary-text/80">
                {selectedCode || 'Enter a symbol'}
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
                {selectedName || intraday?.stockName || 'Intraday Viewer'}
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-secondary-text">
                Useful for fast session structure checks, price range review, and short-horizon volume context. This page favors reliable snapshots over second-by-second streaming.
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <StockAutocomplete
                  value={query}
                  onChange={setQuery}
                  onSubmit={(stockCode, stockName) => {
                    void handleSubmit(stockCode, stockName);
                  }}
                  placeholder="Search by code or name, for example 600519, 腾讯控股, AAPL"
                  disabled={isLoading}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="primary"
                  size="md"
                  isLoading={isLoading}
                  loadingText="Loading"
                  onClick={() => void handleSubmit()}
                  disabled={!query.trim()}
                >
                  <Search className="h-4 w-4" />
                  Load
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {PERIOD_OPTIONS.map((item) => (
                <Button
                  key={item.value}
                  variant={item.value === period ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => void handlePeriodChange(item.value)}
                  disabled={isLoading}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div className="rounded-2xl border border-border/70 bg-background/60 p-4">
              <p className="text-xs uppercase tracking-[0.28em] text-secondary-text/75">Last Price</p>
              <div className="mt-3 flex items-end gap-3">
                <span className="text-3xl font-semibold text-foreground">
                  {formatPrice(latestPoint?.close)}
                </span>
                <span
                  className={`text-sm font-medium ${
                    (latestPoint?.changePercent ?? 0) >= 0 ? 'text-danger' : 'text-success'
                  }`}
                >
                  {formatPercent(latestPoint?.changePercent)}
                </span>
              </div>
              <p className="mt-2 text-xs text-secondary-text">
                Updated: {lastRefreshText}
              </p>
            </div>

            <div className="rounded-2xl border border-border/70 bg-background/60 p-4">
              <p className="text-xs uppercase tracking-[0.28em] text-secondary-text/75">Session Range</p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-secondary-text">High</p>
                  <p className="mt-1 font-semibold text-foreground">{formatPrice(sessionHigh)}</p>
                </div>
                <div>
                  <p className="text-secondary-text">Low</p>
                  <p className="mt-1 font-semibold text-foreground">{formatPrice(sessionLow)}</p>
                </div>
                <div>
                  <p className="text-secondary-text">Amplitude</p>
                  <p className="mt-1 font-semibold text-foreground">{formatPercent(sessionAmplitude)}</p>
                </div>
                <div>
                  <p className="text-secondary-text">Points</p>
                  <p className="mt-1 font-semibold text-foreground">{chartData.length || '--'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {error ? <ApiErrorAlert error={error} /> : null}

      {!selectedCode && !isLoading ? (
        <EmptyState
          title="Choose a symbol first"
          description="Search by stock code or name to load the latest available intraday session."
          className="border-dashed"
          icon={<TrendingUp className="h-6 w-6" />}
        />
      ) : null}

      {selectedCode && !error && !isLoading && chartData.length === 0 ? (
        <InlineAlert
          variant="warning"
          title="No intraday points returned"
          message="This symbol did not return any usable data for the selected interval. Try another period or refresh later."
          className="rounded-2xl px-4 py-3"
        />
      ) : null}

      {isLoading ? (
        <Card className="min-h-[280px]">
          <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-4">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
            <div className="text-center">
              <p className="text-base font-medium text-foreground">Loading intraday session</p>
              <p className="mt-1 text-sm text-secondary-text">Pulling the latest available interval data for the selected symbol.</p>
            </div>
          </div>
        </Card>
      ) : null}

      {chartData.length > 0 ? (
        <>
          <section className="grid gap-3 md:grid-cols-3">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.24em] text-secondary-text/75">Market</p>
                  <h3 className="mt-2 text-xl font-semibold text-foreground">{marketLabel}</h3>
                </div>
                <BarChart3 className="h-9 w-9 text-primary/70" />
              </div>
              <p className="mt-3 text-sm text-secondary-text">
                Session date: {intraday?.sessionDate || '--'}
              </p>
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.24em] text-secondary-text/75">Volume</p>
                  <h3 className="mt-2 text-xl font-semibold text-foreground">
                    {formatCompactNumber(latestPoint?.volume)}
                  </h3>
                </div>
                <TrendingUp className="h-9 w-9 text-success/70" />
              </div>
              <p className="mt-3 text-sm text-secondary-text">
                Latest interval amount: {formatCompactNumber(latestPoint?.amount)}
              </p>
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.24em] text-secondary-text/75">Source</p>
                  <h3 className="mt-2 text-xl font-semibold text-foreground">
                    {intraday?.source || '--'}
                  </h3>
                </div>
                <RefreshCw className="h-9 w-9 text-warning/70" />
              </div>
              <p className="mt-3 text-sm text-secondary-text">
                The page only refreshes on demand and does not keep a background polling loop alive.
              </p>
            </Card>
          </section>

          <Card className="overflow-hidden">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="label-uppercase">Intraday Canvas</p>
                <h3 className="mt-2 text-2xl font-semibold text-foreground">
                  {selectedName || intraday?.stockName || selectedCode}
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="info">{period}</Badge>
                {intraday?.baselinePrice != null ? (
                  <Badge variant="default">Baseline {formatPrice(intraday.baselinePrice)}</Badge>
                ) : null}
              </div>
            </div>

            <div className="h-[420px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 12, right: 18, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="intradayFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7c8cff" stopOpacity={0.32} />
                      <stop offset="100%" stopColor="#7c8cff" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                  <XAxis
                    dataKey="timeLabel"
                    minTickGap={28}
                    tick={{ fill: 'rgba(229, 231, 235, 0.68)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="price"
                    tickFormatter={(value) => formatPrice(value)}
                    tick={{ fill: 'rgba(229, 231, 235, 0.68)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    domain={['auto', 'auto']}
                    width={76}
                  />
                  <YAxis
                    yAxisId="volume"
                    orientation="right"
                    tickFormatter={(value) => formatCompactNumber(value)}
                    tick={{ fill: 'rgba(229, 231, 235, 0.52)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={70}
                  />
                  <Tooltip
                    cursor={{ stroke: 'rgba(124, 140, 255, 0.28)', strokeWidth: 1 }}
                    contentStyle={{
                      background: 'rgba(8, 15, 26, 0.94)',
                      border: '1px solid rgba(124, 140, 255, 0.18)',
                      borderRadius: '16px',
                      boxShadow: '0 18px 36px rgba(0, 0, 0, 0.35)',
                    }}
                    labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullTime ?? ''}
                    formatter={(value, name) => {
                      if (name === 'Volume') return [formatCompactNumber(Number(value)), name];
                      return [formatPrice(Number(value)), name];
                    }}
                  />
                  {intraday?.baselinePrice != null ? (
                    <ReferenceLine
                      yAxisId="price"
                      y={intraday.baselinePrice}
                      stroke="rgba(255,255,255,0.18)"
                      strokeDasharray="4 4"
                    />
                  ) : null}
                  <Bar
                    yAxisId="volume"
                    dataKey="volume"
                    fill="rgba(124, 140, 255, 0.18)"
                    radius={[3, 3, 0, 0]}
                    barSize={6}
                    name="Volume"
                  />
                  <Area
                    yAxisId="price"
                    type="monotone"
                    dataKey="close"
                    fill="url(#intradayFill)"
                    stroke="#7c8cff"
                    strokeWidth={2}
                    name="Price"
                    isAnimationActive={false}
                  />
                  {hasAveragePrice ? (
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="averagePrice"
                      stroke="#8de4c8"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      dot={false}
                      name="Average"
                      isAnimationActive={false}
                    />
                  ) : null}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 flex flex-wrap gap-3 text-xs text-secondary-text">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#7c8cff]" />
                Price
              </span>
              {hasAveragePrice ? (
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#8de4c8]" />
                  Average
                </span>
              ) : null}
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#7c8cff]/40" />
                Volume
              </span>
            </div>
          </Card>

          <Card className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="label-uppercase">Data Notes</p>
              <h3 className="mt-2 text-xl font-semibold text-foreground">Usage guidance</h3>
              <p className="mt-3 text-sm leading-6 text-secondary-text">
                The chart shows the latest available session rather than a continuous always-on stream. Use it for intraday structure checks, not for second-level trading execution.
              </p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-background/60 p-4">
              <p className="text-sm font-medium text-foreground">Best-fit scenarios</p>
              <ul className="mt-3 space-y-2 text-sm text-secondary-text">
                <li>Review one symbol before making a fresh follow-up decision</li>
                <li>Compare price and average lines to judge session control</li>
                <li>Refresh on demand when you want a new read of the same name</li>
              </ul>
            </div>
          </Card>
        </>
      ) : null}
    </AppPage>
  );
};

export default IntradayPage;
