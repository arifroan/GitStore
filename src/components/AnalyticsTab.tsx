import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  ExternalLink,
  Flame,
  GitCommitHorizontal,
  Hash,
  Minus,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../contexts/ThemeContext';
import { formatCompactNumber, toSafeExternalUrl } from '../lib/githubApi';
import type {
  AnalyticsDailyCommitPoint,
  AnalyticsWeeklyCommitPoint,
  GitHubRepoAnalyticsResponse,
} from '../types/store';

interface AnalyticsTabProps {
  owner: string;
  repo: string;
  fallbackTopics?: string[];
  totalContributorsCount?: number | null;
  data: GitHubRepoAnalyticsResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: (force?: boolean) => void;
}

type CommitWindow = '12w' | '26w' | '52w';

interface CommitTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: AnalyticsWeeklyCommitPoint }>;
}

function CommitFrequencyTooltip({ active, payload }: CommitTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] px-3 py-2 shadow-md text-xs">
      <div className="font-mono text-slate-500 dark:text-slate-400">
        Week of {point.label}
      </div>
      <div className="mt-0.5 font-mono font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
        {point.commits.toLocaleString('en-US')} commit{point.commits === 1 ? '' : 's'}
      </div>
    </div>
  );
}

interface DailyCommitTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: AnalyticsDailyCommitPoint }>;
}

function DailyCommitActivityTooltip({ active, payload }: DailyCommitTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] px-3 py-2 shadow-md text-xs">
      <div className="font-mono text-slate-500 dark:text-slate-400">
        {point.label} ({point.date} UTC)
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-600 dark:text-slate-300">Commits</span>
        <span className="font-semibold text-[#111318] dark:text-slate-100">
          {point.commits.toLocaleString('en-US')}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-600 dark:text-slate-300">7-day avg</span>
        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
          {point.rollingAvg.toFixed(1)} / day
        </span>
      </div>
    </div>
  );
}

const TOPIC_SCALE_CLASSES: Record<number, string> = {
  5: 'text-lg font-semibold text-[#111318] dark:text-slate-100',
  4: 'text-base font-medium text-[#1D4ED8] dark:text-[#60A5FA]',
  3: 'text-sm font-medium text-slate-700 dark:text-slate-200',
  2: 'text-[13px] font-normal text-slate-600 dark:text-slate-300',
  1: 'text-xs font-normal text-slate-500 dark:text-slate-400',
};

function getActivityTone(
  level: GitHubRepoAnalyticsResponse['activityLevel']
): { textClass: string; icon: 'high' | 'steady' | 'occasional' | 'low' } {
  switch (level) {
    case 'High Velocity':
      return { textClass: 'text-emerald-700 dark:text-emerald-400', icon: 'high' };
    case 'Steady Activity':
      return { textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]', icon: 'steady' };
    case 'Occasional Updates':
      return { textClass: 'text-amber-700 dark:text-amber-400', icon: 'occasional' };
    default:
      return { textClass: 'text-slate-600 dark:text-slate-400', icon: 'low' };
  }
}

