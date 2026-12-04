import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock } from 'lucide-react';
import type { AchievementBadge } from '../../types/store';

interface AchievementListProps {
  achievements: AchievementBadge[];
}

const TIER_STYLES: Record<AchievementBadge['tier'], string> = {
  bronze: 'text-amber-700 dark:text-amber-400',
  silver: 'text-slate-600 dark:text-slate-300',
  gold: 'text-yellow-700 dark:text-yellow-400',
  platinum: 'text-blue-700 dark:text-blue-400',
};

export default function AchievementList({ achievements }: AchievementListProps) {
  const [filter, setFilter] = useState<'all' | 'earned' | 'locked'>('all');

  const filtered = useMemo(() => {
    if (filter === 'earned') return achievements.filter((a) => a.earned);
    if (filter === 'locked') return achievements.filter((a) => !a.earned);
    return achievements;
  }, [achievements, filter]);

  const earnedCount = achievements.filter((a) => a.earned).length;

  return (
    <section
      aria-label="Achievement badges"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            Achievements & Badges
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            {earnedCount} unlocked · {achievements.length - earnedCount} remaining
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${achievements.length})` },
              { id: 'earned', label: `Unlocked (${earnedCount})` },
              { id: 'locked', label: `Locked (${achievements.length - earnedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No badges match this filter.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((badge) => {
            const hasProgress =
              typeof badge.progressCurrent === 'number' &&
              typeof badge.progressTarget === 'number' &&
              badge.progressTarget > 0;
            const pct = hasProgress
              ? Math.min(
                  100,
                  Math.round(((badge.progressCurrent ?? 0) / (badge.progressTarget ?? 1)) * 100)
                )
              : badge.earned
                ? 100
                : 0;

            return (
              <div
                key={badge.id}
                className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2.5 ${
                  badge.earned
                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151A26]'
                    : 'border-slate-200/80 dark:border-slate-800/80 bg-slate-50/60 dark:bg-[#0E131D] opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {badge.earned ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Lock className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                        {badge.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {badge.description}
                      </p>
                    </div>
                  </div>
                  <Award className={`h-4 w-4 shrink-0 ${TIER_STYLES[badge.tier]}`} />
                </div>

                <div>
                  {hasProgress && (
                    <div className="mb-1.5">
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            badge.earned
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{badge.tier}</span>
                    <span>
                      {hasProgress
                        ? `${Math.min(badge.progressCurrent ?? 0, badge.progressTarget ?? 0)}/${badge.progressTarget} · `
                        : ''}
                      +{badge.points} pts
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
