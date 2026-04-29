import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { agentApi } from '../api/agent';
import { getParsedApiError } from '../api/error';
import type { AgentAvailabilityResponse, SkillInfo } from '../api/agent';
import {
  ApiErrorAlert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  ScrollArea,
  Tooltip,
} from '../components/common';
import { DashboardStateBlock } from '../components/dashboard';
import {
  useAgentChatStore,
  type Message,
  type ProgressStep,
} from '../stores/agentChatStore';
import { downloadSession, formatSessionAsMarkdown } from '../utils/chatExport';
import type { ChatFollowUpContext } from '../utils/chatFollowUp';
import {
  buildFollowUpPrompt,
  parseFollowUpRecordId,
  resolveChatFollowUpContext,
  sanitizeFollowUpStockCode,
  sanitizeFollowUpStockName,
} from '../utils/chatFollowUp';
import { isNearBottom } from '../utils/chatScroll';
import { cn } from '../utils/cn';

const QUICK_QUESTIONS = [
  { label: '用缠论看贵州茅台', skill: 'chan_theory' },
  { label: '用波浪理论看宁德时代', skill: 'wave_theory' },
  { label: '分析比亚迪趋势强度', skill: 'bull_trend' },
  { label: '用箱体策略看中国石化', skill: 'box_oscillation' },
  { label: '分析腾讯 hk00700', skill: 'bull_trend' },
  { label: '用情绪周期看东方财富', skill: 'emotion_cycle' },
] as const;
const SKILL_LABELS: Record<string, string> = {
  chan_theory: '缠论',
  wave_theory: '波浪理论',
  bull_trend: '多头趋势',
  box_oscillation: '箱体震荡',
  emotion_cycle: '情绪周期',
  'Chan Theory': '缠论',
  'Wave Theory': '波浪理论',
  'Bull Trend': '多头趋势',
  'Box Oscillation': '箱体震荡',
  'Emotion Cycle': '情绪周期',
  General: '通用分析',
};
const SKILL_DESCRIPTIONS: Record<string, string> = {
  chan_theory: '从缠论视角观察结构、级别和买卖点关系。',
  wave_theory: '从波浪推进和回撤节奏判断趋势阶段。',
  bull_trend: '聚焦强势趋势延续、回踩和加速信号。',
  box_oscillation: '适合观察箱体边界、震荡区间和突破失败。',
  emotion_cycle: '从情绪周期、强弱切换和资金偏好理解盘面。',
};

const INPUT_CLASS =
  'input-surface input-focus-glow flex-1 min-h-[44px] max-h-[200px] rounded-lg border bg-transparent px-4 py-2.5 text-sm transition-all focus:outline-none resize-none disabled:cursor-not-allowed disabled:opacity-60';

const formatSessionDate = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
};

const getCurrentStage = (steps: ProgressStep[]) => {
  if (steps.length === 0) return '正在连接...';
  const last = steps[steps.length - 1];
  if (last.type === 'thinking') return last.message || '正在推理...';
  if (last.type === 'tool_start') return `${last.display_name || last.tool}...`;
  if (last.type === 'tool_done') return `${last.display_name || last.tool} 已完成`;
  if (last.type === 'generating') return last.message || '正在生成最终分析...';
  return '处理中...';
};

const getSkillDisplayName = (value?: string | null) => {
  if (!value) return '通用分析';
  return SKILL_LABELS[value] || value;
};

const getSkillDescription = (skillId?: string, fallback?: string | null) => {
  if (skillId && SKILL_DESCRIPTIONS[skillId]) {
    return SKILL_DESCRIPTIONS[skillId];
  }
  return fallback || '使用该技能进行专项分析。';
};

