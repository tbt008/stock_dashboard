import type React from 'react';
import { cn } from '../../utils/cn';

interface AppPageProps {
  children: React.ReactNode;
  className?: string;
}

export const AppPage: React.FC<AppPageProps> = ({ children, className = '' }) => {
  return (
    <main className={cn('relative mx-auto min-h-full w-full max-w-[1540px] px-3 pb-10 pt-3 md:px-5 md:pt-5 lg:px-8 lg:pt-6', className)}>
      <div className="pointer-events-none absolute inset-0 rounded-[2rem] bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.08),transparent_24%),radial-gradient(circle_at_top,rgba(255,255,255,0.035),transparent_34%),linear-gradient(180deg,transparent,rgba(255,255,255,0.01))]" />
      <div className="relative space-y-6">{children}</div>
    </main>
  );
};
