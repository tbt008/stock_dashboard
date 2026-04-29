import type React from 'react';
import { cn } from '../../utils/cn';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  eyebrow,
  title,
  description,
  actions,
  className = '',
}) => {
  return (
    <header className={cn('relative overflow-hidden rounded-[1.7rem] border border-white/8 bg-[linear-gradient(180deg,rgba(16,30,49,0.96),rgba(10,19,31,0.99))] px-5 py-6 shadow-[0_16px_38px_rgba(0,0,0,0.26)] md:px-6', className)}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.1),transparent_22%),linear-gradient(180deg,rgba(255,255,255,0.03),transparent_30%)]" />
      <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="relative max-w-3xl">
          {eyebrow ? <span className="label-uppercase">{eyebrow}</span> : null}
          <h1 className="mt-3 text-2xl font-semibold tracking-[-0.04em] text-slate-50 md:text-[2.25rem]">{title}</h1>
          {description ? <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400 md:text-base">{description}</p> : null}
        </div>
        {actions ? <div className="relative flex flex-wrap items-center gap-2 md:justify-end">{actions}</div> : null}
      </div>
    </header>
  );
};