const getAvailabilityAlertCopy = (
  availability: AgentAvailabilityResponse,
): { title: string; message: string } => {
  switch (availability.reason) {
    case 'disabled_by_switch':
      return {
        title: 'Agent 模式未开启',
        message: '当前问股链路已被显式关闭，请先开启 Agent 模式后再试。',
      };
    case 'missing_model':
      return {
        title: '缺少 Agent 模型',
        message: '当前还没有可用的 Agent 主模型，请先在设置中补齐模型配置。',
      };
    case 'model_not_declared':
      return {
        title: 'Agent 模型未声明',
        message: '当前 Agent 主模型不在已声明的模型列表中，请先修正模型配置。',
      };
    case 'missing_runtime_source':
      return {
        title: '缺少模型运行时来源',
        message: '当前 Agent 模型没有对应的 API Key 或运行时来源，请先补齐配置。',
      };
    case 'missing_openai_api_key':
      return {
        title: '缺少 OpenAI API Key',
        message: 'Hermes Codex 上游要求先在数据库配置中心补齐 DSA_HERMES_OPENAI_API_KEY、OPENAI_API_KEYS、AIHUBMIX_KEY 或 OPENAI_API_KEY，然后才能启动问股对话。',
      };
    default:
      return {
        title: '问股暂不可用',
        message: '当前问股链路还不能启动，请先检查 Agent 与 Hermes 相关配置。',
      };
  }
};

