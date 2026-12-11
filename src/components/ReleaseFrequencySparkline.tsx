import { memo, useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import type { GitHubRelease } from '../types/store';

interface ReleaseFrequencySparklineProps {
  repoFullName: string;
  releases: GitHubRelease[];
  loading?: boolean;
  onOpenReleases?: () => void;
}

interface MonthlyReleaseBucket {
  key: string;
  shortLabel: string;
  label: string;
  count: number;
  tags: string[];
}

interface ReleaseTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyReleaseBucket }>;
}

const MONTH_SHORT_FMT = new Intl.DateTimeFormat('en-US', { month: 'short' });
const MONTH_FULL_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
});

function buildTrailingYearBuckets(releases: GitHubRelease[]): {
  buckets: MonthlyReleaseBucket[];
  totalLastYear: number;
  activeMonths: number;
  maxCount: number;
  rangeLabel: string;
} {
  const now = new Date();
  const buckets: MonthlyReleaseBucket[] = [];
  const byKey = new Map<string, MonthlyReleaseBucket>();

  for (let offset = 11; offset >= 0; offset -= 1) {
    const dt = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const bucket: MonthlyReleaseBucket = {
      key,
      shortLabel: MONTH_SHORT_FMT.format(dt),
      label: MONTH_FULL_FMT.format(dt),
      count: 0,
      tags: [],
    };
    buckets.push(bucket);
    byKey.set(key, bucket);
  }

  for (const rel of releases) {
    const rawDate = rel.published_at;
    if (!rawDate) continue;
    const ms = Date.parse(rawDate);
    if (!Number.isFinite(ms)) continue;
    const dt = new Date(ms);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const target = byKey.get(key);
    if (!target) continue;
    target.count += 1;
    if (rel.tag_name && target.tags.length < 3) {
      target.tags.push(rel.tag_name);
    }
  }

  let totalLastYear = 0;
  let activeMonths = 0;
  let maxCount = 0;
  for (const b of buckets) {
    totalLastYear += b.count;
    if (b.count > 0) activeMonths += 1;
    if (b.count > maxCount) maxCount = b.count;
  }

  const first = buckets[0]?.label ?? '';
  const last = buckets[buckets.length - 1]?.label ?? '';

  return {
    buckets,
    totalLastYear,
    activeMonths,
    maxCount,
    rangeLabel: first && last ? `${first} – ${last}` : 'Past 12 months',
  };
}

function ReleaseSparklineTooltip({ active, payload }: ReleaseTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#161B27]/95 px-2.5 py-1.5 shadow-md text-[11px] font-mono tabular-nums pointer-events-none max-w-[200px]">
      <div className="text-slate-500 dark:text-slate-400">{pt.label}</div>
      <div className="mt-0.5 font-semibold text-[#111318] dark:text-slate-100">
        {pt.count === 0
          ? 'No releases'
          : pt.count === 1
            ? '1 release'
            : `${pt.count} releases`}
      </div>
      {pt.tags.length > 0 && (
        <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
          {pt.tags.join(', ')}
          {pt.count > pt.tags.length ? ` +${pt.count - pt.tags.length}` : ''}
        </div>
      )}
    </div>
  );
}

const ReleaseFrequencySparkline = memo(function ReleaseFrequencySparkline({
  repoFullName,
  releases,
  loading = false,
  onOpenReleases,
}: ReleaseFrequencySparklineProps) {
  const { isDark } = useTheme();
  const rawGradientId = useId();
  const gradientId = `relspark-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const summary = useMemo(() => buildTrailingYearBuckets(releases), [releases]);

  const activityMeta = useMemo(() => {
    if (summary.totalLastYear >= 12) {
      return {
        label: 'High cadence',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        stroke: isDark ? '#34D399' : '#059669',
      };
    }
    if (summary.totalLastYear >= 4) {
      return {
        label: 'Active',
        textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
        stroke: isDark ? '#60A5FA' : '#1D4ED8',
      };
    }
    if (summary.totalLastYear >= 1) {
      return {
        label: 'Occasional',
        textClass: 'text-amber-700 dark:text-amber-400',
        stroke: isDark ? '#FBBF24' : '#D97706',
      };
    }
    return {
      label: 'No tagged releases',
      textClass: 'text-slate-500 dark:text-slate-400',
      stroke: isDark ? '#64748B' : '#94A3B8',
    };
  }, [summary.totalLastYear, isDark]);

  if (loading && releases.length === 0) {
    return (
      <div
        className="py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        aria-busy="true"
        aria-label={`Loading 12-month release frequency for ${repoFullName}`}
      >
        <div className="space-y-1.5">
          <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-40 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
        </div>
        <div className="h-11 w-full sm:w-56 md:w-64 rounded-md bg-slate-100/85 dark:bg-slate-800/60 animate-pulse" />
      </div>
    );
  }

  const fillStartOpacity =
    summary.totalLastYear > 0 ? (isDark ? 0.24 : 0.16) : 0.06;

  return (
    <div
      className="py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-6"
      role="region"
      aria-label={`Past year release frequency for ${repoFullName}`}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Release Frequency (12m)
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className={`font-medium ${activityMeta.textClass}`}>
            {activityMeta.label}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {summary.totalLastYear === 1
              ? '1 release'
              : `${summary.totalLastYear} releases`}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.activeMonths > 0
              ? `across ${summary.activeMonths} of 12 months`
              : summary.rangeLabel}
          </span>
          {onOpenReleases && releases.length > 0 && (
            <button
              type="button"
              onClick={onOpenReleases}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              <span>History</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div
        className="w-full sm:w-56 md:w-64 shrink-0"
        role="img"
        aria-label={`Monthly release frequency sparkline for ${repoFullName}: ${summary.totalLastYear} releases over the past 12 months (${activityMeta.label})`}
      >
        <div className="h-11 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={summary.buckets}
              margin={{ top: 4, right: 3, left: 3, bottom: 2 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={activityMeta.stroke}
                    stopOpacity={fillStartOpacity}
                  />
                  <stop
                    offset="100%"
                    stopColor={activityMeta.stroke}
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <YAxis
                hide
                domain={[0, Math.max(summary.maxCount, 1)]}
              />
              <Tooltip
                content={<ReleaseSparklineTooltip />}
                cursor={{
                  stroke: isDark ? '#334155' : '#CBD5E1',
                  strokeWidth: 1,
                  strokeDasharray: '2 2',
                }}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="count"
                stroke={activityMeta.stroke}
                strokeWidth={1.75}
                fill={`url(#${gradientId})`}
                dot={false}
                activeDot={{
                  r: 3,
                  fill: activityMeta.stroke,
                  stroke: isDark ? '#0B0E14' : '#FFFFFF',
                  strokeWidth: 1.5,
                }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500 tabular-nums px-0.5">
          <span>{summary.buckets[0]?.shortLabel}</span>
          <span>{summary.buckets[5]?.shortLabel}</span>
          <span>{summary.buckets[11]?.shortLabel}</span>
        </div>
      </div>
    </div>
  );
});

export default ReleaseFrequencySparkline;
