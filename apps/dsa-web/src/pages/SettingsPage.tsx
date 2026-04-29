import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, PencilLine } from 'lucide-react';
import { useAuth, useSystemConfig } from '../hooks';
import { createParsedApiError, getParsedApiError, type ParsedApiError } from '../api/error';
import { systemConfigApi } from '../api/systemConfig';
import { ApiErrorAlert, Badge, Button, Card, ConfirmDialog, EmptyState, Select } from '../components/common';
import {
  AuthSettingsCard,
  ChangePasswordCard,
  IntelligentImport,
  LLMChannelEditor,
  SettingsCategoryNav,
  SettingsAlert,
  SettingsField,
  SettingsLoading,
  SettingsSectionCard,
} from '../components/settings';
import { WEB_BUILD_INFO } from '../utils/constants';
import { getCategoryDescriptionZh, getCategoryTitleZh } from '../utils/systemConfigI18n';
import type { SystemConfigCategory } from '../types/systemConfig';
import { cn } from '../utils/cn';

type DesktopWindow = Window & {
  dsaDesktop?: {
    version?: string;
  };
};

type SettingsWorkspaceId = 'overview' | 'auth' | 'build' | 'desktop-backup' | 'smart-import' | 'llm' | 'password' | 'fields';

function formatDesktopEnvFilename() {
  const now = new Date();
  const pad = (value: number) => value.toString().padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `dsa-desktop-env_${date}_${time}.env`;
}

