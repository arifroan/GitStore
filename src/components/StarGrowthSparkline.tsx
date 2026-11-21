import { useId, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { formatCompactNumber } from '../lib/githubApi';
import type { GitHubStarGrowthResponse, StarGrowthPoint } from '../types/store';

interface StarGrowthSparklineProps {
  data: GitHubStarGrowthResponse | null;
  loading: boolean;
  error?: string | null;
  variant?: 'compact' | 'expanded';
}

type ChartSeriesMode = 'cumulative' | 'daily';

interface TooltipPayloadItem {
  payload?: StarGrowthPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  granularity: 'daily' | 'hourly';
}

function SparklineTooltip({ active, payload, granularity }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const point = payload[0].payload;
  const periodLabel = granularity === 'hourly' ? 'in hour' : 'on day';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] px-3 py-2 shadow-sm text-xs">
      <div className="font-medium text-[#111318] dark:text-slate-100 tabular-nums">
        {point.label}
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">New {periodLabel}</span>
        <span className="font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
          +{point.stars.toLocaleString('en-US')}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Cumulative</span>
        <span className="font-medium text-[#111318] dark:text-slate-100">
          +{point.cumulative.toLocaleString('en-US')}
        </span>
      </div>
    </div>
  );
}

function formatWindowSummary(data: GitHubStarGrowthResponse): string {
  if (!data.isPartialWindow) {
    return 'Last 30 days';
  }
  if (data.granularity === 'hourly') {
    const hrs = Math.max(1, Math.round(data.observedHours));
    return hrs >= 48 ? `Last ${Math.round(hrs / 24)}d` : `Last ${hrs}h`;
  }
  return `Last ${data.observedDays}d`;
}

