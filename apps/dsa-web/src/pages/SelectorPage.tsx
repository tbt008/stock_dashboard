import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Clock3, Filter, Gauge, History, Layers3, RotateCcw, Target, Trash2 } from 'lucide-react';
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
const selectorRecordClassName = 'rounded-2xl border border-border/60 bg-base/30 p-3';

const SELECTOR_DRAFT_STORAGE_KEY = 'dsa.selector.draft.v1';
const SELECTOR_HISTORY_STORAGE_KEY = 'dsa.selector.history.v1';
const MAX_SELECTOR_HISTORY = 8;

type SelectorDraft = {
  stockInput: string;
  topN: string;
  minScore: string;
  days: string;
  includeWatchlist: boolean;
  includeRealtime: boolean;
};

type SelectorHistoryRecord = SelectorDraft & {
  id: string;
  createdAt: string;
};

const defaultDraft: SelectorDraft = {
  stockInput: '',
  topN: '10',
  minScore: '60',
  days: '120',
  includeWatchlist: true,
  includeRealtime: true,
};

const formatNumber = (value?: number | null, digits = 2): string => {
  if (value == null || Number.isNaN(value)) {
    return '--';
  }
  return value.toFixed(digits);
};

const formatPercent = (value?: number | null, digits = 2): string => {
  if (value == null || Number.isNaN(value)) {
    return '--';
  }
  return `${value.toFixed(digits)}%`;
};

const formatSource = (value?: string | null): string => {
  if (!value) {
    return '--';
  }
  return value;
};

