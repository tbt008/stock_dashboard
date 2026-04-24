import type { StockMonitorResponse } from '../api/stocks';

export type MonitorSummaryChartInput = {
  latest: number;
  high: number;
  low: number;
  previousClose: number;
  support: number;
  resistance: number;
  latestAverage: number;
};

export type IntradayChartPoint = StockMonitorResponse['data'][number] & {
  sessionMinute: number;
  percentChange: number;
  volumeColor: string;
};

export type IntradayAxisConfig = {
  priceDomain: [number | 'auto', number | 'auto'];
  percentDomain: [number | 'auto', number | 'auto'];
  xDomain: [number, number | 'dataMax'];
  ticks: number[];
};

function parseClockLabel(value?: string | null): string {
  if (!value) {
    return '';
  }

  const normalized = value.trim();
  const match = normalized.match(/(\d{2}:\d{2})/);
  return match ? match[1] : normalized.slice(0, 5);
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
    return null;
  }

  return 121 + (totalMinutes - afternoonStart);
}

export function formatIntradayTick(value: number): string {
  if (value <= 0) {
    return '09:30';
  }
  if (value === 60) {
    return '10:30';
  }
  if (value === 120) {
    return '11:30';
  }
  if (value === 121) {
    return '13:00';
  }
  if (value === 181) {
    return '14:00';
  }
  if (value >= 241) {
    return '15:00';
  }
  return '';
}

export function resolveIntradayAxisLabel(value: number, market: string, series: IntradayChartPoint[]): string {
  if (market === 'A股') {
    return formatIntradayTick(value);
  }

  const matched = series.find((item) => item.sessionMinute === value);
  return matched ? parseClockLabel(matched.label || matched.timestamp) : '';
}

export function buildIntradayChartData(
  series: StockMonitorResponse['data'],
  market: string,
  previousClose: number,
): IntradayChartPoint[] {
  const isAStock = market === 'A股';

  return series
    .map((item, index, items) => {
      const clock = parseClockLabel(item.label || item.timestamp);
      const fallbackMinute = Math.min(index, 241);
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

export function resolveIntradayAxisConfig(
  summary: MonitorSummaryChartInput,
  series: IntradayChartPoint[],
  market: string,
): IntradayAxisConfig {
  if (market !== 'A股') {
    return {
      priceDomain: ['auto', 'auto'],
      percentDomain: ['auto', 'auto'],
      xDomain: [0, 'dataMax'],
      ticks: series
        .filter((_, index) => index === 0 || index === series.length - 1 || index % Math.max(Math.floor(series.length / 4), 1) === 0)
        .map((item) => item.sessionMinute)
        .filter((value, index, values) => values.indexOf(value) === index),
    };
  }

  const referencePrice = summary.previousClose || summary.latest || 0;
  const priceCandidates = [
    summary.low,
    summary.high,
    summary.support,
    summary.resistance,
    summary.latest,
    summary.latestAverage,
    ...series.flatMap((item) => [item.close, item.average ?? item.close]),
  ].filter((value) => Number.isFinite(value));
  const rawMaxDeviation = Math.max(
    ...priceCandidates.map((value) => Math.abs(value - referencePrice)),
    referencePrice * 0.001,
    0.01,
  );
  const paddedDeviation = rawMaxDeviation + Math.max(rawMaxDeviation * 0.08, referencePrice * 0.0015, 0.01);
  const percentSpan = referencePrice > 0 ? (paddedDeviation / referencePrice) * 100 : 1;

  return {
    priceDomain: [referencePrice - paddedDeviation, referencePrice + paddedDeviation],
    percentDomain: [-percentSpan, percentSpan],
    xDomain: [0, 241],
    ticks: [0, 60, 120, 181, 241],
  };
}
