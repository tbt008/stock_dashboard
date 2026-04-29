import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import { getParsedApiError } from '../../api/error';
import { stocksApi, type ExtractItem } from '../../api/stocks';
import { watchlistApi } from '../../api/watchlist';
import { Badge, Button, InlineAlert } from '../common';

const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const IMG_MAX = 5 * 1024 * 1024;
const FILE_MAX = 2 * 1024 * 1024;
const TEXT_MAX = 100 * 1024;

interface IntelligentImportProps {
  stockListValue: string;
  configVersion: string;
  maskToken: string;
  onMerged: (newValue: string) => void | Promise<void>;
  disabled?: boolean;
}

type ItemWithChecked = ExtractItem & { id: string; checked: boolean };

function createItemId(seed: string) {
  return `${seed}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getConfidenceMeta(confidence: 'high' | 'medium' | 'low') {
  if (confidence === 'high') {
    return { label: '高', badge: 'success' as const };
  }
  if (confidence === 'low') {
    return { label: '低', badge: 'warning' as const };
  }
  return { label: '中', badge: 'default' as const };
}

function normalizeConfidence(confidence?: string | null): 'high' | 'medium' | 'low' {
  if (confidence === 'high' || confidence === 'low' || confidence === 'medium') {
    return confidence;
  }
  return 'medium';
}

function mergeItems(prev: ItemWithChecked[], nextItems: ExtractItem[]): ItemWithChecked[] {
  const byCode = new Map<string, ItemWithChecked>();
  const failed: ItemWithChecked[] = [];
  const confidenceWeight: Record<'high' | 'medium' | 'low', number> = {
    high: 3,
    medium: 2,
    low: 1,
  };

  for (const item of prev) {
    if (!item.code) {
      failed.push(item);
      continue;
    }
    byCode.set(item.code, item);
  }

  for (const item of nextItems) {
    const confidence = normalizeConfidence(item.confidence);
    if (!item.code) {
      failed.push({
        ...item,
        confidence,
        id: createItemId('failed'),
        checked: false,
      });
      continue;
    }

    const existing = byCode.get(item.code);
    if (!existing) {
      byCode.set(item.code, {
        ...item,
        confidence,
        id: createItemId(item.code),
        checked: confidence === 'high',
      });
      continue;
    }

    const existingConfidence = normalizeConfidence(existing.confidence);
    const shouldUpgrade = confidenceWeight[confidence] > confidenceWeight[existingConfidence];
    byCode.set(item.code, {
      ...existing,
      name: existing.name || item.name,
      confidence: shouldUpgrade ? confidence : existingConfidence,
      checked: shouldUpgrade ? confidence === 'high' || existing.checked : existing.checked,
    });
  }

  return [...byCode.values(), ...failed];
}

function getFileExtension(name: string) {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

export const IntelligentImport: React.FC<IntelligentImportProps> = ({
  stockListValue,
  configVersion,
  onMerged,
  disabled = false,
}) => {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<ItemWithChecked[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const parseCurrentList = useCallback(() => {
    return stockListValue
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }, [stockListValue]);

  const addItems = useCallback((nextItems: ExtractItem[]) => {
    setItems((prev) => mergeItems(prev, nextItems));
  }, []);

  const openFilePicker = (ref: React.RefObject<HTMLInputElement | null>) => {
    if (disabled || isParsing) {
      return;
    }
    ref.current?.click();
  };

  const handleParsedResult = useCallback((response: { items?: ExtractItem[]; codes: string[] }) => {
    const nextItems =
      response.items && response.items.length > 0
        ? response.items
        : response.codes.map((code) => ({ code, name: null, confidence: 'medium' }));
    addItems(nextItems);
  }, [addItems]);

  const parseImage = useCallback(async (file: File) => {
    const ext = getFileExtension(file.name);
    if (!IMG_EXT.includes(ext)) {
      setError('不支持的图片格式');
      return;
    }
    if (file.size > IMG_MAX) {
      setError('图片大小不能超过 5MB');
      return;
    }

    setIsParsing(true);
    setError(null);
    try {
      const response = await stocksApi.extractFromImage(file);
      handleParsedResult(response);
    } catch (e) {
      const parsed = getParsedApiError(e);
      setError(parsed.message || '图片识别失败');
    } finally {
      setIsParsing(false);
    }
  }, [handleParsedResult]);

  const parseImportFile = useCallback(async (file: File) => {
    if (file.size > FILE_MAX) {
      setError('文件大小不能超过 2MB');
      return;
    }

    setIsParsing(true);
    setError(null);
    try {
      const response = await stocksApi.parseImport(file);
      handleParsedResult(response);
    } catch (e) {
      const parsed = getParsedApiError(e);
      setError(parsed.message || '文件解析失败');
    } finally {
      setIsParsing(false);
    }
  }, [handleParsedResult]);

  const parseText = useCallback(async () => {
    if (!pasteText.trim()) {
      setError('请先粘贴文本再解析');
      return;
    }
    if (pasteText.length > TEXT_MAX) {
      setError('粘贴文本不能超过 100KB');
      return;
    }

    setIsParsing(true);
    setError(null);
    try {
      const response = await stocksApi.parseImport(undefined, pasteText.trim());
      handleParsedResult(response);
    } catch (e) {
      const parsed = getParsedApiError(e);
      setError(parsed.message || '文本解析失败');
    } finally {
      setIsParsing(false);
    }
  }, [handleParsedResult, pasteText]);

  const onDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);

    if (disabled || isParsing) {
      return;
    }

    const file = event.dataTransfer.files?.[0];
    if (!file) {
      return;
    }

    const ext = getFileExtension(file.name);
    if (IMG_EXT.includes(ext)) {
      void parseImage(file);
    } else {
      void parseImportFile(file);
    }
  }, [disabled, isParsing, parseImage, parseImportFile]);

  const toggleChecked = useCallback((id: string) => {
    setItems((prev) => prev.map((item) => (
      item.id === id ? { ...item, checked: !item.checked } : item
    )));
  }, []);

  const toggleAll = useCallback((checked: boolean) => {
    setItems((prev) => prev.map((item) => (
      item.code ? { ...item, checked } : item
    )));
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
    setPasteText('');
    setError(null);
  }, []);

  const mergeToWatchlist = useCallback(async () => {
    const toMerge = items.filter((item) => item.checked && item.code).map((item) => item.code!);
    if (toMerge.length === 0) {
      return;
    }
    if (!configVersion) {
      setError('请先加载配置后再合并');
      return;
    }

    const current = parseCurrentList();
    const merged = [...new Set([...current, ...toMerge])];
    const value = merged.join(',');

    setIsMerging(true);
    setError(null);
    try {
      await Promise.all(merged.map(async (stockCode) => watchlistApi.add(stockCode)));
      setItems([]);
      setPasteText('');
      await onMerged(value);
    } catch (e) {
      const parsed = getParsedApiError(e);
      setError(parsed.message || (e instanceof Error ? e.message : '合并自选股失败'));
    } finally {
      setIsMerging(false);
    }
  }, [items, configVersion, onMerged, parseCurrentList]);

  const validCount = items.filter((item) => item.code).length;
  const checkedCount = items.filter((item) => item.checked && item.code).length;

  return (
    <div className="space-y-4">
      <div className="settings-surface-panel settings-border-strong rounded-xl border p-4 shadow-soft-card">
        <p className="text-sm font-medium text-foreground">支持图片、文件和粘贴文本导入</p>
        <p className="mt-1 text-xs leading-5 text-secondary-text">
          先解析股票代码并核对结果，再把勾选项合并到自选股。
        </p>
      </div>

      <div
        onDrop={onDrop}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setIsDragging(false);
        }}
        className={`flex min-h-[96px] flex-col gap-4 rounded-xl border border-dashed p-4 transition-colors ${
          isDragging ? 'settings-drag-active' : 'settings-border-strong settings-surface-overlay-soft'
        } ${disabled || isParsing ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="settings-secondary"
            disabled={disabled || isParsing}
            onClick={() => openFilePicker(imageInputRef)}
          >
            选择图片
          </Button>
          <Button
            type="button"
            variant="settings-secondary"
            disabled={disabled || isParsing}
            onClick={() => openFilePicker(fileInputRef)}
          >
            选择文件
          </Button>
          <Button
            type="button"
            variant="settings-secondary"
            disabled={disabled || isParsing || !pasteText.trim()}
            onClick={() => void parseText()}
          >
            {isParsing ? '解析中...' : '解析文本'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={disabled || isParsing || (items.length === 0 && !pasteText)}
            onClick={clearAll}
          >
            清空
          </Button>
        </div>

        <p className="text-xs text-secondary-text">
          可拖拽文件到此处，或在下方粘贴原始文本。
        </p>

        <textarea
          className="input-surface input-focus-glow min-h-[120px] w-full rounded-xl border bg-transparent px-4 py-3 text-sm transition-all focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          placeholder="粘贴股票代码、表格行或 OCR 文本..."
          value={pasteText}
          disabled={disabled || isParsing}
          onChange={(event) => setPasteText(event.target.value)}
        />

        <input
          ref={imageInputRef}
          type="file"
          accept={IMG_EXT.join(',')}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void parseImage(file);
            }
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls,.txt"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void parseImportFile(file);
            }
          }}
        />
      </div>

      {error ? (
        <InlineAlert
          variant="danger"
          title="导入错误"
          message={error}
        />
      ) : null}

      {items.length > 0 ? (
        <div className="space-y-4 rounded-xl border settings-border bg-card/80 p-4 shadow-soft-card">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info" size="sm">
              {validCount} 条有效
            </Badge>
            <Badge variant="default" size="sm">
              已选 {checkedCount} 条
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || validCount === 0}
              onClick={() => toggleAll(true)}
            >
              全选
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || validCount === 0}
              onClick={() => toggleAll(false)}
            >
              取消全选
            </Button>
          </div>

          <div className="space-y-2">
            {items.map((item) => {
              const confidence = normalizeConfidence(item.confidence);
              const confidenceMeta = getConfidenceMeta(confidence);
              return (
                <div
                  key={item.id}
                  className="flex items-center gap-3 rounded-xl border settings-border bg-background/30 px-3 py-3"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggleChecked(item.id)}
                    disabled={!item.code || disabled}
                    className="settings-input-checkbox h-4 w-4 rounded border-border/70 bg-base"
                  />
                  <div className="min-w-0 flex-1">
                    <div className={item.code ? 'font-medium text-foreground' : 'font-medium text-danger'}>
                      {item.code || '解析失败'}
                    </div>
                    {item.name ? <div className="text-xs text-secondary-text">{item.name}</div> : null}
                  </div>
                  <Badge variant={confidenceMeta.badge} size="sm">
                    {confidenceMeta.label}
                  </Badge>
                  <button
                    type="button"
                    className="text-secondary-text transition-colors hover:text-foreground"
                    onClick={() => removeItem(item.id)}
                    disabled={disabled}
                  >
                    删除
                  </button>
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="primary"
            className="mt-2"
            onClick={() => void mergeToWatchlist()}
            disabled={disabled || isMerging || checkedCount === 0}
          >
            {isMerging ? '保存中...' : '合并到自选股'}
          </Button>
        </div>
      ) : null}
    </div>
  );
};
