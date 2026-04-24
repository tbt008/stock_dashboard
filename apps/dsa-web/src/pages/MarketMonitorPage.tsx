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
import { Activity, BellRing, Clock3, Radar, RefreshCw, TrendingDown, TrendingUp, Waves } from 'lucide-react';
import { getParsedApiError, type ParsedApiError } from '../api/error';
import { stocksApi, type MonitorGranularity, type StockMonitorResponse } from '../api/stocks';
import { ApiErrorAlert, AppPage, Badge, Card, PageHeader } from '../components/common';
import { StockAutocomplete } from '../components/StockAutocomplete';
import { useStockIndex } from '../hooks/useStockIndex';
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

type IntradayChartPoint = StockMonitorResponse['data'][number] & {
  sessionMinute: number;
  percentChange: number;
  volumeColor: string;
};

const PRESET_STOCKS: StockOption[] = [
  { code: '600519', name: '贵州茅台' },
  { code: '000001', name: '平安银行' },
  { code: '00700', name: '腾讯控股' },
  { code: 'AAPL', name: 'Apple' },
  { code: 'NVDA', name: 'NVIDIA' },
];

const GRANULARITY_OPTIONS: Array<{
  key: DisplayGranularity;
  label: string;
}> = [
  { key: 'time', label: '分时' },
  { key: 'day', label: '日K' },
  { key: 'week', label: '周K' },
];

const formatPrice = (value: number) =>
  value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatPct = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

