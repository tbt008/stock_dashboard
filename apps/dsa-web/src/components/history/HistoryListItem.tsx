import type React from 'react';
import { Badge, Button } from '../common';
import type { HistoryItem } from '../../types/analysis';
import { getSentimentColor } from '../../types/analysis';
import { formatDateTime } from '../../utils/format';
import { truncateStockName, isStockNameTruncated } from '../../utils/stockName';

interface HistoryListItemProps {
  item: HistoryItem;
  isViewing: boolean; // Indicates if this report is currently being viewed in the right panel
  isChecked: boolean; // Indicates if the checkbox is checked for bulk operations
  isDeleting: boolean;
  isWatchlisted: boolean;
  isSavingWatchlist: boolean;
  onToggleChecked: (recordId: number) => void;
  onClick: (recordId: number) => void;
  onAddToWatchlist?: (stockCode: string) => void;
}

const getOperationBadgeLabel = (advice?: string) => {
  const normalized = advice?.trim();
  if (!normalized) {
    return '情绪';
  }
  if (normalized.includes('减仓')) {
    return '减仓';
  }
  if (normalized.includes('卖')) {
    return '卖出';
  }
  if (normalized.includes('观望') || normalized.includes('等待')) {
    return '观望';
  }
  if (normalized.includes('买') || normalized.includes('布局')) {
    return '买入';
  }
  return normalized.split(/[，。；、\s]/)[0] || '建议';
};

export const HistoryListItem: React.FC<HistoryListItemProps> = ({
  item,
  isViewing,
  isChecked,
  isDeleting,
  isWatchlisted,
  isSavingWatchlist,
  onToggleChecked,
  onClick,
  onAddToWatchlist,
}) => {
  const sentimentColor = item.sentimentScore !== undefined ? getSentimentColor(item.sentimentScore) : null;
  const stockName = item.stockName || item.stockCode;
  const isTruncated = isStockNameTruncated(stockName);
  const normalizedStockCode = item.stockCode.trim().toUpperCase();

  return (
    <div className="flex items-start gap-2 group">
      <div className="pt-5">
        <input
          type="checkbox"
          checked={isChecked}
          onChange={() => onToggleChecked(item.id)}
          disabled={isDeleting}
          className="h-3.5 w-3.5 cursor-pointer rounded border-subtle-hover bg-transparent accent-primary focus:ring-primary/30 disabled:opacity-50"
        />
      </div>
      <div className={`home-history-item flex-1 p-2.5 ${isViewing ? 'home-history-item-selected' : ''}`}>
        <div className="relative z-10 flex items-start gap-2">
          <button
            type="button"
            onClick={() => onClick(item.id)}
            className="group/item flex min-w-0 flex-1 items-center gap-2.5 text-left"
            aria-label={`查看 ${stockName} 历史分析`}
          >
            {sentimentColor && (
              <div
                className="h-8 w-1 flex-shrink-0 rounded-full"
                style={{
                  backgroundColor: sentimentColor,
                  boxShadow: `0 0 10px ${sentimentColor}40`,
                }}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                <div className="min-w-0 flex-1">
                  <span className="truncate text-sm font-semibold text-foreground tracking-tight">
                    <span className="group-hover/item:hidden">
                      {truncateStockName(stockName)}
                    </span>
                    <span className="hidden group-hover/item:inline">
                      {stockName}
                    </span>
                  </span>
                </div>
                {sentimentColor && (
                  <Badge
                    variant="default"
                    size="sm"
                    className={`home-history-sentiment-badge shrink-0 shadow-none text-[11px] font-semibold leading-none transition-opacity duration-200${isTruncated ? ' group-hover/item:opacity-80' : ''}`}
                    style={{
                      color: sentimentColor,
                      borderColor: `${sentimentColor}30`,
                      backgroundColor: `${sentimentColor}10`,
                    }}
                  >
                    {getOperationBadgeLabel(item.operationAdvice)} {item.sentimentScore}
                  </Badge>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 pr-1">
                <span className="text-[11px] text-secondary-text font-mono">
                  {item.stockCode}
                </span>
                <span className="h-1 w-1 rounded-full bg-subtle-hover" />
                <span className="text-[11px] text-muted-text">
                  {formatDateTime(item.createdAt)}
                </span>
              </div>
            </div>
          </button>

          <Button
            variant={isWatchlisted ? 'secondary' : 'home-action-ai'}
            size="xsm"
            disabled={isWatchlisted || isDeleting || isSavingWatchlist}
            isLoading={!isWatchlisted && isSavingWatchlist}
            loadingText="添加中"
            onClick={() => onAddToWatchlist?.(normalizedStockCode)}
            className="history-watchlist-button mt-0.5 shrink-0 self-start rounded-xl px-2.5 text-[11px] font-semibold"
            aria-label={isWatchlisted ? `${stockName} 已在自选` : `加入自选 ${stockName}`}
          >
            {isWatchlisted ? '已自选' : '加自选'}
          </Button>
        </div>
      </div>
    </div>
  );
};
