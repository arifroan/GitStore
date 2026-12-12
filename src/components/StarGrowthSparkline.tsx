import { memo, useId, useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  ReferenceLine,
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
type SparklineMetricMode = 'velocity' | 'cumulative';

interface StarGrowthSparklineProps {
  repoFullName?: string;
  data: SparklineInput | null | undefined;
  loading?: boolean;
  error?: string | null;
  variant?: 'card' | 'compact' | 'inline';
}

interface SparklineTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: StarSparklinePoint }>;
  avgPerDay: number;
  metricMode: SparklineMetricMode;
}

type TrendDirection = 'rising' | 'cooling' | 'steady' | 'quiet';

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
  peakIndex: number;
  avgPerDay: number;
  windowLabel: string;
} | null {
  if (!data || !Array.isArray(data.points) || data.points.length < 2) {
    return null;
  }

  const points = data.points;
  let peakIndex = 0;
  let peakStars = -1;
  for (let i = 0; i < points.length; i += 1) {
    const s = points[i]?.stars ?? 0;
    if (s > peakStars) {
      peakStars = s;
      peakIndex = i;
    }
  }

  if (isSparklineSeries(data)) {
    const avgPerDay = data.totalAdded30d / Math.max(points.length, 1);
    return {
      fullName: data.fullName || fallbackName || 'repository',
      totalAdded: data.totalAdded30d,
      points,
      peakLabel: data.peakDay?.label ?? points[peakIndex]?.label ?? null,
      peakStars: data.peakDay?.stars ?? Math.max(peakStars, 0),
      peakIndex,
      avgPerDay,
      windowLabel: '30d',
    };
  }

  const avgPerDay = data.totalAdded / Math.max(points.length, 1);
  return {
    fullName: fallbackName || `${data.owner}/${data.repo}`,
    totalAdded: data.totalAdded,
    points,
    peakLabel: data.peakBucket?.label ?? points[peakIndex]?.label ?? null,
    peakStars: data.peakBucket?.stars ?? Math.max(peakStars, 0),
    peakIndex,
    avgPerDay,
    windowLabel: data.isPartialWindow ? `${data.observedDays}d` : '30d',
  };
}

function formatVelocityRate(avg: number): string {
  if (avg <= 0) return '0/d';
  if (avg >= 100) return `${formatCompactNumber(Math.round(avg))}/d`;
  if (avg >= 10) return `${Math.round(avg)}/d`;
  return `${avg.toFixed(1)}/d`;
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
        momentumLabel: pct >= 15 ? `+${pct}%` : 'Rising',
      };
    }
    return { direction: 'rising', momentumLabel: 'Rising' };
  }

  const isCooling = priorHalf >= 10 && recentHalf <= priorHalf * 0.72;
  if (isCooling) {
    const dropPct = Math.min(99, Math.round(((priorHalf - recentHalf) / priorHalf) * 100));
    return {
      direction: 'cooling',
      momentumLabel: dropPct >= 15 ? `-${dropPct}%` : 'Cooling',
    };
  }

  return { direction: 'steady', momentumLabel: null };
}

function SparklineTooltip({
  active,
  payload,
  avgPerDay,
  metricMode,
}: SparklineTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const ratioVsAvg =
    avgPerDay > 0.2 ? pt.stars / avgPerDay : null;

  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#161B27]/95 px-2.5 py-1.5 shadow-md text-[11px] font-mono tabular-nums pointer-events-none whitespace-nowrap">
      <div className="flex items-center justify-between gap-3 text-[10px] text-slate-500 dark:text-slate-400">
        <span>{pt.label}</span>
        {ratioVsAvg !== null && pt.stars > 0 && ratioVsAvg >= 1.5 && (
          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
            {ratioVsAvg.toFixed(1)}× avg
          </span>
        )}
      </div>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span
          className={
            metricMode === 'velocity'
              ? 'font-semibold text-[#111318] dark:text-slate-100'
              : 'text-slate-500 dark:text-slate-400'
          }
        >
          +{pt.stars.toLocaleString('en-US')}/d
        </span>
        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
          ·
        </span>
        <span
          className={
            metricMode === 'cumulative'
              ? 'font-semibold text-[#111318] dark:text-slate-100'
              : 'text-slate-400 dark:text-slate-500'
          }
        >
          +{pt.cumulative.toLocaleString('en-US')} total
        </span>
      </div>
    </div>
  );
}