const parseStockCodes = (value: string): string[] =>
  Array.from(
    new Set(
      value
        .split(/[\n,\s]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );

const canUseStorage = (): boolean => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const readSelectorDraft = (): SelectorDraft => {
  if (!canUseStorage()) {
    return defaultDraft;
  }

  try {
    const raw = window.localStorage.getItem(SELECTOR_DRAFT_STORAGE_KEY);
    if (!raw) {
      return defaultDraft;
    }

    const parsed = JSON.parse(raw) as Partial<SelectorDraft>;
    return {
      stockInput: typeof parsed.stockInput === 'string' ? parsed.stockInput : defaultDraft.stockInput,
      topN: typeof parsed.topN === 'string' ? parsed.topN : defaultDraft.topN,
      minScore: typeof parsed.minScore === 'string' ? parsed.minScore : defaultDraft.minScore,
      days: typeof parsed.days === 'string' ? parsed.days : defaultDraft.days,
      includeWatchlist: typeof parsed.includeWatchlist === 'boolean' ? parsed.includeWatchlist : defaultDraft.includeWatchlist,
      includeRealtime: typeof parsed.includeRealtime === 'boolean' ? parsed.includeRealtime : defaultDraft.includeRealtime,
    };
  } catch {
    return defaultDraft;
  }
};

const writeSelectorDraft = (draft: SelectorDraft): void => {
  if (!canUseStorage()) {
    return;
  }

  window.localStorage.setItem(SELECTOR_DRAFT_STORAGE_KEY, JSON.stringify(draft));
};

const readSelectorHistory = (): SelectorHistoryRecord[] => {
  if (!canUseStorage()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(SELECTOR_HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((item): item is SelectorHistoryRecord =>
      item
      && typeof item.id === 'string'
      && typeof item.createdAt === 'string'
      && typeof item.stockInput === 'string'
      && typeof item.topN === 'string'
      && typeof item.minScore === 'string'
      && typeof item.days === 'string'
      && typeof item.includeWatchlist === 'boolean'
      && typeof item.includeRealtime === 'boolean',
    );
  } catch {
    return [];
  }
};

const writeSelectorHistory = (records: SelectorHistoryRecord[]): void => {
  if (!canUseStorage()) {
    return;
  }

  window.localStorage.setItem(SELECTOR_HISTORY_STORAGE_KEY, JSON.stringify(records));
};

const formatHistoryTime = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const CandidateCard: React.FC<{ item: StockSelectionItem }> = ({ item }) => {
  return (
    <Card className="h-full" padding="md">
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
          <p className="text-xs tracking-[0.2em] text-secondary-text">评分</p>
          <p className="text-3xl font-semibold text-primary">{item.score}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border/60 bg-base/40 p-3">
          <p className="text-xs text-secondary-text">价格 / 涨跌幅</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {formatNumber(item.currentPrice)} / {formatPercent(item.changePct)}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-base/40 p-3">
          <p className="text-xs text-secondary-text">买入区间</p>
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
          <p className="text-xs text-secondary-text">趋势 / 量比</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {formatNumber(item.trendStrength)} / {formatNumber(item.volumeRatio5d)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-foreground">入选原因</p>
          <ul className="mt-2 space-y-2 text-sm text-secondary-text">
            {item.reasons.length > 0 ? item.reasons.map((reason) => (
              <li key={reason} className="rounded-xl border border-border/50 bg-base/30 px-3 py-2">
                {reason}
              </li>
            )) : <li className="text-muted-text">暂无说明</li>}
          </ul>
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">风险提示</p>
          <ul className="mt-2 space-y-2 text-sm text-secondary-text">
            {item.risks.length > 0 ? item.risks.map((risk) => (
              <li key={risk} className="rounded-xl border border-border/50 bg-base/30 px-3 py-2">
                {risk}
              </li>
            )) : <li className="text-muted-text">暂无说明</li>}
          </ul>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 text-xs text-secondary-text">
        <span className="rounded-full border border-border/60 px-3 py-1">均线形态：{item.maAlignment}</span>
        <span className="rounded-full border border-border/60 px-3 py-1">MA5 偏离：{formatPercent(item.biasMa5)}</span>
        <span className="rounded-full border border-border/60 px-3 py-1">日线源：{formatSource(item.dailySource)}</span>
        <span className="rounded-full border border-border/60 px-3 py-1">实时源：{formatSource(item.realtimeSource)}</span>
      </div>
    </Card>
  );
};

const ExcludedList: React.FC<{ items: StockSelectionExcludedItem[] }> = ({ items }) => {
  if (items.length === 0) {
    return <EmptyState title="暂无排除项" description="所有已识别标的都进入了评估流程。" />;
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div key={`${item.stockCode ?? item.inputValue ?? 'excluded'}-${index}`} className="rounded-2xl border border-border/60 bg-base/35 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{item.stockCode || item.inputValue || '未知输入'}</span>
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
  const [stockInput, setStockInput] = useState(defaultDraft.stockInput);
  const [topN, setTopN] = useState(defaultDraft.topN);
  const [minScore, setMinScore] = useState(defaultDraft.minScore);
  const [days, setDays] = useState(defaultDraft.days);
  const [includeWatchlist, setIncludeWatchlist] = useState(defaultDraft.includeWatchlist);
  const [includeRealtime, setIncludeRealtime] = useState(defaultDraft.includeRealtime);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<SelectorHistoryRecord[]>([]);
  const [result, setResult] = useState<StockSelectionResponse | null>(null);
  const [error, setError] = useState<ParsedApiError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedCodes = useMemo(() => parseStockCodes(stockInput), [stockInput]);

  const currentDraft = useMemo<SelectorDraft>(() => ({
    stockInput,
    topN,
    minScore,
    days,
    includeWatchlist,
    includeRealtime,
  }), [days, includeRealtime, includeWatchlist, minScore, stockInput, topN]);

  useEffect(() => {
    document.title = '选股 - DSA';
  }, []);

  useEffect(() => {
    const draft = readSelectorDraft();
    setStockInput(draft.stockInput);
    setTopN(draft.topN);
    setMinScore(draft.minScore);
    setDays(draft.days);
    setIncludeWatchlist(draft.includeWatchlist);
    setIncludeRealtime(draft.includeRealtime);
    setHistoryRecords(readSelectorHistory());
    setDraftLoaded(true);
  }, []);

  useEffect(() => {
    if (!draftLoaded) {
      return;
    }

    writeSelectorDraft(currentDraft);
  }, [currentDraft, draftLoaded]);

  const applyDraft = (draft: SelectorDraft) => {
    setStockInput(draft.stockInput);
    setTopN(draft.topN);
    setMinScore(draft.minScore);
    setDays(draft.days);
    setIncludeWatchlist(draft.includeWatchlist);
    setIncludeRealtime(draft.includeRealtime);
  };

  const saveHistoryRecord = (draft: SelectorDraft) => {
    const normalizedInput = draft.stockInput.trim();
    const sameRecord = (record: SelectorHistoryRecord) =>
      record.stockInput.trim() === normalizedInput
      && record.topN === draft.topN
      && record.minScore === draft.minScore
      && record.days === draft.days
      && record.includeWatchlist === draft.includeWatchlist
      && record.includeRealtime === draft.includeRealtime;

    const nextRecord: SelectorHistoryRecord = {
      ...draft,
      id: `selector-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [
      nextRecord,
      ...historyRecords.filter((record) => !sameRecord(record)),
    ].slice(0, MAX_SELECTOR_HISTORY);

    setHistoryRecords(nextHistory);
    writeSelectorHistory(nextHistory);
  };

  const removeHistoryRecord = (recordId: string) => {
    const nextHistory = historyRecords.filter((record) => record.id !== recordId);
    setHistoryRecords(nextHistory);
    writeSelectorHistory(nextHistory);
  };

  const clearHistoryRecords = () => {
    setHistoryRecords([]);
    writeSelectorHistory([]);
  };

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
      saveHistoryRecord(currentDraft);
    } catch (err) {
      setError(getParsedApiError(err));
      setResult(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sourceLabel = result?.meta.source === 'watchlist' ? '当前自选股' : '手动输入';

  return (
    <AppPage className="selector-page">
      <PageHeader
        eyebrow="选股"
        title="选股"
        description="对股票池做一次快速初筛，按信号质量排序，只把更强的标的推进到后续深度分析。"
        actions={(
          <Button
            onClick={() => void handleRunSelector()}
            isLoading={isSubmitting}
            loadingText="运行中..."
            size="lg"
          >
            <Filter className="h-4 w-4" />
            开始选股
          </Button>
        )}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <SectionCard title="输入条件" subtitle="股票范围" className="h-fit">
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
                placeholder="输入股票代码或名称，支持逗号、空格或换行分隔。留空时回退到当前自选股。"
              />
              <p className="mt-2 text-xs text-secondary-text">
                已解析 {parsedCodes.length} 个唯一输入，支持 A 股、港股、美股代码和名称。
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="selector-top-n" className="mb-2 block text-sm font-medium text-foreground">返回数量</label>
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
                <label htmlFor="selector-min-score" className="mb-2 block text-sm font-medium text-foreground">最低评分</label>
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
                <label htmlFor="selector-days" className="mb-2 block text-sm font-medium text-foreground">回看天数</label>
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
                label="手动输入为空时使用当前自选股"
              />
              <Checkbox
                checked={includeRealtime}
                onChange={(event) => setIncludeRealtime(event.target.checked)}
                label="用实时行情字段补充候选标的"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">本地记录</p>
                  <p className="mt-1 text-xs text-secondary-text">自动保存当前草稿，执行选股后写入最近记录。</p>
                </div>
                {historyRecords.length > 0 ? (
                  <Button variant="ghost" size="xsm" onClick={clearHistoryRecords}>
                    <Trash2 className="h-3.5 w-3.5" />
                    清空
                  </Button>
                ) : null}
              </div>

              <div className={selectorRecordClassName}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Clock3 className="h-4 w-4 text-primary" />
                    当前草稿
                  </div>
                  <span className="text-xs text-secondary-text">刷新后保留</span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-secondary-text">
                  {stockInput.trim() || '当前没有手动输入，将按配置回退到自选股。'}
                </p>
              </div>

              {historyRecords.length > 0 ? historyRecords.map((record) => {
                const recordCodes = parseStockCodes(record.stockInput);
                return (
                  <div key={record.id} className={selectorRecordClassName}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <History className="h-4 w-4 text-primary" />
                          <span>{recordCodes.length > 0 ? `${recordCodes.length} 个标的` : '使用当前自选股'}</span>
                        </div>
                        <p className="mt-1 text-xs text-secondary-text">
                          {formatHistoryTime(record.createdAt)} · 前 {record.topN} · 最低分 {record.minScore} · 回看 {record.days} 天
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="xsm" onClick={() => applyDraft(record)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          恢复
                        </Button>
                        <Button variant="ghost" size="xsm" onClick={() => removeHistoryRecord(record.id)} aria-label={`删除记录 ${record.id}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-2 line-clamp-2 break-all text-sm text-secondary-text">
                      {record.stockInput.trim() || '手动输入为空'}
                    </p>
                  </div>
                );
              }) : (
                <div className={selectorRecordClassName}>
                  <p className="text-sm text-secondary-text">还没有最近记录。首次运行后会保留最近几次股票池输入。</p>
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        <div className="space-y-6">
          {error ? <ApiErrorAlert error={error} /> : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="股票来源" value={sourceLabel} hint="手动输入为空时自动回退到自选股" icon={<Layers3 className="h-5 w-5" />} />
            <StatCard label="已识别" value={result?.meta.resolvedCount ?? 0} hint={`请求 ${result?.meta.requestedCount ?? parsedCodes.length}`} icon={<Target className="h-5 w-5" />} tone="primary" />
            <StatCard label="已评估" value={result?.meta.evaluatedCount ?? 0} hint={`排除 ${result?.meta.excludedCount ?? 0}`} icon={<Gauge className="h-5 w-5" />} tone="warning" />
            <StatCard label="候选数" value={result?.meta.candidateCount ?? 0} hint={`阈值 ${result?.meta.minScore ?? minScore} / 前 ${result?.meta.topN ?? topN}`} icon={<Filter className="h-5 w-5" />} tone="success" />
          </div>

          <SectionCard title="候选清单" subtitle="按评分排序">
            {result?.items.length ? (
              <div className="grid gap-4 2xl:grid-cols-2">
                {result.items.map((item) => (
                  <CandidateCard key={item.stockCode} item={item} />
                ))}
              </div>
            ) : (
              <EmptyState
                title="暂无候选结果"
                description={result ? '本次没有产出高于阈值的标的，可以尝试降低评分门槛或扩大股票范围。' : '填写选股条件后运行，结果会显示在这里。'}
              />
            )}
          </SectionCard>

          <SectionCard title="排除原因" subtitle="未入选说明">
            <ExcludedList items={result?.excluded ?? []} />
          </SectionCard>
        </div>
      </div>
    </AppPage>
  );
};

export default SelectorPage;