const SettingsPage: React.FC = () => {
  const { passwordChangeable } = useAuth();
  const [desktopActionError, setDesktopActionError] = useState<ParsedApiError | null>(null);
  const [desktopActionSuccess, setDesktopActionSuccess] = useState('');
  const [isExportingEnv, setIsExportingEnv] = useState(false);
  const [isImportingEnv, setIsImportingEnv] = useState(false);
  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<SettingsWorkspaceId>('overview');
  const desktopImportRef = useRef<HTMLInputElement | null>(null);
  const isDesktopRuntime = typeof window !== 'undefined' && Boolean((window as DesktopWindow).dsaDesktop);

  useEffect(() => {
    document.title = '系统设置 - DSA';
  }, []);

  const {
    categories,
    itemsByCategory,
    issueByKey,
    activeCategory,
    setActiveCategory,
    hasDirty,
    dirtyCount,
    toast,
    clearToast,
    isLoading,
    isSaving,
    loadError,
    saveError,
    retryAction,
    load,
    retry,
    save,
    resetDraft,
    setDraftValue,
    refreshAfterExternalSave,
    configVersion,
    maskToken,
  } = useSystemConfig();

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = window.setTimeout(() => {
      clearToast();
    }, 3200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [clearToast, toast]);

  const rawActiveItems = itemsByCategory[activeCategory] || [];
  const rawActiveItemMap = new Map(rawActiveItems.map((item) => [item.key, String(item.value ?? '')]));
  const hasConfiguredChannels = Boolean((rawActiveItemMap.get('LLM_CHANNELS') || '').trim());
  const hasLitellmConfig = Boolean((rawActiveItemMap.get('LITELLM_CONFIG') || '').trim());

  const LLM_CHANNEL_KEY_RE = /^LLM_[A-Z0-9]+_(PROTOCOL|BASE_URL|API_KEY|API_KEYS|MODELS|EXTRA_HEADERS|ENABLED)$/;
  const AI_MODEL_HIDDEN_KEYS = new Set([
    'LLM_CHANNELS',
    'LLM_TEMPERATURE',
    'LITELLM_MODEL',
    'AGENT_LITELLM_MODEL',
    'LITELLM_FALLBACK_MODELS',
    'AIHUBMIX_KEY',
    'DEEPSEEK_API_KEY',
    'DEEPSEEK_API_KEYS',
    'GEMINI_API_KEY',
    'GEMINI_API_KEYS',
    'GEMINI_MODEL',
    'GEMINI_MODEL_FALLBACK',
    'GEMINI_TEMPERATURE',
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_API_KEYS',
    'ANTHROPIC_MODEL',
    'ANTHROPIC_TEMPERATURE',
    'ANTHROPIC_MAX_TOKENS',
    'DSA_HERMES_OPENAI_API_KEY',
    'OPENAI_API_KEY',
    'OPENAI_API_KEYS',
    'OPENAI_BASE_URL',
    'OPENAI_MODEL',
    'OPENAI_VISION_MODEL',
    'OPENAI_TEMPERATURE',
    'VISION_MODEL',
  ]);
  const SYSTEM_HIDDEN_KEYS = new Set(['ADMIN_AUTH_ENABLED']);
  const AGENT_HIDDEN_KEYS = new Set<string>(['AGENT_MODE']);

  const activeItems =
    activeCategory === 'ai_model'
      ? rawActiveItems.filter((item) => {
        if (hasConfiguredChannels && LLM_CHANNEL_KEY_RE.test(item.key)) {
          return false;
        }
        if (hasConfiguredChannels && !hasLitellmConfig && AI_MODEL_HIDDEN_KEYS.has(item.key)) {
          return false;
        }
        return true;
      })
      : activeCategory === 'system'
        ? rawActiveItems.filter((item) => !SYSTEM_HIDDEN_KEYS.has(item.key))
        : activeCategory === 'agent'
          ? rawActiveItems.filter((item) => !AGENT_HIDDEN_KEYS.has(item.key))
          : rawActiveItems;

  const workspaceOptions = useMemo(() => {
    const options: Array<{ id: SettingsWorkspaceId; label: string; description: string }> = [
      {
        id: 'overview',
        label: '分类总览',
        description: '快速查看当前分类的配置摘要。',
      },
    ];

    if (activeCategory === 'system') {
      options.push(
        { id: 'auth', label: '认证设置', description: '登录保护与访问控制。' },
        { id: 'build', label: '构建信息', description: '当前 Web 构建版本与构建标识。' },
      );

      if (isDesktopRuntime) {
        options.push({
          id: 'desktop-backup',
          label: '桌面端备份',
          description: '导出或恢复桌面端环境配置。',
        });
      }

      if (passwordChangeable) {
        options.push({
          id: 'password',
          label: '修改密码',
          description: '修改当前管理员密码。',
        });
      }
    }

    if (activeCategory === 'base') {
      options.push({
        id: 'smart-import',
        label: '智能导入',
        description: '将提取出的股票代码合并到自选列表。',
      });
    }

    if (activeCategory === 'ai_model') {
      options.push({
        id: 'llm',
        label: '模型接入',
        description: '管理渠道路由、模型选择和 API 凭据。',
      });
    }

    options.push({
      id: 'fields',
      label: '可编辑字段',
      description: '编辑当前分类下的具体字段。',
    });

    return options;
  }, [activeCategory, isDesktopRuntime, passwordChangeable]);

  useEffect(() => {
    if (!workspaceOptions.some((option) => option.id === activeWorkspace)) {
      setActiveWorkspace('overview');
    }
  }, [activeWorkspace, workspaceOptions]);

  const desktopActionDisabled = isLoading || isSaving || isExportingEnv || isImportingEnv;
  const activeCategoryTitle = getCategoryTitleZh(activeCategory as SystemConfigCategory, activeCategory);
  const activeCategoryDescription = getCategoryDescriptionZh(
    activeCategory as SystemConfigCategory,
    '查看并编辑当前选中的配置分类。',
  );
  const activeWorkspaceMeta = workspaceOptions.find((option) => option.id === activeWorkspace) ?? workspaceOptions[0];

  const downloadDesktopEnv = async () => {
    setDesktopActionError(null);
    setDesktopActionSuccess('');
    setIsExportingEnv(true);
    try {
      const payload = await systemConfigApi.exportDesktopEnv();
      const blob = new Blob([payload.content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = formatDesktopEnvFilename();
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setDesktopActionSuccess('已导出当前已保存的桌面端 .env 备份。');
    } catch (error: unknown) {
      setDesktopActionError(getParsedApiError(error));
    } finally {
      setIsExportingEnv(false);
    }
  };

  const beginDesktopImport = () => {
    setDesktopActionError(null);
    setDesktopActionSuccess('');
    if (hasDirty) {
      setShowImportConfirm(true);
      return;
    }
    desktopImportRef.current?.click();
  };

  const handleDesktopImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setShowImportConfirm(false);
    if (!file) {
      return;
    }

    setDesktopActionError(null);
    setDesktopActionSuccess('');
    setIsImportingEnv(true);
    try {
      const content = await file.text();
      await systemConfigApi.importDesktopEnv({
        configVersion,
        content,
        reloadNow: true,
      });
      const reloaded = await load();
      if (!reloaded) {
        setDesktopActionError(createParsedApiError({
          title: '配置已导入，但刷新失败',
          message: '备份已导入，但页面未能重新加载最新配置，请手动刷新。',
          rawMessage: 'Desktop env import succeeded but config refresh failed',
          category: 'http_error',
        }));
        return;
      }
      setDesktopActionSuccess('已导入桌面端 .env 备份，并刷新配置。');
    } catch (error: unknown) {
      setDesktopActionError(getParsedApiError(error));
    } finally {
      setIsImportingEnv(false);
    }
  };

  const renderWorkspace = () => {
    if (activeWorkspace === 'overview') {
      return (
        <SettingsSectionCard
          title={`${activeCategoryTitle} 总览`}
          description={activeCategoryDescription}
        >
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border settings-border bg-background/40 px-4 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-text">
                可编辑字段
              </p>
              <p className="mt-2 text-2xl font-semibold text-foreground">{activeItems.length}</p>
            </div>
            <div className="rounded-2xl border settings-border bg-background/40 px-4 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-text">
                待保存更改
              </p>
              <p className="mt-2 text-2xl font-semibold text-foreground">{dirtyCount}</p>
            </div>
            <div className="rounded-2xl border settings-border bg-background/40 px-4 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-text">
                工作区
              </p>
              <p className="mt-2 text-2xl font-semibold text-foreground">{workspaceOptions.length}</p>
            </div>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {workspaceOptions
              .filter((option) => option.id !== 'overview')
              .map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setActiveWorkspace(option.id)}
                  className="flex items-start justify-between gap-3 rounded-2xl border settings-border bg-background/30 px-4 py-4 text-left transition hover:bg-background/50"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">{option.label}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-text">{option.description}</p>
                  </div>
                  <ChevronRight className="mt-0.5 h-4 w-4 text-muted-text" />
                </button>
              ))}
          </div>
        </SettingsSectionCard>
      );
    }

    if (activeWorkspace === 'auth' && activeCategory === 'system') {
      return <AuthSettingsCard />;
    }

    if (activeWorkspace === 'build' && activeCategory === 'system') {
      return (
        <SettingsSectionCard
          title="构建信息"
          description="检查当前 Web UI 资源是否已经更新到最新构建。"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-2xl border settings-border bg-background/40 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-text">
                Web UI 版本
              </p>
              <p className="mt-2 break-all font-mono text-sm text-foreground">
                {WEB_BUILD_INFO.version}
              </p>
            </div>
            <div className="rounded-2xl border settings-border bg-background/40 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-text">
                构建 ID
              </p>
              <p className="mt-2 break-all font-mono text-sm text-foreground">
                {WEB_BUILD_INFO.buildId}
              </p>
            </div>
            <div className="rounded-2xl border settings-border bg-background/40 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-text">
                构建时间
              </p>
              <p className="mt-2 break-all font-mono text-sm text-foreground">
                {WEB_BUILD_INFO.buildTime}
              </p>
            </div>
          </div>
          <p className="text-xs leading-6 text-muted-text">
            重新构建 Web 应用或 Docker 镜像后，这里的构建标识应当同步更新。
          </p>
          {WEB_BUILD_INFO.isFallbackVersion ? (
            <p className="text-xs leading-6 text-amber-700 dark:text-amber-300">
              当前 package 版本仍是占位值 `0.0.0`，因此页面改为展示构建标识。
            </p>
          ) : null}
        </SettingsSectionCard>
      );
    }

    if (activeWorkspace === 'desktop-backup' && activeCategory === 'system' && isDesktopRuntime) {
      return (
        <SettingsSectionCard
          title="桌面端备份"
          description="导出当前桌面端环境配置，或从已有备份文件恢复。"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="settings-secondary"
                onClick={() => void downloadDesktopEnv()}
                disabled={desktopActionDisabled}
                isLoading={isExportingEnv}
                loadingText="导出中..."
              >
                导出 .env
              </Button>
              <Button
                type="button"
                variant="settings-primary"
                onClick={beginDesktopImport}
                disabled={desktopActionDisabled}
                isLoading={isImportingEnv}
                loadingText="导入中..."
              >
                导入 .env
              </Button>
              <input
                ref={desktopImportRef}
                type="file"
                accept=".env,.txt"
                className="hidden"
                onChange={(event) => {
                  void handleDesktopImportFile(event);
                }}
              />
            </div>
            <p className="text-xs leading-6 text-muted-text">
              导出内容仅包含已保存的值，不包含当前页面尚未保存的草稿。
            </p>
            {desktopActionError ? (
              <ApiErrorAlert
                error={desktopActionError}
                actionLabel={desktopActionError.status === 409 ? '重新加载配置' : undefined}
                onAction={desktopActionError.status === 409 ? () => void load() : undefined}
              />
            ) : null}
            {!desktopActionError && desktopActionSuccess ? (
              <SettingsAlert title="成功" message={desktopActionSuccess} variant="success" />
            ) : null}
          </div>
        </SettingsSectionCard>
      );
    }

    if (activeWorkspace === 'smart-import' && activeCategory === 'base') {
      return (
        <SettingsSectionCard
          title="智能导入"
          description="从图片、文档或剪贴板内容中提取股票代码，并合并到自选列表。"
        >
          <IntelligentImport
            stockListValue={
              (activeItems.find((i) => i.key === 'STOCK_LIST')?.value as string) ?? ''
            }
            configVersion={configVersion}
            maskToken={maskToken}
            onMerged={async () => {
              await refreshAfterExternalSave(['STOCK_LIST']);
            }}
            disabled={isSaving || isLoading}
          />
        </SettingsSectionCard>
      );
    }

    if (activeWorkspace === 'llm' && activeCategory === 'ai_model') {
      return (
        <SettingsSectionCard
          title="AI 模型接入"
          description="管理模型渠道、基础地址、API Key、主模型和备用模型。"
        >
          <LLMChannelEditor
            items={rawActiveItems}
            configVersion={configVersion}
            maskToken={maskToken}
            onSaved={async (updatedItems) => {
              await refreshAfterExternalSave(updatedItems.map((item) => item.key));
            }}
            disabled={isSaving || isLoading}
          />
        </SettingsSectionCard>
      );
    }

    if (activeWorkspace === 'password' && activeCategory === 'system' && passwordChangeable) {
      return <ChangePasswordCard />;
    }

    if (activeWorkspace === 'fields') {
      return activeItems.length ? (
        <SettingsSectionCard
          title="可编辑字段"
          description={activeCategoryDescription || '使用下面的统一字段卡片编辑当前分类配置。'}
        >
          {activeItems.map((item) => (
            <SettingsField
              key={item.key}
              item={item}
              value={item.value}
              disabled={isSaving}
              onChange={setDraftValue}
              issues={issueByKey[item.key] || []}
            />
          ))}
        </SettingsSectionCard>
      ) : (
        <EmptyState
          title="当前分类暂无可编辑字段"
          description="请切换到其他分类或工作区继续查看系统设置。"
          className="settings-surface-panel settings-border-strong border-none bg-transparent shadow-none"
        />
      );
    }

    return null;
  };

  return (
    <div className="settings-page min-h-full px-4 pb-10 pt-6 md:px-6">
      <div className="mx-auto w-full max-w-[1180px]">
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="label-uppercase">系统偏好</p>
            <h1 className="mt-3 text-xl font-semibold tracking-tight text-foreground md:text-[2.35rem]">
              系统设置
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-secondary-text">
              在一个页面内管理模型、数据源、认证、导入能力和运行时行为。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:pt-2">
            <Button
              type="button"
              variant="settings-secondary"
              onClick={resetDraft}
              disabled={isLoading || isSaving}
            >
              重置
            </Button>
            <Button
              type="button"
              variant="settings-primary"
              onClick={() => void save()}
              disabled={!hasDirty || isSaving || isLoading}
              isLoading={isSaving}
              loadingText="保存中..."
            >
              {isSaving ? '保存中...' : `保存更改${dirtyCount ? ` (${dirtyCount})` : ''}`}
            </Button>
          </div>
        </div>

        {saveError ? (
          <ApiErrorAlert
            className="mb-6"
            error={saveError}
            actionLabel={retryAction === 'save' ? '重试保存' : undefined}
            onAction={retryAction === 'save' ? () => void retry() : undefined}
          />
        ) : null}

        {loadError ? (
          <ApiErrorAlert
            error={loadError}
            actionLabel={retryAction === 'load' ? '重试加载' : '重新加载'}
            onAction={() => void retry()}
            className="mb-4"
          />
        ) : null}

        {isLoading ? (
          <SettingsLoading />
        ) : (
          <div className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-6 xl:grid-cols-[264px_minmax(0,1fr)]">
            <aside className="xl:sticky xl:top-4 xl:self-start">
              <SettingsCategoryNav
                categories={categories}
                itemsByCategory={itemsByCategory}
                activeCategory={activeCategory}
                onSelect={setActiveCategory}
              />
            </aside>

            <section className="space-y-5">
              <Card variant="bordered" className="overflow-hidden">
                <div className="border-b border-border/60 px-5 py-4">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="max-w-2xl">
                      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-secondary-text">
                        编辑工作区
                      </p>
                      <h2 className="mt-2 text-2xl font-semibold text-foreground">{activeCategoryTitle}</h2>
                      <p className="mt-2 text-sm leading-6 text-secondary-text">{activeCategoryDescription}</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3 lg:min-w-[380px]">
                      <div className="rounded-2xl border settings-border bg-background/40 px-4 py-3">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-muted-text">字段数</p>
                        <p className="mt-2 text-lg font-semibold text-foreground">{activeItems.length}</p>
                      </div>
                      <div className="rounded-2xl border settings-border bg-background/40 px-4 py-3">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-muted-text">变更数</p>
                        <p className="mt-2 text-lg font-semibold text-foreground">{dirtyCount}</p>
                      </div>
                      <div className="rounded-2xl border settings-border bg-background/40 px-4 py-3">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-muted-text">当前工作区</p>
                        <p className="mt-2 text-sm font-semibold text-foreground">{activeWorkspaceMeta.label}</p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="space-y-4 p-4">
                  <div className="xl:hidden">
                    <Select
                      value={activeCategory}
                      onChange={setActiveCategory}
                      options={categories.map((category) => ({
                        value: category.category,
                        label: getCategoryTitleZh(category.category as SystemConfigCategory, category.title),
                      }))}
                      label="分类"
                    />
                  </div>

                  <Select
                    value={activeWorkspace}
                    onChange={(value) => setActiveWorkspace(value as SettingsWorkspaceId)}
                    options={workspaceOptions.map((option) => ({
                      value: option.id,
                      label: option.label,
                    }))}
                    label="工作区"
                  />

                  <div className="hidden flex-wrap gap-2 lg:flex">
                    {workspaceOptions.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setActiveWorkspace(option.id)}
                        className={cn(
                          'flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition',
                          activeWorkspace === option.id
                            ? 'settings-nav-item-active'
                            : 'border-[var(--settings-border)] bg-[var(--settings-surface)] hover:border-[var(--settings-border-strong)] hover:bg-[var(--settings-surface-hover)]',
                        )}
                      >
                        <PencilLine className="h-4 w-4" />
                        <span>{option.label}</span>
                        {option.id === 'fields' ? (
                          <Badge variant={activeWorkspace === option.id ? 'info' : 'default'} size="sm">
                            {activeItems.length}
                          </Badge>
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>

              {renderWorkspace()}
            </section>
          </div>
        )}
      </div>

      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 w-[320px] max-w-[calc(100vw-24px)]">
          {toast.type === 'success'
            ? <SettingsAlert title="成功" message={toast.message} variant="success" />
            : <ApiErrorAlert error={toast.error} />}
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={showImportConfirm}
        title="导入会覆盖当前草稿"
        message="当前页面还有未保存的本地修改。继续导入会丢弃这些草稿，并立即用备份文件内容覆盖已保存值。"
        confirmText="继续导入"
        cancelText="取消"
        onConfirm={() => {
          setShowImportConfirm(false);
          desktopImportRef.current?.click();
        }}
        onCancel={() => {
          setShowImportConfirm(false);
        }}
      />
    </div>
  );
};

export default SettingsPage;
