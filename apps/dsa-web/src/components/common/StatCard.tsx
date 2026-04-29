import type React from 'react';
import { cn } from '../../utils/cn';

interface StatCardProps {
  /** Metric label, such as "Total Return". */
  label: string;
  /** Metric value, including numbers or percentages. */
  value: React.ReactNode;
  /** Supporting text, such as "Up 5% vs last month". */
  hint?: React.ReactNode;
  /** Optional trailing icon. */
  icon?: React.ReactNode;
  /** Tone variant that affects the border color. */
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger';
  /** Optional extra className. */
  className?: string;
}

const toneStyles = {
  default: 'border-white/8',
  primary: 'border-cyan-300/16',
  success: 'border-emerald-400/16',
  warning: 'border-amber-400/16',
  danger: 'border-rose-400/16',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  className = '',
}) => {
  return (
    <div className={cn('rounded-[1.45rem] border bg-[linear-gradient(180deg,rgba(14,26,42,0.96),rgba(10,18,31,0.99))] p-4 shadow-[0_12px_28px_rgba(0,0,0,0.22)] backdrop-blur-xl', toneStyles[tone], className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.24em] text-slate-500">{label}</p>
          <div className="mt-3 text-2xl font-semibold tracking-tight text-slate-50">{value}</div>
          {hint ? <div className="mt-2 text-sm text-slate-400">{hint}</div> : null}
        </div>
        {icon ? <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-2.5 text-cyan-200">{icon}</div> : null}
      </div>
    </div>
  );
};
