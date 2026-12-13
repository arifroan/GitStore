import type { ReactNode } from 'react';
import { ChevronRight, Menu, Settings } from 'lucide-react';
import type { DashboardSectionId } from '../../lib/profileRoutes';
import { isPlainLeftClick } from '../../lib/profileRoutes';
import { DASHBOARD_SECTIONS, getDashboardSectionMeta } from './types';
import SpringCounterBadge from '../SpringCounterBadge';

interface DashboardHeaderProps {
  activeSection: DashboardSectionId;
  unreadNotifications: number;
  libraryCount?: number;
  onOpenMobileNav: () => void;
  onNavigate: (path: string) => void;
  actions?: ReactNode;
}

export default function DashboardHeader({
  activeSection,
  unreadNotifications,
  libraryCount = 0,
  onOpenMobileNav,
  onNavigate,
  actions,
}: DashboardHeaderProps) {
  const meta = getDashboardSectionMeta(activeSection);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
      {/* Main Header Row */}
      <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {/* Mobile / Tablet Drawer Toggle */}
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open dashboard menu"
            className="lg:hidden inline-flex items-center justify-center h-11 w-11 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#181E2B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            {/* Breadcrumb */}
            <nav
              aria-label="Dashboard breadcrumb"
              className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mb-0.5"
            >
              <a
                href="/dashboard"
                onClick={(e) => handleLink(e, '/dashboard')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Dashboard
              </a>
              {activeSection !== 'overview' && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {meta.label}
                  </span>
                </>
              )}
            </nav>

            <h1 className="text-lg sm:text-xl font-display font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {meta.title}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
              {meta.description}
            </p>
          </div>
        </div>

        {/* Right Quick Actions */}
        <div className="flex items-center flex-wrap gap-2 shrink-0">
          {actions}
          <a
            href="/settings"
            onClick={(e) => handleLink(e, '/settings')}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#181E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Settings className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>Settings</span>
          </a>
        </div>
      </div>

      {/* Tablet Adaptive Horizontal Section Rail (md to lg) */}
      <nav
        aria-label="Dashboard sections"
        className="hidden md:flex lg:hidden items-center gap-1 px-4 pb-2.5 overflow-x-auto scrollbar-none border-t border-slate-100 dark:border-slate-800/70 pt-2"
      >
        {DASHBOARD_SECTIONS.map((section) => {
          const active = section.id === activeSection;
          return (
            <a
              key={section.id}
              href={section.path}
              onClick={(e) => handleLink(e, section.path)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <span>{section.shortLabel}</span>
              {section.id === 'apps' && (
                <SpringCounterBadge
                  count={libraryCount}
                  format={(n) => (n > 99 ? '99+' : String(n))}
                  className="font-mono tabular-nums text-[10px] opacity-80"
                />
              )}
              {section.id === 'notifications' && (
                <SpringCounterBadge
                  count={unreadNotifications}
                  format={(n) => (n > 99 ? '99+' : String(n))}
                  className="px-1.5 py-0.2 rounded bg-blue-600 text-white font-mono tabular-nums text-[10px]"
                />
              )}
            </a>
          );
        })}
      </nav>
    </header>
  );
}
