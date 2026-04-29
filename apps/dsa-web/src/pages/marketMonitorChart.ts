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

export type AshareLimitPrices = {
  upperLimit: number;
  lowerLimit: number;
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

function roundUpToStep(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function roundToPriceStep(value: number): number {
  return Number(value.toFixed(2));
}

export function resolveAshareLimitPrices(referencePrice: number): AshareLimitPrices | null {
  if (!Number.isFinite(referencePrice) || referencePrice <= 0) {
    return null;
  }

  return {
    lowerLimit: roundToPriceStep(referencePrice * 0.9),
    upperLimit: roundToPriceStep(referencePrice * 1.1),
  };
}

function sessionMinuteToClock(value: number): string {
  const minute = Math.max(0, Math.min(241, Math.round(value)));
  const totalMinutes = minute <= 120 ? (9 * 60 + 30) + minute : (13 * 60) + (minute - 121);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function buildAshareTicks(domainEnd: number): number[] {
  const end = Math.max(0, Math.min(241, Math.round(domainEnd)));
  const ticks: number[] = [];

  if (end <= 120) {
    const step = end <= 75 ? 15 : 30;
    for (let tick = 0; tick <= end; tick += step) {
      ticks.push(tick);
    }
  } else {
    for (let tick = 0; tick <= 120; tick += 30) {
      ticks.push(tick);
    }
    for (let tick = 121; tick <= end; tick += 30) {
      ticks.push(tick);
    }
  }

  if (ticks[ticks.length - 1] !== end) {
    ticks.push(end);
  }

  return ticks.filter((tick, index, items) => items.indexOf(tick) === index);
}

export function formatIntradayTick(value: number): string {
  return sessionMinuteToClock(value);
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
  const latestSessionMinute = series.length > 0
    ? Math.max(...series.map((item) => item.sessionMinute))
    : 0;
  const limitPrices = resolveAshareLimitPrices(referencePrice);
  const lowerBound = limitPrices?.lowerLimit ?? 0;
  const upperBound = limitPrices?.upperLimit ?? 0;
  const lowerPercent = referencePrice > 0 ? -10 : -1;
  const upperPercent = referencePrice > 0 ? 10 : 1;
  let xDomainEnd = 241;

  if (latestSessionMinute > 0 && latestSessionMinute <= 120) {
    xDomainEnd = Math.min(120, Math.max(60, roundUpToStep(latestSessionMinute + 15, 15)));
  } else if (latestSessionMinute > 120 && latestSessionMinute < 241) {
    xDomainEnd = Math.min(241, Math.max(181, roundUpToStep(latestSessionMinute + 20, 20)));
  }

  return {
    priceDomain: [lowerBound, upperBound],
    percentDomain: [lowerPercent, upperPercent],
    xDomain: [0, xDomainEnd],
    ticks: buildAshareTicks(xDomainEnd),
  };
}
