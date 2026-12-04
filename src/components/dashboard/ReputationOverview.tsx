import { Award, CheckCircle2 } from 'lucide-react';
import type { ReputationSummary } from '../../types/store';
import { MEMBERSHIP_LEVELS } from '../../lib/reputation';
import { formatRelativeDate } from '../../lib/githubApi';
import { getLevelAccentClass } from '../ProfileCard';
import AchievementList from './AchievementList';

interface ReputationOverviewProps {
  reputation: ReputationSummary;
}

const BREAKDOWN_ITEMS: Array<{
  key: keyof ReputationSummary['breakdown'];
  label: string;
  cap: number;
}> = [
  { key: 'profile', label: 'Developer Profile & Identity', cap: 120 },
  { key: 'curation', label: 'Repository Curation', cap: 300 },
  { key: 'collections', label: 'Curated Collections', cap: 200 },
  { key: 'reviews', label: 'Community Reviews', cap: 400 },
  { key: 'community', label: 'Upvotes & Community Impact', cap: 300 },
];

export default function ReputationOverview({ reputation }: ReputationOverviewProps) {
  return (
    <div className="space-y-5">
      {/* Level Progress Hero */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-violet-700 dark:text-violet-400" />
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                {reputation.level}
              </h2>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold font-mono tabular-nums ${getLevelAccentClass(reputation.level)}`}
              >
                {reputation.totalPoints.toLocaleString()} pts
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {reputation.nextLevel
                ? `${reputation.pointsToNextLevel.toLocaleString()} points needed to reach ${reputation.nextLevel}.`
                : 'You have reached the highest GitiHub membership tier.'}
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {reputation.earnedAchievements.length} / {reputation.achievements.length} badges unlocked
          </div>
        </div>

        <div className="mt-4 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
            style={{ width: `${Math.min(100, Math.max(3, reputation.levelProgressPct))}%` }}
          />
        </div>

        {/* Tier Ladder */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2">
          {MEMBERSHIP_LEVELS.map((tier) => {
            const reached = reputation.totalPoints >= tier.minPoints;
            const current = reputation.level === tier.level;
            return (
              <div
                key={tier.level}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  current
                    ? 'border-blue-500/70 bg-blue-50/70 dark:bg-blue-500/10'
                    : reached
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131D]'
                      : 'border-slate-200/70 dark:border-slate-800/70 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {tier.level}
                  </span>
                  {reached && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </div>
                <p className="mt-0.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  {tier.minPoints.toLocaleString()}+ pts
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Category Breakdown */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5">
        <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
          Points Breakdown
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Reputation is computed directly from verifiable profile, curation, review, and community activity.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {BREAKDOWN_ITEMS.map((item) => {
            const pts = reputation.breakdown[item.key];
            const pct = Math.min(100, Math.round((pts / item.cap) * 100));
            return (
              <div
                key={item.key}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0E131D] p-3"
              >
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block truncate">
                  {item.label}
                </span>
                <p className="mt-1 text-lg font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {pts}{' '}
                  <span className="text-xs font-normal text-slate-400">/ {item.cap}</span>
                </p>
                <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievements */}
      <AchievementList achievements={reputation.achievements} />

      {/* Contribution Ledger */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Contribution Ledger
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified reputation events calculated from your account history.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {reputation.ledger.length} entries
          </span>
        </div>

        {reputation.ledger.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Complete your profile, save repositories, or publish reviews to start recording contribution entries.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {reputation.ledger.slice(0, 20).map((entry) => (
              <li
                key={entry.eventKey}
                className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-white truncate">
                    {entry.label}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                    {entry.category} · {formatRelativeDate(entry.occurredAt)}
                  </p>
                </div>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  +{entry.points} pts
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
