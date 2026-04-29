import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConfigOverviewPage from '../ConfigOverviewPage';

const { getInsights } = vi.hoisted(() => ({
  getInsights: vi.fn(),
}));

vi.mock('../../api/systemConfig', () => ({
  systemConfigApi: {
    getInsights: (...args: unknown[]) => getInsights(...args),
  },
}));

const sampleResponse = {
  configVersion: 'cfg-20260425',
  updatedAt: '2026-04-25T08:00:00Z',
  runtimeHighlights: [
    {
      key: 'agent_arch',
      label: 'Agent 架构',
      value: 'multi',
      description: 'single / multi',
    },
  ],
  policyBlocks: [
    {
      id: 'default_trading_policy',
      title: '默认交易策略',
      description: '基础风控与节奏约束',
      content: '没有结构支撑时不要追高。',
    },
  ],
  promptPreviews: [
    {
      id: 'analysis_cn',
      title: 'A 股分析提示词',
      mode: 'analysis',
      market: 'cn',
      reportLanguage: 'zh',
      templateMode: 'skill_aware',
      content: '你是一个 A 股分析 Agent。',
    },
  ],
  activeSkills: [
    {
      id: 'bull_trend',
      name: '多头趋势',
      description: '偏趋势路由。',
      source: 'builtin',
      category: 'trend',
      marketRegimes: ['trend'],
      defaultPriority: 10,
      isActive: true,
      isDefault: true,
      isDefaultRouter: true,
      userInvocable: true,
    },
  ],
  availableSkills: [
    {
      id: 'bull_trend',
      name: '多头趋势',
      description: '偏趋势路由。',
      source: 'builtin',
      category: 'trend',
      marketRegimes: ['trend'],
      defaultPriority: 10,
      isActive: true,
      isDefault: true,
      isDefaultRouter: true,
      userInvocable: true,
    },
  ],
  marketBlueprints: [
    {
      region: 'cn',
      title: 'A 股市场蓝图',
      positioning: '围绕指数、情绪和板块轮动展开。',
      principles: ['先看指数，再看个股。'],
      dimensions: [
        {
          name: '趋势结构',
          objective: '识别当前市场阶段。',
          checkpoints: ['检查指数共振'],
        },
      ],
      actionFramework: ['在共振确认后进攻'],
    },
  ],
  configSnapshot: [
    {
      category: 'ai_model',
      title: 'AI',
      description: 'AI 运行时配置',
      items: [
        {
          key: 'OPENAI_API_KEY',
          title: 'OpenAI API Key',
          description: '敏感项',
          category: 'ai_model',
          value: '已配置',
          isSensitive: true,
          isConfigured: true,
          dataType: 'string',
          uiControl: 'password',
        },
      ],
    },
  ],
};

describe('ConfigOverviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getInsights.mockResolvedValue(sampleResponse);
  });

  it('renders the overview header and lets users switch workspaces', async () => {
    render(<ConfigOverviewPage />);

    expect(await screen.findByRole('heading', { name: '配置总览' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: '运行时总览' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Agent 架构')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /提示词预览/i }));
    expect(await screen.findByText('A 股分析提示词')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /策略与技能/i }));
    expect(await screen.findByText('默认交易策略')).toBeInTheDocument();
    expect(screen.getAllByText('多头趋势').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /配置快照/i }));
    expect(await screen.findByText('OpenAI API Key')).toBeInTheDocument();
    expect(screen.getByText('已配置')).toBeInTheDocument();
  });

  it('refreshes overview data when clicking refresh', async () => {
    render(<ConfigOverviewPage />);

    expect(await screen.findByRole('heading', { name: '配置总览' })).toBeInTheDocument();
    const initialCalls = getInsights.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: '刷新' }));

    await waitFor(() => expect(getInsights.mock.calls.length).toBeGreaterThan(initialCalls));
  });
});
