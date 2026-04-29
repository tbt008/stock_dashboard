import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CandlestickChart,
  CircleDollarSign,
  Compass,
  Gauge,
  Radar,
  RefreshCw,
} from 'lucide-react';
import { getParsedApiError, type ParsedApiError } from '../api/error';
import { marketApi, type MarketIndexItem, type MarketOverviewResponse } from '../api/market';
import { ApiErrorAlert, AppPage, Badge, Button, InlineAlert } from '../components/common';
import { cn } from '../utils/cn';

type StanceTone = 'success' | 'warning' | 'danger';

const STANCE_META: Record<
  MarketOverviewResponse['insight']['stance'],
  { label: string; tone: StanceTone; short: string; accentClass: string; borderClass: string }
> = {
  offensive: {
    label: '积极布局',
    tone: 'success',
    short: '进攻',
    accentClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/26',
  },
  balanced: {
    label: '均衡观察',
    tone: 'warning',
    short: '平衡',
    accentClass: 'text-amber-300',
    borderClass: 'border-amber-400/26',
  },
  defensive: {
    label: '偏防守',
    tone: 'danger',
    short: '防守',
    accentClass: 'text-rose-300',
    borderClass: 'border-rose-400/26',
  },
};

function formatSignedPercent(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatAmount(value: number): string {
  if (!Number.isFinite(value)) {
    return '--';
  }

  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 0 })} 亿`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatCompactNumber(value?: number | null): string {
  if (value == null || !Number.isFinite(value)) {
    return '--';
  }

  if (value >= 10000) {
    return `${(value / 10000).toFixed(1)}万`;
  }

  return value.toLocaleString('zh-CN');
}

function clampPercent(value?: number | null): number {
  if (value == null || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.min(100, value));
}

const SkeletonBar: React.FC<{ className?: string }> = ({ className }) => (
  <div
    aria-hidden="true"
    className={cn(
      'animate-pulse rounded-lg bg-[linear-gradient(90deg,hsl(214_18%_22%),hsl(214_20%_28%),hsl(214_18%_22%))] bg-[length:200%_100%]',
      className,
    )}
  />
);

const HeaderTabs: React.FC = () => {
  const tabs = ['总览', '情绪', '板块', '节奏', '操作'];

  return (
    <div className="overflow-x-auto pb-1">
      <div className="flex min-w-max items-center gap-6 text-base font-semibold text-slate-500">
        {tabs.map((tab, index) => (
          <div key={tab} className="relative flex flex-col gap-2">
            <span className={cn(index === 0 ? 'text-white' : '')}>{tab}</span>
            <span
              className={cn(
                'h-1 rounded-full transition-all',
                index === 0 ? 'w-10 bg-cyan-300 shadow-[0_0_18px_rgba(103,232,249,0.65)]' : 'w-0',
              )}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

const QuickMetricCard: React.FC<{
  label: string;
  value?: string | number | null;
  helper?: string;
  accent: string;
  isLoading?: boolean;
}> = ({ label, value, helper, accent, isLoading = false }) => (
  <div className="rounded-[1.4rem] border border-white/8 bg-[linear-gradient(180deg,rgba(17,31,47,0.94),rgba(13,24,39,0.98))] p-4 shadow-[0_10px_26px_rgba(0,0,0,0.22)]">
    <span className={cn('block h-1.5 w-14 rounded-full', accent)} />
    <p className="mt-4 text-xs tracking-[0.18em] text-slate-400">{label}</p>
    {isLoading ? (
      <SkeletonBar className="mt-3 h-10 w-24" />
    ) : (
      <p className="mt-3 text-[2rem] font-semibold leading-none text-white">{value ?? '--'}</p>
    )}
    {helper ? <p className="mt-2 text-xs text-slate-400">{helper}</p> : null}
  </div>
);

const BreadthMeter: React.FC<{
  upCount?: number;
  downCount?: number;
  flatCount?: number;
  isLoading?: boolean;
}> = ({ upCount, downCount, flatCount, isLoading = false }) => {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBar className="h-9 w-24" />
        <SkeletonBar className="h-3 w-full rounded-full" />
        <div className="grid grid-cols-3 gap-3">
          <SkeletonBar className="h-16 w-full" />
          <SkeletonBar className="h-16 w-full" />
          <SkeletonBar className="h-16 w-full" />
        </div>
      </div>
    );
  }

  const safeUp = Math.max(upCount ?? 0, 0);
  const safeDown = Math.max(downCount ?? 0, 0);
  const safeFlat = Math.max(flatCount ?? 0, 0);
  const total = safeUp + safeDown + safeFlat;
  const breadth = total > 0 ? Math.round((safeUp / total) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-slate-400">市场广度</p>
          <p className="mt-2 text-5xl font-semibold leading-none text-cyan-300">{breadth}</p>
        </div>
        <Badge variant={breadth >= 55 ? 'success' : breadth >= 45 ? 'warning' : 'danger'} size="md">
          {breadth >= 55 ? '偏强' : breadth >= 45 ? '拉锯' : '承压'}
        </Badge>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-800/90">
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,#38bdf8,#22d3ee,#34d399)]"
          style={{ width: `${breadth}%` }}
        />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-emerald-400/14 bg-emerald-400/7 p-3">
          <p className="text-xs text-slate-400">上涨</p>
          <p className="mt-2 text-xl font-semibold text-emerald-300">{formatCompactNumber(safeUp)}</p>
        </div>
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/72 p-3">
          <p className="text-xs text-slate-400">平盘</p>
          <p className="mt-2 text-xl font-semibold text-slate-100">{formatCompactNumber(safeFlat)}</p>
        </div>
        <div className="rounded-2xl border border-rose-400/14 bg-rose-400/7 p-3">
          <p className="text-xs text-slate-400">下跌</p>
          <p className="mt-2 text-xl font-semibold text-rose-300">{formatCompactNumber(safeDown)}</p>
        </div>
      </div>
    </div>
  );
};

const PositionCard: React.FC<{
  value?: string | null;
  dominantSector?: string | null;
  stanceShort: string;
  stanceClass: string;
  score?: number | null;
  isLoading?: boolean;
}> = ({ value, dominantSector, stanceShort, stanceClass, score, isLoading = false }) => {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBar className="h-8 w-28" />
        <SkeletonBar className="h-4 w-11/12" />
        <SkeletonBar className="h-3 w-full rounded-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-slate-400">策略姿态</p>
          <p className={cn('mt-2 text-4xl font-semibold leading-none', stanceClass)}>{stanceShort}</p>
        </div>
        <div className="rounded-2xl border border-cyan-400/16 bg-cyan-400/8 px-3 py-2 text-right">
          <p className="text-[11px] tracking-[0.18em] text-slate-400">主线</p>
          <p className="mt-1 text-sm font-semibold text-cyan-200">{dominantSector || '等待识别'}</p>
        </div>
      </div>
      <p className="text-sm leading-6 text-slate-300">{value || '等待仓位建议返回。'}</p>
      <div>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>情绪驱动</span>
          <span>{clampPercent(score)}%</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-[linear-gradient(90deg,#14b8a6,#38bdf8)]"
            style={{ width: `${clampPercent(score)}%` }}
          />
        </div>
      </div>
    </div>
  );
};

const AiTicker: React.FC<{
  overview: MarketOverviewResponse | null;
  stanceLabel: string;
  isLoading: boolean;
}> = ({ overview, stanceLabel, isLoading }) => {
  if (isLoading) {
    return <SkeletonBar className="h-16 w-full rounded-[1.35rem]" />;
  }

  const parts = [
    overview ? `AI 日评 ${overview.date}` : null,
    overview?.insight.dominantSector ? `主线 ${overview.insight.dominantSector}` : null,
    overview?.insight.sentimentLabel ? `情绪 ${overview.insight.sentimentLabel}` : null,
    `建议 ${stanceLabel}`,
  ].filter(Boolean);

  return (
    <div className="rounded-[1.35rem] border border-cyan-400/14 bg-[linear-gradient(90deg,rgba(15,29,47,0.96),rgba(12,22,37,0.96))] px-4 py-3 shadow-[0_8px_22px_rgba(0,0,0,0.2)]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center rounded-full border border-cyan-400/18 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200">
          AI 日评
        </span>
        <p className="flex-1 text-sm leading-6 text-slate-200">
          {parts.map((part, index) => (
            <span key={part}>
              {index > 0 ? <span className="mx-2 text-slate-500">•</span> : null}
              {part}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
};

const SignalList: React.FC<{
  signals: string[];
  isLoading?: boolean;
}> = ({ signals, isLoading = false }) => {
  if (isLoading) {
    return (
      <div className="space-y-3">
        <SkeletonBar className="h-4 w-full" />
        <SkeletonBar className="h-4 w-10/12" />
        <SkeletonBar className="h-4 w-9/12" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {signals.length > 0 ? (
        signals.map((item) => (
          <div key={item} className="flex gap-3 rounded-2xl border border-white/7 bg-white/[0.02] px-4 py-3 text-sm text-slate-200">
            <span className="mt-1 h-2.5 w-2.5 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,0.75)]" />
            <span className="leading-6">{item}</span>
          </div>
        ))
      ) : (
        <p className="text-sm text-slate-400">关键信号暂未返回。</p>
      )}
    </div>
  );
};

const OperationPanel: React.FC<{
  title: string;
  accentClass: string;
  items: Array<{ title: string; meta: string; subMeta: string }>;
  emptyText: string;
}> = ({ title, accentClass, items, emptyText }) => (
  <div className="rounded-[1.45rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,25,40,0.96),rgba(10,18,31,0.98))] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.24)]">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className={cn('h-2.5 w-2.5 rounded-full', accentClass)} />
        <h3 className="text-lg font-semibold text-white">{title}</h3>
      </div>
      <span className="text-xs tracking-[0.18em] text-slate-500">{items.length} 条</span>
    </div>
    <div className="mt-4 space-y-3">
      {items.length > 0 ? (
        items.map((item) => (
          <div key={`${title}-${item.title}`} className="rounded-2xl border border-white/6 bg-white/[0.02] px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-slate-100">{item.title}</p>
                <p className="mt-1 text-sm text-slate-400">{item.subMeta}</p>
              </div>
              <span className="shrink-0 text-xs text-slate-500">{item.meta}</span>
            </div>
          </div>
        ))
      ) : (
        <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-sm text-slate-400">{emptyText}</p>
      )}
    </div>
  </div>
);

const IndexTickerCard: React.FC<{
  item: MarketIndexItem;
}> = ({ item }) => (
  <div className="rounded-[1.35rem] border border-white/8 bg-[linear-gradient(180deg,rgba(15,29,47,0.94),rgba(11,22,36,0.98))] px-4 py-3 shadow-[0_8px_20px_rgba(0,0,0,0.22)]">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-100">{item.name}</p>
        <p className="mt-1 text-xs tracking-[0.16em] text-slate-500">{item.code}</p>
      </div>
      <div className="text-right">
        <p className="text-lg font-semibold text-white">{item.current.toFixed(2)}</p>
        <p className={cn('mt-1 text-sm font-medium', item.changePct >= 0 ? 'text-rose-300' : 'text-emerald-300')}>
          {formatSignedPercent(item.changePct)}
        </p>
      </div>
    </div>
  </div>
);

const SectorBoard: React.FC<{
  title: string;
  items: MarketOverviewResponse['topSectors'];
  tone: 'up' | 'down';
  isLoading?: boolean;
}> = ({ title, items, tone, isLoading = false }) => (
  <div className="rounded-[1.45rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,25,40,0.96),rgba(10,18,31,0.98))] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.24)]">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <span className="text-xs tracking-[0.18em] text-slate-500">TOP {Math.max(items.length, 3)}</span>
    </div>
    <div className="mt-4 space-y-3">
      {isLoading ? (
        [0, 1, 2].map((item) => <SkeletonBar key={item} className="h-16 w-full rounded-2xl" />)
      ) : items.length > 0 ? (
        items.map((item, index) => (
          <div key={`${title}-${item.name}`} className="rounded-2xl border border-white/7 bg-white/[0.02] px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/8 bg-slate-900/80 text-xs font-semibold text-slate-300">
                  {index + 1}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-100">{item.name}</p>
                  <div className="mt-2 h-2 w-28 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        tone === 'up'
                          ? 'bg-[linear-gradient(90deg,#f97316,#facc15)]'
                          : 'bg-[linear-gradient(90deg,#22c55e,#14b8a6)]',
                      )}
                      style={{ width: `${Math.max(20, Math.min(100, Math.abs(item.changePct) * 16))}%` }}
                    />
                  </div>
                </div>
              </div>
              <span className={cn('text-sm font-semibold', tone === 'up' ? 'text-amber-300' : 'text-emerald-300')}>
                {formatSignedPercent(item.changePct)}
              </span>
            </div>
          </div>
        ))
      ) : (
        <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-sm text-slate-400">板块排行暂未返回。</p>
      )}
    </div>
  </div>
);

const MarketOverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<MarketOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ParsedApiError | null>(null);

  useEffect(() => {
    document.title = '市场总览 - DSA';
  }, []);

  const loadOverview = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const payload = await marketApi.getOverview();
      setOverview(payload);
    } catch (nextError) {
      setError(getParsedApiError(nextError));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const stanceMeta = overview ? STANCE_META[overview.insight.stance] : STANCE_META.balanced;
  const hasIndices = Boolean(overview?.indices.length);
  const hasBreadthData = Boolean(
    overview
      && (
        overview.upCount > 0
        || overview.downCount > 0
        || overview.flatCount > 0
        || overview.limitUpCount > 0
        || overview.limitDownCount > 0
        || overview.totalAmount > 0
        || overview.brokenBoardCount != null
      ),
  );
  const hasTopSectors = Boolean(overview?.topSectors.length);
  const hasBottomSectors = Boolean(overview?.bottomSectors.length);
  const hasSignals = Boolean(overview?.insight.signals.length);

  const pendingSections = useMemo(() => {
    if (!overview) {
      return [];
    }

    return [
      hasIndices ? null : '核心指数',
      hasBreadthData ? null : '市场统计',
      hasTopSectors || hasBottomSectors ? null : '板块排行',
      hasSignals ? null : '关键信号',
    ].filter((item): item is string => Boolean(item));
  }, [hasBottomSectors, hasBreadthData, hasIndices, hasSignals, hasTopSectors, overview]);

  const headlineSummary = overview?.insight.summary ?? null;
  const score = overview?.insight.sentimentScore ?? null;
  const marketTemp = hasBreadthData
    ? score != null && score >= 67
      ? '高热'
      : score != null && score >= 45
        ? '震荡'
        : '低迷'
    : '等待';

  const operationIdeas = useMemo(
    () => ({
      attack: (overview?.topSectors ?? []).slice(0, 3).map((item, index) => ({
        title: item.name,
        meta: `强度 ${formatSignedPercent(item.changePct)}`,
        subMeta: index === 0 ? '优先看龙头和容量股承接' : '留意分歧回流与持续性',
      })),
      defense: [
        {
          title: `炸板 ${formatCompactNumber(overview?.brokenBoardCount ?? 0)}`,
          meta: '封板质量',
          subMeta: '炸板高时先缩手，避免追高接回落。',
        },
        {
          title: `跌停 ${formatCompactNumber(overview?.limitDownCount ?? 0)}`,
          meta: '风险释放',
          subMeta: '跌停扩散时观察亏钱效应是否持续。',
        },
        {
          title: overview?.insight.positionHint ?? '等待仓位建议',
          meta: '仓位纪律',
          subMeta: '先顺着市场强弱定节奏，再决定进攻还是防守。',
        },
      ],
    }),
    [overview],
  );

  return (
    <AppPage className="market-overview-page max-w-[1280px] px-0 pb-8 pt-0 md:px-4 md:pt-4 lg:px-6 lg:pt-6">
      <div
        data-testid="market-overview-page"
        className="relative overflow-hidden rounded-none bg-[linear-gradient(180deg,#091321_0%,#0c1828_24%,#0b1522_100%)] px-4 pb-8 pt-5 text-white md:rounded-[2rem] md:px-6 lg:px-8"
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.14),transparent_24%),radial-gradient(circle_at_top_right,rgba(14,165,233,0.09),transparent_22%),linear-gradient(180deg,rgba(255,255,255,0.02),transparent_24%)]" />
        <div className="relative space-y-5">
          <section className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/16 bg-cyan-400/8 px-3 py-1 text-xs font-medium text-cyan-100">
                  <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.75)]" />
                  DSA Market Board
                </div>
                <p className="mt-3 text-xs tracking-[0.28em] text-slate-500">A / H / US DAILY OVERVIEW</p>
              </div>
              <Button
                variant="secondary"
                onClick={() => void loadOverview()}
                isLoading={isLoading}
                loadingText="刷新中"
                className="!rounded-full !border-white/10 !bg-white/6 !px-4 !py-2 !text-slate-100 hover:!bg-white/10"
              >
                <RefreshCw className="h-4 w-4" />
                刷新
              </Button>
            </div>

            <HeaderTabs />

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant={stanceMeta.tone} size="md">{stanceMeta.label}</Badge>
                <span className="text-sm text-slate-400">
                  {overview ? `${overview.date} 周视角` : '等待市场快照'}
                </span>
                <span className="text-sm text-slate-500">
                  {overview ? `更新 ${formatTimestamp(overview.updateTime)}` : '正在拉取数据'}
                </span>
              </div>
              {headlineSummary ? (
                <h1 className="max-w-4xl text-[2.45rem] font-semibold leading-[1.05] tracking-tight text-white md:text-[3.45rem]">
                  {headlineSummary}
                </h1>
              ) : (
                <div className="space-y-3">
                  <SkeletonBar className="h-11 w-11/12" />
                  <SkeletonBar className="h-11 w-8/12" />
                </div>
              )}
              <p className="max-w-3xl text-sm leading-7 text-slate-400">
                先看指数、情绪和主线，再决定今天该主动进攻还是耐心防守。布局沿用现有接口，只重做视觉结构。
              </p>
            </div>
          </section>

          {error ? <ApiErrorAlert error={error} /> : null}

          {!error && overview && pendingSections.length > 0 ? (
            <InlineAlert
              variant="info"
              title="先返回已拿到的数据"
              message={`以下区块仍在等待上游数据：${pendingSections.join('、')}。当前页面会先展示已返回部分，其余区域保留占位。`}
              className="rounded-[1.35rem] border border-cyan-400/14 bg-cyan-400/7 px-4 py-3 text-slate-100"
            />
          ) : null}

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <QuickMetricCard
              label="情绪热度"
              value={score ?? '--'}
              helper={overview?.insight.sentimentLabel ?? '等待情绪标签'}
              accent="bg-[linear-gradient(90deg,#facc15,#f59e0b)]"
              isLoading={isLoading && score == null}
            />
            <QuickMetricCard
              label="市场温度"
              value={marketTemp}
              helper={overview ? `涨停 ${formatCompactNumber(overview.limitUpCount)} / 跌停 ${formatCompactNumber(overview.limitDownCount)}` : '等待统计'}
              accent="bg-[linear-gradient(90deg,#34d399,#22c55e)]"
              isLoading={isLoading && !hasBreadthData}
            />
            <QuickMetricCard
              label="总成交额"
              value={overview && overview.totalAmount > 0 ? formatAmount(overview.totalAmount) : '--'}
              helper="两市成交总额"
              accent="bg-[linear-gradient(90deg,#60a5fa,#38bdf8)]"
              isLoading={isLoading && !hasBreadthData}
            />
            <QuickMetricCard
              label="当前姿态"
              value={stanceMeta.short}
              helper={overview?.insight.dominantSector ? `主线 ${overview.insight.dominantSector}` : '等待主线识别'}
              accent="bg-[linear-gradient(90deg,#2dd4bf,#06b6d4)]"
              isLoading={isLoading && !overview}
            />
          </section>

          <section className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
            <div className="rounded-[1.55rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,26,42,0.97),rgba(10,18,30,0.99))] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.26)] md:p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-cyan-300" />
                  <h2 className="text-lg font-semibold text-white">市场情绪</h2>
                </div>
                <Badge variant={score != null && score >= 67 ? 'success' : score != null && score >= 45 ? 'warning' : 'danger'} size="md">
                  {overview?.insight.sentimentLabel ?? '等待'}
                </Badge>
              </div>
              <BreadthMeter
                upCount={overview?.upCount}
                downCount={overview?.downCount}
                flatCount={overview?.flatCount}
                isLoading={isLoading && !hasBreadthData}
              />
            </div>

            <div className={cn(
              'rounded-[1.55rem] border bg-[linear-gradient(180deg,rgba(14,26,42,0.97),rgba(10,18,30,0.99))] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.26)] md:p-5',
              stanceMeta.borderClass,
            )}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Radar className="h-4 w-4 text-cyan-300" />
                  <h2 className="text-lg font-semibold text-white">总仓位</h2>
                </div>
                <span className="text-xs tracking-[0.18em] text-slate-500">POSITION</span>
              </div>
              <PositionCard
                value={overview?.insight.positionHint}
                dominantSector={overview?.insight.dominantSector}
                stanceShort={stanceMeta.short}
                stanceClass={stanceMeta.accentClass}
                score={score}
                isLoading={isLoading && !overview}
              />
            </div>
          </section>

          <AiTicker overview={overview} stanceLabel={stanceMeta.label} isLoading={isLoading && !overview} />

          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <CandlestickChart className="h-5 w-5 text-amber-300" />
              <h2 className="text-[1.35rem] font-semibold text-white">今日操作</h2>
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <OperationPanel
                title="进攻方向"
                accentClass="bg-emerald-300"
                items={operationIdeas.attack}
                emptyText="主线板块暂未返回，先观察量能和承接。"
              />
              <OperationPanel
                title="风险提示"
                accentClass="bg-rose-300"
                items={operationIdeas.defense}
                emptyText="风控提示暂未返回。"
              />
            </div>
          </section>

          <section className="grid gap-4 xl:grid-cols-[1.12fr_0.88fr]">
            <div className="rounded-[1.55rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,26,42,0.97),rgba(10,18,30,0.99))] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.26)] md:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CircleDollarSign className="h-4 w-4 text-cyan-300" />
                  <h2 className="text-lg font-semibold text-white">收益 · 仓位 · 情绪</h2>
                </div>
                <span className="text-xs tracking-[0.18em] text-slate-500">LIVE SNAPSHOT</span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {hasIndices
                  ? (overview?.indices ?? []).slice(0, 3).map((item) => <IndexTickerCard key={item.code} item={item} />)
                  : [0, 1, 2].map((item) => <SkeletonBar key={item} className="h-24 w-full rounded-[1.35rem]" />)}
              </div>

              <div className="mt-4 rounded-[1.35rem] border border-white/7 bg-white/[0.02] p-4">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-cyan-300" />
                  <p className="text-sm font-semibold text-slate-100">盘面节奏</p>
                </div>
                <p className="mt-3 text-sm leading-7 text-slate-300">
                  {overview?.insight.entryAdvice ?? '等待入场建议返回。'}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-[1.55rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,26,42,0.97),rgba(10,18,30,0.99))] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.26)] md:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-cyan-300" />
                    <h2 className="text-lg font-semibold text-white">关键信号</h2>
                  </div>
                  <span className="text-xs tracking-[0.18em] text-slate-500">SIGNALS</span>
                </div>
                <div className="mt-4">
                  <SignalList signals={overview?.insight.signals ?? []} isLoading={isLoading && !hasSignals} />
                </div>
              </div>

              <div className="rounded-[1.55rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,26,42,0.97),rgba(10,18,30,0.99))] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.26)] md:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs tracking-[0.18em] text-slate-500">操作入口</p>
                    <h2 className="mt-2 text-lg font-semibold text-white">继续下钻</h2>
                  </div>
                  <div className="rounded-2xl border border-cyan-400/16 bg-cyan-400/8 px-3 py-2 text-right">
                    <p className="text-[11px] tracking-[0.18em] text-slate-500">当前状态</p>
                    <p className="mt-1 text-sm font-semibold text-cyan-200">{overview?.insight.sentimentLabel ?? '等待'}</p>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Button
                    variant="primary"
                    className="!h-12 !rounded-2xl !bg-[linear-gradient(135deg,#14b8a6,#06b6d4)] !text-slate-950 hover:!opacity-92"
                    onClick={() => navigate('/analysis')}
                  >
                    进入分析
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="secondary"
                    className="!h-12 !rounded-2xl !border-white/10 !bg-white/6 !text-slate-100 hover:!bg-white/10"
                    onClick={() => navigate('/monitor')}
                  >
                    进入盯盘
                  </Button>
                </div>
              </div>
            </div>
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <SectorBoard title="领涨板块" items={overview?.topSectors ?? []} tone="up" isLoading={isLoading && !hasTopSectors} />
            <SectorBoard title="承压板块" items={overview?.bottomSectors ?? []} tone="down" isLoading={isLoading && !hasBottomSectors} />
          </section>
        </div>
      </div>
    </AppPage>
  );
};

export default MarketOverviewPage;
