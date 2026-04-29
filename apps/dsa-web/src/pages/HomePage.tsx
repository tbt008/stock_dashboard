import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiErrorAlert, ConfirmDialog, Button, EmptyState, InlineAlert } from '../components/common';
import { DashboardStateBlock } from '../components/dashboard';
import { StockAutocomplete } from '../components/StockAutocomplete';
import { HistoryList } from '../components/history';
import { ReportMarkdown, ReportSummary } from '../components/report';
import { TaskPanel } from '../components/tasks';
import { WatchlistPanel } from '../components/watchlist';
import { useDashboardLifecycle, useHomeDashboardState } from '../hooks';
import { useStockIndex } from '../hooks/useStockIndex';
import { getReportText, normalizeReportLanguage } from '../utils/reportLanguage';
import { resolveWatchlistCandidate, resolveWatchlistDisplayItem } from '../utils/watchlist';

const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const {
    query,
    inputError,
    duplicateError,
    error,
    isAnalyzing,
    historyItems,
    selectedHistoryIds,
    isDeletingHistory,
    isLoadingHistory,
    isLoadingMore,
    hasMore,
    selectedReport,
    isLoadingReport,
    activeTasks,
    markdownDrawerOpen,
    watchlistCodes,
    isLoadingWatchlist,
    isSavingWatchlist,
    watchlistError,
    setQuery,
    clearError,
    clearWatchlistError,
    setWatchlistError,
    loadInitialHistory,
    loadWatchlist,
    addWatchlistCode,
    removeWatchlistCode,
    refreshHistory,
    loadMoreHistory,
    selectHistoryItem,
    toggleHistorySelection,
    toggleSelectAllVisible,
    deleteSelectedHistory,
    submitAnalysis,
    notify,
    setNotify,
    syncTaskCreated,
    syncTaskUpdated,
    syncTaskFailed,
    removeTask,
    openMarkdownDrawer,
    closeMarkdownDrawer,
    selectedIds,
  } = useHomeDashboardState();
  const { index: stockIndex } = useStockIndex();

  useEffect(() => {
    document.title = 'Analysis - DSA';
  }, []);

  useEffect(() => {
    void loadWatchlist();
  }, [loadWatchlist]);

  const reportLanguage = normalizeReportLanguage(selectedReport?.meta.reportLanguage);
  const reportText = getReportText(reportLanguage);

  useDashboardLifecycle({
    loadInitialHistory,
    refreshHistory,
    syncTaskCreated,
    syncTaskUpdated,
    syncTaskFailed,
    removeTask,
  });

  const handleHistoryItemClick = useCallback((recordId: number) => {
    void selectHistoryItem(recordId);
    setSidebarOpen(false);
  }, [selectHistoryItem]);

  const handleSubmitAnalysis = useCallback(
    (
      stockCode?: string,
      stockName?: string,
      selectionSource?: 'manual' | 'autocomplete' | 'import' | 'image',
    ) => {
      void submitAnalysis({
        stockCode,
        stockName,
        originalQuery: query,
        selectionSource: selectionSource ?? 'manual',
      });
    },
    [query, submitAnalysis],
  );

  const handleAskFollowUp = useCallback(() => {
    if (selectedReport?.meta.id === undefined) {
      return;
    }

    const code = selectedReport.meta.stockCode;
    const name = selectedReport.meta.stockName;
    const rid = selectedReport.meta.id;
    navigate(`/chat?stock=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}&recordId=${rid}`);
  }, [navigate, selectedReport]);

  const handleDeleteSelectedHistory = useCallback(() => {
    void deleteSelectedHistory();
    setShowDeleteConfirm(false);
  }, [deleteSelectedHistory]);

  const handleAddWatchlist = useCallback(() => {
    const candidate = resolveWatchlistCandidate(query, stockIndex);
    if (!candidate) {
      setWatchlistError('Enter a valid symbol first, or choose one from autocomplete before adding it to the watchlist.');
      return;
    }

    clearWatchlistError();
    void addWatchlistCode(candidate.stockCode);
  }, [addWatchlistCode, clearWatchlistError, query, setWatchlistError, stockIndex]);

  const handleAnalyzeWatchlistItem = useCallback((stockCode: string, stockName?: string) => {
    void submitAnalysis({
      stockCode,
      stockName,
      originalQuery: stockName || stockCode,
      selectionSource: 'manual',
    });
  }, [submitAnalysis]);

  const watchlistItems = useMemo(
    () => watchlistCodes.map((stockCode) => resolveWatchlistDisplayItem(stockCode, stockIndex)),
    [stockIndex, watchlistCodes],
  );
  const watchlistCodeSet = useMemo(
    () => new Set(watchlistCodes.map((stockCode) => stockCode.trim().toUpperCase())),
    [watchlistCodes],
  );

  const watchlistContent = useMemo(
    () => (
      <WatchlistPanel
        items={watchlistItems}
        isLoading={isLoadingWatchlist}
        isSaving={isSavingWatchlist}
        error={watchlistError}
        onAnalyze={(item) => handleAnalyzeWatchlistItem(item.stockCode, item.stockName)}
        onDelete={(item) => void removeWatchlistCode(item.stockCode)}
        className="flex-1 overflow-hidden"
      />
    ),
    [
      handleAnalyzeWatchlistItem,
      isLoadingWatchlist,
      isSavingWatchlist,
      removeWatchlistCode,
      watchlistError,
      watchlistItems,
    ],
  );

  const handleAddHistoryItemToWatchlist = useCallback((stockCode: string) => {
    clearWatchlistError();
    void addWatchlistCode(stockCode);
  }, [addWatchlistCode, clearWatchlistError]);

  const sidebarContent = useMemo(
    () => (
      <div className="flex min-h-0 h-full flex-col gap-3 overflow-hidden">
        <TaskPanel tasks={activeTasks} />
        <HistoryList
          items={historyItems}
          isLoading={isLoadingHistory}
          isLoadingMore={isLoadingMore}
          hasMore={hasMore}
          selectedId={selectedReport?.meta.id}
          selectedIds={selectedIds}
          isDeleting={isDeletingHistory}
          onItemClick={handleHistoryItemClick}
          onLoadMore={() => void loadMoreHistory()}
          onToggleItemSelection={toggleHistorySelection}
          onToggleSelectAll={toggleSelectAllVisible}
          onDeleteSelected={() => setShowDeleteConfirm(true)}
          onAddToWatchlist={handleAddHistoryItemToWatchlist}
          watchlistCodes={watchlistCodeSet}
          isSavingWatchlist={isSavingWatchlist}
          className="flex-1 overflow-hidden"
        />
      </div>
    ),
    [
      activeTasks,
      hasMore,
      historyItems,
      handleAddHistoryItemToWatchlist,
      isDeletingHistory,
      isLoadingHistory,
      isLoadingMore,
      isSavingWatchlist,
      handleHistoryItemClick,
      loadMoreHistory,
      selectedIds,
      selectedReport?.meta.id,
      toggleHistorySelection,
      toggleSelectAllVisible,
      watchlistCodeSet,
    ],
  );

  return (
    <div
      data-testid="home-dashboard"
      className="home-workspace flex h-[calc(100vh-5rem)] w-full flex-col gap-3 overflow-hidden md:flex-row sm:h-[calc(100vh-5.5rem)] lg:h-[calc(100vh-2rem)]"
    >
      <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col">
        <header className="flex min-w-0 flex-shrink-0 items-center overflow-hidden rounded-[1.5rem] border border-border/70 bg-card/84 px-3 py-3 shadow-soft-card md:px-4 md:py-4">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 md:flex-nowrap">
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden -ml-1 flex-shrink-0 rounded-lg p-1.5 text-secondary-text transition-colors hover:bg-hover hover:text-foreground"
              aria-label="Open side panels"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div className="relative min-w-0 flex-1">
              <StockAutocomplete
                value={query}
                onChange={setQuery}
                onSubmit={(stockCode, stockName, selectionSource) => {
                  handleSubmitAnalysis(stockCode, stockName, selectionSource);
                }}
                placeholder="Search a symbol or company name, for example 600519, 腾讯控股, AAPL"
                disabled={isAnalyzing}
                className={inputError ? 'border-danger/50' : undefined}
              />
            </div>
            <Button
              variant="secondary"
              size="md"
              onClick={handleAddWatchlist}
              disabled={!query || isSavingWatchlist}
              className="h-10 flex-shrink-0 whitespace-nowrap"
            >
              Watchlist
            </Button>
            <label className="flex h-10 flex-shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-subtle bg-surface/60 px-3 text-xs text-secondary-text select-none transition-colors hover:border-subtle-hover hover:text-foreground">
              <input
                type="checkbox"
                checked={notify}
                onChange={(e) => setNotify(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border accent-primary"
              />
              Notify
            </label>
            <button
              type="button"
              onClick={() => handleSubmitAnalysis()}
              disabled={!query || isAnalyzing}
              className="btn-primary flex h-10 flex-shrink-0 items-center gap-1.5 whitespace-nowrap"
            >
              {isAnalyzing ? (
                <>
                  <svg className="h-3.5 w-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Running
                </>
              ) : (
                'Analyze'
              )}
            </button>
          </div>
        </header>

        {inputError || duplicateError ? (
          <div className="px-3 pb-2 md:px-4">
            {inputError ? (
              <InlineAlert
                variant="danger"
                title="Input issue"
                message={inputError}
                className="rounded-xl px-3 py-2 text-xs shadow-none"
              />
            ) : null}
            {!inputError && duplicateError ? (
              <InlineAlert
                variant="warning"
                title="Task already exists"
                message={duplicateError}
                className="rounded-xl px-3 py-2 text-xs shadow-none"
              />
            ) : null}
          </div>
        ) : null}

        {!inputError && !duplicateError && watchlistError ? (
          <div className="px-3 pb-2 md:px-4">
            <InlineAlert
              variant="warning"
              title="Watchlist update blocked"
              message={watchlistError}
              className="rounded-xl px-3 py-2 text-xs shadow-none"
            />
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="hidden min-h-0 w-64 shrink-0 flex-col overflow-hidden pl-4 pb-4 lg:flex">
            {watchlistContent}
          </div>
          <div className="hidden min-h-0 w-64 shrink-0 flex-col overflow-hidden pl-4 pb-4 md:flex lg:w-72">
            {sidebarContent}
          </div>

          {sidebarOpen ? (
            <div className="fixed inset-0 z-40 md:hidden" onClick={() => setSidebarOpen(false)}>
              <div className="page-drawer-overlay absolute inset-0" />
              <div
                className="dashboard-card absolute bottom-0 left-0 top-0 flex w-72 flex-col overflow-hidden !rounded-none !rounded-r-[1.35rem] border-r border-border/70 bg-card/92 p-3 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                  {watchlistContent}
                  {sidebarContent}
                </div>
              </div>
            </div>
          ) : null}

          <section className="flex-1 min-w-0 min-h-0 overflow-x-auto overflow-y-auto rounded-[1.6rem] border border-border/70 bg-card/82 px-2 pb-4 pt-3 shadow-soft-card md:px-3 touch-pan-y">
            {error ? (
              <ApiErrorAlert
                error={error}
                className="mb-3"
                onDismiss={clearError}
              />
            ) : null}

            {isLoadingReport ? (
              <div className="flex h-full flex-col items-center justify-center">
                <DashboardStateBlock title="Loading report..." loading />
              </div>
            ) : selectedReport ? (
              <div className="w-full space-y-4 pb-8">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="home-action-ai"
                    size="sm"
                    disabled={selectedReport.meta.id === undefined}
                    onClick={handleAskFollowUp}
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                    Ask AI
                  </Button>
                  <Button
                    variant="home-action-ai"
                    size="sm"
                    disabled={selectedReport.meta.id === undefined}
                    onClick={openMarkdownDrawer}
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    {reportText.fullReport}
                  </Button>
                </div>
                <ReportSummary data={selectedReport} isHistory />
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  title="Start an analysis"
                  description="Search a symbol to run a new report, or open a previous report from the side rail."
                  className="max-w-xl border-dashed"
                  icon={(
                    <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                  )}
                />
              </div>
            )}
          </section>
        </div>
      </div>

      {markdownDrawerOpen && selectedReport?.meta.id ? (
        <ReportMarkdown
          recordId={selectedReport.meta.id}
          stockName={selectedReport.meta.stockName || ''}
          stockCode={selectedReport.meta.stockCode}
          reportLanguage={reportLanguage}
          onClose={closeMarkdownDrawer}
        />
      ) : null}

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        title="Delete history"
        message={
          selectedHistoryIds.length === 1
            ? 'Delete the selected report history item? This cannot be undone.'
            : `Delete ${selectedHistoryIds.length} selected history items? This cannot be undone.`
        }
        confirmText={isDeletingHistory ? 'Deleting...' : 'Delete'}
        cancelText="Cancel"
        isDanger={true}
        onConfirm={handleDeleteSelectedHistory}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
};

export default HomePage;
