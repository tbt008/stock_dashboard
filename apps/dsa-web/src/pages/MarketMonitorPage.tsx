import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BellRing, Clock3, Radar, RefreshCw } from 'lucide-react';
import { getParsedApiError, type ParsedApiError } from '../api/error';
import { stocksApi, type MonitorGranularity, type StockMonitorResponse } from '../api/stocks';
import { ApiErrorAlert, AppPage, Badge, Card, PageHeader } from '../components/common';
import { StockAutocomplete } from '../components/StockAutocomplete';
import { useStockIndex } from '../hooks/useStockIndex';
import {
  buildIntradayChartData,
  resolveAshareLimitPrices,
  resolveIntradayAxisConfig,
  resolveIntradayAxisLabel,
} from './marketMonitorChart';
import { useStockPoolStore } from '../stores';
import { cn } from '../utils/cn';
import { resolveWatchlistDisplayItem } from '../utils/watchlist';

type StockOption = {
  code: string;
  name: string;
  displayCode?: string;
};

type MonitorSummary = {
  latest: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  change: number;
  changePct: number;
  turnoverRatio: number;
  amplitude: number;
  support: number;
  resistance: number;
  shortAverage: number;
  longAverage: number;
  volumeRatio: number;
  totalVolume: number;
  totalAmount: number;
  latestAverage: number;
  averageDeviationPct: number;
  pricePositionPct: number;
  latestBarVolume: number;
  dayRange: number;
  trendLabel: string;
  trendTone: 'success' | 'danger' | 'warning' | 'info';
  signalLabel: string;
  signalTone: 'success' | 'danger' | 'warning' | 'info';
  commentary: string;
  executionHint: string;
};

type MarketSessionStatus = {
  label: string;
  detail: string;
  badgeVariant: 'success' | 'warning' | 'default' | 'danger' | 'info';
  refreshMs: number;
};

type MonitorLoadStats = {
  requestMs: number;
  pointCount: number;
  stockCode: string;
  granularity: MonitorGranularity;
  finishedAt: string;
};

type DisplayGranularity = Extract<MonitorGranularity, 'time' | 'day' | 'week'>;

type CandlestickChartProps = {
  data: StockMonitorResponse['data'];
  support: number;
  resistance: number;
};

const PRESET_STOCKS: StockOption[] = [
  { code: '600519', name: '贵州茅台' },
  { code: '000001', name: '平安银行' },
  { code: '00700', name: '腾讯控股' },
  { code: 'AAPL', name: '苹果' },
  { code: 'NVDA', name: '英伟达' },
];

const GRANULARITY_OPTIONS: Array<{
  key: DisplayGranularity;
  label: string;
}> = [
  { key: 'time', label: '分时' },
  { key: 'day', label: '日线' },
  { key: 'week', label: '周线' },
];

const formatPrice = (value: number) =>
  value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatPct = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