export default function AnalyticsTab({
  owner,
  repo,
  fallbackTopics = [],
  totalContributorsCount = null,
  data,
  loading,
  error,
  onRetry,
}: AnalyticsTabProps) {
  const { isDark } = useTheme();
  const [windowMode, setWindowMode] = useState<CommitWindow>('12w');
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const githubPulseUrl = `https://github.com/${safeOwner}/${safeRepo}/pulse`;
  const githubContributorsUrl = `https://github.com/${safeOwner}/${safeRepo}/graphs/contributors`;

  const visibleWeeklyCommits = useMemo(() => {
    const all = data?.weeklyCommits ?? [];
    if (windowMode === '12w') return all.slice(-12);
    if (windowMode === '26w') return all.slice(-26);
    return all;
  }, [data?.weeklyCommits, windowMode]);

  const visibleWindowStats = useMemo(() => {
    const total = visibleWeeklyCommits.reduce((sum, w) => sum + w.commits, 0);
    const peak = visibleWeeklyCommits.reduce((max, w) => Math.max(max, w.commits), 0);
    return { total, peak };
  }, [visibleWeeklyCommits]);

  const daily30dSeries = useMemo(() => data?.dailyCommitsLast30d ?? [], [data?.dailyCommitsLast30d]);

  const daily30dSummary = useMemo(() => {
    if (daily30dSeries.length === 0) {
      return { total: 0, activeDays: 0, avgPerDay: 0, peakDay: null as AnalyticsDailyCommitPoint | null };
    }
    let total = 0;
    let activeDays = 0;
    let peakDay: AnalyticsDailyCommitPoint | null = null;
    for (const point of daily30dSeries) {
      total += point.commits;
      if (point.commits > 0) activeDays += 1;
      if (!peakDay || point.commits > peakDay.commits) {
        peakDay = point;
      }
    }
    const avgPerDay = Math.round((total / daily30dSeries.length) * 10) / 10;
    return { total, activeDays, avgPerDay, peakDay };
  }, [daily30dSeries]);

  const effectiveTopics = useMemo(() => {
    if (data?.topics && data.topics.length > 0) {
      return data.topics;
    }
    return fallbackTopics.slice(0, 24).map((t, idx) => {
      const clean = t.trim().toLowerCase();
      const weight = idx < 2 ? 5 : idx < 5 ? 4 : idx < 10 ? 3 : idx < 16 ? 2 : 1;
      return {
        name: clean,
        weight,
        url: `https://github.com/topics/${encodeURIComponent(clean)}`,
      };
    });
  }, [data?.topics, fallbackTopics]);

  const maxDayCommits = useMemo(() => {
    if (!data?.dayOfWeek) return 1;
    return Math.max(1, ...data.dayOfWeek.map((d) => d.commits));
  }, [data?.dayOfWeek]);

  const maxContributorTotal = useMemo(() => {
    if (!data?.topContributors || data.topContributors.length === 0) return 1;
    return Math.max(1, ...data.topContributors.map((c) => c.totalContributions));
  }, [data?.topContributors]);

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-between gap-3">
          <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-5 space-y-2">
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-6 w-20 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
            </div>
          ))}
        </div>
        <div className="p-6">
          <div className="h-52 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
        <AlertTriangle className="w-7 h-7 text-amber-600 dark:text-amber-400 mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
          Unable to load repository analytics
        </h3>
        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {error}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onRetry(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          <a
            href={githubPulseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 whitespace-nowrap shrink-0"
          >
            <span>GitHub Insights</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const activityTone = getActivityTone(data.activityLevel);
  const canToggleLongWindow = data.weeklyCommits.length > 12;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header Bar */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <Activity className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            <h2 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
              Repository Analytics
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              · {data.commitSource === 'stats' ? '52-week GitHub stats' : `Last ${data.recentCommitWindowCount} commits`}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onRetry(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <a
              href={githubPulseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              <span>GitHub Pulse</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* 4-Column Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          {/* KPI 1: Activity Level */}
          <div className="px-5 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Activity Level</div>
            <div
              className={`mt-1.5 flex items-center gap-1.5 text-base font-semibold ${activityTone.textClass}`}
            >
              {activityTone.icon === 'high' ? (
                <Flame className="w-4 h-4 shrink-0" />
              ) : (
                <Activity className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{data.activityLevel}</span>
            </div>
            <div className="mt-1 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              {data.commitsLast30d.toLocaleString('en-US')} commits in last 30d
            </div>
          </div>

          {/* KPI 2: Commit Frequency */}
          <div className="px-5 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Commit Frequency</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                {data.commitsPerWeekAvg}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">/ week</span>
            </div>
            <div className="mt-1 flex items-center gap-1 text-xs tabular-nums">
              {data.commitTrendPct === null ? (
                <span className="text-slate-500 dark:text-slate-400 font-mono">
                  Peak {data.peakWeekCommits} / wk
                </span>
              ) : data.commitTrendPct > 0 ? (
                <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-mono">
                  <ArrowUpRight className="w-3.5 h-3.5" />+{data.commitTrendPct}% vs prior 4w
                </span>
              ) : data.commitTrendPct < 0 ? (
                <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 font-mono">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  {data.commitTrendPct}% vs prior 4w
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 text-slate-600 dark:text-slate-400 font-mono">
                  <Minus className="w-3 h-3" />
                  Steady vs prior 4w
                </span>
              )}
            </div>
          </div>

          {/* KPI 3: Contributor Velocity */}
          <div className="px-5 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Contributor Velocity</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                {data.recentActiveContributors}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">active authors</span>
            </div>
            <div className="mt-1 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              {data.commitsPerActiveContributor} commits / author
              {typeof totalContributorsCount === 'number' && totalContributorsCount > 0
                ? ` · ${formatCompactNumber(totalContributorsCount)} total`
                : ''}
            </div>
          </div>

          {/* KPI 4: Maintainer Distribution */}
          <div className="px-5 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Commit Distribution</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                {data.topContributorSharePct}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">top author share</span>
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {data.concentrationLabel}
              {data.recentCommitWindowCount > 0
                ? ` (last ${data.recentCommitWindowCount} commits)`
                : ''}
            </div>
          </div>
        </div>

        {/* Granular 30-Day Daily Commit Activity Chart (Recharts) */}
        <div className="px-5 sm:px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                <span>30-Day Daily Commit Activity</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {daily30dSummary.total.toLocaleString('en-US')} commits · {daily30dSummary.activeDays}/30 active days · {daily30dSummary.avgPerDay.toFixed(1)}/day avg
                {daily30dSummary.peakDay && daily30dSummary.peakDay.commits > 0
                  ? ` · Peak: ${daily30dSummary.peakDay.commits} (${daily30dSummary.peakDay.label})`
                  : ''}
              </p>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#1D4ED8]/75 dark:bg-[#3B82F6]/80"
                />
                <span>Daily commits</span>
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="inline-block w-3 h-0.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                <span>7-day avg</span>
              </span>
            </div>
          </div>

          {daily30dSeries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Daily commit history is not available for this repository.
            </div>
          ) : daily30dSummary.total === 0 ? (
            <div className="py-8 px-4 rounded-lg border border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B] text-center text-xs text-slate-500 dark:text-slate-400">
              0 commits recorded on the default branch over the last 30 days. Check the weekly cadence below for earlier maintenance activity.
            </div>
          ) : (
            <div className="h-56 w-full" aria-label="30-day daily commit activity chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={daily30dSeries}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#1E293B' : '#E2E8F0'}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    content={<DailyCommitActivityTooltip />}
                    cursor={{
                      fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)',
                    }}
                  />
                  <Bar
                    dataKey="commits"
                    name="Daily commits"
                    fill={isDark ? 'rgba(59, 130, 246, 0.72)' : 'rgba(29, 78, 216, 0.72)'}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={18}
                  />
                  <Line
                    type="monotone"
                    dataKey="rollingAvg"
                    name="7-day avg"
                    stroke={isDark ? '#34D399' : '#059669'}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 3.5, strokeWidth: 0, fill: isDark ? '#34D399' : '#059669' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Commit Frequency Bar Chart Section */}
        <div className="px-5 sm:px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
                <GitCommitHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Commit Frequency</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {visibleWindowStats.total.toLocaleString('en-US')} commits across {visibleWeeklyCommits.length}w · Peak week: {visibleWindowStats.peak.toLocaleString('en-US')}
              </p>
            </div>

            {canToggleLongWindow && (
              <div
                role="group"
                aria-label="Commit chart timeframe"
                className="flex items-center gap-1 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-md"
              >
                {(
                  [
                    { id: '12w', label: '12W' },
                    { id: '26w', label: '26W' },
                    { id: '52w', label: '52W' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWindowMode(opt.id)}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      windowMode === opt.id
                        ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleWeeklyCommits.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No recent commit history returned by GitHub for this repository.
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={visibleWeeklyCommits}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#1E293B' : '#E2E8F0'}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={22}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    content={<CommitFrequencyTooltip />}
                    cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
                  />
                  <Bar
                    dataKey="commits"
                    fill={isDark ? '#3B82F6' : '#1D4ED8'}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Bottom 2-Column Split: Contributor Velocity & Topic Cloud + Day Cadence */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Left: Contributor Velocity */}
          <div className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
                  <Users className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Top Contributors &amp; Velocity</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Lifetime commits paired with recent {data.recentCommitWindowCount}-commit velocity
                </p>
              </div>
              <a
                href={githubContributorsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                <span>All</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {data.topContributors.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                No public contributor breakdown available for this repository.
              </p>
            ) : (
              <div className="space-y-3">
                {data.topContributors.map((contributor) => {
                  const barPct = Math.max(
                    4,
                    Math.round((contributor.totalContributions / maxContributorTotal) * 100)
                  );
                  const safeProfileUrl = toSafeExternalUrl(contributor.htmlUrl);
                  const safeAvatarUrl = toSafeExternalUrl(contributor.avatarUrl);
                  const showAvatar = Boolean(safeAvatarUrl && !failedAvatars[contributor.login]);

                  return (
                    <div key={contributor.login} className="space-y-1">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {showAvatar ? (
                            <img
                              src={safeAvatarUrl!}
                              alt={`${contributor.login} avatar`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedAvatars((prev) => ({
                                  ...prev,
                                  [contributor.login]: true,
                                }))
                              }
                              className="w-5 h-5 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 uppercase"
                            >
                              {contributor.login.slice(0, 1)}
                            </span>
                          )}
                          {safeProfileUrl ? (
                            <a
                              href={safeProfileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono font-medium text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline truncate"
                            >
                              {contributor.login}
                            </a>
                          ) : (
                            <span className="font-mono font-medium text-[#111318] dark:text-slate-100 truncate">
                              {contributor.login}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                          {contributor.recentCommits > 0 && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              +{contributor.recentCommits} recent
                            </span>
                          )}
                          <span className="text-slate-500 dark:text-slate-400">
                            {formatCompactNumber(contributor.totalContributions)} total
                          </span>
                        </div>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6]"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Topic Cloud + Day-of-Week Activity Cadence */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-6">
            <div>
              <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
                <Hash className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Topic Cloud</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Repository taxonomy tags sized by prominence — click any topic to explore on GitHub
              </p>

              {effectiveTopics.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  No topic tags have been published for this repository on GitHub.
                </p>
              ) : (
                <div
                  aria-label="Repository topic cloud"
                  className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2 leading-snug"
                >
                  {effectiveTopics.map((topic) => {
                    const safeTopicUrl = toSafeExternalUrl(topic.url);
                    const scaleClass =
                      TOPIC_SCALE_CLASSES[topic.weight] ?? TOPIC_SCALE_CLASSES[1];
                    return safeTopicUrl ? (
                      <a
                        key={topic.name}
                        href={safeTopicUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${scaleClass} hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-4 transition-colors`}
                      >
                        #{topic.name}
                      </a>
                    ) : (
                      <span key={topic.name} className={scaleClass}>
                        #{topic.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Day-of-Week Commit Cadence */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h4 className="text-xs font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Weekly Cadence by Day (UTC)</span>
                </h4>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.dayOfWeek
                    .reduce((sum, d) => sum + d.commits, 0)
                    .toLocaleString('en-US')}{' '}
                  commits
                </span>
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-20">
                {data.dayOfWeek.map((bucket) => {
                  const pct =
                    bucket.commits > 0
                      ? Math.max(12, Math.round((bucket.commits / maxDayCommits) * 100))
                      : 4;
                  return (
                    <div
                      key={bucket.day}
                      title={`${bucket.day}: ${bucket.commits.toLocaleString('en-US')} commits`}
                      className="flex flex-col items-center gap-1.5 h-full justify-end"
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t transition-colors ${
                            bucket.commits > 0
                              ? 'bg-[#1D4ED8]/80 dark:bg-[#3B82F6]/85'
                              : 'bg-slate-200 dark:bg-slate-800'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {bucket.day}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
