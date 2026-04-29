import type React from 'react';
import { useEffect, useState } from 'react';
import { BarChart3, Menu } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { Drawer } from '../common/Drawer';
import { SidebarNav } from './SidebarNav';
import { cn } from '../../utils/cn';
import { ThemeToggle } from '../theme/ThemeToggle';

type ShellProps = {
  children?: React.ReactNode;
};

export const Shell: React.FC<ShellProps> = ({ children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const collapsed = false;

  useEffect(() => {
    if (!mobileOpen) {
      return undefined;
    }

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileOpen]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-[linear-gradient(180deg,#08111d_0%,#0b1522_40%,#0a1320_100%)] text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.1),transparent_20%),radial-gradient(circle_at_top_right,rgba(20,184,166,0.06),transparent_18%),linear-gradient(180deg,rgba(255,255,255,0.02),transparent_20%)]" />
      <div className="pointer-events-none absolute left-1/2 top-0 h-[18rem] w-[44rem] -translate-x-1/2 rounded-full bg-[rgba(255,255,255,0.03)] blur-3xl" />

      <div className="fixed inset-x-0 top-0 z-40 px-3 pt-3 lg:hidden">
        <div className="mx-auto flex max-w-[1680px] items-center justify-between rounded-[1.2rem] border border-white/8 bg-[linear-gradient(180deg,rgba(15,28,45,0.96),rgba(10,19,31,0.99))] px-3 py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.26)] backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[0.95rem] border border-white/10 bg-white/[0.03] text-slate-300 transition-colors hover:border-white/16 hover:bg-white/[0.08] hover:text-slate-50"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex min-w-0 items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-[1rem] border border-cyan-300/14 bg-cyan-300/10 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.14)]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-50">DSA Terminal</p>
              <p className="truncate text-[11px] uppercase tracking-[0.22em] text-slate-500">Daily Stock Analysis</p>
            </div>
          </div>

          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </div>

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1720px] gap-4 px-3 pb-3 pt-[5.2rem] sm:px-4 sm:pb-4 sm:pt-[5.5rem] lg:px-6 lg:py-6">
        <aside
          className={cn(
            'sticky top-6 z-30 hidden shrink-0 overflow-visible rounded-[1.65rem] border border-white/8 bg-[linear-gradient(180deg,rgba(14,26,42,0.97),rgba(10,18,31,0.99))] p-3 shadow-[0_18px_40px_rgba(0,0,0,0.26)] backdrop-blur-xl transition-[width] duration-200 lg:flex',
            'max-h-[calc(100vh-3rem)] self-start',
            collapsed ? 'w-[88px]' : 'w-[248px]',
          )}
          aria-label="Desktop navigation"
        >
          <SidebarNav collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
        </aside>

        <main className="relative min-h-0 min-w-0 flex-1 touch-pan-y lg:pl-2">
          {children ?? <Outlet />}
        </main>
      </div>

      <Drawer
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="Navigation"
        width="max-w-xs"
        zIndex={90}
        side="left"
      >
        <SidebarNav onNavigate={() => setMobileOpen(false)} />
      </Drawer>
    </div>
  );
};
