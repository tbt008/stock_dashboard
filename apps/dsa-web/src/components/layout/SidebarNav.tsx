import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  BriefcaseBusiness,
  CandlestickChart,
  Filter,
  Home,
  LayoutList,
  LineChart,
  LogOut,
  MessageSquareQuote,
  Settings2,
  SquareTerminal,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAgentChatStore } from '../../stores/agentChatStore';
import { cn } from '../../utils/cn';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { StatusDot } from '../common/StatusDot';
import { ThemeToggle } from '../theme/ThemeToggle';

type SidebarNavProps = {
  collapsed?: boolean;
  onNavigate?: () => void;
};

type NavItem = {
  key: string;
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
  badge?: 'completion';
};

const NAV_ITEMS: NavItem[] = [
  { key: 'home', label: '首页', to: '/', icon: Home, exact: true },
  { key: 'analysis', label: '分析', to: '/analysis', icon: CandlestickChart },
  { key: 'monitor', label: '盯盘', to: '/monitor', icon: LineChart },
  { key: 'selector', label: '选股', to: '/selector', icon: Filter },
  { key: 'chat', label: '问股', to: '/chat', icon: MessageSquareQuote, badge: 'completion' },
  { key: 'configOverview', label: '配置总览', to: '/config-overview', icon: LayoutList },
  { key: 'portfolio', label: '持仓', to: '/portfolio', icon: BriefcaseBusiness },
  { key: 'backtest', label: '回测', to: '/backtest', icon: SquareTerminal },
  { key: 'settings', label: '设置', to: '/settings', icon: Settings2 },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({ collapsed = false, onNavigate }) => {
  const { authEnabled, logout } = useAuth();
  const completionBadge = useAgentChatStore((state) => state.completionBadge);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  return (
    <div className="flex h-full w-full flex-col">
      <div
        className={cn(
          'mb-5 rounded-[1.2rem] border border-white/8 bg-white/[0.03] p-3 shadow-[0_10px_24px_rgba(0,0,0,0.18)]',
          collapsed ? 'px-2 py-3' : '',
        )}
      >
        <div className={cn('flex items-center gap-3', collapsed ? 'justify-center' : '')}>
          <div className="flex h-11 w-11 items-center justify-center rounded-[1rem] border border-cyan-300/14 bg-cyan-300/8 text-cyan-200">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
            </div>
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="label-uppercase">Terminal</p>
              <p className="truncate text-sm font-semibold text-slate-50">DSA 交易终端</p>
              <p className="truncate text-xs text-slate-500">股票分析工作台</p>
            </div>
          ) : null}
        </div>
      </div>

      {!collapsed ? (
        <div className="mb-3 px-2">
          <p className="label-uppercase">Navigation</p>
        </div>
      ) : null}

      <nav className="flex flex-1 flex-col gap-2" aria-label="主导航">
        {NAV_ITEMS.map(({ key, label, to, icon: Icon, exact, badge }) => (
          <NavLink
            key={key}
            to={to}
            end={exact}
            onClick={onNavigate}
            aria-label={label}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-[1rem] border text-sm transition-all duration-200',
                'h-[var(--nav-item-height)]',
                collapsed ? 'justify-center px-0' : 'px-3.5',
                isActive
                  ? 'border-cyan-300/16 bg-cyan-300/8 text-slate-50 shadow-[0_10px_24px_rgba(0,0,0,0.18)]'
                  : 'border-transparent text-slate-400 hover:border-white/8 hover:bg-white/[0.04] hover:text-slate-100',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <motion.div
                    layoutId="activeIndicator"
                    className="absolute bottom-2 left-2 top-2 w-[var(--nav-indicator-width)] rounded-full bg-[var(--nav-indicator-bg)]"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.2 }}
                  />
                ) : null}
                <Icon
                  className={cn(
                    'h-5 w-5 shrink-0',
                    isActive ? 'text-[var(--nav-icon-active)]' : 'text-current',
                    collapsed ? '' : 'ml-1',
                  )}
                />
                {!collapsed ? <span className="truncate font-medium">{label}</span> : null}
                {badge === 'completion' && completionBadge ? (
                  <StatusDot
                    tone="info"
                    data-testid="chat-completion-badge"
                    className={cn(
                      'absolute right-3 border-2 border-background',
                      collapsed ? 'right-2 top-2' : '',
                    )}
                    aria-label="问股有新内容"
                  />
                ) : null}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mb-2 mt-5 w-full">
        <ThemeToggle variant="nav" collapsed={collapsed} />
      </div>

      {authEnabled ? (
        <button
          type="button"
          onClick={() => setShowLogoutConfirm(true)}
          className={cn(
            'mt-4 flex h-11 w-full cursor-pointer select-none items-center gap-3 rounded-[1rem] border border-transparent px-3 text-sm text-slate-400 transition-all hover:border-white/8 hover:bg-white/[0.04] hover:text-slate-100',
            collapsed ? 'justify-center px-2' : '',
          )}
        >
          <LogOut className="h-5 w-5 shrink-0" />
          {!collapsed ? <span>退出登录</span> : null}
        </button>
      ) : null}

      <ConfirmDialog
        isOpen={showLogoutConfirm}
        title="退出登录"
        message="确认退出当前登录会话吗？"
        confirmText="确认退出"
        cancelText="取消"
        isDanger
        onConfirm={() => {
          setShowLogoutConfirm(false);
          onNavigate?.();
          void logout();
        }}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </div>
  );
};
