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
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-mesh-gradient" />
      <div className="pointer-events-none absolute left-1/2 top-0 h-[24rem] w-[56rem] -translate-x-1/2 rounded-full bg-[hsl(var(--primary)/0.08)] blur-3xl" />

      <div className="fixed inset-x-0 top-0 z-40 px-3 pt-3 lg:hidden">
        <div className="mx-auto flex max-w-[1680px] items-center justify-between rounded-[1.4rem] border border-border/70 bg-card/78 px-3 py-2.5 shadow-soft-card backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 bg-card/90 text-secondary-text transition-colors hover:bg-hover hover:text-foreground"
            aria-label="打开导航菜单"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex min-w-0 items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary-gradient text-primary-foreground shadow-[0_14px_28px_hsl(var(--primary)/0.24)]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">DSA Console</p>
              <p className="truncate text-[11px] text-secondary-text">Daily Stock Analysis</p>
            </div>
          </div>

          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </div>

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1720px] gap-3 px-3 pb-3 pt-[5.2rem] sm:px-4 sm:pb-4 sm:pt-[5.5rem] lg:px-5 lg:py-5">
        <aside
          className={cn(
            'sticky top-5 z-30 hidden shrink-0 overflow-visible rounded-[1.75rem] border border-[var(--shell-sidebar-border)] bg-card/76 p-3 shadow-soft-card backdrop-blur-xl transition-[width] duration-200 lg:flex',
            'max-h-[calc(100vh-2.5rem)] self-start',
            collapsed ? 'w-[88px]' : 'w-[248px]'
          )}
          aria-label="桌面侧边导航"
        >
          <SidebarNav collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
        </aside>

        <main className="relative min-h-0 min-w-0 flex-1 touch-pan-y lg:pl-1">
          {children ?? <Outlet />}
        </main>
      </div>

      <Drawer
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="导航菜单"
        width="max-w-xs"
        zIndex={90}
        side="left"
      >
        <SidebarNav onNavigate={() => setMobileOpen(false)} />
      </Drawer>
    </div>
  );
};
