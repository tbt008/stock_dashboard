import type React from 'react';
import { Button, InlineAlert, ScrollArea } from '../common';
import { DashboardPanelHeader, DashboardStateBlock } from '../dashboard';
import { truncateStockName } from '../../utils/stockName';
import type { WatchlistDisplayItem } from '../../utils/watchlist';

interface WatchlistPanelProps {
  items: WatchlistDisplayItem[];
  isLoading: boolean;
  isSaving: boolean;
  error?: string | null;
  onAnalyze: (item: WatchlistDisplayItem) => void;
  onDelete: (item: WatchlistDisplayItem) => void;
  className?: string;
}

export const WatchlistPanel: React.FC<WatchlistPanelProps> = ({
  items,
  isLoading,
  isSaving,
  error,
  onAnalyze,
  onDelete,
  className = '',
}) => {
  return (
    <aside className={`glass-card overflow-hidden flex flex-col ${className}`}>
      <ScrollArea viewportClassName="p-4" testId="home-watchlist-scroll">
        <div className="mb-4 space-y-3">
          <DashboardPanelHeader
            className="mb-1"
            title="自选股"
            titleClassName="text-sm font-medium"
            leading={(
              <svg className="h-4 w-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M12 5v14" />
              </svg>
            )}
            headingClassName="items-center"
            actions={<span className="text-[11px] text-secondary-text">共 {items.length} 只</span>}
          />
          {error ? (
            <InlineAlert
              variant="warning"
              title="自选股同步失败"
              message={error}
              className="rounded-xl px-3 py-2 text-xs shadow-none"
            />
          ) : null}
        </div>

        {isLoading ? (
          <DashboardStateBlock title="加载自选股中..." loading compact />
        ) : items.length === 0 ? (
          <DashboardStateBlock
            title="暂无自选股"
            description="把搜索到的股票加入这里，后续可直接分析或删除。"
            icon={(
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 12h14M12 5v14" />
              </svg>
            )}
          />
        ) : (
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.stockCode}
                className="rounded-2xl border border-subtle bg-surface/70 px-3 py-3 shadow-soft-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {item.stockName ? truncateStockName(item.stockName) : item.displayCode}
                    </div>
                    <div className="mt-1 text-xs text-secondary-text">{item.displayCode}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="home-action-ai"
                      size="xsm"
                      disabled={isSaving}
                      onClick={() => onAnalyze(item)}
                    >
                      分析
                    </Button>
                    <Button
                      variant="danger-subtle"
                      size="xsm"
                      disabled={isSaving}
                      onClick={() => onDelete(item)}
                    >
                      删除
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
    </aside>
  );
};
