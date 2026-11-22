import { useId } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from 'recharts';
import { useTheme } from '../contexts/ThemeContext';
import { formatCompactNumber } from '../lib/githubApi';
import type {
  GitHubStarGrowthResponse,
  StarSparklinePoint,
  StarSparklineSeries,
} from '../types/store';

type SparklineInput = StarSparklineSeries | GitHubStarGrowthResponse;

interface StarGrowthSparklineProps {
  repoFullName?: string;
  data: SparklineInput | null | undefined;
  loading?: boolean;
  error?: string | null;
  variant?: 'card' | 'compact';
}

interface SparklineTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: StarSparklinePoint }>;
}

function isSparklineSeries(value: SparklineInput): value is StarSparklineSeries {
  return 'totalAdded30d' in value;
}

function normalizeSparklineInput(
  data: SparklineInput | null | undefined,
  fallbackName?: string
): {
  fullName: string;
  totalAdded: number;
  points: StarSparklinePoint[];
  peakLabel: string | null;
  peakStars: number;
  windowLabel: string;
} | null {
  if (!data || !Array.isArray(data.points) || data.points.length < 2) {
    return null;
  }

  if (isSparklineSeries(data)) {
    return {
      fullName: data.fullName || fallbackName || 'repository',
      totalAdded: data.totalAdded30d,
      points: data.points,
      peakLabel: data.peakDay?.label ?? null,
      peakStars: data.peakDay?.stars ?? 0,
      windowLabel: '30d',
    };
  }

  return {
    fullName: fallbackName || `${data.owner}/${data.repo}`,
    totalAdded: data.totalAdded,
    points: data.points,
    peakLabel: data.peakBucket?.label ?? null,
    peakStars: data.peakBucket?.stars ?? 0,
    windowLabel: data.isPartialWindow ? `${data.observedDays}d` : '30d',
  };
}

function SparklineTooltip({ active, payload }: SparklineTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#161B27]/95 px-2.5 py-1.5 shadow-md text-[11px] font-mono tabular-nums pointer-events-none">
      <div className="text-slate-500 dark:text-slate-400">{pt.label}</div>
      <div className="mt-0.5 flex items-center gap-2">
        <span className="font-semibold text-[#111318] dark:text-slate-100">
          +{pt.stars.toLocaleString('en-US')}
        </span>
        <span className="text-slate-400 dark:text-slate-500">
          ({pt.cumulative.toLocaleString('en-US')} in 30d)
        </span>
      </div>
    </div>
  );
}

export default function StarGrowthSparkline({
  repoFullName,
  data,
  loading = false,
  error = null,
  variant = 'card',
}: StarGrowthSparklineProps) {
  const { isDark } = useTheme();
  const rawGradientId = useId();
  const gradientId = `spark-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const normalized = normalizeSparklineInput(data, repoFullName);
  const wrapperClass =
    variant === 'card'
      ? 'mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80'
      : '';
  const chartHeightClass = variant === 'compact' ? 'h-14' : 'h-11';

  if (loading && !normalized) {
    return (
      <div
        className={wrapperClass}
        aria-busy="true"
        aria-label={`Loading 30-day star growth for ${repoFullName || 'repository'}`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
          <span className="text-slate-400 dark:text-slate-500">30d star growth</span>
          <span className="h-3 w-12 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
        </div>
        <div
          className={`${chartHeightClass} w-full rounded-md bg-slate-100/85 dark:bg-slate-800/60 animate-pulse`}
        />
      </div>
    );
  }

  if (!normalized) {
    return (
      <div className={wrapperClass}>
        <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
          <span className="text-slate-500 dark:text-slate-400">30d star growth</span>
          <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">
            —
          </span>
        </div>
        <div
          className={`${chartHeightClass} flex items-center justify-center border-b border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500`}
        >
          {error ? 'Unable to load 30d history' : '30-day history unavailable'}
        </div>
      </div>
    );
  }

  const totalAdded = normalized.totalAdded;
  const maxCumulative =
    normalized.points[normalized.points.length - 1]?.cumulative ?? 0;

  const strokeColor =
    totalAdded > 0
      ? isDark
        ? '#60A5FA'
        : '#1D4ED8'
      : isDark
        ? '#64748B'
        : '#94A3B8';

  const fillStartOpacity = totalAdded > 0 ? (isDark ? 0.24 : 0.16) : 0.08;

  return (
    <div
      className={wrapperClass}
      role="img"
      aria-label={`30-day star growth sparkline for ${normalized.fullName}: ${
        totalAdded > 0
          ? `+${totalAdded.toLocaleString('en-US')} stars`
          : '0 recorded stars'
      } in the last ${normalized.windowLabel}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
        <span className="text-slate-500 dark:text-slate-400">
          {normalized.windowLabel} star growth
        </span>
        <span
          className={`font-mono font-medium tabular-nums ${
            totalAdded > 0
              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
              : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          {totalAdded > 0 ? `+${formatCompactNumber(totalAdded)}` : '0'}
        </span>
      </div>

      <div className={`${chartHeightClass} w-full`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={normalized.points}
            margin={{ top: 3, right: 2, left: 2, bottom: 2 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={strokeColor}
                  stopOpacity={fillStartOpacity}
                />
                <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <YAxis
              hide
              domain={[0, maxCumulative > 0 ? maxCumulative : 1]}
            />
            <Tooltip
              content={<SparklineTooltip />}
              cursor={{
                stroke: isDark ? '#334155' : '#CBD5E1',
                strokeWidth: 1,
                strokeDasharray: '2 2',
              }}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="cumulative"
              stroke={strokeColor}
              strokeWidth={1.75}
              fill={`url(#${gradientId})`}
              dot={false}
              activeDot={{
                r: 3,
                fill: strokeColor,
                stroke: isDark ? '#121620' : '#FFFFFF',
                strokeWidth: 1.5,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {variant === 'compact' && normalized.peakLabel && normalized.peakStars > 0 && (
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>Peak {normalized.peakLabel}</span>
          <span>+{normalized.peakStars.toLocaleString('en-US')}/day</span>
        </div>
      )}
    </div>
  );
}