const ThinkingTrace: React.FC<{
  message: Message;
  expanded: boolean;
  onToggle: () => void;
}> = ({ message, expanded, onToggle }) => {
  if (!message.thinkingSteps?.length) return null;

  const toolSteps = message.thinkingSteps.filter((step) => step.type === 'tool_done');
  const totalDuration = toolSteps.reduce((sum, step) => sum + (step.duration || 0), 0);

  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        className="mb-2 flex w-full items-center gap-2 text-left text-xs text-muted-text transition-colors hover:text-secondary-text"
      >
        <svg
          className={cn('h-3 w-3 flex-shrink-0 transition-transform', expanded ? 'rotate-90' : '')}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        <span className="flex items-center gap-1.5">
          <span className="opacity-70">推理过程</span>
          <span className="opacity-40">/</span>
          <span className="opacity-55">{toolSteps.length} 个工具 / {totalDuration.toFixed(1)}s</span>
        </span>
      </button>
      {expanded ? (
        <div className="mb-3 space-y-1.5 border-l border-border/40 pl-5">
          {message.thinkingSteps.map((step, index) => {
            let text = '';
            let tone = 'chat-progress-item-muted';
            let dot = 'chat-progress-dot-muted';

            if (step.type === 'thinking') {
              text = step.message || `步骤 ${step.step}：推理中`;
              tone = 'chat-progress-item-thinking';
              dot = 'chat-progress-dot-thinking';
            } else if (step.type === 'tool_start') {
              text = `${step.display_name || step.tool}...`;
              tone = 'chat-progress-item-tool';
              dot = 'chat-progress-dot-tool';
            } else if (step.type === 'tool_done') {
              text = `${step.display_name || step.tool} (${step.duration}s)`;
              tone = step.success ? 'chat-progress-item-success' : 'chat-progress-item-danger';
              dot = step.success ? 'chat-progress-dot-success' : 'chat-progress-dot-danger';
            } else if (step.type === 'generating') {
              text = step.message || '正在生成分析';
              tone = 'chat-progress-item-generating';
              dot = 'chat-progress-dot-generating';
            }

            return (
              <div key={`${step.type}-${index}`} className={cn('chat-progress-item', tone)}>
                <span className={cn('chat-progress-dot', dot)} />
                <span className="leading-relaxed">{text}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
};

const ChatPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [input, setInput] = useState('');
  const [skills, setSkills] = useState<SkillInfo[]>([]);
  const [selectedSkill, setSelectedSkill] = useState('');
  const [showSkillDesc, setShowSkillDesc] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Set<string>>(new Set());
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [isFollowUpContextLoading, setIsFollowUpContextLoading] = useState(false);
  const [sendToast, setSendToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedMessages, setCopiedMessages] = useState<Set<string>>(new Set());
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [availability, setAvailability] = useState<AgentAvailabilityResponse>({ enabled: true, reason: 'enabled' });
  const copyResetTimerRef = useRef<Partial<Record<string, number>>>({});
  const messagesViewportRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isMountedRef = useRef(true);
  const sendToastTimerRef = useRef<number | null>(null);
  const followUpHydrationTokenRef = useRef(0);
  const followUpContextRef = useRef<ChatFollowUpContext | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const pendingScrollBehaviorRef = useRef<ScrollBehavior>('auto');
  useEffect(() => {
    document.title = '问股对话 - DSA';
  }, []);

  useEffect(() => {
    const timers = copyResetTimerRef.current;
    return () => {
      isMountedRef.current = false;
      if (sendToastTimerRef.current !== null) {
        window.clearTimeout(sendToastTimerRef.current);
      }
      Object.values(timers).forEach((timerId) => {
        if (timerId !== undefined) {
          window.clearTimeout(timerId);
        }
      });
    };
  }, []);

  const {
    messages,
    loading,
    progressSteps,
    sessionId,
    sessions,
    sessionsLoading,
    chatError,
    loadSessions,
    loadInitialSession,
    switchSession,
    startStream,
    clearCompletionBadge,
  } = useAgentChatStore();

  const syncScrollState = useCallback(() => {
    const viewport = messagesViewportRef.current;
    if (!viewport) return;

    const nearBottom = isNearBottom({
      scrollTop: viewport.scrollTop,
      clientHeight: viewport.clientHeight,
      scrollHeight: viewport.scrollHeight,
    });

    shouldStickToBottomRef.current = nearBottom;
    setShowJumpToBottom((current) => (nearBottom ? false : current));
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  }, []);

  const requestScrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    shouldStickToBottomRef.current = true;
    pendingScrollBehaviorRef.current = behavior;
    setShowJumpToBottom(false);
  }, []);

  useEffect(() => {
    clearCompletionBadge();
  }, [clearCompletionBadge]);

  useEffect(() => {
    loadInitialSession();
  }, [loadInitialSession]);

  useEffect(() => {
    let cancelled = false;

    const loadAvailability = async () => {
      try {
        const response = await agentApi.getAvailability();
        if (!cancelled) {
          setAvailability(response);
        }
      } catch (error) {
        console.warn('Failed to load ask-stock availability:', error);
      }
    };

    void loadAvailability();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadSkills = async () => {
      try {
        const response = await agentApi.getSkills();
        if (cancelled) return;
        setSkills(response.skills);
        setSelectedSkill(response.default_skill_id || response.skills[0]?.id || '');
      } catch (error) {
        console.warn('Failed to load ask-stock skills, fallback to generic chat:', error);
        if (!cancelled) {
          setSkills([]);
          setSelectedSkill('');
        }
      }
    };

    void loadSkills();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const stock = sanitizeFollowUpStockCode(searchParams.get('stock'));
    const name = sanitizeFollowUpStockName(searchParams.get('name'));
    const recordId = parseFollowUpRecordId(searchParams.get('recordId'));

    if (!stock) {
      setSearchParams({}, { replace: true });
      return;
    }

    const hydrationToken = ++followUpHydrationTokenRef.current;
    setInput(buildFollowUpPrompt(stock, name));
    followUpContextRef.current = {
      stock_code: stock,
      stock_name: name,
    };

    if (recordId !== undefined) {
      setIsFollowUpContextLoading(true);
    }

    void resolveChatFollowUpContext({
      stockCode: stock,
      stockName: name,
      recordId,
    }).then((context) => {
      if (!isMountedRef.current || followUpHydrationTokenRef.current !== hydrationToken) return;
      followUpContextRef.current = context;
    }).finally(() => {
      if (isMountedRef.current && followUpHydrationTokenRef.current === hydrationToken) {
        setIsFollowUpContextLoading(false);
      }
    });

    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    syncScrollState();
  }, [sessionId, syncScrollState]);

  useEffect(() => {
    const behavior = pendingScrollBehaviorRef.current;
    if (!shouldStickToBottomRef.current) {
      if (messages.length > 0 || progressSteps.length > 0 || loading) {
        setShowJumpToBottom(true);
      }
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      scrollToBottom(behavior);
      pendingScrollBehaviorRef.current = loading ? 'auto' : 'smooth';
    });

    return () => window.cancelAnimationFrame(frame);
  }, [loading, messages, progressSteps, scrollToBottom, sessionId]);

  useEffect(() => {
    if (!loading) {
      pendingScrollBehaviorRef.current = 'smooth';
    }
  }, [loading]);

  const showSendFeedback = useCallback((nextToast: { type: 'success' | 'error'; message: string }, durationMs: number) => {
    if (sendToastTimerRef.current !== null) {
      window.clearTimeout(sendToastTimerRef.current);
    }
    setSendToast(nextToast);
    sendToastTimerRef.current = window.setTimeout(() => {
      setSendToast(null);
      sendToastTimerRef.current = null;
    }, durationMs);
  }, []);

  const handleStartNewChat = useCallback(() => {
    followUpContextRef.current = null;
    requestScrollToBottom('auto');
    useAgentChatStore.getState().startNewChat();
    setSidebarOpen(false);
  }, [requestScrollToBottom]);

  const handleSwitchSession = useCallback((targetSessionId: string) => {
    requestScrollToBottom('auto');
    switchSession(targetSessionId);
    setSidebarOpen(false);
  }, [requestScrollToBottom, switchSession]);

  const handleSend = useCallback(
    async (overrideMessage?: string, overrideSkill?: string) => {
      const messageText = overrideMessage || input.trim();
      if (!messageText || loading || !availability.enabled) return;

      const usedSkill = overrideSkill || selectedSkill;
      const usedSkillName = getSkillDisplayName(skills.find((item) => item.id === usedSkill)?.name || usedSkill || '通用分析');

      setInput('');
      requestScrollToBottom('smooth');
      followUpHydrationTokenRef.current += 1;
      setIsFollowUpContextLoading(false);

      const payload = {
        message: messageText,
        session_id: sessionId,
        skills: usedSkill ? [usedSkill] : undefined,
        context: followUpContextRef.current ?? undefined,
      };

      followUpContextRef.current = null;
      await startStream(payload, { skillName: usedSkillName });
    },
    [availability.enabled, input, loading, requestScrollToBottom, selectedSkill, sessionId, skills, startStream],
  );

  const handleQuickQuestion = useCallback((question: typeof QUICK_QUESTIONS[number]) => {
    setSelectedSkill(question.skill);
    void handleSend(question.label, question.skill);
  }, [handleSend]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  const confirmDelete = useCallback(() => {
    if (!deleteConfirmId) return;

    agentApi.deleteChatSession(deleteConfirmId)
      .then(() => {
        loadSessions();
        if (deleteConfirmId === sessionId) {
          handleStartNewChat();
        }
      })
      .catch((error) => {
        console.error('Failed to delete chat session:', error);
      });

    setDeleteConfirmId(null);
  }, [deleteConfirmId, handleStartNewChat, loadSessions, sessionId]);

  const toggleThinking = (messageId: string) => {
    setExpandedThinking((current) => {
      const next = new Set(current);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  };

  const copyMessageToClipboard = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessages((current) => new Set(current).add(messageId));

      const existingTimer = copyResetTimerRef.current[messageId];
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }

      copyResetTimerRef.current[messageId] = window.setTimeout(() => {
        setCopiedMessages((current) => {
          const next = new Set(current);
          next.delete(messageId);
          return next;
        });
        delete copyResetTimerRef.current[messageId];
      }, 2000);
    } catch (error) {
      console.error('Copy failed:', error);
    }
  };

  const downloadMessageAsMarkdown = useCallback((message: Message) => {
    const heading = message.role === 'user'
      ? '# User Message'
      : `# 助手回复${message.skillName ? ` / ${message.skillName}` : ''}`;
    const content = [heading, '', message.content].join('\n');
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${message.role === 'user' ? 'user' : 'assistant'}-message-${message.id}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, []);

  const availableSkillIds = new Set(skills.map((skill) => skill.id));
  const quickQuestions = QUICK_QUESTIONS.filter((question) => availableSkillIds.size === 0 || availableSkillIds.has(question.skill));
  const availabilityAlert = availability.enabled ? null : getAvailabilityAlertCopy(availability);
  const inputDisabled = loading || !availability.enabled;

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between border-b border-white/5 bg-white/2 p-3.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-cyan">
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          会话
        </h2>
        <button
          type="button"
          onClick={handleStartNewChat}
          className="rounded-lg p-1.5 text-muted-text transition-all hover:bg-white/10 hover:text-foreground"
          aria-label="新建会话"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>
      </div>
      <ScrollArea testId="chat-session-list-scroll" viewportClassName="p-3">
        {sessionsLoading ? (
          <DashboardStateBlock
            loading
            compact
            title="正在加载会话..."
            className="rounded-2xl border border-dashed border-border/50 bg-surface/30"
          />
        ) : sessions.length === 0 ? (
          <DashboardStateBlock
            compact
            title="暂无会话"
            description="发送一条问题后，这里会出现历史会话。"
            className="rounded-2xl border border-dashed border-border/50 bg-surface/30"
          />
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => (
              <div key={session.session_id} className="session-item-row">
                <button
                  type="button"
                  onClick={() => handleSwitchSession(session.session_id)}
                  className={`session-item ${session.session_id === sessionId ? 'active' : ''}`}
                  aria-label={`打开会话 ${session.title}`}
                  aria-current={session.session_id === sessionId ? 'page' : undefined}
                >
                  <div className="indicator" />
                  <div className="content">
                    <span className="title">{session.title}</span>
                    <div className="mt-0.5 flex items-center gap-2">
                       <span className="meta">{session.message_count} 条消息</span>
                      {session.last_active ? (
                        <>
                          <span className="separator" />
                          <span className="meta">{formatSessionDate(session.last_active)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  className="delete-btn"
                  onClick={() => setDeleteConfirmId(session.session_id)}
                  aria-label={`删除会话 ${session.title}`}
                >
                  <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
    </>
  );

  return (
    <div
      data-testid="chat-workspace"
      className="chat-workspace flex h-[calc(100vh-5rem)] w-full min-w-0 gap-3 overflow-hidden sm:h-[calc(100vh-5.5rem)] lg:h-[calc(100vh-2rem)]"
    >
      <div className="hidden h-full w-64 flex-shrink-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card/76 md:flex">
        {sidebarContent}
      </div>

      {sidebarOpen ? (
        <div className="fixed inset-0 z-40 md:hidden" onClick={() => setSidebarOpen(false)}>
          <div className="page-drawer-overlay absolute inset-0" />
          <div
             className="absolute bottom-0 left-0 top-0 flex w-72 flex-col overflow-hidden border-r border-border/70 bg-card/92 glass-card"
            onClick={(event) => event.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(deleteConfirmId)}
        title="删除会话"
        message="这段会话会被永久删除，是否继续？"
        confirmText="删除"
        cancelText="取消"
        isDanger
        onConfirm={confirmDelete}
        onCancel={() => setDeleteConfirmId(null)}
      />

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="mb-3 space-y-3 rounded-xl border border-border/70 bg-card/72 px-4 py-3">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="rounded-lg p-1.5 text-secondary-text transition-colors hover:bg-hover hover:text-foreground md:hidden"
                  aria-label="打开会话列表"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
                <svg className="h-6 w-6 text-cyan" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
                  />
                </svg>
                <h1 className="text-xl font-semibold text-foreground md:text-2xl">问股对话</h1>
              </div>
              <p className="max-w-3xl text-sm text-secondary-text">
                用更短的路径做问答、复盘和追问。这里保留工具链分析，但版面收成更紧凑的对话工作区。
              </p>
            </div>

            {messages.length > 0 ? (
              <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-2">
                <Tooltip content="导出当前会话 Markdown">
                  <span className="inline-flex">
                    <Button
                      variant="action-primary"
                      size="sm"
                      onClick={() => downloadSession(messages)}
                      aria-label="导出当前会话 Markdown"
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      导出会话
                    </Button>
                  </span>
                </Tooltip>
                <Tooltip content="发送到已配置的通知渠道">
                  <span className="inline-flex">
                    <Button
                      variant="action-primary"
                      size="sm"
                      disabled={sending}
                      onClick={async () => {
                        if (sending) return;
                        setSending(true);
                        setSendToast(null);
                        try {
                          await agentApi.sendChat(formatSessionAsMarkdown(messages));
                          showSendFeedback({ type: 'success', message: '会话已发送到通知渠道。' }, 3000);
                        } catch (error) {
                          const parsed = getParsedApiError(error);
                          showSendFeedback({ type: 'error', message: parsed.message || '发送会话失败。' }, 5000);
                        } finally {
                          setSending(false);
                        }
                      }}
                      aria-label="发送到已配置的通知渠道"
                    >
                      {sending ? (
                        <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                      ) : (
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                        </svg>
                      )}
                      发送
                    </Button>
                  </span>
                </Tooltip>
              </div>
            ) : null}
          </div>

          {sendToast ? (
            <InlineAlert
              variant={sendToast.type === 'success' ? 'success' : 'danger'}
               title={sendToast.type === 'success' ? '发送成功' : '发送失败'}
              message={sendToast.message}
              className="max-w-md rounded-xl px-3 py-2 text-xs shadow-none"
            />
          ) : null}
        </header>

        <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70 bg-card/76 glass-card">
          <ScrollArea
            className="relative z-10 flex-1"
            viewportRef={messagesViewportRef}
            onScroll={syncScrollState}
            viewportClassName="space-y-5 px-4 py-4 md:px-5 md:py-5"
            testId="chat-message-scroll"
          >
            {messages.length === 0 && !loading ? (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  title="开始一段问股对话"
                  description="可以直接问 600519、腾讯、英伟达，也可以追问上一条分析的细节。"
                  className="max-w-2xl border-dashed bg-card/35"
                  icon={(
                    <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
                      />
                    </svg>
                  )}
                  action={(
                    <div className="flex max-w-xl flex-wrap justify-center gap-2">
                      {quickQuestions.map((question) => (
                        <button
                          key={question.label}
                          type="button"
                          onClick={() => handleQuickQuestion(question)}
                          className="quick-question-btn"
                        >
                          {question.label}
                        </button>
                      ))}
                    </div>
                  )}
                />
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={cn('flex gap-4', message.role === 'user' ? 'flex-row-reverse' : '')}
                >
                  <div
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold shadow-sm transition-all',
                      message.role === 'user' ? 'chat-avatar-user' : 'chat-avatar-ai',
                    )}
                  >
                      {message.role === 'user' ? '我' : '助'}
                  </div>

                  <div
                    className={cn(
                      'group/message min-w-0 w-fit max-w-[min(100%,48rem)] overflow-hidden px-5 py-3.5 transition-colors',
                      message.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai',
                    )}
                  >
                    {message.role === 'assistant' && message.skillName ? (
                      <div className="mb-2">
                          <Badge variant="info" className="chat-skill-badge shadow-none" aria-label={`技能 ${getSkillDisplayName(message.skillName)}`}>
                          <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                          </svg>
                          {getSkillDisplayName(message.skillName)}
                        </Badge>
                      </div>
                    ) : null}

                    {message.role === 'assistant' ? (
                      <>
                        <ThinkingTrace
                          message={message}
                          expanded={expandedThinking.has(message.id)}
                          onToggle={() => toggleThinking(message.id)}
                        />
                        <div className="relative">
                          {!message.streaming ? (
                            <div className="chat-message-actions">
                              <button
                                type="button"
                                onClick={() => copyMessageToClipboard(message.id, message.content)}
                                className="chat-copy-btn"
                                 aria-label={copiedMessages.has(message.id) ? '已复制' : '复制'}
                               >
                                 {copiedMessages.has(message.id) ? '已复制' : '复制'}
                               </button>
                              <button
                                type="button"
                                onClick={() => downloadMessageAsMarkdown(message)}
                                className="chat-copy-btn"
                                aria-label="导出这条消息（Markdown）"
                               >
                                 导出
                              </button>
                            </div>
                          ) : null}

                          <div className="chat-prose pr-20 sm:pr-24">
                            <Markdown remarkPlugins={[remarkGfm]}>{message.content}</Markdown>
                            {message.streaming ? (
                              <span
                                aria-label="助手仍在输出中"
                                className="ml-1 inline-block h-4 w-0.5 animate-pulse rounded-full bg-cyan align-middle"
                              />
                            ) : null}
                          </div>
                        </div>
                      </>
                    ) : (
                      message.content.split('\n').map((line, index) => (
                        <p key={`${message.id}-${index}`} className="mb-1 leading-relaxed last:mb-0">
                          {line || '\u00A0'}
                        </p>
                      ))
                    )}
                  </div>
                </div>
              ))
            )}
            {loading ? (
              <div className="flex gap-4">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-elevated text-xs font-bold text-foreground">
                  助
                </div>
                <div className="min-w-[200px] max-w-[min(100%,48rem)] overflow-hidden rounded-2xl rounded-tl-sm border border-white/6 bg-card/72 px-5 py-4">
                  <div className="flex items-center gap-2.5 text-sm text-secondary-text">
                    <div className="relative h-4 w-4 flex-shrink-0">
                      <div className="absolute inset-0 rounded-full border-2 border-cyan/20" />
                      <div className="absolute inset-0 animate-spin rounded-full border-2 border-cyan border-t-transparent" />
                    </div>
                     <span>{getCurrentStage(progressSteps)}</span>
                  </div>
                </div>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </ScrollArea>

          {showJumpToBottom ? (
            <div className="pointer-events-none absolute bottom-[5.75rem] right-4 z-20 md:bottom-24 md:right-6">
              <button
                type="button"
                className="pointer-events-auto chat-copy-btn shadow-soft-card"
                onClick={() => {
                  requestScrollToBottom('smooth');
                  scrollToBottom('smooth');
                }}
                aria-label="跳到最新消息"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
                最新
              </button>
            </div>
          ) : null}

          <div className="relative z-20 border-t border-border/70 bg-card/90 p-4 md:p-6">
            <div className="space-y-3">
              {chatError ? <ApiErrorAlert error={chatError} /> : null}

              {availabilityAlert ? (
                <InlineAlert
                  variant="danger"
                  title={availabilityAlert.title}
                  message={availabilityAlert.message}
                  className="rounded-xl px-3 py-2 text-xs shadow-none"
                />
              ) : null}

              {isFollowUpContextLoading ? (
                <InlineAlert
                  variant="info"
                  title="正在加载追问上下文"
                  message="上一条分析的上下文仍在载入中，你现在也可以直接发送追问。"
                  className="rounded-xl px-3 py-2 text-xs shadow-none"
                />
              ) : null}

              {skills.length > 0 ? (
                <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
                  <span className="mt-1 flex-shrink-0 text-xs font-medium uppercase tracking-wider text-muted-text">
                     技能
                  </span>

                  <label className="group mt-0.5 flex cursor-pointer items-center gap-1.5 text-sm">
                    <input
                      type="radio"
                      name="skill"
                      value=""
                      checked={selectedSkill === ''}
                      onChange={() => setSelectedSkill('')}
                      className="chat-skill-radio"
                    />
                    <span className={cn('text-sm transition-colors', selectedSkill === '' ? 'font-medium text-foreground' : 'text-secondary-text group-hover:text-foreground')}>
                       通用分析
                    </span>
                  </label>

                  {skills.map((skill) => (
                    <label
                      key={skill.id}
                      className="group relative mt-0.5 flex cursor-pointer items-center gap-1.5"
                      onMouseEnter={() => setShowSkillDesc(skill.id)}
                      onMouseLeave={() => setShowSkillDesc(null)}
                    >
                      <input
                        type="radio"
                        name="skill"
                        value={skill.id}
                        checked={selectedSkill === skill.id}
                        onChange={() => setSelectedSkill(skill.id)}
                        className="chat-skill-radio"
                      />
                      <span className={cn('text-sm transition-colors', selectedSkill === skill.id ? 'font-medium text-foreground' : 'text-secondary-text group-hover:text-foreground')}>
                        {getSkillDisplayName(skill.id) || getSkillDisplayName(skill.name)}
                      </span>
                      {showSkillDesc === skill.id && skill.description ? (
                        <div className="skill-desc-tooltip">
                          <p className="skill-title">{getSkillDisplayName(skill.id) || getSkillDisplayName(skill.name)}</p>
                          <p>{getSkillDescription(skill.id, skill.description)}</p>
                        </div>
                      ) : null}
                    </label>
                  ))}
                </div>
              ) : null}

              <div className="flex items-end gap-3">
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="例如：分析 600519 / 贵州茅台这里还能参与吗？（回车发送，Shift + 回车换行）"
                  disabled={inputDisabled}
                  rows={1}
                  className={INPUT_CLASS}
                  style={{ height: 'auto' }}
                  onInput={(event) => {
                    const target = event.target as HTMLTextAreaElement;
                    target.style.height = 'auto';
                    target.style.height = `${Math.min(target.scrollHeight, 200)}px`;
                  }}
                />
                <Button
                  variant="primary"
                  onClick={() => void handleSend()}
                  disabled={!input.trim() || inputDisabled}
                  isLoading={loading}
                  className="btn-primary flex-shrink-0"
                >
                   发送
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatPage;
