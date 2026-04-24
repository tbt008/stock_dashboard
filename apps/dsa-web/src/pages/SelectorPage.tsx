import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Filter, Gauge, Layers3, Target } from 'lucide-react';
import { selectorApi } from '../api/selector';
import { getParsedApiError, type ParsedApiError } from '../api/error';
import {
  ApiErrorAlert,
  AppPage,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  PageHeader,
  SectionCard,
  StatCard,
} from '../components/common';
import type { StockSelectionExcludedItem, StockSelectionItem, StockSelectionResponse } from '../types/selector';

const numberInputClassName =
  'input-surface input-focus-glow h-11 w-full rounded-xl border bg-transparent px-4 text-sm transition-all focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';
const textareaClassName =
  'input-surface input-focus-glow min-h-[160px] w-full rounded-2xl border bg-transparent px-4 py-3 text-sm transition-all focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';

const formatNumber = (value?: number | null, digits = 2): string => {
  if (value == null || Number.isNaN(value)) {
    return '—';
  }
  return value.toFixed(digits);
};

const formatPercent = (value?: number | null, digits = 2): string => {
  if (value == null || Number.isNaN(value)) {
    return '—';
  }
  return `${value.toFixed(digits)}%`;
};

const formatSource = (value?: string | null): string => {
  if (!value) {
    return '—';
  }
  return value;
};

const parseStockCodes = (value: string): string[] =>
  Array.from(
    new Set(
      value
        .split(/[\n,，;\s]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );

const CandidateCard: React.FC<{ item: StockSelectionItem }> = ({ item }) => {
  return (
    <Card className="h-full" padding="md" variant="bordered">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-foreground">
              {item.stockName || item.stockCode}
            </h3>
            <span className="text-sm text-secondary-text">{item.stockCode}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant="success">{item.buySignal}</Badge>
            <Badge variant="default">{item.recommendation}</Badge>
            <Badge variant="warning">{item.trendStatus}</Badge>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-[0.2em] text-secondary-text">Score</p>
          <p className="text-3xl font-semibold text-cyan">{item.score}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border/60 bg-base/40 p-3">
          <p className="text-xs text-secondary-text">当前价 / 涨跌幅</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {formatNumber(item.currentPrice)} / {formatPercent(item.changePct)}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-base/40 p-3">
          <p className="text-xs text-secondary-text">建议买点</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {formatNumber(item.buyZoneLow)} - {formatNumber(item.buyZoneHigh)}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-base/40 p-3">
          <p className="text-xs text-secondary-text">止损 / 止盈</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {formatNumber(item.stopLoss)} / {formatNumber(item.takeProfit)}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-base/40 p-3">
          <p className="text-xs text-secondary-text">趋势强度 / 量比</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {formatNumber(item.trendStrength)} / {formatNumber(item.volumeRatio5d)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-foreground">入选理由</p>
          <ul className="mt-2 space-y-2 text-sm text-secondary-text">
            {item.reasons.length > 0 ? item.reasons.map((reason) => (
              <li key={reason} className="rounded-xl border border-border/50 bg-base/30 px-3 py-2">
                {reason}
              </li>
            )) : <li className="text-muted-text">暂无</li>}
          </ul>
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">主要风险</p>
          <ul className="mt-2 space-y-2 text-sm text-secondary-text">
            {item.risks.length > 0 ? item.risks.map((risk) => (
              <li key={risk} className="rounded-xl border border-border/50 bg-base/30 px-3 py-2">
                {risk}
              </li>
            )) : <li className="text-muted-text">暂无</li>}
          </ul>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 text-xs text-secondary-text">
        <span className="rounded-full border border-border/60 px-3 py-1">MA: {item.maAlignment}</span>
        <span className="rounded-full border border-border/60 px-3 py-1">MA5 乖离: {formatPercent(item.biasMa5)}</span>
        <span className="rounded-full border border-border/60 px-3 py-1">日线源: {formatSource(item.dailySource)}</span>
        <span className="rounded-full border border-border/60 px-3 py-1">实时源: {formatSource(item.realtimeSource)}</span>
      </div>
    </Card>
  );
};

const ExcludedList: React.FC<{ items: StockSelectionExcludedItem[] }> = ({ items }) => {
  if (items.length === 0) {
    return <EmptyState title="暂无排除项" description="当前所有已解析股票都进入了候选流程。" />;
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div key={`${item.stockCode ?? item.inputValue ?? 'excluded'}-${index}`} className="rounded-2xl border border-border/60 bg-base/35 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{item.stockCode || item.inputValue || '未识别输入'}</span>
            {item.inputValue && item.stockCode && item.inputValue !== item.stockCode ? (
              <span className="text-xs text-secondary-text">原始输入：{item.inputValue}</span>
            ) : null}
          </div>
          <p className="mt-2 text-sm text-secondary-text">{item.reason}</p>
        </div>
      ))}
    </div>
  );
};

