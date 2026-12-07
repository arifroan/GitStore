import { TrendingUp } from 'lucide-react';
import {
  Line,
  LineChart,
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

type TrendDirection = 'rising' | 'steady' | 'quiet';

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

function computeTrendMomentum(
  points: StarSparklinePoint[],
  totalAdded: number
): { direction: TrendDirection; momentumLabel: string | null } {
  if (totalAdded <= 0 || points.length < 4) {
    return { direction: 'quiet', momentumLabel: null };
  }

  const midpoint = Math.floor(points.length / 2);
  let priorHalf = 0;
  let recentHalf = 0;

  for (let i = 0; i < points.length; i += 1) {
    const stars = points[i]?.stars ?? 0;
    if (i < midpoint) {
      priorHalf += stars;
    } else {
      recentHalf += stars;
    }
  }

  const isRising =
    (priorHalf > 0 && recentHalf >= priorHalf * 1.15 && recentHalf >= 3) ||
    (priorHalf === 0 && recentHalf >= 5);

  if (isRising) {
    if (priorHalf >= 5) {
      const pct = Math.min(999, Math.round(((recentHalf - priorHalf) / priorHalf) * 100));
      return {
        direction: 'rising',
        momentumLabel: pct >= 15 ? `Rising +${pct}%` : 'Rising',
      };
    }
    return { direction: 'rising', momentumLabel: 'Rising' };
  }

  return { direction: 'steady', momentumLabel: null };
}

function SparklineTooltip({ active, payload }: SparklineTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#161B27]/95 px-2 py-1.5 shadow-md text-[11px] font-mono tabular-nums pointer-events-none whitespace-nowrap">
      <div className="text-slate-500 dark:text-slate-400">{pt.label}</div>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span className="font-semibold text-[#111318] dark:text-slate-100">
          +{pt.stars.toLocaleString('en-US')}/d
        </span>
        <span className="text-slate-400 dark:text-slate-500">
          · {pt.cumulative.toLocaleString('en-US')} total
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
          <span className="text-slate-400 dark:text-slate-500">30d star trend</span>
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
          <span className="text-slate-500 dark:text-slate-400">30d star trend</span>
          <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">
            —
          </span>
        </div>
        <div
          className={`${chartHeightClass} flex items-center justify-center border-b border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500`}
        >
          {error ? 'Unable to load 30d history' : '30-day trend unavailable'}
        </div>
      </div>
    );
  }

  const totalAdded = normalized.totalAdded;
  const lastIndex = normalized.points.length - 1;
  const maxCumulative = normalized.points[lastIndex]?.cumulative ?? 0;
  const { direction, momentumLabel } = computeTrendMomentum(
    normalized.points,
    totalAdded
  );

  const strokeColor =
    direction === 'rising'
      ? isDark
        ? '#34D399'
        : '#059669'
      : direction === 'steady'
        ? isDark
          ? '#60A5FA'
          : '#1D4ED8'
        : isDark
          ? '#64748B'
          : '#94A3B8';

  const deltaTextClass =
    direction === 'rising'
      ? 'text-emerald-700 dark:text-emerald-400'
      : direction === 'steady'
        ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
        : 'text-slate-400 dark:text-slate-500';

  const renderEndDot = (dotProps: {
    cx?: number;
    cy?: number;
    index?: number;
  }) => {
    if (
      totalAdded <= 0 ||
      dotProps.index !== lastIndex ||
      typeof dotProps.cx !== 'number' ||
      typeof dotProps.cy !== 'number'
    ) {
      return <g key={`spark-dot-${dotProps.index ?? 0}`} />;
    }
    return (
      <circle
        key={`spark-end-${dotProps.index}`}
        cx={dotProps.cx}
        cy={dotProps.cy}
        r={2.75}
        fill={strokeColor}
        stroke={isDark ? '#121620' : '#FFFFFF'}
        strokeWidth={1.5}
      />
    );
  };

  return (
    <div
      className={wrapperClass}
      role="img"
      aria-label={`30-day star growth line chart for ${normalized.fullName}: ${
        totalAdded > 0
          ? `+${totalAdded.toLocaleString('en-US')} stars`
          : '0 recorded stars'
      } in the last ${normalized.windowLabel}${momentumLabel ? ` (${momentumLabel})` : ''}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          <span className="text-slate-500 dark:text-slate-400 truncate">
            {normalized.windowLabel} star trend
          </span>
          {momentumLabel && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="inline-flex items-center gap-0.5 font-mono font-medium text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                <TrendingUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{momentumLabel}</span>
              </span>
            </>
          )}
        </div>
        <span
          className={`font-mono font-medium tabular-nums whitespace-nowrap shrink-0 ${deltaTextClass}`}
        >
          {totalAdded > 0 ? `+${formatCompactNumber(totalAdded)}` : '0'}
        </span>
      </div>

      <div className={`${chartHeightClass} w-full min-w-0`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart
            data={normalized.points}
            margin={{ top: 5, right: 5, left: 3, bottom: 4 }}
          >
            <YAxis
              hide
              domain={[0, maxCumulative > 0 ? maxCumulative : 1]}
            />
            <Tooltip
              content={<SparklineTooltip />}
              wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
              cursor={{
                stroke: isDark ? '#334155' : '#CBD5E1',
                strokeWidth: 1,
                strokeDasharray: '2 2',
              }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="cumulative"
              stroke={strokeColor}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={renderEndDot}
              activeDot={{
                r: 3.5,
                fill: strokeColor,
                stroke: isDark ? '#121620' : '#FFFFFF',
                strokeWidth: 1.5,
              }}
              isAnimationActive={false}
            />
          </LineChart>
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