const formatVolume = (value: number) => {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`;
  }
  if (value >= 10_000_000) {
    return `${(value / 10_000_000).toFixed(2)}千万`;
  }
  if (value >= 10_000) {
    return `${(value / 10_000).toFixed(2)}万`;
  }
  return value.toFixed(0);
};

const formatAmount = (value: number) => {
  if (value >= 100_000_000) {
    return `${(value / 100_000_000).toFixed(2)}亿`;
  }
  if (value >= 10_000) {
    return `${(value / 10_000).toFixed(2)}万`;
  }
  return value.toFixed(0);
};

const formatClock = (value?: string | null) => {
  if (!value) {
    return '—';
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
      label: '长周期观察',
      detail: '当前处于日线/周线模式，适合观察波段结构，自动降为低频刷新。',
      badgeVariant: 'info',
      refreshMs: 60_000,
    };
  }

  const configs: Record<string, { timeZone: string; windows: Array<[number, number]>; label: string }> = {
    'A股': {
      timeZone: 'Asia/Shanghai',
      windows: [[9 * 60 + 30, 11 * 60 + 30], [13 * 60, 15 * 60]],
      label: '北京时间',
    },
    '港股': {
      timeZone: 'Asia/Hong_Kong',
      windows: [[9 * 60 + 30, 12 * 60], [13 * 60, 16 * 60]],
      label: '香港时间',
    },
    '美股': {
      timeZone: 'America/New_York',
      windows: [[9 * 60 + 30, 16 * 60]],
      label: '纽约时间',
    },
  };

  const config = configs[market] ?? configs['A股'];
  const current = getMinutesInTimeZone(config.timeZone);
  const isWeekend = current.weekday === 0 || current.weekday === 6;

  if (isWeekend) {
    return {
      label: '休市中',
      detail: `${config.label} ${current.clock}，当前为非交易日，页面已切换到慢刷新。`,
      badgeVariant: 'default',
      refreshMs: 120_000,
    };
  }

  const inWindow = config.windows.some(([start, end]) => current.minutes >= start && current.minutes <= end);
  if (inWindow) {
    return {
      label: '交易中',
      detail: `${config.label} ${current.clock}，当前处于交易时段，页面按高频模式刷新。`,
      badgeVariant: 'success',
      refreshMs: 15_000,
    };
  }

  if (current.minutes < config.windows[0][0]) {
    return {
      label: '待开盘',
      detail: `${config.label} ${current.clock}，当前尚未开盘，维持中低频刷新。`,
      badgeVariant: 'warning',
      refreshMs: 45_000,
    };
  }

  return {
    label: '已收盘',
    detail: `${config.label} ${current.clock}，当前已收盘，自动切换到低频刷新。`,
    badgeVariant: 'default',
    refreshMs: 90_000,
  };
}

function parseClockLabel(timestamp: string): string {
  if (!timestamp) {
    return '';
  }

  const isoTimeMatch = timestamp.match(/T(\d{2}:\d{2})/);
  if (isoTimeMatch) {
    return isoTimeMatch[1];
  }

  const clockMatch = timestamp.match(/(\d{2}:\d{2})/);
  if (clockMatch) {
    return clockMatch[1];
  }

  return '';
}

function convertToSessionMinute(clock: string): number | null {
  const match = clock.match(/^(\d{2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const totalMinutes = hours * 60 + minutes;
  const morningStart = 9 * 60 + 30;
  const morningEnd = 11 * 60 + 30;
  const afternoonStart = 13 * 60;
  const afternoonEnd = 15 * 60;

  if (totalMinutes < morningStart || totalMinutes > afternoonEnd) {
    return null;
  }

  if (totalMinutes <= morningEnd) {
    return totalMinutes - morningStart;
  }

  if (totalMinutes < afternoonStart) {
    return 120;
  }

  return 120 + (totalMinutes - afternoonStart);
}

function formatIntradayTick(value: number): string {
  if (value <= 0) {
    return '09:30';
  }
  if (value === 60) {
    return '10:30';
  }
  if (value === 120) {
    return '11:30/13:00';
  }
  if (value === 180) {
    return '14:00';
  }
  if (value >= 240) {
    return '15:00';
  }
  return '';
}

function resolveIntradayAxisLabel(value: number, market: string, series: IntradayChartPoint[]): string {
  if (market === 'A股') {
    return formatIntradayTick(value);
  }

  const matched = series.find((item) => item.sessionMinute === value);
  return matched ? parseClockLabel(matched.label || matched.timestamp) : '';
}

function buildIntradayChartData(
  series: StockMonitorResponse['data'],
  market: string,
  previousClose: number,
): IntradayChartPoint[] {
  const isAStock = market === 'A股';

  return series
    .map((item, index, items) => {
      const clock = parseClockLabel(item.label || item.timestamp);
      const fallbackMinute = Math.min(index, 240);
      const sessionMinute = isAStock ? convertToSessionMinute(clock) ?? fallbackMinute : fallbackMinute;
      const prevPoint = index > 0 ? items[index - 1] : null;
      const referencePrice = prevPoint?.close ?? previousClose ?? item.open ?? item.close;
      const isUpVolume = item.close >= referencePrice;

      return {
        ...item,
        sessionMinute,
        percentChange: previousClose ? ((item.close - previousClose) / previousClose) * 100 : 0,
        volumeColor: isUpVolume ? 'rgba(229, 62, 62, 0.78)' : 'rgba(34, 197, 94, 0.78)',
      };
    })
    .sort((left, right) => left.sessionMinute - right.sessionMinute);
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
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[520px] w-full" role="img" aria-label="K线图">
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

      <text x={margin.left} y={12} fontSize="12" fill="#4e8df7">MA5</text>
      <text x={margin.left + 42} y={12} fontSize="12" fill="#f0a328">MA10</text>
      <text x={margin.left + 92} y={12} fontSize="12" fill="#df4fff">MA20</text>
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

  let trendLabel = '震荡整理';
  let trendTone: MonitorSummary['trendTone'] = 'warning';
  if (changePct > 1.8 && shortAverage > longAverage) {
    trendLabel = '多头推进';
    trendTone = 'success';
  } else if (changePct < -1.8 && shortAverage < longAverage) {
    trendLabel = '空头承压';
    trendTone = 'danger';
  } else if (shortAverage > longAverage) {
    trendLabel = '偏强震荡';
    trendTone = 'info';
  }

  let signalLabel = '观望跟踪';
  let signalTone: MonitorSummary['signalTone'] = 'info';
  let commentary = '当前价格围绕短均线附近运行，建议结合量能变化观察是否出现主动突破。';
  let executionHint = `关注 ${formatPrice(support)} 支撑与 ${formatPrice(resistance)} 压力。`;

  if (isBreakout && isVolumeExpansion) {
    signalLabel = '放量突破';
    signalTone = 'success';
    commentary = '价格突破短线压力位，同时近几段量能明显放大，更像主动性资金推动的上行。';
    executionHint = `若回踩 ${formatPrice(resistance)} 不破，可继续跟踪强势延续。`;
  } else if (isPullback && isVolumeExpansion) {
    signalLabel = '放量回落';
    signalTone = 'danger';
    commentary = '价格跌破短线支撑并伴随量能放大，说明抛压释放更主动，短线先控制回撤。';
    executionHint = `先看 ${formatPrice(support)} 一带能否快速收回，否则弱势可能延续。`;
  } else if (isTightRange && shortAverage > longAverage) {
    signalLabel = '强势蓄势';
    signalTone = 'warning';
    commentary = '波动率被压缩但均线仍维持偏强，比较像突破前的蓄势整理。';
    executionHint = `盯住 ${formatPrice(resistance)} 附近的放量站稳信号。`;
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
    document.title = '盯盘 - DSA';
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
  const marketLabel = monitor?.market ?? '—';
  const isIntradayLineMode = granularity === 'time';
  void refreshTick;
  const marketSession = resolveMarketSession(marketLabel, granularity);
  const intradaySeries = useMemo(
    () => (summary ? buildIntradayChartData(series, marketLabel, summary.previousClose) : []),
    [marketLabel, series, summary],
  );
  const intradayTicks = marketLabel === 'A股'
    ? [0, 60, 120, 180, 240]
    : intradaySeries
        .filter((_, index) => index === 0 || index === intradaySeries.length - 1 || index % Math.max(Math.floor(intradaySeries.length / 4), 1) === 0)
        .map((item) => item.sessionMinute);
  const latestIntradayPoint = intradaySeries[intradaySeries.length - 1];
  const intradayProgressPct = useMemo(() => {
    if (!isIntradayLineMode || !latestIntradayPoint) {
      return 0;
    }

    if (marketLabel === 'A股') {
      return Math.min((latestIntradayPoint.sessionMinute / 240) * 100, 100);
    }

    const maxSessionMinute = Math.max(latestIntradayPoint.sessionMinute, 1);
    return Math.min((latestIntradayPoint.sessionMinute / maxSessionMinute) * 100, 100);
  }, [isIntradayLineMode, latestIntradayPoint, marketLabel]);
  const latestLabel = latestIntradayPoint ? resolveIntradayAxisLabel(latestIntradayPoint.sessionMinute, marketLabel, intradaySeries) : '—';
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

  return (
    <AppPage className="max-w-none space-y-6 px-3 pb-10 md:px-4 lg:px-6">
      <PageHeader
        eyebrow="Live Monitor"
        title="动态盯盘"
        description="页面已接入真实行情 API，分时按单个交易日 09:30-15:00 展示，日K/周K继续使用真实 K 线数据并持续刷新走势解读。"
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
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="label-uppercase">实时追踪</span>
                    <Badge variant="default">{marketLabel}</Badge>
                    <Badge variant="info">{monitor?.source ?? '行情接口'}</Badge>
                    <Badge variant={marketSession.badgeVariant}>{marketSession.label}</Badge>
                    {isQuoteLoading ? <Badge variant="warning">行情补齐中</Badge> : null}
                    {isMonitorLoading ? <Badge variant="default">图表加载中</Badge> : null}
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <p className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">{displayName}</p>
                      <p className="mt-1 text-sm text-secondary-text">
                        {selectedCode} · 真实行情盯盘页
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
                            : '实时行情已返回'}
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
                    placeholder="输入股票代码或名称，例如 600519、00700、AAPL"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-secondary-text">
                  <span>{watchlistQuickSwitchItems.length > 0 ? '首页自选' : '快捷切换'}</span>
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

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="label-uppercase">周期切换</span>
                  <h2 className="mt-2 text-xl font-semibold text-foreground">分时 / 日K / 周K</h2>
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
                    <p className="text-sm font-medium text-foreground">实时行情已返回，图表加载中</p>
                    <p className="text-xs text-secondary-text">
                      当前已先展示 {displayName} 的最新价，分钟线 / K 线数据回来后会自动补齐。
                    </p>
                  </div>
                </div>
              ) : isMonitorLoading ? (
                <div className="flex h-[460px] items-center justify-center rounded-[1.5rem] border border-border/70 bg-background/65">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan/20 border-t-cyan" />
                </div>
              ) : renderEmpty ? (
                <div className="rounded-[1.5rem] border border-border/70 bg-background/65 px-6 py-10 text-center text-sm text-secondary-text">
                  当前标的暂未拿到可展示的真实盯盘数据，请稍后重试或切换股票。
                </div>
              ) : summary ? (
                <div className={cn('gap-4', isIntradayLineMode ? 'space-y-4' : 'grid xl:grid-cols-[minmax(0,1.7fr)_360px] 2xl:grid-cols-[minmax(0,1.9fr)_380px]')}>
                  <div className="rounded-[1.5rem] border border-border/70 bg-background/65 p-4">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{isIntradayLineMode ? '分时主图' : 'K线主图'}</p>
                        <p className="text-xs text-secondary-text">
                          {isIntradayLineMode ? '固定展示单个交易日 09:30-15:00 连续走势，下方同步成交量。' : '日K/周K采用蜡烛线表达，并叠加均线。'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default">{GRANULARITY_OPTIONS.find((item) => item.key === granularity)?.label}</Badge>
                        <Badge variant="default">{Math.round(marketSession.refreshMs / 1000)} 秒刷新</Badge>
                      </div>
                    </div>
                    <div className="w-full">
                      {isIntradayLineMode ? (
                        <div className="rounded-[1.25rem] border border-border/70 bg-white/70 p-4 dark:bg-background/80">
                          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">昨收 / 今开</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.previousClose)} / {formatPrice(summary.open)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">日高 / 日低</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.high)} / {formatPrice(summary.low)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">量比 / 振幅</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {summary.volumeRatio.toFixed(2)}x / {summary.amplitude.toFixed(2)}%
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">成交量 / 成交额</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatVolume(summary.totalVolume)} / {formatAmount(summary.totalAmount)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">均价 / 偏离</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.latestAverage)} / {formatPct(summary.averageDeviationPct)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">支撑 / 压力</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.support)} / {formatPrice(summary.resistance)}
                              </p>
                            </div>
                          </div>

                          <div className="mb-4 grid gap-3 rounded-2xl border border-border/70 bg-background/75 p-3 text-sm sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                            <span className="font-medium text-[#e39b0f]">均价: {formatPrice(summary.latestAverage)}</span>
                            <span className="font-medium text-foreground">最新: {formatPrice(summary.latest)}</span>
                            <span className={cn('font-medium', summary.change >= 0 ? 'text-danger' : 'text-success')}>
                              {summary.change >= 0 ? '+' : ''}{formatPrice(summary.change)}
                            </span>
                            <span className={cn('font-medium', summary.changePct >= 0 ? 'text-danger' : 'text-success')}>
                              {formatPct(summary.changePct)}
                            </span>
                            <span className="font-medium text-foreground">最新时点: {latestLabel}</span>
                            <span className="font-medium text-foreground">接口耗时: {loadStats ? `${loadStats.requestMs} ms` : '—'}</span>
                          </div>

                          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-8">
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">日内位置</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{summary.pricePositionPct.toFixed(1)}%</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">波动区间</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{formatPrice(summary.dayRange)}</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">最新柱量</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{formatVolume(summary.latestBarVolume)}</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">分时进度</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{intradayProgressPct.toFixed(1)}%</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">更新时间</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{monitorUpdateLabel}</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">数据点数</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{loadStats?.pointCount ?? intradaySeries.length}</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">刷新节奏</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{Math.round(marketSession.refreshMs / 1000)} 秒</p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">主数据源</p>
                              <p className="mt-2 text-base font-semibold text-foreground">{monitor?.source ?? '行情接口'}</p>
                            </div>
                          </div>

                          <div className="grid gap-3 xl:grid-cols-[minmax(0,4fr)_240px] 2xl:grid-cols-[minmax(0,4.4fr)_260px]">
                            <div className="min-w-0">
                              <div className="h-[360px] min-h-[360px] xl:h-[380px] 2xl:h-[400px]">
                                <ResponsiveContainer>
                                  <LineChart data={intradaySeries} margin={{ top: 12, right: 18, left: 8, bottom: 0 }}>
                                    <CartesianGrid stroke="hsl(var(--border) / 0.45)" vertical horizontal strokeDasharray="0" />
                                    <XAxis
                                      type="number"
                                      dataKey="sessionMinute"
                                      domain={[0, marketLabel === 'A股' ? 240 : 'dataMax']}
                                      ticks={intradayTicks}
                                      tickFormatter={(value) => resolveIntradayAxisLabel(Number(value), marketLabel, intradaySeries)}
                                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                                      axisLine={false}
                                      tickLine={false}
                                    />
                                    <YAxis
                                      yAxisId="price"
                                      orientation="left"
                                      domain={['dataMin - 0.3', 'dataMax + 0.3']}
                                      tick={{ fontSize: 12, fill: summary.changePct >= 0 ? '#dc2626' : '#16a34a' }}
                                      tickFormatter={(value: number) => formatPrice(value)}
                                      axisLine={false}
                                      tickLine={false}
                                      width={56}
                                    />
                                    <YAxis
                                      yAxisId="percent"
                                      orientation="right"
                                      domain={[(dataMin: number) => Math.min(dataMin, -0.5), (dataMax: number) => Math.max(dataMax, 0.5)]}
                                      tick={{ fontSize: 12, fill: summary.changePct >= 0 ? '#dc2626' : '#16a34a' }}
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
                                          return [formatPrice(numericValue), '分时'];
                                        }
                                        if (name === 'average') {
                                          return [formatPrice(numericValue), '均价'];
                                        }
                                        return [formatVolume(numericValue), '成交量'];
                                      }}
                                    />
                                    <ReferenceLine
                                      yAxisId="price"
                                      y={summary.previousClose}
                                      stroke="hsl(var(--muted-foreground) / 0.55)"
                                      strokeDasharray="4 4"
                                    />
                                    <ReferenceLine
                                      yAxisId="price"
                                      y={summary.support}
                                      stroke="hsl(var(--color-success) / 0.35)"
                                      strokeDasharray="3 5"
                                    />
                                    <ReferenceLine
                                      yAxisId="price"
                                      y={summary.resistance}
                                      stroke="hsl(var(--color-danger) / 0.35)"
                                      strokeDasharray="3 5"
                                    />
                                    <Line
                                      yAxisId="price"
                                      type="monotone"
                                      dataKey="close"
                                      stroke="#2f2f2f"
                                      strokeWidth={2.2}
                                      dot={false}
                                      activeDot={{ r: 3 }}
                                    />
                                    <Line
                                      yAxisId="price"
                                      type="monotone"
                                      dataKey="average"
                                      stroke="#e39b0f"
                                      strokeWidth={2}
                                      dot={false}
                                    />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            <div className="space-y-3">
                              <div className="rounded-2xl border border-border/70 bg-background/75 p-3">
                                <p className="text-[11px] font-semibold tracking-[0.2em] text-secondary-text">盘中侧栏</p>
                                <div className="mt-3 space-y-2.5 text-[13px]">
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">最新</span>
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

                              <div className="rounded-2xl border border-border/70 bg-background/75 p-3">
                                <p className="text-[11px] font-semibold tracking-[0.2em] text-secondary-text">关键位与状态</p>
                                <div className="mt-3 space-y-2.5 text-[13px]">
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">支撑 / 压力</span>
                                    <span className="font-semibold text-foreground">{formatPrice(summary.support)} / {formatPrice(summary.resistance)}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">日高 / 日低</span>
                                    <span className="font-semibold text-foreground">{formatPrice(summary.high)} / {formatPrice(summary.low)}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">更新时间</span>
                                    <span className="font-semibold text-foreground">{monitorUpdateLabel}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">接口耗时</span>
                                    <span className="font-semibold text-foreground">{loadStats ? `${loadStats.requestMs} ms` : '—'}</span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-secondary-text">主数据源</span>
                                    <span className="font-semibold text-foreground">{monitor?.source ?? '行情接口'}</span>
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
                                  domain={[0, marketLabel === 'A股' ? 240 : 'dataMax']}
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

                          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                            <div className="rounded-2xl border border-border/70 bg-background/75 p-4">
                              <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">盯盘概览</p>
                              <div className="mt-4 space-y-3 text-sm">
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">最新</span>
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
                              </div>
                            </div>

                            <div className="rounded-2xl border border-border/70 bg-background/75 p-4">
                              <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">均线与量能</p>
                              <div className="mt-4 space-y-3 text-sm">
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

                            <div className="rounded-2xl border border-border/70 bg-background/75 p-4">
                              <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">关键位</p>
                              <div className="mt-4 space-y-3 text-sm">
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">支撑位</span>
                                  <span className="font-semibold text-foreground">{formatPrice(summary.support)}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">压力位</span>
                                  <span className="font-semibold text-foreground">{formatPrice(summary.resistance)}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">日高 / 日低</span>
                                  <span className="font-semibold text-foreground">{formatPrice(summary.high)} / {formatPrice(summary.low)}</span>
                                </div>
                              </div>
                            </div>

                            <div className="rounded-2xl border border-border/70 bg-background/75 p-4">
                              <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">刷新状态</p>
                              <div className="mt-4 space-y-3 text-sm">
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">更新时间</span>
                                  <span className="font-semibold text-foreground">{monitorUpdateLabel}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">接口耗时</span>
                                  <span className="font-semibold text-foreground">{loadStats ? `${loadStats.requestMs} ms` : '—'}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">刷新节奏</span>
                                  <span className="font-semibold text-foreground">{Math.round(marketSession.refreshMs / 1000)} 秒</span>
                                </div>
                              </div>
                            </div>

                            <div className="rounded-2xl border border-border/70 bg-background/75 p-4">
                              <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">成交统计</p>
                              <div className="mt-4 space-y-3 text-sm">
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">成交量</span>
                                  <span className="font-semibold text-foreground">{formatVolume(summary.totalVolume)}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">成交额</span>
                                  <span className="font-semibold text-foreground">{formatAmount(summary.totalAmount)}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">主数据源</span>
                                  <span className="font-semibold text-foreground">{monitor?.source ?? '行情接口'}</span>
                                </div>
                              </div>
                            </div>

                            <div className="rounded-2xl border border-border/70 bg-background/75 p-4">
                              <p className="text-xs font-semibold tracking-[0.24em] text-secondary-text">波动状态</p>
                              <div className="mt-4 space-y-3 text-sm">
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">日内位置</span>
                                  <span className="font-semibold text-foreground">{summary.pricePositionPct.toFixed(1)}%</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">波动区间</span>
                                  <span className="font-semibold text-foreground">{formatPrice(summary.dayRange)}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-secondary-text">最新柱量</span>
                                  <span className="font-semibold text-foreground">{formatVolume(summary.latestBarVolume)}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-[1.25rem] border border-border/70 bg-white/70 p-4 dark:bg-background/80">
                          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">最新 / 涨跌幅</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.latest)} / {formatPct(summary.changePct)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">短均线 / 长均线</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.shortAverage)} / {formatPrice(summary.longAverage)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">支撑 / 压力</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {formatPrice(summary.support)} / {formatPrice(summary.resistance)}
                              </p>
                            </div>
                            <div className="rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                              <p className="text-xs text-secondary-text">量比 / 换手节奏</p>
                              <p className="mt-2 text-base font-semibold text-foreground">
                                {summary.volumeRatio.toFixed(2)}x / {summary.turnoverRatio.toFixed(2)}x
                              </p>
                            </div>
                          </div>
                          <div className="min-h-[640px]">
                            <CandlestickSvgChart data={series} support={summary.support} resistance={summary.resistance} />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-[1.5rem] border border-border/70 bg-background/65 p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <Activity className="h-4 w-4 text-cyan" />
                        <p className="text-sm font-semibold text-foreground">盘中解读</p>
                      </div>
                      <p className="text-sm leading-7 text-secondary-text">{summary.commentary}</p>
                      <div className="mt-4 rounded-2xl border border-cyan/20 bg-cyan/8 px-4 py-3 text-sm text-foreground">
                        {summary.executionHint}
                      </div>
                    </div>

                    <div className="rounded-[1.5rem] border border-border/70 bg-background/65 p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <Radar className="h-4 w-4 text-cyan" />
                        <p className="text-sm font-semibold text-foreground">关键位</p>
                      </div>
                      <div className="space-y-3 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-secondary-text">支撑位</span>
                          <span className="font-medium text-foreground">{formatPrice(summary.support)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-secondary-text">压力位</span>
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
                      <div className="mt-4 rounded-2xl border border-border/70 bg-background/75 px-4 py-3">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <BellRing className="h-4 w-4 text-cyan" />
                          预警提示
                        </div>
                        <p className="mt-2 text-xs leading-6 text-secondary-text">
                          价格接近 {formatPrice(summary.support)} 视为支撑预警，接近 {formatPrice(summary.resistance)} 视为压力预警，可继续扩展成提醒能力。
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          {summary ? (
            <div className="space-y-6">
              <Card title="量价概览" subtitle="Overview">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <p className="text-xs text-secondary-text">昨收</p>
                    <p className="mt-2 text-xl font-semibold text-foreground">{formatPrice(summary.previousClose)}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <p className="text-xs text-secondary-text">量比</p>
                    <p className="mt-2 text-xl font-semibold text-foreground">{summary.volumeRatio.toFixed(2)}x</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <p className="text-xs text-secondary-text">短均线</p>
                    <p className="mt-2 text-xl font-semibold text-foreground">{formatPrice(summary.shortAverage)}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <p className="text-xs text-secondary-text">长均线</p>
                    <p className="mt-2 text-xl font-semibold text-foreground">{formatPrice(summary.longAverage)}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <p className="text-xs text-secondary-text">成交额</p>
                    <p className="mt-2 text-xl font-semibold text-foreground">{formatAmount(summary.totalAmount)}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <p className="text-xs text-secondary-text">均价偏离</p>
                    <p className="mt-2 text-xl font-semibold text-foreground">{formatPct(summary.averageDeviationPct)}</p>
                  </div>
                </div>
              </Card>

              <Card title="预警提示" subtitle="Alert">
                <div className="space-y-3 text-sm leading-7 text-secondary-text">
                  <p>价格接近 {formatPrice(summary.support)} 视为支撑预警，接近 {formatPrice(summary.resistance)} 视为压力预警。</p>
                  <p>如果分时线持续运行在均价线上方，且尾盘成交量同步抬升，通常更接近主动做多结构。</p>
                  <p>如果分时线跌破昨收后仍无法快速收回，要优先防守日内弱势延续。</p>
                </div>
              </Card>
            </div>
          ) : null}
        </div>

        <div className="space-y-6">
          <Card title="实时状态" subtitle="Pulse">
            {summary ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <div className="flex items-center gap-2 text-secondary-text">
                      <Clock3 className="h-4 w-4" />
                      <span className="text-xs">开盘价</span>
                    </div>
                    <p className="mt-3 text-xl font-semibold text-foreground">{formatPrice(summary.open)}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <div className="flex items-center gap-2 text-secondary-text">
                      <Waves className="h-4 w-4" />
                      <span className="text-xs">振幅</span>
                    </div>
                    <p className="mt-3 text-xl font-semibold text-foreground">{summary.amplitude.toFixed(2)}%</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <div className="flex items-center gap-2 text-secondary-text">
                      <TrendingUp className="h-4 w-4" />
                      <span className="text-xs">最高</span>
                    </div>
                    <p className="mt-3 text-xl font-semibold text-danger">{formatPrice(summary.high)}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                    <div className="flex items-center gap-2 text-secondary-text">
                      <TrendingDown className="h-4 w-4" />
                      <span className="text-xs">最低</span>
                    </div>
                    <p className="mt-3 text-xl font-semibold text-success">{formatPrice(summary.low)}</p>
                  </div>
                </div>

                <div className="rounded-[1.5rem] border border-border/70 bg-background/70 p-4">
                  <div className="space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">量比</span>
                      <span className="font-medium text-foreground">{summary.volumeRatio.toFixed(2)}x</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">换手节奏</span>
                      <span className="font-medium text-foreground">{summary.turnoverRatio.toFixed(2)}x</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">昨收参考</span>
                      <span className="font-medium text-foreground">{formatPrice(summary.previousClose)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">成交额</span>
                      <span className="font-medium text-foreground">{formatAmount(summary.totalAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">接口耗时</span>
                      <span className="font-medium text-foreground">{loadStats ? `${loadStats.requestMs} ms` : '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">最后更新</span>
                      <span className="font-medium text-foreground">{monitorUpdateLabel}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">刷新节奏</span>
                      <span className="font-medium text-foreground">{Math.round(marketSession.refreshMs / 1000)} 秒</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-secondary-text">市场状态</span>
                      <span className="font-medium text-foreground">{marketSession.label}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-secondary-text">加载成功后会展示实时价格、振幅、量比和关键波动信息。</p>
            )}
          </Card>

          <Card title="AI观察结论" subtitle="Decision">
            {summary ? (
              <div className="space-y-4">
                <div className="rounded-[1.5rem] border border-cyan/20 bg-cyan/8 px-4 py-4">
                  <p className="text-sm font-semibold text-foreground">当前走势</p>
                  <p className="mt-2 text-sm leading-7 text-secondary-text">
                    {displayName} 当前处于「{summary.trendLabel}」阶段，信号判断为「{summary.signalLabel}」。
                    这段结论来自实时 API 返回的真实价量数据，不再使用本地模拟行情。
                  </p>
                </div>
                <ul className="space-y-3 text-sm leading-7 text-secondary-text">
                  <li>短均线与长均线的相对位置用于判断当前主导方向。</li>
                  <li>近几段量能放大倍数用于识别突破是否有资金跟随。</li>
                  <li>支撑压力位由近阶段真实收盘序列推演，适合做盘中预警参考。</li>
                </ul>
              </div>
            ) : (
              <p className="text-sm text-secondary-text">拿到真实盯盘数据后，这里会自动生成当前走势结论。</p>
            )}
          </Card>
        </div>
      </section>
    </AppPage>
  );
};

export default MarketMonitorPage;
