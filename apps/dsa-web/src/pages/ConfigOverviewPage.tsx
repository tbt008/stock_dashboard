import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  BrainCircuit,
  ChevronRight,
  Compass,
  Gauge,
  Layers3,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getParsedApiError, type ParsedApiError } from '../api/error';
import { systemConfigApi } from '../api/systemConfig';
import {
  ApiErrorAlert,
  AppPage,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SectionCard,
  Select,
  StatCard,
} from '../components/common';
import type {
  MarketStrategyBlueprint,
  SystemConfigInsightsResponse,
  SystemConfigPolicyBlock,
  SystemConfigPromptPreview,
  SystemConfigSkillSummary,
  SystemConfigSnapshotCategory,
} from '../types/systemConfig';
import { cn } from '../utils/cn';

const codeBlockClassName =
  'max-h-[28rem] overflow-auto rounded-2xl border border-border/60 bg-base/55 p-4 font-mono text-xs leading-6 text-foreground whitespace-pre-wrap';

type OverviewSectionId = 'runtime' | 'prompts' | 'policies' | 'blueprints' | 'snapshot';

function formatUpdatedAt(value?: string | null): string {
  if (!value) {
    return '未记录';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function promptModeLabel(mode: SystemConfigPromptPreview['mode']): string {
  return mode === 'analysis' ? '分析' : '对话';
}

function marketLabel(market: SystemConfigPromptPreview['market']): string {
  return market === 'cn' ? 'A 股' : '美股';
}

function renderSkillCard(skill: SystemConfigSkillSummary) {
  return (
    <Card key={skill.id} variant="bordered" className="h-full">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-foreground">{skill.name}</h3>
            <Badge variant={skill.isActive ? 'success' : 'default'}>
              {skill.isActive ? '已启用' : '可用'}
            </Badge>
            {skill.isDefault ? <Badge variant="info">默认</Badge> : null}
            {skill.isDefaultRouter ? <Badge variant="warning">路由</Badge> : null}
          </div>
          <p className="mt-2 text-sm leading-6 text-secondary-text">{skill.description}</p>
        </div>
        {skill.defaultPriority != null ? (
          <div className="rounded-xl border border-border/60 bg-base/45 px-3 py-2 text-right">
            <p className="text-[11px] uppercase tracking-[0.18em] text-secondary-text">优先级</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{skill.defaultPriority}</p>
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        {skill.category ? <Badge variant="default">{skill.category}</Badge> : null}
        {skill.source ? <Badge variant="default">{skill.source}</Badge> : null}
        {skill.marketRegimes.map((regime) => (
          <Badge key={`${skill.id}-${regime}`} variant="warning">
            {regime}
          </Badge>
        ))}
      </div>
    </Card>
  );
}

function renderPolicyBlock(block: SystemConfigPolicyBlock) {
  return (
    <Card key={block.id} variant="bordered" className="h-full">
      <div className="mb-3">
        <h3 className="text-base font-semibold text-foreground">{block.title}</h3>
        {block.description ? (
          <p className="mt-2 text-sm leading-6 text-secondary-text">{block.description}</p>
        ) : null}
      </div>
      <pre className={codeBlockClassName}>{block.content}</pre>
    </Card>
  );
}

function renderPromptPreview(preview: SystemConfigPromptPreview) {
  return (
    <Card key={preview.id} variant="bordered" className="h-full">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-foreground">{preview.title}</h3>
        <Badge variant="info">{marketLabel(preview.market)}</Badge>
        <Badge variant="default">{promptModeLabel(preview.mode)}</Badge>
        <Badge variant={preview.templateMode === 'legacy' ? 'warning' : 'success'}>
          {preview.templateMode}
        </Badge>
      </div>
      <p className="mt-2 text-sm text-secondary-text">
        报告语言：<span className="font-medium text-foreground">{preview.reportLanguage}</span>
      </p>
      <pre className={`${codeBlockClassName} mt-4`}>{preview.content}</pre>
    </Card>
  );
}

function renderBlueprint(blueprint: MarketStrategyBlueprint) {
  return (
    <Card key={blueprint.region} variant="bordered" className="h-full">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-foreground">{blueprint.title}</h3>
        <Badge variant={blueprint.region === 'cn' ? 'danger' : 'info'}>
          {blueprint.region.toUpperCase()}
        </Badge>
      </div>
      <p className="mt-3 text-sm leading-6 text-secondary-text">{blueprint.positioning}</p>

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-border/60 bg-base/40 p-4">
          <p className="text-sm font-medium text-foreground">原则</p>
          <ul className="mt-3 space-y-2 text-sm text-secondary-text">
            {blueprint.principles.map((principle) => (
              <li key={principle}>{principle}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border/60 bg-base/40 p-4">
          <p className="text-sm font-medium text-foreground">行动框架</p>
          <ul className="mt-3 space-y-2 text-sm text-secondary-text">
            {blueprint.actionFramework.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-5 grid gap-3">
        {blueprint.dimensions.map((dimension) => (
          <div key={`${blueprint.region}-${dimension.name}`} className="rounded-2xl border border-border/60 bg-base/30 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">{dimension.name}</p>
              <Badge variant="default">{dimension.checkpoints.length} 个检查点</Badge>
            </div>
            <p className="mt-2 text-sm leading-6 text-secondary-text">{dimension.objective}</p>
            <ul className="mt-3 space-y-2 text-sm text-secondary-text">
              {dimension.checkpoints.map((checkpoint) => (
                <li key={`${dimension.name}-${checkpoint}`}>{checkpoint}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}

function renderSnapshotCategory(category: SystemConfigSnapshotCategory) {
  return (
    <Card key={category.category} variant="bordered" className="h-full">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-foreground">{category.title}</h3>
        <Badge variant="default">{category.items.length} 项</Badge>
      </div>
      {category.description ? (
        <p className="mt-2 text-sm leading-6 text-secondary-text">{category.description}</p>
      ) : null}

      <div className="mt-4 space-y-3">
        {category.items.map((item) => (
          <div key={item.key} className="rounded-2xl border border-border/60 bg-base/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">{item.title || item.key}</p>
              <Badge variant={item.isSensitive ? 'warning' : item.isConfigured ? 'success' : 'default'}>
                {item.isSensitive ? '敏感' : item.isConfigured ? '已配置' : '未配置'}
              </Badge>
              {item.dataType ? <Badge variant="default">{item.dataType}</Badge> : null}
            </div>
            {item.description ? (
              <p className="mt-2 text-sm leading-6 text-secondary-text">{item.description}</p>
            ) : null}
            <pre className={`${codeBlockClassName} mt-3 max-h-[12rem]`}>{item.value || '未配置'}</pre>
          </div>
        ))}
      </div>
    </Card>
  );
}

const ConfigOverviewPage: React.FC = () => {
  const [data, setData] = useState<SystemConfigInsightsResponse | null>(null);
  const [error, setError] = useState<ParsedApiError | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeSection, setActiveSection] = useState<OverviewSectionId>('runtime');

  const load = useCallback(async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setError(null);
    try {
      const response = await systemConfigApi.getInsights();
      setData(response);
    } catch (err) {
      setError(getParsedApiError(err));
    } finally {
      if (silent) {
        setIsRefreshing(false);
      } else {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    document.title = '配置总览 - DSA';
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const activeSkillCount = data?.activeSkills.length ?? 0;
  const promptCount = data?.promptPreviews.length ?? 0;
  const maskedConfigCount = data?.configSnapshot.reduce(
    (total, category) => total + category.items.filter((item) => item.isSensitive && item.isConfigured).length,
    0,
  ) ?? 0;

  const sections = useMemo(() => ([
    {
      id: 'runtime' as const,
      title: '运行时总览',
      subtitle: '运行时',
      description: '查看当前运行状态、实际生效的模型路由，以及整体执行姿态。',
      count: data?.runtimeHighlights.length ?? 0,
    },
    {
      id: 'prompts' as const,
      title: '提示词预览',
      subtitle: '提示词',
      description: '按市场和工作流查看提示词预览，不再被无关内容打断。',
      count: data?.promptPreviews.length ?? 0,
    },
    {
      id: 'policies' as const,
      title: '策略与技能',
      subtitle: '策略',
      description: '在一个工作区里查看策略块，以及已启用/可用技能清单。',
      count: (data?.policyBlocks.length ?? 0) + (data?.activeSkills.length ?? 0) + (data?.availableSkills.length ?? 0),
    },
    {
      id: 'blueprints' as const,
      title: '市场蓝图',
      subtitle: '蓝图',
      description: '查看不同市场的策略蓝图和检查框架。',
      count: data?.marketBlueprints.length ?? 0,
    },
    {
      id: 'snapshot' as const,
      title: '配置快照',
      subtitle: '快照',
      description: '按分类浏览当前生效配置，包括已脱敏的敏感字段。',
      count: data?.configSnapshot.length ?? 0,
    },
  ]), [data]);

  const activeSectionMeta = sections.find((section) => section.id === activeSection) ?? sections[0];

  const renderActiveSection = () => {
    if (!data || !activeSectionMeta) {
      return null;
    }

    switch (activeSection) {
      case 'runtime':
        return (
          <SectionCard title={activeSectionMeta.title} subtitle={activeSectionMeta.subtitle}>
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {data.runtimeHighlights.map((item) => (
                <Card key={item.key} variant="bordered" className="h-full">
                  <p className="text-xs uppercase tracking-[0.18em] text-secondary-text">{item.label}</p>
                  <p className="mt-3 break-all text-lg font-semibold text-foreground">{item.value}</p>
                  {item.description ? (
                    <p className="mt-2 text-sm leading-6 text-secondary-text">{item.description}</p>
                  ) : null}
                </Card>
              ))}
            </div>
          </SectionCard>
        );
      case 'prompts':
        return (
          <SectionCard title={activeSectionMeta.title} subtitle={activeSectionMeta.subtitle}>
            <div className="grid gap-4 2xl:grid-cols-2">
              {data.promptPreviews.map(renderPromptPreview)}
            </div>
          </SectionCard>
        );
      case 'policies':
        return (
          <SectionCard title={activeSectionMeta.title} subtitle={activeSectionMeta.subtitle}>
            <div className="grid gap-4 xl:grid-cols-2">
              {data.policyBlocks.length > 0 ? data.policyBlocks.map(renderPolicyBlock) : (
                <EmptyState
                  title="暂无额外策略块"
                  description="当前快照没有返回额外的策略或规则块。"
                  icon={<Compass className="h-6 w-6" />}
                />
              )}
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-success" />
                  <h3 className="text-base font-semibold text-foreground">已启用技能</h3>
                </div>
                {data.activeSkills.length > 0 ? (
                  <div className="grid gap-4">{data.activeSkills.map(renderSkillCard)}</div>
                ) : (
                  <EmptyState
                    title="暂无启用技能"
                    description="当前运行时没有返回已启用技能。"
                    icon={<Sparkles className="h-6 w-6" />}
                  />
                )}
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Layers3 className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-semibold text-foreground">可用技能</h3>
                </div>
                <div className="grid gap-4">{data.availableSkills.map(renderSkillCard)}</div>
              </div>
            </div>
          </SectionCard>
        );
      case 'blueprints':
        return (
          <SectionCard title={activeSectionMeta.title} subtitle={activeSectionMeta.subtitle}>
            <div className="grid gap-4 2xl:grid-cols-2">
              {data.marketBlueprints.map(renderBlueprint)}
            </div>
          </SectionCard>
        );
      case 'snapshot':
        return (
          <SectionCard title={activeSectionMeta.title} subtitle={activeSectionMeta.subtitle}>
            <div className="grid gap-4 2xl:grid-cols-2">
              {data.configSnapshot.map(renderSnapshotCategory)}
            </div>
          </SectionCard>
        );
      default:
        return null;
    }
  };

  return (
    <AppPage className="config-overview-page">
      <PageHeader
        eyebrow="控制台"
        title="配置总览"
        description="在 Web 控制台内查看运行时提示词、启用技能、策略蓝图和当前生效配置快照。"
        actions={(
          <Button
            variant="secondary"
            onClick={() => void load(true)}
            isLoading={isRefreshing}
            loadingText="刷新中"
          >
            <RefreshCw className="h-4 w-4" />
            刷新
          </Button>
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="配置版本"
          value={data?.configVersion ?? '...'}
          hint={`更新时间 ${formatUpdatedAt(data?.updatedAt)}`}
          icon={<Gauge className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="已启用技能"
          value={activeSkillCount}
          hint="当前已注入交易与 Agent 运行时的技能"
          icon={<Sparkles className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="提示词视图"
          value={promptCount}
          hint="按市场和模式整理的系统提示词预览"
          icon={<BrainCircuit className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          label="敏感项"
          value={maskedConfigCount}
          hint="敏感字段仅展示状态，不展示原始值"
          icon={<ShieldCheck className="h-5 w-5" />}
          tone="danger"
        />
      </div>

      {error ? <ApiErrorAlert error={error} onAction={() => void load(false)} actionLabel="重新加载" /> : null}

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={`overview-skeleton-${index}`} className="h-40 animate-pulse rounded-3xl border border-border/50 bg-card/55" />
          ))}
        </div>
      ) : !data ? (
        <EmptyState
          title="配置快照暂不可用"
          description="当前无法渲染配置总览快照，请稍后刷新或检查后端接口状态。"
          icon={<Layers3 className="h-6 w-6" />}
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
            <Card variant="bordered" className="overflow-hidden">
              <div className="border-b border-border/60 px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-secondary-text">
                  工作区切换
                </p>
                <p className="mt-2 text-sm leading-6 text-secondary-text">
                  一次只看一个模块，主面板保持聚焦，不再无限下拉。
                </p>
              </div>
              <div className="space-y-3 p-4">
                <div className="xl:hidden">
                  <Select
                    value={activeSection}
                    onChange={(value) => setActiveSection(value as OverviewSectionId)}
                    options={sections.map((section) => ({
                      value: section.id,
                      label: `${section.title} (${section.count})`,
                    }))}
                    label="当前视图"
                  />
                </div>

                <div className="hidden space-y-2 xl:block">
                  {sections.map((section) => (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setActiveSection(section.id)}
                      className={cn(
                        'w-full rounded-2xl border px-4 py-3 text-left transition-all duration-200',
                        activeSection === section.id
                          ? 'border-primary/30 bg-primary/10 shadow-soft-card'
                          : 'border-border/60 bg-base/30 hover:border-border hover:bg-base/50',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">{section.title}</p>
                          <p className="mt-1 text-xs leading-5 text-secondary-text">{section.description}</p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <Badge variant={activeSection === section.id ? 'info' : 'default'}>{section.count}</Badge>
                          {activeSection === section.id ? <ChevronRight className="h-4 w-4 text-primary" /> : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </Card>
          </aside>

          <div className="space-y-4">
            <Card variant="bordered">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-secondary-text">
                    当前视图
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold text-foreground">{activeSectionMeta.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-secondary-text">{activeSectionMeta.description}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:min-w-[320px]">
                  <div className="rounded-2xl border border-border/60 bg-base/35 px-4 py-3">
                    <p className="text-[11px] uppercase tracking-[0.18em] text-secondary-text">条目数</p>
                    <p className="mt-2 text-lg font-semibold text-foreground">{activeSectionMeta.count}</p>
                  </div>
                  <div className="rounded-2xl border border-border/60 bg-base/35 px-4 py-3">
                    <p className="text-[11px] uppercase tracking-[0.18em] text-secondary-text">配置版本</p>
                    <p className="mt-2 text-lg font-semibold text-foreground">{data.configVersion}</p>
                  </div>
                </div>
              </div>
            </Card>

            {renderActiveSection()}
          </div>
        </div>
      )}
    </AppPage>
  );
};

export default ConfigOverviewPage;
