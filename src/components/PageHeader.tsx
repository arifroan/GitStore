import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { isPlainLeftClick } from '../lib/profileRoutes';

interface PageHeaderProps {
  sectionLabel: string;
  title: string;
  description: string;
  onGoHome: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}

export default function PageHeader({
  sectionLabel,
  title,
  description,
  onGoHome,
  actions,
  children,
}: PageHeaderProps) {
  return (
    <section className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0E121B]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          <a
            href="/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onGoHome();
            }}
            className="hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            Home
          </a>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span className="text-[#111318] dark:text-slate-100 font-medium truncate">
            {sectionLabel}
          </span>
        </nav>

        <div className="mt-3 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#111318] dark:text-slate-100 text-balance">
              {title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {description}
            </p>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
          )}
        </div>

        {children && <div className="mt-6">{children}</div>}
      </div>
    </section>
  );
}