const StarGrowthSparkline = memo(function StarGrowthSparkline({
  repoFullName,
  data,
  loading = false,
  error = null,
  variant = 'card',
}: StarGrowthSparklineProps) {
  const { isDark } = useTheme();
  const rawGradientId = useId();
  const gradientId = useMemo(
    () => `star-vel-grad-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawGradientId]
  );

  const [metricMode, setMetricMode] = useState<SparklineMetricMode>('velocity');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const normalized = useMemo(
    () => normalizeSparklineInput(data, repoFullName),
    [data, repoFullName]
  );

  const isInline = variant === 'inline';
  const wrapperClass =
    variant === 'card'
      ? 'mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80'
      : isInline
        ? 'w-32 sm:w-36 shrink-0'
        : '';
  const chartHeightClass = isInline ? 'h-7' : variant === 'compact' ? 'h-14' : 'h-12';

  if (loading && !normalized) {
    if (isInline) {
      return (
        <div
          className={wrapperClass}
          aria-busy="true"
          aria-label={`Loading 30-day star velocity for ${repoFullName || 'repository'}`}
        >
          <div className="flex items-center justify-between text-[10px] mb-1">
            <span className="h-2.5 w-10 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
            <span className="h-2.5 w-8 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          </div>
          <div className="h-7 w-full rounded bg-slate-100/85 dark:bg-slate-800/60 animate-pulse" />
        </div>
      );
    }

    return (
      <div
        className={wrapperClass}
        aria-busy="true"
        aria-label={`Loading 30-day star velocity for ${repoFullName || 'repository'}`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
          <span className="text-slate-400 dark:text-slate-500">30d star velocity</span>
          <span className="h-3 w-12 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
        </div>
        <div
          className={`${chartHeightClass} w-full rounded-md bg-slate-100/85 dark:bg-slate-800/60 animate-pulse`}
        />
      </div>
    );
  }

  if (!normalized) {
    if (isInline) {
      return null;
    }

    return (
      <div className={wrapperClass}>
        <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
          <span className="text-slate-500 dark:text-slate-400">30d star velocity</span>
          <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">
            —
          </span>
        </div>
        <div
          className={`${chartHeightClass} flex items-center justify-center border-b border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500`}
        >
          {error ? 'Unable to load 30d history' : '30-day velocity unavailable'}
        </div>
      </div>
    );
  }

  const { totalAdded, points, peakIndex, peakLabel, peakStars, avgPerDay, windowLabel } =
    normalized;
  const lastIndex = points.length - 1;
  const maxDaily = Math.max(peakStars, 1);
  const maxCumulative = Math.max(points[lastIndex]?.cumulative ?? 0, 1);
  const effectiveMode: SparklineMetricMode = isInline ? 'velocity' : metricMode;
  const dataKey = effectiveMode === 'velocity' ? 'stars' : 'cumulative';
  const yDomainMax = effectiveMode === 'velocity' ? Math.ceil(maxDaily * 1.15) : maxCumulative;

  const { direction, momentumLabel } = computeTrendMomentum(points, totalAdded);

  const strokeColor =
    direction === 'rising'
      ? isDark
        ? '#34D399'
        : '#059669'
      : direction === 'cooling'
        ? isDark
          ? '#FBBF24'
          : '#D97706'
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
      : direction === 'cooling'
        ? 'text-amber-700 dark:text-amber-400'
        : direction === 'steady'
          ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
          : 'text-slate-400 dark:text-slate-500';

  const hoveredPoint =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < points.length
      ? points[hoveredIndex]
      : null;

  const highlightDotIndex = effectiveMode === 'velocity' ? peakIndex : lastIndex;

  const renderAccentDot = (dotProps: {
    cx?: number;
    cy?: number;
    index?: number;
  }) => {
    if (
      isInline ||
      totalAdded <= 0 ||
      hoveredPoint !== null ||
      dotProps.index !== highlightDotIndex ||
      typeof dotProps.cx !== 'number' ||
      typeof dotProps.cy !== 'number'
    ) {
      return <g key={`spark-dot-${dotProps.index ?? 0}`} />;
    }
    return (
      <circle
        key={`spark-accent-${dotProps.index}`}
        cx={dotProps.cx}
        cy={dotProps.cy}
        r={2.75}
        fill={strokeColor}
        stroke={isDark ? '#121620' : '#FFFFFF'}
        strokeWidth={1.5}
      />
    );
  };

  if (isInline) {
    return (
      <div
        className={wrapperClass}
        onClick={(e) => e.stopPropagation()}
        onMouseLeave={() => setHoveredIndex(null)}
        role="img"
        aria-label={`30-day star velocity for ${normalized.fullName}: ${
          totalAdded > 0
            ? `+${totalAdded.toLocaleString('en-US')} stars (${formatVelocityRate(avgPerDay)} avg)`
            : '0 recorded stars'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono tabular-nums mb-0.5 leading-none">
          <span className="text-slate-400 dark:text-slate-500 truncate">
            {hoveredPoint ? hoveredPoint.label : `${windowLabel} · ${formatVelocityRate(avgPerDay)}`}
          </span>
          <span className={`font-semibold whitespace-nowrap shrink-0 ${deltaTextClass}`}>
            {hoveredPoint
              ? `+${formatCompactNumber(hoveredPoint.stars)}/d`
              : totalAdded > 0
                ? `+${formatCompactNumber(totalAdded)}`
                : '0'}
          </span>
        </div>
        <div className="h-7 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart
              data={points}
              margin={{ top: 2, right: 2, left: 2, bottom: 1 }}
              onMouseMove={(state) => {
                const rawIdx = state?.activeTooltipIndex;
                const idx =
                  typeof rawIdx === 'number'
                    ? rawIdx
                    : typeof rawIdx === 'string'
                      ? Number(rawIdx)
                      : -1;
                if (Number.isInteger(idx) && idx >= 0 && idx < points.length) {
                  setHoveredIndex(idx);
                }
              }}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? 0.3 : 0.22} />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={[0, yDomainMax]} />
              <Tooltip
                content={
                  <SparklineTooltip avgPerDay={avgPerDay} metricMode="velocity" />
                }
                wrapperStyle={{ zIndex: 40, pointerEvents: 'none' }}
                cursor={{
                  stroke: isDark ? '#334155' : '#CBD5E1',
                  strokeWidth: 1,
                  strokeDasharray: '2 2',
                }}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="stars"
                stroke={strokeColor}
                strokeWidth={1.75}
                fill={`url(#${gradientId})`}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={false}
                activeDot={{
                  r: 2.75,
                  fill: strokeColor,
                  stroke: isDark ? '#121620' : '#FFFFFF',
                  strokeWidth: 1.5,
                }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  return (
    <div
      className={wrapperClass}
      onClick={(e) => e.stopPropagation()}
      onMouseLeave={() => setHoveredIndex(null)}
      role="region"
      aria-label={`30-day star velocity chart for ${normalized.fullName}: ${
        totalAdded > 0
          ? `+${totalAdded.toLocaleString('en-US')} stars (${formatVelocityRate(avgPerDay)} avg)`
          : '0 recorded stars'
      } in the last ${windowLabel}${momentumLabel ? ` (${momentumLabel})` : ''}`}
    >
      {/* Top interactive readout & Daily / Total switcher */}
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          {hoveredPoint ? (
            <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums truncate">
              {hoveredPoint.label}
              <span aria-hidden="true" className="mx-1 text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="font-semibold text-[#111318] dark:text-slate-100">
                +{hoveredPoint.stars.toLocaleString('en-US')}/d
              </span>
            </span>
          ) : (
            <>
              <span className="text-slate-500 dark:text-slate-400 truncate">
                {windowLabel} velocity
              </span>
              {totalAdded > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                    {formatVelocityRate(avgPerDay)}
                  </span>
                </>
              )}
              {momentumLabel && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono font-medium tabular-nums whitespace-nowrap shrink-0 ${
                      direction === 'cooling'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {direction === 'cooling' ? (
                      <TrendingDown className="w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <TrendingUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>{momentumLabel}</span>
                  </span>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {totalAdded > 0 && (
            <div
              role="group"
              aria-label="Sparkline chart mode"
              className="inline-flex items-center gap-1 text-[10px] font-medium"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMetricMode('velocity');
                }}
                aria-pressed={effectiveMode === 'velocity'}
                className={`cursor-pointer transition-colors whitespace-nowrap ${
                  effectiveMode === 'velocity'
                    ? 'text-[#111318] dark:text-slate-100 underline underline-offset-2'
                    : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
                }`}
              >
                Daily
              </button>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMetricMode('cumulative');
                }}
                aria-pressed={effectiveMode === 'cumulative'}
                className={`cursor-pointer transition-colors whitespace-nowrap ${
                  effectiveMode === 'cumulative'
                    ? 'text-[#111318] dark:text-slate-100 underline underline-offset-2'
                    : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
                }`}
              >
                Total
              </button>
            </div>
          )}

          <span
            className={`font-mono font-medium tabular-nums whitespace-nowrap shrink-0 ${deltaTextClass}`}
          >
            {hoveredPoint
              ? `+${formatCompactNumber(hoveredPoint.cumulative)}`
              : totalAdded > 0
                ? `+${formatCompactNumber(totalAdded)}`
                : '0'}
          </span>
        </div>
      </div>

      {/* Interactive Recharts AreaChart */}
      <div className={`${chartHeightClass} w-full min-w-0 cursor-crosshair`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={points}
            margin={{ top: 5, right: 5, left: 3, bottom: 3 }}
            onMouseMove={(state) => {
              const rawIdx = state?.activeTooltipIndex;
              const idx =
                typeof rawIdx === 'number'
                  ? rawIdx
                  : typeof rawIdx === 'string'
                    ? Number(rawIdx)
                    : -1;
              if (Number.isInteger(idx) && idx >= 0 && idx < points.length) {
                setHoveredIndex(idx);
              }
            }}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? 0.28 : 0.2} />
                <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <YAxis hide domain={[0, yDomainMax]} />
            {effectiveMode === 'velocity' && avgPerDay > 0 && (
              <ReferenceLine
                y={avgPerDay}
                stroke={isDark ? '#334155' : '#CBD5E1'}
                strokeDasharray="2 3"
                strokeWidth={1}
              />
            )}
            <Tooltip
              content={
                <SparklineTooltip
                  avgPerDay={avgPerDay}
                  metricMode={effectiveMode}
                />
              }
              wrapperStyle={{ zIndex: 35, pointerEvents: 'none' }}
              cursor={{
                stroke: isDark ? '#475569' : '#94A3B8',
                strokeWidth: 1,
                strokeDasharray: '2 2',
              }}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              stroke={strokeColor}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={renderAccentDot}
              activeDot={{
                r: 3.5,
                fill: strokeColor,
                stroke: isDark ? '#121620' : '#FFFFFF',
                strokeWidth: 1.5,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {peakLabel && peakStars > 0 && (
        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
          <span className="truncate">Peak {peakLabel}</span>
          <span className="whitespace-nowrap shrink-0">
            +{peakStars.toLocaleString('en-US')}/day
          </span>
        </div>
      )}
    </div>
  );
});

export default StarGrowthSparkline;
