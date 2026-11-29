import { Activity } from 'lucide-react';
import type { RepoHealthSummary } from '../lib/repoHealth';

interface RepoHealthCardProps {
  health: RepoHealthSummary;
  isLiveEnriched: boolean;
}

const TONE_STYLES: Record<
  RepoHealthSummary['tone'],
  { gradeText: string; barFill: string; labelText: string }
> = {
  emerald: {
    gradeText: 'text-emerald-700 dark:text-emerald-400',
    barFill: 'bg-emerald-600 dark:bg-emerald-500',
    labelText: 'text-emerald-700 dark:text-emerald-400',
  },
  blue: {
    gradeText: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    barFill: 'bg-[#1D4ED8] dark:bg-[#3B82F6]',
    labelText: 'text-[#1D4ED8] dark:text-[#60A5FA]',
  },
  amber: {
    gradeText: 'text-amber-700 dark:text-amber-400',
    barFill: 'bg-amber-600 dark:bg-amber-500',
    labelText: 'text-amber-700 dark:text-amber-400',
  },
  red: {
    gradeText: 'text-rose-700 dark:text-rose-400',
    barFill: 'bg-rose-600 dark:bg-rose-500',
    labelText: 'text-rose-700 dark:text-rose-400',
  },
};

export default function RepoHealthCard({ health, isLiveEnriched }: RepoHealthCardProps) {
  const styles = TONE_STYLES[health.tone];

  return (
    <section
      aria-labelledby="repo-health-heading"
      className="mb-6 bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            <h2
              id="repo-health-heading"
              className="font-display text-base font-semibold text-[#111318] dark:text-slate-100"
            >
              Maintenance Health & Grade
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Transparent 4-factor score combining recency, commit cadence, issue backlog ratio, and release governance
            {isLiveEnriched ? ' · refined with live GitHub signals' : ''}.
          </p>
        </div>

        <div className="flex items-baseline gap-3 shrink-0 tabular-nums">
          <div className="text-right">
            <div className={`font-mono text-2xl font-bold leading-none ${styles.gradeText}`}>
              {health.grade}
            </div>
            <div className={`mt-1 text-[11px] font-medium ${styles.labelText}`}>
              {health.tier}
            </div>
          </div>
          <div className="pl-3 border-l border-slate-200 dark:border-slate-800 text-right">
            <div className="font-mono text-lg font-semibold text-[#111318] dark:text-slate-100 leading-none">
              {health.score}
              <span className="text-xs font-normal text-slate-400 dark:text-slate-500">/100</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Health score</div>
          </div>
        </div>
      </div>

      {/* 4 Transparent Factors */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
        {health.factors.map((factor) => (
          <div key={factor.id}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-[#111318] dark:text-slate-200">
                {factor.label}
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {factor.score}/{factor.maxScore}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${styles.barFill}`}
                style={{ width: `${Math.min(100, Math.max(4, factor.pct))}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              {factor.detail}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