const formatVolume = (value: number) => {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`;
  }
  if (value >= 10_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 10_000) {
    return `${(value / 1_000).toFixed(2)}K`;
  }
  return value.toFixed(0);
};

const formatAmount = (value: number) => {
  if (value >= 100_000_000) {
    return `${(value / 100_000_000).toFixed(2)}B`;
  }
  if (value >= 10_000) {
    return `${(value / 10_000).toFixed(2)}W`;
  }
  return value.toFixed(0);
};

const formatClock = (value?: string | null) => {
  if (!value) {
    return '--';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
};

const normalizeMonitorCode = (value: string) =>
  value
    .trim()
    .toUpperCase()
    .replace(/^HK(\d{5})$/, '$1')
    .replace(/^(\d{5,6})\.(SH|SZ|HK|BJ)$/, '$1');

const asNumber = (value: number | undefined | null) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

function getMinutesInTimeZone(timeZone: string): { weekday: number; minutes: number; clock: string } {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const weekdayText = parts.find((part) => part.type === 'weekday')?.value ?? 'Mon';
  const hourText = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minuteText = parts.find((part) => part.type === 'minute')?.value ?? '00';
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  return {
    weekday: weekdayMap[weekdayText] ?? 1,
    minutes: Number(hourText) * 60 + Number(minuteText),
    clock: `${hourText}:${minuteText}`,
  };
}

function resolveMarketSession(market: string, granularity: MonitorGranularity): MarketSessionStatus {
  if (granularity === 'day' || granularity === 'week') {
    return {
      label: '高周期',
      detail: '日线和周线刷新频率更低，更适合看结构、趋势和区间位置。',
      badgeVariant: 'info',
      refreshMs: 60_000,
    };
  }

  const marketKey = market.includes('\u6E2F') ? 'hk' : market.includes('\u7F8E') ? 'us' : 'cn';
  const configs: Record<string, { timeZone: string; windows: Array<[number, number]>; label: string }> = {
    cn: {
      timeZone: 'Asia/Shanghai',
      windows: [[9 * 60 + 30, 11 * 60 + 30], [13 * 60, 15 * 60]],
      label: '北京时间',
    },
    hk: {
      timeZone: 'Asia/Hong_Kong',
      windows: [[9 * 60 + 30, 12 * 60], [13 * 60, 16 * 60]],
      label: '香港时间',
    },
    us: {
      timeZone: 'America/New_York',
      windows: [[9 * 60 + 30, 16 * 60]],
      label: '纽约时间',
    },
  };
  const config = configs[marketKey] ?? configs.cn;
  const current = getMinutesInTimeZone(config.timeZone);
  const isWeekend = current.weekday === 0 || current.weekday === 6;

  if (isWeekend) {
    return {
      label: '休市',
      detail: `${config.label} ${current.clock}，当前市场休市，页面已切到低频刷新。`,
      badgeVariant: 'default',
      refreshMs: 120_000,
    };
  }

  const inWindow = config.windows.some(([start, end]) => current.minutes >= start && current.minutes <= end);
  if (inWindow) {
    return {
      label: '交易中',
      detail: `${config.label} ${current.clock}，当前处于交易时段，页面按高频节奏刷新。`,
      badgeVariant: 'success',
      refreshMs: 15_000,
    };
  }

  if (current.minutes < config.windows[0][0]) {
    return {
      label: '开盘前',
      detail: `${config.label} ${current.clock}，市场尚未开盘，页面按中频节奏刷新。`,
      badgeVariant: 'warning',
      refreshMs: 45_000,
    };
  }

  return {
    label: '收盘后',
    detail: `${config.label} ${current.clock}，当前已收盘，页面按低频节奏刷新。`,
    badgeVariant: 'default',
    refreshMs: 90_000,
  };
}

function buildLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) {
    return '';
  }

  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
}

const CandlestickSvgChart: React.FC<CandlestickChartProps> = ({ data, support, resistance }) => {
  const width = 900;
  const height = 520;
  const margin = { top: 18, right: 48, bottom: 34, left: 52 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;

  const prices = data.flatMap((item) => [item.high, item.low, item.open, item.close]);
  const minPrice = Math.min(...prices, support) * 0.985;
  const maxPrice = Math.max(...prices, resistance) * 1.015;
  const priceRange = Math.max(maxPrice - minPrice, 0.01);
  const candleWidth = Math.max(4, Math.min(12, chartWidth / Math.max(data.length, 1) * 0.58));

  const toX = (index: number) => margin.left + (chartWidth / Math.max(data.length - 1, 1)) * index;
  const toY = (value: number) => margin.top + ((maxPrice - value) / priceRange) * chartHeight;

  const ma5 = data.map((_, index) => {
    const slice = data.slice(Math.max(0, index - 4), index + 1);
    return slice.reduce((sum, item) => sum + item.close, 0) / slice.length;
  });
  const ma10 = data.map((_, index) => {
    const slice = data.slice(Math.max(0, index - 9), index + 1);
    return slice.reduce((sum, item) => sum + item.close, 0) / slice.length;
  });
  const ma20 = data.map((_, index) => {
    const slice = data.slice(Math.max(0, index - 19), index + 1);
    return slice.reduce((sum, item) => sum + item.close, 0) / slice.length;
  });

  const ma5Path = buildLinePath(ma5.map((value, index) => ({ x: toX(index), y: toY(value) })));
  const ma10Path = buildLinePath(ma10.map((value, index) => ({ x: toX(index), y: toY(value) })));
  const ma20Path = buildLinePath(ma20.map((value, index) => ({ x: toX(index), y: toY(value) })));

  const gridValues = Array.from({ length: 5 }, (_, index) => minPrice + (priceRange / 4) * index);
  const tickStep = Math.max(1, Math.floor(data.length / 5));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[520px] w-full" role="img" aria-label="K 线图">
      <rect x="0" y="0" width={width} height={height} fill="transparent" />

      {gridValues.map((value) => {
        const y = toY(value);
        return (
          <g key={value}>
            <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="hsl(var(--border) / 0.55)" strokeDasharray="4 4" />
            <text x={margin.left - 10} y={y + 4} textAnchor="end" fontSize="12" fill="hsl(var(--muted-foreground))">
              {formatPrice(value)}
            </text>
          </g>
        );
      })}

      {data.map((item, index) => {
        if (index % tickStep !== 0 && index !== data.length - 1) {
          return null;
        }
        const x = toX(index);
        return (
          <text
            key={`${item.timestamp}-label`}
            x={x}
            y={height - 10}
            textAnchor="middle"
            fontSize="12"
            fill="hsl(var(--muted-foreground))"
          >
            {item.label}
          </text>
        );
      })}

      <line x1={margin.left} x2={width - margin.right} y1={toY(support)} y2={toY(support)} stroke="hsl(var(--color-success) / 0.75)" strokeDasharray="6 6" />
      <line x1={margin.left} x2={width - margin.right} y1={toY(resistance)} y2={toY(resistance)} stroke="hsl(var(--color-danger) / 0.75)" strokeDasharray="6 6" />
      <text x={width - margin.right + 4} y={toY(support) + 4} fontSize="12" fill="hsl(var(--color-success))">支撑</text>
      <text x={width - margin.right + 4} y={toY(resistance) + 4} fontSize="12" fill="hsl(var(--color-danger))">压力</text>

      <path d={ma5Path} fill="none" stroke="#4e8df7" strokeWidth="2" />
      <path d={ma10Path} fill="none" stroke="#f0a328" strokeWidth="2" />
      <path d={ma20Path} fill="none" stroke="#df4fff" strokeWidth="2" />

      {data.map((item, index) => {
        const x = toX(index);
        const openY = toY(item.open);
        const closeY = toY(item.close);
        const highY = toY(item.high);
        const lowY = toY(item.low);
        const isUp = item.close >= item.open;
        const bodyTop = Math.min(openY, closeY);
        const bodyHeight = Math.max(Math.abs(closeY - openY), 2);
        const stroke = isUp ? '#ef4444' : '#16a34a';
        const fill = isUp ? 'rgba(239,68,68,0.18)' : 'rgba(22,163,74,0.18)';

        return (
          <g key={item.timestamp}>
            <line x1={x} x2={x} y1={highY} y2={lowY} stroke={stroke} strokeWidth="1.4" />
            <rect
              x={x - candleWidth / 2}
              y={bodyTop}
              width={candleWidth}
              height={bodyHeight}
              fill={fill}
              stroke={stroke}
              strokeWidth="1.4"
              rx="1"
            />
          </g>
        );
      })}

      <text x={margin.left} y={12} fontSize="12" fill="#4e8df7">5 日线</text>
      <text x={margin.left + 50} y={12} fontSize="12" fill="#f0a328">10 日线</text>
      <text x={margin.left + 110} y={12} fontSize="12" fill="#df4fff">20 日线</text>
    </svg>
  );
};

function summarizeMonitor(monitor: StockMonitorResponse): MonitorSummary {
  const series = monitor.data;
  const quote = monitor.quote;
  const prices = series.map((item) => item.close);
  const volumes = series.map((item) => asNumber(item.volume));
  const amounts = series.map((item) => asNumber(item.amount));
  const latestPoint = series[series.length - 1];
  const latest = quote?.currentPrice ?? latestPoint?.close ?? 0;
  const open = quote?.open ?? series[0]?.open ?? latest;
  const previousClose = quote?.prevClose ?? open;
  const high = quote?.high ?? Math.max(...prices);
  const low = quote?.low ?? Math.min(...prices);
  const change = quote?.change ?? (latest - previousClose);
  const changePct = quote?.changePercent ?? (previousClose ? (change / previousClose) * 100 : 0);
  const shortAverage = series.length
    ? series.slice(-Math.min(6, series.length)).reduce((sum, item) => sum + item.close, 0) / Math.min(6, series.length)
    : latest;
  const longAverage = series.length
    ? series.slice(-Math.min(18, series.length)).reduce((sum, item) => sum + item.close, 0) / Math.min(18, series.length)
    : latest;
  const volumeRatioBase = volumes.slice(-12, -3);
  const volumeRatio = volumeRatioBase.length
    ? (volumes.slice(-3).reduce((sum, item) => sum + item, 0) / Math.max(volumes.slice(-3).length, 1))
      / Math.max(volumeRatioBase.reduce((sum, item) => sum + item, 0) / volumeRatioBase.length, 1)
    : 1;
  const turnoverRatio = volumes.length
    ? (volumes.slice(-6).reduce((sum, item) => sum + item, 0) / Math.max(volumes.slice(-6).length, 1))
      / Math.max(volumes.slice(0, Math.min(6, volumes.length)).reduce((sum, item) => sum + item, 0) / Math.min(6, volumes.length), 1)
    : 1;
  const amplitude = previousClose ? ((high - low) / previousClose) * 100 : 0;
  const totalVolume = asNumber(quote?.volume) || volumes.reduce((sum, item) => sum + item, 0);
  const totalAmount = asNumber(quote?.amount) || amounts.reduce((sum, item) => sum + item, 0);
  const latestAverage = latestPoint?.average ?? shortAverage;
  const averageDeviationPct = latestAverage ? ((latest - latestAverage) / latestAverage) * 100 : 0;
  const pricePositionPct = high > low ? ((latest - low) / (high - low)) * 100 : 50;
  const latestBarVolume = asNumber(latestPoint?.volume);
  const dayRange = high - low;
  const support = longAverage * 0.992;
  const resistance = longAverage * 1.008;

  const isBreakout = latest > resistance && shortAverage > longAverage;
  const isPullback = latest < support && shortAverage < longAverage;
  const isTightRange = amplitude < 2.4;
  const isVolumeExpansion = volumeRatio > 1.15;

  let trendLabel = '区间均衡';
  let trendTone: MonitorSummary['trendTone'] = 'warning';
  if (changePct > 1.8 && shortAverage > longAverage) {
    trendLabel = '偏强推进';
    trendTone = 'success';
  } else if (changePct < -1.8 && shortAverage < longAverage) {
    trendLabel = '偏弱承压';
    trendTone = 'danger';
  } else if (shortAverage > longAverage) {
    trendLabel = '上行整理';
    trendTone = 'info';
  }

  let signalLabel = '继续观察';
  let signalTone: MonitorSummary['signalTone'] = 'info';
  let commentary = '价格仍围绕短均线反复，方向并不充分，先观察量能和回踩后的承接质量。';
  let executionHint = `先把 ${formatPrice(support)} 视作支撑位，${formatPrice(resistance)} 视作压力位。`;

  if (isBreakout && isVolumeExpansion) {
    signalLabel = '放量突破';
    signalTone = 'success';
    commentary = '价格向上越过近端压力，同时最近几根量能放大，这种突破结构相对更健康。';
    executionHint = `如果回踩 ${formatPrice(resistance)} 后仍能站稳，趋势延续概率会更高。`;
  } else if (isPullback && isVolumeExpansion) {
    signalLabel = '放量走弱';
    signalTone = 'danger';
    commentary = '价格跌破短线支撑且量能同步放大，通常意味着主动抛压，而不是单纯横盘漂移。';
    executionHint = `重点看 ${formatPrice(support)} 能否快速收回；如果不能，弱势大概率还会延续。`;
  } else if (isTightRange && shortAverage > longAverage) {
    signalLabel = '强势收敛';
    signalTone = 'warning';
    commentary = '波动率明显收敛，同时短均线仍运行在长均线之上，更像下一次扩张前的停顿。';
    executionHint = `继续盯住 ${formatPrice(resistance)} 的有效突破，并确认是否有量能配合。`;
  }

  return {
    latest,
    open,
    high,
    low,
    previousClose,
    change,
    changePct,
    turnoverRatio,
    amplitude,
    support,
    resistance,
    shortAverage,
    longAverage,
    volumeRatio,
    totalVolume,
    totalAmount,
    latestAverage,
    averageDeviationPct,
    pricePositionPct,
    latestBarVolume,
    dayRange,
    trendLabel,
    trendTone,
    signalLabel,
    signalTone,
    commentary,
    executionHint,
  };
}

const MarketMonitorPage: React.FC = () => {
  const { index: stockIndex } = useStockIndex();
  const {
    watchlistCodes,
    isLoadingWatchlist,
    loadWatchlist,
  } = useStockPoolStore(
    useShallow((state) => ({
      watchlistCodes: state.watchlistCodes,
      isLoadingWatchlist: state.isLoadingWatchlist,
      loadWatchlist: state.loadWatchlist,
    })),
  );
  const [query, setQuery] = useState(PRESET_STOCKS[0].code);
  const [selectedCode, setSelectedCode] = useState(PRESET_STOCKS[0].code);
  const [granularity, setGranularity] = useState<DisplayGranularity>('time');
  const [monitor, setMonitor] = useState<StockMonitorResponse | null>(null);
  const [quoteSnapshot, setQuoteSnapshot] = useState<StockMonitorResponse['quote']>(null);
  const [isMonitorLoading, setIsMonitorLoading] = useState(true);
  const [isQuoteLoading, setIsQuoteLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ParsedApiError | null>(null);
  const [loadStats, setLoadStats] = useState<MonitorLoadStats | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const requestSequenceRef = useRef(0);

  useEffect(() => {
    document.title = 'Monitor - DSA';
  }, []);

  useEffect(() => {
    void loadWatchlist();
  }, [loadWatchlist]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRefreshTick((current) => current + 1);
    }, 60_000);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const loadMonitor = useCallback(async (code: string, nextGranularity: MonitorGranularity, silent = false) => {
    const normalizedCode = normalizeMonitorCode(code);
    const requestId = ++requestSequenceRef.current;
    const startedAt = typeof window !== 'undefined' && typeof window.performance !== 'undefined'
      ? window.performance.now()
      : Date.now();

    try {
      setError(null);
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsMonitorLoading(true);
        setMonitor((current) => (current?.stockCode === normalizedCode ? current : null));
        setQuoteSnapshot((current) => (current?.stockCode === normalizedCode ? current : null));
      }

      setIsQuoteLoading(true);
      void stocksApi.getQuote(normalizedCode).then((quote) => {
        if (requestSequenceRef.current !== requestId) {
          return;
        }

        setQuoteSnapshot(quote);
        setMonitor((current) => {
          if (!current || current.stockCode !== normalizedCode || current.quote) {
            return current;
          }
          return {
            ...current,
            quote,
          };
        });
      }).catch(() => {
        // The monitor request still drives the page lifecycle; ignore fast quote failures here.
      }).finally(() => {
        if (requestSequenceRef.current === requestId) {
          setIsQuoteLoading(false);
        }
      });

      const response = await stocksApi.getMonitor(normalizedCode, nextGranularity);
      if (requestSequenceRef.current !== requestId) {
        return;
      }
      const finishedAt = typeof window !== 'undefined' && typeof window.performance !== 'undefined'
        ? window.performance.now()
        : Date.now();
      setMonitor((current) => ({
        ...response,
        quote: response.quote ?? current?.quote ?? null,
      }));
      if (response.quote) {
        setQuoteSnapshot(response.quote);
      }
      setLoadStats({
        requestMs: Math.round(finishedAt - startedAt),
        pointCount: response.data?.length ?? 0,
        stockCode: response.stockCode || normalizedCode,
        granularity: nextGranularity,
        finishedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (requestSequenceRef.current !== requestId) {
        return;
      }
      setError(getParsedApiError(err));
    } finally {
      if (requestSequenceRef.current === requestId) {
        setIsMonitorLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadMonitor(selectedCode, granularity);
  }, [granularity, loadMonitor, selectedCode]);

  const activeQuote = monitor?.quote ?? quoteSnapshot;
  const series = useMemo(() => monitor?.data ?? [], [monitor]);
  const summary = useMemo(() => (monitor && series.length > 0 ? summarizeMonitor(monitor) : null), [monitor, series]);
  const watchlistQuickSwitchItems = useMemo(
    () => watchlistCodes.map((stockCode) => resolveWatchlistDisplayItem(stockCode, stockIndex)).map((item) => ({
      code: item.stockCode,
      name: item.stockName || item.displayCode,
      displayCode: item.displayCode,
    })),
    [stockIndex, watchlistCodes],
  );
  const quickSwitchItems = watchlistQuickSwitchItems.length > 0 ? watchlistQuickSwitchItems : PRESET_STOCKS;

  useEffect(() => {
    if (watchlistQuickSwitchItems.length === 0) {
      return;
    }

    const hasSelectedCodeInWatchlist = watchlistQuickSwitchItems.some((item) => item.code === selectedCode);
    const usingInitialPresetSelection = selectedCode === PRESET_STOCKS[0].code && query === PRESET_STOCKS[0].code;
    if (!hasSelectedCodeInWatchlist && usingInitialPresetSelection) {
      const [firstWatchlistItem] = watchlistQuickSwitchItems;
      setQuery(firstWatchlistItem.code);
      setSelectedCode(firstWatchlistItem.code);
    }
  }, [query, selectedCode, watchlistQuickSwitchItems]);

  const displayName = monitor?.stockName
    || activeQuote?.stockName
    || quickSwitchItems.find((item) => item.code === selectedCode)?.name
    || selectedCode;
  const marketLabel = monitor?.market ?? '--';
  const isIntradayLineMode = granularity === 'time';
  void refreshTick;
  const marketSession = resolveMarketSession(marketLabel, granularity);
  const intradaySeries = useMemo(
    () => (summary ? buildIntradayChartData(series, marketLabel, summary.previousClose) : []),
    [marketLabel, series, summary],
  );
  const intradayAxisConfig = useMemo(
    () => (summary ? resolveIntradayAxisConfig(summary, intradaySeries, marketLabel) : null),
    [intradaySeries, marketLabel, summary],
  );
  const intradayLimitPrices = useMemo(
    () => (marketLabel.includes('\u80A1') && summary ? resolveAshareLimitPrices(summary.previousClose) : null),
    [marketLabel, summary],
  );
  const hasStableIntradayAxis = useMemo(() => {
    if (!summary || intradaySeries.length === 0 || !intradayAxisConfig) {
      return false;
    }

    if (marketLabel.includes('\u80A1')) {
      return Boolean(intradayLimitPrices);
    }

    return true;
  }, [intradayAxisConfig, intradayLimitPrices, intradaySeries.length, marketLabel, summary]);
  const showIntradayReferenceLines = hasStableIntradayAxis && Boolean(summary);
  const intradayChartKey = useMemo(() => {
    if (!summary || !intradayAxisConfig) {
      return 'intraday-pending';
    }

    const [priceMin, priceMax] = intradayAxisConfig.priceDomain;
    return [
      marketLabel,
      summary.previousClose,
      summary.support,
      summary.resistance,
      intradayLimitPrices?.lowerLimit ?? 'na',
      intradayLimitPrices?.upperLimit ?? 'na',
      priceMin,
      priceMax,
    ].join(':');
  }, [intradayAxisConfig, intradayLimitPrices, marketLabel, summary]);
  const intradayTicks = intradayAxisConfig?.ticks ?? [];
  const latestIntradayPoint = intradaySeries[intradaySeries.length - 1];
  const intradayProgressPct = useMemo(() => {
    if (!isIntradayLineMode || !latestIntradayPoint) {
      return 0;
    }

    if (marketLabel.includes('\u80A1') || marketLabel.toLowerCase() === 'cn') {
      return Math.min((latestIntradayPoint.sessionMinute / 241) * 100, 100);
    }

    const maxSessionMinute = Math.max(latestIntradayPoint.sessionMinute, 1);
    return Math.min((latestIntradayPoint.sessionMinute / maxSessionMinute) * 100, 100);
  }, [isIntradayLineMode, latestIntradayPoint, marketLabel]);
  const latestLabel = latestIntradayPoint ? resolveIntradayAxisLabel(latestIntradayPoint.sessionMinute, marketLabel, intradaySeries) : '--';
  const monitorUpdateLabel = formatClock(monitor?.updateTime ?? activeQuote?.updateTime ?? loadStats?.finishedAt);
  const headlinePrice = summary?.latest ?? activeQuote?.currentPrice ?? null;
  const headlineChange = summary?.change ?? activeQuote?.change ?? null;
  const headlineChangePct = summary?.changePct ?? activeQuote?.changePercent ?? null;
  const hasQuoteOnlyState = Boolean(activeQuote) && (!summary || series.length === 0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadMonitor(selectedCode, granularity, true);
    }, marketSession.refreshMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [granularity, loadMonitor, marketSession.refreshMs, selectedCode]);

  const renderEmpty = !isMonitorLoading && !hasQuoteOnlyState && (!monitor || series.length === 0 || !summary);
  const compactOverviewItems = summary ? [
    { label: '昨收 / 今开', value: `${formatPrice(summary.previousClose)} / ${formatPrice(summary.open)}` },
    { label: '最高 / 最低', value: `${formatPrice(summary.high)} / ${formatPrice(summary.low)}` },
    { label: '量比 / 振幅', value: `${summary.volumeRatio.toFixed(2)}x / ${summary.amplitude.toFixed(2)}%` },
    { label: '成交量 / 成交额', value: `${formatVolume(summary.totalVolume)} / ${formatAmount(summary.totalAmount)}` },
    { label: '均价 / 偏离', value: `${formatPrice(summary.latestAverage)} / ${formatPct(summary.averageDeviationPct)}` },
    { label: '支撑 / 压力', value: `${formatPrice(summary.support)} / ${formatPrice(summary.resistance)}` },
  ] : [];
  const compactSessionItems = summary ? [
    { label: '区间位置', value: `${summary.pricePositionPct.toFixed(1)}%` },
    { label: '日内波幅', value: formatPrice(summary.dayRange) },
    { label: '最新柱量', value: formatVolume(summary.latestBarVolume) },
    { label: '会话进度', value: `${intradayProgressPct.toFixed(1)}%` },
    { label: '更新时间', value: monitorUpdateLabel },
    { label: '数据点数', value: String(loadStats?.pointCount ?? intradaySeries.length) },
    { label: '刷新周期', value: `${Math.round(marketSession.refreshMs / 1000)} 秒` },
    { label: '主数据源', value: monitor?.source ?? '实时行情' },
  ] : [];
  const intradayPanels = summary ? [
    {
      title: '盘口概览',
      items: [
        { label: '最新价', value: formatPrice(summary.latest) },
        { label: '涨跌', value: `${summary.change >= 0 ? '+' : ''}${formatPrice(summary.change)}` },
        { label: '涨跌幅', value: formatPct(summary.changePct) },
      ],
    },
    {
      title: '均线与量能',
      items: [
        { label: '均价偏离', value: formatPct(summary.averageDeviationPct) },
        { label: '量比', value: `${summary.volumeRatio.toFixed(2)}x` },
        { label: '最新时点', value: latestLabel },
      ],
    },
    {
      title: '关键位',
      items: [
        { label: '支撑', value: formatPrice(summary.support) },
        { label: '压力', value: formatPrice(summary.resistance) },
        { label: '最高 / 最低', value: `${formatPrice(summary.high)} / ${formatPrice(summary.low)}` },
      ],
    },
    {
      title: '刷新状态',
      items: [
        { label: '更新时间', value: monitorUpdateLabel },
        { label: '接口耗时', value: loadStats ? `${loadStats.requestMs} ms` : '--' },
        { label: '刷新周期', value: `${Math.round(marketSession.refreshMs / 1000)} 秒` },
      ],
    },
    {
      title: '成交摘要',
      items: [
        { label: '成交量', value: formatVolume(summary.totalVolume) },
        { label: '成交额', value: formatAmount(summary.totalAmount) },
        { label: '主数据源', value: monitor?.source ?? '实时行情' },
      ],
    },
    {
      title: '波动摘要',
      items: [
        { label: '区间位置', value: `${summary.pricePositionPct.toFixed(1)}%` },
        { label: '日内波幅', value: formatPrice(summary.dayRange) },
        { label: '最新柱量', value: formatVolume(summary.latestBarVolume) },
      ],
    },
  ] : [];
  const swingOverviewItems = summary ? [
    { label: '最新价 / 涨跌幅', value: `${formatPrice(summary.latest)} / ${formatPct(summary.changePct)}` },
    { label: '短均 / 长均', value: `${formatPrice(summary.shortAverage)} / ${formatPrice(summary.longAverage)}` },
    { label: '支撑 / 压力', value: `${formatPrice(summary.support)} / ${formatPrice(summary.resistance)}` },
    { label: '量比 / 换手比', value: `${summary.volumeRatio.toFixed(2)}x / ${summary.turnoverRatio.toFixed(2)}x` },
  ] : [];
  const pulseItems = summary ? [
    { label: '今开', value: formatPrice(summary.open) },
    { label: '振幅', value: `${summary.amplitude.toFixed(2)}%` },
    { label: '最高', value: formatPrice(summary.high) },
    { label: '最低', value: formatPrice(summary.low) },
    { label: '量比', value: `${summary.volumeRatio.toFixed(2)}x` },
    { label: '换手比', value: `${summary.turnoverRatio.toFixed(2)}x` },
    { label: '昨收', value: formatPrice(summary.previousClose) },
    { label: '成交额', value: formatAmount(summary.totalAmount) },
    { label: '接口耗时', value: loadStats ? `${loadStats.requestMs} ms` : '--' },
    { label: '最后更新', value: monitorUpdateLabel },
    { label: '刷新周期', value: `${Math.round(marketSession.refreshMs / 1000)} 秒` },
    { label: '市场状态', value: marketSession.label },
  ] : [];

  return (
    <AppPage className="market-monitor-page max-w-none px-3 pb-10 md:px-4 lg:px-6">
      <PageHeader
        eyebrow="实时盯盘"
        title="实时盯盘"
        description="把实时行情、分时结构、K 线位置和执行提示压缩到一个更紧凑的工作台。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {summary ? (
              <>
                <Badge variant={summary.trendTone} size="md" glow>{summary.trendLabel}</Badge>
                <Badge variant={summary.signalTone} size="md">{summary.signalLabel}</Badge>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => void loadMonitor(selectedCode, granularity, true)}
              className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background/70 px-3 py-2 text-sm text-secondary-text transition-all hover:border-cyan/24 hover:text-foreground"
            >
              <RefreshCw className={cn('h-4 w-4', isRefreshing ? 'animate-spin' : '')} />
              刷新
            </button>
          </div>
        }
      />

      {error ? <ApiErrorAlert error={error} /> : null}

      <section className="space-y-6">
        <div className="space-y-6">
          <Card className="overflow-hidden rounded-xl border-border/60 shadow-none">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="label-uppercase">实时看板</span>
                    <Badge variant="default">{marketLabel}</Badge>
                    <Badge variant="info">{monitor?.source ?? '实时行情'}</Badge>
                    <Badge variant={marketSession.badgeVariant}>{marketSession.label}</Badge>
                    {isQuoteLoading ? <Badge variant="warning">报价同步中</Badge> : null}
                    {isMonitorLoading ? <Badge variant="default">图表加载中</Badge> : null}
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <p className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">{displayName}</p>
                      <p className="mt-1 text-sm text-secondary-text">
                        {selectedCode} / 实时盯盘工作区
                      </p>
                      <p className="mt-2 text-xs text-secondary-text">{marketSession.detail}</p>
                    </div>
                    {headlinePrice !== null ? (
                      <div className="rounded-2xl border border-border/70 bg-background/70 px-4 py-3">
                        <p className={cn('text-3xl font-semibold tabular-nums', (headlineChangePct ?? 0) >= 0 ? 'text-danger' : 'text-success')}>
                          {formatPrice(headlinePrice)}
                        </p>
                        <p className={cn('mt-1 text-sm font-medium tabular-nums', (headlineChangePct ?? 0) >= 0 ? 'text-danger' : 'text-success')}>
                          {headlineChange !== null && headlineChangePct !== null
                            ? `${headlineChange >= 0 ? '+' : ''}${formatPrice(headlineChange)} / ${formatPct(headlineChangePct)}`
                            : '报价已就绪'}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="w-full max-w-xl">
                  <StockAutocomplete
                    value={query}
                    onChange={setQuery}
                    onSubmit={(stockCode) => {
                      const normalized = normalizeMonitorCode(stockCode);
                      setQuery(normalized);
                      setSelectedCode(normalized);
                    }}
                    placeholder="输入股票代码或名称，例如 600519、0700、苹果"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-secondary-text">
                  <span>{watchlistQuickSwitchItems.length > 0 ? '自选快捷切换' : '快速切换'}</span>
                  {isLoadingWatchlist ? <span>同步中...</span> : null}
                </div>
                <div className="flex flex-wrap gap-2" data-testid="monitor-watchlist">
                  {quickSwitchItems.map((stock) => (
                  <button
                    key={stock.code}
                    type="button"
                    onClick={() => {
                      setQuery(stock.code);
                      setSelectedCode(stock.code);
                    }}
                    className={cn(
                      'rounded-full border px-3 py-2 text-sm transition-all',
                      selectedCode === stock.code
                        ? 'border-cyan/40 bg-cyan/10 text-cyan shadow-lg shadow-cyan/10'
                        : 'border-border/70 bg-background/70 text-secondary-text hover:border-cyan/24 hover:text-foreground'
                    )}
                  >
                    {stock.name}
                  </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden rounded-xl border-border/60 shadow-none">
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="label-uppercase">周期切换</span>
                  <h2 className="mt-2 text-xl font-semibold text-foreground">分时 / 日线 / 周线</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {GRANULARITY_OPTIONS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setGranularity(option.key)}
                      className={cn(
                        'rounded-full border px-3 py-2 text-sm transition-all',
                        granularity === option.key
                          ? 'border-cyan/40 bg-cyan/10 text-cyan shadow-lg shadow-cyan/10'
                          : 'border-border/70 bg-background/70 text-secondary-text hover:border-cyan/24 hover:text-foreground'
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {isMonitorLoading && hasQuoteOnlyState ? (
                <div className="flex h-[460px] flex-col items-center justify-center gap-3 rounded-[1.5rem] border border-border/70 bg-background/65 px-6 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan/20 border-t-cyan" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">报价已到，图表仍在加载</p>
                    <p className="text-xs text-secondary-text">
                      {displayName} 的最新价格已经可见，分时和 K 线数据会在图表请求返回后自动补齐。
                    </p>
                  </div>
                </div>
              ) : isMonitorLoading ? (
                <div className="flex h-[460px] items-center justify-center rounded-[1.5rem] border border-border/70 bg-background/65">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan/20 border-t-cyan" />
                </div>
              ) : renderEmpty ? (
                <div className="rounded-[1.5rem] border border-border/70 bg-background/65 px-6 py-10 text-center text-sm text-secondary-text">
                  当前代码还没有可展示的盯盘数据，可以换一个代码，或稍后再刷新。
                </div>
              ) : summary ? (
                <div className={cn('gap-4', isIntradayLineMode ? 'space-y-4' : 'grid xl:grid-cols-[minmax(0,1.7fr)_360px] 2xl:grid-cols-[minmax(0,1.9fr)_380px]')}>
                  <div className="rounded-xl border border-border/60 bg-background/65 p-4">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{isIntradayLineMode ? '分时主图' : 'K 线主图'}</p>
                        <p className="text-xs text-secondary-text">
                          {isIntradayLineMode ? '主图区集中展示分时价格、量能和关键位。' : '主图区展示日线或周线结构，并叠加均线和关键价位。'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default">{GRANULARITY_OPTIONS.find((item) => item.key === granularity)?.label}</Badge>
                        <Badge variant="default">{Math.round(marketSession.refreshMs / 1000)} 秒刷新</Badge>
                      </div>
                    </div>
                    <div className="w-full">
                      {isIntradayLineMode ? (
                        <div className="rounded-lg border border-border/60 bg-white/70 p-4 dark:bg-background/80">
                          <dl className="mb-4 grid gap-x-6 gap-y-3 border-b border-border/50 pb-4 text-sm sm:grid-cols-2 xl:grid-cols-3">
                            {compactOverviewItems.map((item) => (
                              <div key={item.label}>
                                <dt className="text-xs text-secondary-text">{item.label}</dt>
                                <dd className="mt-1 font-semibold text-foreground">{item.value}</dd>
                              </div>
                            ))}
                          </dl>

                          <div className="mb-4 grid gap-3 border-b border-border/50 pb-4 text-sm sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                            <span className="font-medium text-[#e39b0f]">均价：{formatPrice(summary.latestAverage)}</span>
                            <span className="font-medium text-foreground">最新：{formatPrice(summary.latest)}</span>
                            <span className={cn('font-medium', summary.change >= 0 ? 'text-danger' : 'text-success')}>
                              {summary.change >= 0 ? '+' : ''}{formatPrice(summary.change)}
                            </span>
                            <span className={cn('font-medium', summary.changePct >= 0 ? 'text-danger' : 'text-success')}>
                              {formatPct(summary.changePct)}
                            </span>
                            <span className="font-medium text-foreground">最新时点：{latestLabel}</span>
                            <span className="font-medium text-foreground">接口耗时：{loadStats ? `${loadStats.requestMs} ms` : '--'}</span>
                          </div>

                          <dl className="mb-4 grid gap-x-6 gap-y-2 border-b border-border/50 pb-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
                            {compactSessionItems.map((item) => (
                              <div key={item.label} className="flex items-center justify-between gap-3">
                                <dt className="text-secondary-text">{item.label}</dt>
                                <dd className="font-medium text-foreground">{item.value}</dd>
                              </div>
                            ))}
                          </dl>

                          <div className="grid gap-3 xl:grid-cols-[minmax(0,4fr)_240px] 2xl:grid-cols-[minmax(0,4.4fr)_260px]">
                            <div className="min-w-0">
                              <div className="h-[360px] min-h-[360px] xl:h-[380px] 2xl:h-[400px]">
                                {hasStableIntradayAxis ? (
                                <ResponsiveContainer>
                                  <LineChart key={intradayChartKey} data={intradaySeries} margin={{ top: 12, right: 18, left: 8, bottom: 0 }}>
                                    <CartesianGrid stroke="hsl(var(--border) / 0.42)" vertical={false} horizontal strokeDasharray="3 6" />
                                    <XAxis
                                      type="number"
                                      dataKey="sessionMinute"
                                      domain={intradayAxisConfig?.xDomain ?? [0, 'dataMax']}
                                      ticks={intradayTicks}
                                      tickFormatter={(value) => resolveIntradayAxisLabel(Number(value), marketLabel, intradaySeries)}
                                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                                      axisLine={false}
                                      tickLine={false}
                                    />
                                    <YAxis
                                      yAxisId="price"
                                      orientation="left"
                                      domain={intradayAxisConfig?.priceDomain ?? ['auto', 'auto']}
                                      tick={{ fontSize: 12, fill: 'hsl(var(--foreground) / 0.74)' }}
                                      tickFormatter={(value: number) => formatPrice(value)}
                                      axisLine={false}
                                      tickLine={false}
                                      width={56}
                                    />
                                    <YAxis
                                      yAxisId="percent"
                                      orientation="right"
                                      domain={intradayAxisConfig?.percentDomain ?? ['auto', 'auto']}
                                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                                      tickFormatter={(value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`}
                                      axisLine={false}
                                      tickLine={false}
                                      width={58}
                                    />
                                    <Tooltip
                                      labelFormatter={(value) => `时间 ${resolveIntradayAxisLabel(Number(value), marketLabel, intradaySeries)}`}
                                      contentStyle={{
                                        borderRadius: 12,
                                        border: '1px solid hsl(var(--border) / 0.65)',
                                        background: 'hsl(var(--card) / 0.98)',
                                        boxShadow: '0 18px 34px hsl(220 20% 32% / 0.12)',
                                      }}
                                      formatter={(value, name) => {
                                        const numericValue = typeof value === 'number' ? value : Number(value ?? 0);
                                        if (name === 'close') {
                                          return [formatPrice(numericValue), '价格'];
                                        }
                                        if (name === 'average') {
                                          return [formatPrice(numericValue), '均价'];
                                        }
                                        return [formatVolume(numericValue), '成交量'];
                                      }}
                                    />
                                    {showIntradayReferenceLines ? (
                                      <>
                                    <ReferenceLine
                                      yAxisId="price"
                                      y={summary.previousClose}
                                      stroke="hsl(var(--foreground) / 0.22)"
                                      strokeDasharray="4 6"
                                    />
                                    {intradayLimitPrices ? (
                                      <>
                                        <ReferenceLine
                                          yAxisId="price"
                                          y={intradayLimitPrices.upperLimit}
                                          stroke="rgba(239, 68, 68, 0.6)"
                                          strokeDasharray="6 6"
                                          label={{ value: '涨停线', position: 'insideTopLeft', fill: 'rgba(239, 68, 68, 0.9)', fontSize: 12 }}
                                        />
                                        <ReferenceLine
                                          yAxisId="price"
                                          y={intradayLimitPrices.lowerLimit}
                                          stroke="rgba(22, 163, 74, 0.6)"
                                          strokeDasharray="6 6"
                                          label={{ value: '跌停线', position: 'insideBottomLeft', fill: 'rgba(22, 163, 74, 0.92)', fontSize: 12 }}
                                        />
                                      </>
                                    ) : null}
                                    <ReferenceLine
                                      yAxisId="price"
                                      y={summary.support}
                                      stroke="rgba(16, 185, 129, 0.45)"
                                      strokeDasharray="3 7"
                                    />
                                    <ReferenceLine
                                      yAxisId="price"
                                      y={summary.resistance}
                                      stroke="rgba(239, 68, 68, 0.45)"
                                      strokeDasharray="3 7"
                                    />
                                      </>
                                    ) : null}
                                    <Line
                                      yAxisId="price"
                                      type="monotone"
                                      dataKey="close"
                                      stroke="#2563eb"
                                      strokeWidth={2.6}
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      dot={false}
                                      activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: '#2563eb' }}
                                      connectNulls
                                      isAnimationActive={false}
                                    />
                                    <Line
                                      yAxisId="price"
                                      type="monotone"
                                      dataKey="average"
                                      stroke="#f59e0b"
                                      strokeWidth={2.1}
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      dot={false}
                                      connectNulls
                                      isAnimationActive={false}
                                    />
                                  </LineChart>
                                </ResponsiveContainer>
                                ) : (
                                  <div className="flex h-full items-center justify-center rounded-lg border border-border/60 bg-background/40">
                                    <div className="space-y-3">
                                      <div className="h-4 w-40 animate-pulse rounded bg-[hsl(var(--foreground)/0.08)]" />
                                      <div className="h-4 w-28 animate-pulse rounded bg-[hsl(var(--foreground)/0.06)]" />
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="space-y-3">
                              <div className="rounded-lg border border-border/60 bg-background/75 p-3">
                                <p className="text-[11px] font-semibold tracking-[0.2em] text-secondary-text">即时摘要</p>
                                <div className="mt-3 space-y-2.5 text-[13px]">
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">最新价</span>
                                    <span className="font-semibold text-foreground">{formatPrice(summary.latest)}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">涨跌</span>
                                    <span className={cn('font-semibold', summary.change >= 0 ? 'text-danger' : 'text-success')}>
                                      {summary.change >= 0 ? '+' : ''}{formatPrice(summary.change)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">涨跌幅</span>
                                    <span className={cn('font-semibold', summary.changePct >= 0 ? 'text-danger' : 'text-success')}>
                                      {formatPct(summary.changePct)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">均价偏离</span>
                                    <span className="font-semibold text-foreground">{formatPct(summary.averageDeviationPct)}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">量比</span>
                                    <span className="font-semibold text-foreground">{summary.volumeRatio.toFixed(2)}x</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">最新时点</span>
                                    <span className="font-semibold text-foreground">{latestLabel}</span>
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-lg border border-border/60 bg-background/75 p-3">
                                <p className="text-[11px] font-semibold tracking-[0.2em] text-secondary-text">关键位与状态</p>
                                <div className="mt-3 space-y-2.5 text-[13px]">
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">支撑 / 压力</span>
                                    <span className="font-semibold text-foreground">{formatPrice(summary.support)} / {formatPrice(summary.resistance)}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">最高 / 最低</span>
                                    <span className="font-semibold text-foreground">{formatPrice(summary.high)} / {formatPrice(summary.low)}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">更新时间</span>
                                    <span className="font-semibold text-foreground">{monitorUpdateLabel}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">接口耗时</span>
                                    <span className="font-semibold text-foreground">{loadStats ? `${loadStats.requestMs} ms` : '--'}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">主数据源</span>
                                    <span className="font-semibold text-foreground">{monitor?.source ?? '实时行情'}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 h-[170px] border-t border-border/60 pt-3 xl:h-[180px]">
                            <ResponsiveContainer>
                              <BarChart data={intradaySeries} margin={{ top: 4, right: 18, left: 8, bottom: 0 }}>
                                <CartesianGrid stroke="hsl(var(--border) / 0.35)" vertical horizontal={false} strokeDasharray="0" />
                                <XAxis
                                  type="number"
                                  dataKey="sessionMinute"
                                  domain={intradayAxisConfig?.xDomain ?? [0, 'dataMax']}
                                  ticks={intradayTicks}
                                  tickFormatter={(value) => resolveIntradayAxisLabel(Number(value), marketLabel, intradaySeries)}
                                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                                  axisLine={false}
                                  tickLine={false}
                                />
                                <YAxis
                                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                                  tickFormatter={(value: number) => formatVolume(value)}
                                  axisLine={false}
                                  tickLine={false}
                                  width={56}
                                />
                                <Tooltip
                                  labelFormatter={(value) => `时间 ${resolveIntradayAxisLabel(Number(value), marketLabel, intradaySeries)}`}
                                  contentStyle={{
                                    borderRadius: 12,
                                    border: '1px solid hsl(var(--border) / 0.65)',
                                    background: 'hsl(var(--card) / 0.98)',
                                  }}
                                  formatter={(value) => [formatVolume(Number(value ?? 0)), '成交量']}
                                />
                                <Bar dataKey="volume" radius={[2, 2, 0, 0]}>
                                  {intradaySeries.map((item) => (
                                    <Cell key={`${item.timestamp}-volume`} fill={item.volumeColor} />
                                  ))}
                                </Bar>
                              </BarChart>
                            </ResponsiveContainer>
                          </div>

                          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {intradayPanels.map((panel) => (
                              <div key={panel.title} className="rounded-lg border border-border/60 bg-background/75 p-4">
                                <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">{panel.title}</p>
                                <div className="mt-4 space-y-3 text-sm">
                                  {panel.items.map((item) => (
                                    <div key={item.label} className="flex items-center justify-between gap-3">
                                      <span className="text-secondary-text">{item.label}</span>
                                      <span className="font-semibold text-foreground">{item.value}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-border/60 bg-white/70 p-4 dark:bg-background/80">
                          <dl className="mb-4 grid gap-x-6 gap-y-3 border-b border-border/50 pb-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
                            {swingOverviewItems.map((item) => (
                              <div key={item.label}>
                                <dt className="text-xs text-secondary-text">{item.label}</dt>
                                <dd className="mt-1 font-semibold text-foreground">{item.value}</dd>
                              </div>
                            ))}
                          </dl>
                          <div className="min-h-[640px]">
                            <CandlestickSvgChart data={series} support={summary.support} resistance={summary.resistance} />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-xl border border-border/60 bg-background/65 p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <Activity className="h-4 w-4 text-cyan" />
                        <p className="text-sm font-semibold text-foreground">盘口解读</p>
                      </div>
                      <p className="text-sm leading-7 text-secondary-text">{summary.commentary}</p>
                      <div className="mt-4 rounded-lg border border-cyan/20 bg-cyan/8 px-4 py-3 text-sm text-foreground">
                        {summary.executionHint}
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-background/65 p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <Radar className="h-4 w-4 text-cyan" />
                        <p className="text-sm font-semibold text-foreground">关键价位</p>
                      </div>
                      <div className="space-y-3 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-secondary-text">支撑</span>
                          <span className="font-medium text-foreground">{formatPrice(summary.support)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-secondary-text">压力</span>
                          <span className="font-medium text-foreground">{formatPrice(summary.resistance)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-secondary-text">短均线</span>
                          <span className="font-medium text-foreground">{formatPrice(summary.shortAverage)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-secondary-text">长均线</span>
                          <span className="font-medium text-foreground">{formatPrice(summary.longAverage)}</span>
                        </div>
                      </div>
                      <div className="mt-4 rounded-lg border border-border/60 bg-background/75 px-4 py-3">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <BellRing className="h-4 w-4 text-cyan" />
                          提醒
                        </div>
                        <p className="mt-2 text-xs leading-6 text-secondary-text">
                          接近 {formatPrice(summary.support)} 时更要观察支撑是否有效，接近 {formatPrice(summary.resistance)} 时则重点看冲高后的承接。
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          {summary ? (
            <div className="space-y-3 rounded-xl border border-border/60 bg-card/46 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-secondary-text">补充摘要</p>
                  <h3 className="mt-1 text-sm font-semibold text-foreground">价格与量能</h3>
                </div>
              </div>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3"><dt className="text-secondary-text">昨收</dt><dd className="font-medium text-foreground">{formatPrice(summary.previousClose)}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-secondary-text">量比</dt><dd className="font-medium text-foreground">{summary.volumeRatio.toFixed(2)}x</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-secondary-text">短均线</dt><dd className="font-medium text-foreground">{formatPrice(summary.shortAverage)}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-secondary-text">长均线</dt><dd className="font-medium text-foreground">{formatPrice(summary.longAverage)}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-secondary-text">成交额</dt><dd className="font-medium text-foreground">{formatAmount(summary.totalAmount)}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-secondary-text">均价偏离</dt><dd className="font-medium text-foreground">{formatPct(summary.averageDeviationPct)}</dd></div>
              </dl>
              <div className="border-t border-border/50 pt-3 text-sm leading-7 text-secondary-text">
                <p>接近 {formatPrice(summary.support)} 时优先看支撑是否成立，接近 {formatPrice(summary.resistance)} 时重点看冲关后的承接。</p>
                <p>如果分时始终运行在均价线上方并伴随尾盘量能抬升，延续性通常更好。</p>
                <p>如果分时跌破均价后迟迟不能修复，弱势往往不会立刻结束，节奏上应更保守。</p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-border/60 bg-card/46 p-4">
            {summary ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Clock3 className="h-4 w-4 text-cyan" />
                  <p className="text-sm font-semibold text-foreground">即时状态</p>
                </div>
                <dl className="grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
                  {pulseItems.map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-3 border-b border-border/40 py-1.5">
                      <dt className="text-secondary-text">{item.label}</dt>
                      <dd className="font-medium text-foreground">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : (
              <p className="text-sm text-secondary-text">行情加载完成后，这里会汇总价格、振幅、量比和刷新状态。</p>
            )}
          </div>

          <div className="rounded-xl border border-border/60 bg-card/46 p-4">
            {summary ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-cyan/20 bg-cyan/8 px-4 py-4">
                  <p className="text-sm font-semibold text-foreground">当前判断</p>
                  <p className="mt-2 text-sm leading-7 text-secondary-text">
                    {displayName} 当前更接近“{summary.trendLabel}”，活跃信号为“{summary.signalLabel}”。这段判断基于实时返回的价量数据，而不是本地模拟行情。
                  </p>
                </div>
                <ul className="space-y-3 text-sm leading-7 text-secondary-text">
                  <li>短均线和长均线的相对位置，用来判断当前方向主导权是否明确。</li>
                  <li>最近一段量能是否放大，用来判断突破背后是否有真实参与度。</li>
                  <li>支撑和压力来自近期收盘结构，更适合作为盘中提醒位而不是绝对点位。</li>
                </ul>
              </div>
            ) : (
              <p className="text-sm text-secondary-text">实时行情可用后，这里会自动生成简短的判断摘要。</p>
            )}
          </div>
        </div>
      </section>
    </AppPage>
  );
};

export default MarketMonitorPage;