export default function StarGrowthSparkline({
  data,
  loading,
  error,
  variant = 'compact',
}: StarGrowthSparklineProps) {
  const { isDark } = useTheme();
  const [seriesMode, setSeriesMode] = useState<ChartSeriesMode>('cumulative');
  const rawGradientId = useId();
  const gradientId = `star-growth-fill-${rawGradientId.replace(/:/g, '')}`;

  const strokeColor = isDark ? '#60A5FA' : '#1D4ED8';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const cursorColor = isDark ? '#334155' : '#CBD5E1';

  const chartData = useMemo(() => data?.points ?? [], [data]);

  const activeDataKey: 'cumulative' | 'stars' =
    variant === 'expanded' && seriesMode === 'daily' ? 'stars' : 'cumulative';

  const firstLabel = chartData[0]?.label ?? '';
  const lastLabel = chartData[chartData.length - 1]?.label ?? '';

  const averagePerDay = useMemo(() => {
    if (!data || data.totalAdded <= 0) return 0;
    const divisor =
      data.granularity === 'hourly'
        ? Math.max(data.observedHours / 24, 1 / 24)
        : Math.max(data.observedDays, 1);
    return data.totalAdded / divisor;
  }, [data]);

  // Compact sidebar sparkline
  if (variant === 'compact') {
    return (
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
            <TrendingUp className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            <span>30-Day Star Growth</span>
          </span>
          {data && !loading ? (
            <span className="font-mono font-medium text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
              +{formatCompactNumber(data.totalAdded)}
            </span>
          ) : (
            <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">30d</span>
          )}
        </div>

        {loading && !data ? (
          <div className="mt-2.5 animate-pulse space-y-2">
            <div className="h-[72px] w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
            <div className="flex items-center justify-between">
              <div className="h-2.5 w-14 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-2.5 w-14 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
        ) : error || !data || chartData.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {error || 'Recent stargazing activity is unavailable right now.'}
          </p>
        ) : data.totalAdded === 0 ? (
          <div className="mt-2 rounded-lg bg-[#F8F9FB] dark:bg-[#0E121B] border border-slate-100 dark:border-slate-800/80 px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
            No new stargazers recorded in the last 30 days.
          </div>
        ) : (
          <div className="mt-2">
            <div
              className="h-[76px] w-full"
              role="img"
              aria-label={`Stargazing growth sparkline showing +${data.totalAdded.toLocaleString('en-US')} stars over ${formatWindowSummary(data)}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 6, right: 2, left: 2, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? 0.28 : 0.18} />
                      <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <YAxis hide domain={[0, 'dataMax']} />
                  <Tooltip
                    cursor={{ stroke: cursorColor, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={<SparklineTooltip granularity={data.granularity} />}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulative"
                    stroke={strokeColor}
                    strokeWidth={1.75}
                    fill={`url(#${gradientId})`}
                    fillOpacity={1}
                    isAnimationActive={false}
                    activeDot={{
                      r: 3.5,
                      fill: strokeColor,
                      stroke: isDark ? '#121620' : '#FFFFFF',
                      strokeWidth: 1.5,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="truncate">{firstLabel}</span>
              <span className="truncate text-right">
                {data.isPartialWindow ? `${formatWindowSummary(data)} sample` : lastLabel}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Expanded view inside the Details tab
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            30-Day Stargazing Growth
          </h2>
          {data && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span className="font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                +{data.totalAdded.toLocaleString('en-US')} stars
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatWindowSummary(data)}</span>
              {averagePerDay > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {averagePerDay >= 10
                      ? `${Math.round(averagePerDay).toLocaleString('en-US')}/day pace`
                      : `${averagePerDay.toFixed(1)}/day avg`}
                  </span>
                </>
              )}
              {data.peakBucket && data.peakBucket.stars > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Peak +{data.peakBucket.stars.toLocaleString('en-US')} ({data.peakBucket.label})
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {data && data.totalAdded > 0 && (
          <div
            role="group"
            aria-label="Star growth chart view"
            className="inline-flex items-center gap-1 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
          >
            <button
              type="button"
              onClick={() => setSeriesMode('cumulative')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                seriesMode === 'cumulative'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              Cumulative
            </button>
            <button
              type="button"
              onClick={() => setSeriesMode('daily')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                seriesMode === 'daily'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              {data.granularity === 'hourly' ? 'Hourly' : 'Daily'}
            </button>
          </div>
        )}
      </div>

      {loading && !data ? (
        <div className="mt-4 h-[156px] w-full rounded-lg bg-slate-100 dark:bg-slate-800/80 animate-pulse" />
      ) : error || !data || chartData.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          {error || 'Unable to load recent stargazing activity from the GitHub API.'}
        </p>
      ) : data.totalAdded === 0 ? (
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          No new stargazers were recorded in the last 30 days.
        </p>
      ) : (
        <div className="mt-4">
          <div
            className="h-[156px] w-full"
            role="img"
            aria-label={`Stargazing growth chart showing +${data.totalAdded.toLocaleString('en-US')} stars over ${formatWindowSummary(data)}`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 6, left: 6, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? 0.3 : 0.2} />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={36}
                  tick={{ fill: tickColor, fontSize: 11, fontFamily: 'ui-monospace, monospace' }}
                />
                <YAxis hide domain={[0, 'dataMax']} />
                <Tooltip
                  cursor={{ stroke: cursorColor, strokeWidth: 1, strokeDasharray: '3 3' }}
                  content={<SparklineTooltip granularity={data.granularity} />}
                />
                <Area
                  type="monotone"
                  dataKey={activeDataKey}
                  stroke={strokeColor}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  fillOpacity={1}
                  isAnimationActive={false}
                  activeDot={{
                    r: 4,
                    fill: strokeColor,
                    stroke: isDark ? '#121620' : '#FFFFFF',
                    strokeWidth: 2,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {data.source === 'stargazers'
              ? data.isPartialWindow
                ? `Source: GitHub Starring Activity API (latest 300 stargazers spanning ${formatWindowSummary(data).toLowerCase()}).`
                : 'Source: GitHub Starring Activity API (exact 30-day stargazer timestamps).'
              : data.isPartialWindow
                ? `Source: GitHub Repository Activity Events API (latest 300 events spanning ${formatWindowSummary(data).toLowerCase()}).`
                : 'Source: GitHub Repository Activity Events API (30-day WatchEvent stream).'}
          </p>
        </div>
      )}
    </div>
  );
}