const SelectorPage: React.FC = () => {
  const [stockInput, setStockInput] = useState('');
  const [topN, setTopN] = useState('10');
  const [minScore, setMinScore] = useState('60');
  const [days, setDays] = useState('120');
  const [includeWatchlist, setIncludeWatchlist] = useState(true);
  const [includeRealtime, setIncludeRealtime] = useState(true);
  const [result, setResult] = useState<StockSelectionResponse | null>(null);
  const [error, setError] = useState<ParsedApiError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedCodes = useMemo(() => parseStockCodes(stockInput), [stockInput]);

  useEffect(() => {
    document.title = '选股 - DSA';
  }, []);

  const handleRunSelector = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await selectorApi.run({
        stockCodes: parsedCodes.length > 0 ? parsedCodes : undefined,
        topN: Number(topN) || 10,
        minScore: Number(minScore) || 60,
        days: Number(days) || 120,
        includeWatchlist,
        includeRealtime,
      });
      setResult(response);
    } catch (err) {
      setError(getParsedApiError(err));
      setResult(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sourceLabel = result?.meta.source === 'watchlist' ? '当前自选股' : '手动输入';

  return (
    <AppPage className="space-y-6">
      <PageHeader
        eyebrow="Selector"
        title="选股"
        description="先从股票池里做一轮技术筛选，快速找出更值得进入深度分析的候选。支持手动输入，也支持回退到当前自选股列表。"
        actions={(
          <Button
            onClick={() => void handleRunSelector()}
            isLoading={isSubmitting}
            loadingText="筛选中..."
            size="lg"
          >
            <Filter className="h-4 w-4" />
            运行选股
          </Button>
        )}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <SectionCard
          title="筛选条件"
          subtitle="Input"
          className="h-fit"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="selector-stock-input" className="mb-2 block text-sm font-medium text-foreground">
                股票池
              </label>
              <textarea
                id="selector-stock-input"
                value={stockInput}
                onChange={(event) => setStockInput(event.target.value)}
                className={textareaClassName}
                placeholder="输入股票代码或名称，支持逗号、空格或换行分隔。如留空，可回退到当前自选股。"
              />
              <p className="mt-2 text-xs text-secondary-text">
                已解析 {parsedCodes.length} 个唯一输入；支持 A 股、港股、美股代码，也支持名称解析。
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="selector-top-n" className="mb-2 block text-sm font-medium text-foreground">候选上限</label>
                <input
                  id="selector-top-n"
                  type="number"
                  min={1}
                  max={50}
                  value={topN}
                  onChange={(event) => setTopN(event.target.value)}
                  className={numberInputClassName}
                />
              </div>
              <div>
                <label htmlFor="selector-min-score" className="mb-2 block text-sm font-medium text-foreground">最低分数</label>
                <input
                  id="selector-min-score"
                  type="number"
                  min={0}
                  max={100}
                  value={minScore}
                  onChange={(event) => setMinScore(event.target.value)}
                  className={numberInputClassName}
                />
              </div>
              <div>
                <label htmlFor="selector-days" className="mb-2 block text-sm font-medium text-foreground">日线天数</label>
                <input
                  id="selector-days"
                  type="number"
                  min={60}
                  max={365}
                  value={days}
                  onChange={(event) => setDays(event.target.value)}
                  className={numberInputClassName}
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-base/25 p-4">
              <Checkbox
                checked={includeWatchlist}
                onChange={(event) => setIncludeWatchlist(event.target.checked)}
                label="当输入为空时，回退到当前自选股"
              />
              <Checkbox
                checked={includeRealtime}
                onChange={(event) => setIncludeRealtime(event.target.checked)}
                label="补充实时行情字段"
              />
            </div>
          </div>
        </SectionCard>

        <div className="space-y-6">
          {error ? <ApiErrorAlert error={error} /> : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="股票池来源" value={sourceLabel} hint="手动输入为空时可自动回退到自选股" icon={<Layers3 className="h-5 w-5" />} />
            <StatCard label="已解析" value={result?.meta.resolvedCount ?? 0} hint={`请求输入 ${result?.meta.requestedCount ?? parsedCodes.length} 个`} icon={<Target className="h-5 w-5" />} tone="primary" />
            <StatCard label="已评估" value={result?.meta.evaluatedCount ?? 0} hint={`排除 ${result?.meta.excludedCount ?? 0} 个`} icon={<Gauge className="h-5 w-5" />} tone="warning" />
            <StatCard label="最终候选" value={result?.meta.candidateCount ?? 0} hint={`阈值 ${result?.meta.minScore ?? minScore} / Top ${result?.meta.topN ?? topN}`} icon={<Filter className="h-5 w-5" />} tone="success" />
          </div>

          <SectionCard title="候选清单" subtitle="Candidates">
            {result?.items.length ? (
              <div className="grid gap-4 2xl:grid-cols-2">
                {result.items.map((item) => (
                  <CandidateCard key={item.stockCode} item={item} />
                ))}
              </div>
            ) : (
              <EmptyState
                title="还没有候选结果"
                description={result ? '本次筛选没有满足条件的股票，可以尝试降低最低分数或扩大股票池。' : '填写条件后点击“运行选股”，结果会显示在这里。'}
              />
            )}
          </SectionCard>

          <SectionCard title="排除原因" subtitle="Excluded">
            <ExcludedList items={result?.excluded ?? []} />
          </SectionCard>
        </div>
      </div>
    </AppPage>
  );
};

export default SelectorPage;
