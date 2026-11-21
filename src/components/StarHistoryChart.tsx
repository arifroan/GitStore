import { useId, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, TrendingUp } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { formatCompactNumber } from '../lib/githubApi';
import type {
  GitHubStarGrowthResponse,
  GitHubStarHistoryResponse,
  StarGrowthPoint,
  StarHistoryPoint,
} from '../types/store';

interface StarHistoryChartProps {
  owner: string;
  repo: string;
  history: GitHubStarHistoryResponse | null;
  historyLoading: boolean;
  historyError: string | null;
  onRetryHistory: () => void;
  recentGrowth: GitHubStarGrowthResponse | null;
  recentLoading: boolean;
  recentError: string | null;
  defaultRange?: 'all' | '30d';
  embedded?: boolean;
}

type TimeRangeMode = 'all' | '30d';
type ScaleMode = 'linear' | 'log';
type RecentSeriesMode = 'cumulative' | 'daily';

interface PlotHistoryPoint extends StarHistoryPoint {
  plotStars: number;
}

interface HistoryTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PlotHistoryPoint }>;
}

interface RecentTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: StarGrowthPoint }>;
  granularity: 'daily' | 'hourly';
}

function formatUtcMonthYear(isoOrMs: string | number): string {
  const date = new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatUtcFullDate(isoOrMs: string | number): string {
  const date = new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatAxisTick(timestamp: number, spanDays: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  if (spanDays < 180) {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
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

function HistoryTooltip({ active, payload }: HistoryTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const point = payload[0].payload;
  const formattedDate = formatUtcFullDate(point.timestamp) || point.label;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] px-3 py-2.5 shadow-sm text-xs min-w-[172px]">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-[#111318] dark:text-slate-100 tabular-nums">
          {formattedDate}
        </span>
        {point.isLiveTotal && (
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#1D4ED8] dark:text-[#60A5FA]">
            Live
          </span>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Total stars</span>
        <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
          {point.stars.toLocaleString('en-US')}
        </span>
      </div>
      {point.delta > 0 && (
        <div className="mt-0.5 flex items-center justify-between gap-4 font-mono tabular-nums">
          <span className="text-slate-500 dark:text-slate-400">Since prev</span>
          <span className="font-medium text-[#111318] dark:text-slate-100">
            +{point.delta.toLocaleString('en-US')}
          </span>
        </div>
      )}
    </div>
  );
}

function RecentTooltip({ active, payload, granularity }: RecentTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const point = payload[0].payload;
  const periodLabel = granularity === 'hourly' ? 'in hour' : 'on day';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] px-3 py-2.5 shadow-sm text-xs min-w-[168px]">
      <div className="font-medium text-[#111318] dark:text-slate-100 tabular-nums">
        {point.label}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">New {periodLabel}</span>
        <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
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

export default function StarHistoryChart({
  owner,
  repo,
  history,
  historyLoading,
  historyError,
  onRetryHistory,
  recentGrowth,
  recentLoading,
  recentError,
  defaultRange = 'all',
  embedded = false,
}: StarHistoryChartProps) {
  const { isDark } = useTheme();
  const [rangeMode, setRangeMode] = useState<TimeRangeMode>(defaultRange);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('linear');
  const [recentSeriesMode, setRecentSeriesMode] = useState<RecentSeriesMode>('cumulative');

  const rawId = useId().replace(/:/g, '');
  const historyGradientId = `star-history-area-${rawId}`;
  const recentGradientId = `star-recent-area-${rawId}`;

  const strokeColor = isDark ? '#60A5FA' : '#1D4ED8';
  const gridColor = isDark ? '#1E2535' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const cursorColor = isDark ? '#334155' : '#CBD5E1';
  const dotStrokeColor = isDark ? '#121620' : '#FFFFFF';

  const plotHistoryData = useMemo<PlotHistoryPoint[]>(() => {
    if (!history?.points || history.points.length === 0) return [];
    return history.points.map((pt) => ({
      ...pt,
      plotStars: scaleMode === 'log' ? Math.max(1, pt.stars) : pt.stars,
    }));
  }, [history, scaleMode]);

  const spanDays = useMemo(() => {
    if (plotHistoryData.length < 2) return 365;
    const first = plotHistoryData[0].timestamp;
    const last = plotHistoryData[plotHistoryData.length - 1].timestamp;
    return Math.max(1, (last - first) / (24 * 60 * 60 * 1000));
  }, [plotHistoryData]);

  // Identify the 40k boundary sample point when GitHub caps stargazer pagination
  const capBoundaryPoint = useMemo(() => {
    if (!history?.cappedAt40k || plotHistoryData.length < 3) return null;
    for (let i = plotHistoryData.length - 2; i >= 1; i -= 1) {
      if (!plotHistoryData[i].isLiveTotal) {
        return plotHistoryData[i];
      }
    }
    return null;
  }, [history?.cappedAt40k, plotHistoryData]);

  const recentPoints = useMemo(() => recentGrowth?.points ?? [], [recentGrowth]);

  const recentAveragePerDay = useMemo(() => {
    if (!recentGrowth || recentGrowth.totalAdded <= 0) return 0;
    const divisor =
      recentGrowth.granularity === 'hourly'
        ? Math.max(recentGrowth.observedHours / 24, 1 / 24)
        : Math.max(recentGrowth.observedDays, 1);
    return recentGrowth.totalAdded / divisor;
  }, [recentGrowth]);

  const recentDataKey: 'cumulative' | 'stars' =
    recentSeriesMode === 'daily' ? 'stars' : 'cumulative';

  const canUseLogScale = (history?.totalStars ?? 0) >= 10;

  const containerClass = embedded
    ? ''
    : 'mb-6 bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6';

  return (
    <section aria-label={`Star history for ${owner}/${repo}`} className={containerClass}>
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#111318] dark:text-slate-100">
              Star History
            </h2>
          </div>

          {/* Unboxed tabular-nums summary metrics */}
          {rangeMode === 'all' && history && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                {formatCompactNumber(history.totalStars)} stars
              </span>
              {history.createdAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Since {formatUtcMonthYear(history.createdAt)}</span>
                </>
              )}
              {history.avgStarsPerMonth > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    ~
                    {history.avgStarsPerMonth >= 100
                      ? formatCompactNumber(Math.round(history.avgStarsPerMonth))
                      : history.avgStarsPerMonth >= 10
                        ? Math.round(history.avgStarsPerMonth).toLocaleString('en-US')
                        : history.avgStarsPerMonth.toFixed(1)}
                    /mo avg
                  </span>
                </>
              )}
              {history.peakInterval && history.peakInterval.delta > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Peak +{formatCompactNumber(history.peakInterval.delta)} (
                    {history.peakInterval.fromLabel}–{history.peakInterval.toLabel})
                  </span>
                </>
              )}
            </div>
          )}

          {rangeMode === '30d' && recentGrowth && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                +{recentGrowth.totalAdded.toLocaleString('en-US')} stars
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatWindowSummary(recentGrowth)}</span>
              {recentAveragePerDay > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {recentAveragePerDay >= 10
                      ? `${Math.round(recentAveragePerDay).toLocaleString('en-US')}/day pace`
                      : `${recentAveragePerDay.toFixed(1)}/day avg`}
                  </span>
                </>
              )}
              {recentGrowth.peakBucket && recentGrowth.peakBucket.stars > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Peak +{recentGrowth.peakBucket.stars.toLocaleString('en-US')} (
                    {recentGrowth.peakBucket.label})
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Segmented controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Star history time range"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
          >
            <button
              type="button"
              onClick={() => setRangeMode('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rangeMode === 'all'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              All Time
            </button>
            <button
              type="button"
              onClick={() => setRangeMode('30d')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rangeMode === '30d'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              Last 30 Days
            </button>
          </div>

          {rangeMode === 'all' && history && canUseLogScale && (
            <div
              role="group"
              aria-label="Y-axis scale"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setScaleMode('linear')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scaleMode === 'linear'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => setScaleMode('log')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scaleMode === 'log'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Log
              </button>
            </div>
          )}

          {rangeMode === '30d' && recentGrowth && recentGrowth.totalAdded > 0 && (
            <div
              role="group"
              aria-label="Recent star chart series"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setRecentSeriesMode('cumulative')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  recentSeriesMode === 'cumulative'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Cumulative
              </button>
              <button
                type="button"
                onClick={() => setRecentSeriesMode('daily')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  recentSeriesMode === 'daily'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                {recentGrowth.granularity === 'hourly' ? 'Hourly' : 'Daily'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Chart Canvas */}
      {rangeMode === 'all' ? (
        historyLoading && !history ? (
          <div className="mt-5 space-y-3 animate-pulse">
            <div className="h-[220px] w-full rounded-lg bg-slate-100 dark:bg-slate-800/75" />
            <div className="h-3 w-64 max-w-full rounded bg-slate-100 dark:bg-slate-800/75" />
          </div>
        ) : historyError || !history ? (
          <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {historyError || 'Unable to load lifetime star history from the GitHub API.'}
            </p>
            <button
              type="button"
              onClick={onRetryHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] text-xs font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : history.totalStars === 0 || plotHistoryData.length < 2 ? (
          <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-5 text-sm text-slate-500 dark:text-slate-400">
            Not enough stargazer milestones yet to plot a lifetime growth curve.
          </div>
        ) : (
          <div className="mt-5">
            <div
              className="h-[230px] sm:h-[250px] w-full"
              role="img"
              aria-label={`Lifetime star history chart for ${owner}/${repo} growing to ${history.totalStars.toLocaleString('en-US')} stars`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={plotHistoryData}
                  margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id={historyGradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={strokeColor}
                        stopOpacity={isDark ? 0.28 : 0.18}
                      />
                      <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke={gridColor}
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="timestamp"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    tickCount={6}
                    minTickGap={42}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(val: number) => formatAxisTick(val, spanDays)}
                    tick={{
                      fill: tickColor,
                      fontSize: 11,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    }}
                  />
                  <YAxis
                    scale={scaleMode}
                    domain={scaleMode === 'log' ? [1, 'auto'] : [0, 'auto']}
                    allowDataOverflow={scaleMode === 'log'}
                    width={48}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(val: number) => formatCompactNumber(Math.round(val))}
                    tick={{
                      fill: tickColor,
                      fontSize: 11,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    }}
                  />
                  <Tooltip
                    cursor={{ stroke: cursorColor, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={<HistoryTooltip />}
                  />
                  <Area
                    type="monotone"
                    dataKey="plotStars"
                    stroke={strokeColor}
                    strokeWidth={2}
                    fill={`url(#${historyGradientId})`}
                    fillOpacity={1}
                    isAnimationActive={false}
                    dot={
                      plotHistoryData.length <= 20
                        ? {
                            r: 2.5,
                            fill: strokeColor,
                            stroke: dotStrokeColor,
                            strokeWidth: 1.5,
                          }
                        : false
                    }
                    activeDot={{
                      r: 4.5,
                      fill: strokeColor,
                      stroke: dotStrokeColor,
                      strokeWidth: 2,
                    }}
                  />
                  {capBoundaryPoint && (
                    <ReferenceDot
                      x={capBoundaryPoint.timestamp}
                      y={capBoundaryPoint.plotStars}
                      r={4}
                      fill={isDark ? '#161B27' : '#FFFFFF'}
                      stroke={strokeColor}
                      strokeWidth={2}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {history.source === 'ossinsight'
                ? `Monthly lifetime star history from GitHub Archive (${history.sampledPages} ${
                    history.sampledPages === 1 ? 'month' : 'months'
                  }) anchored to live GitHub star count.`
                : history.cappedAt40k
                  ? `Sampled across ${history.sampledPages} GitHub Stargazers API milestones up to 40k stars (GitHub API pagination limit) and connected to today's live count of ${history.totalStars.toLocaleString('en-US')} stars.`
                  : `Sampled across ${history.sampledPages} GitHub Stargazers API ${
                      history.sampledPages === 1 ? 'page' : 'milestone pages'
                    } from repository creation to today.`}
            </p>
          </div>
        )
      ) : recentLoading && !recentGrowth ? (
        <div className="mt-5 space-y-3 animate-pulse">
          <div className="h-[220px] w-full rounded-lg bg-slate-100 dark:bg-slate-800/75" />
          <div className="h-3 w-56 max-w-full rounded bg-slate-100 dark:bg-slate-800/75" />
        </div>
      ) : recentError || !recentGrowth || recentPoints.length === 0 ? (
        <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-5 text-sm text-slate-500 dark:text-slate-400">
          {recentError || 'Unable to load recent stargazing activity from the GitHub API.'}
        </div>
      ) : recentGrowth.totalAdded === 0 ? (
        <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-5 text-sm text-slate-500 dark:text-slate-400">
          No new stargazers were recorded in the last 30 days.
        </div>
      ) : (
        <div className="mt-5">
          <div
            className="h-[230px] sm:h-[250px] w-full"
            role="img"
            aria-label={`Recent stargazing growth chart showing +${recentGrowth.totalAdded.toLocaleString('en-US')} stars over ${formatWindowSummary(recentGrowth)}`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={recentPoints}
                margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
              >
                <defs>
                  <linearGradient id={recentGradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={strokeColor}
                      stopOpacity={isDark ? 0.28 : 0.18}
                    />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke={gridColor}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={36}
                  tick={{
                    fill: tickColor,
                    fontSize: 11,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                />
                <YAxis
                  width={48}
                  axisLine={false}
                  tickLine={false}
                  domain={[0, 'auto']}
                  tickFormatter={(val: number) => formatCompactNumber(Math.round(val))}
                  tick={{
                    fill: tickColor,
                    fontSize: 11,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                />
                <Tooltip
                  cursor={{ stroke: cursorColor, strokeWidth: 1, strokeDasharray: '3 3' }}
                  content={<RecentTooltip granularity={recentGrowth.granularity} />}
                />
                <Area
                  type="monotone"
                  dataKey={recentDataKey}
                  stroke={strokeColor}
                  strokeWidth={2}
                  fill={`url(#${recentGradientId})`}
                  fillOpacity={1}
                  isAnimationActive={false}
                  activeDot={{
                    r: 4.5,
                    fill: strokeColor,
                    stroke: dotStrokeColor,
                    strokeWidth: 2,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {recentGrowth.source === 'stargazers'
              ? recentGrowth.isPartialWindow
                ? `Source: GitHub Starring Activity API (latest 300 stargazers spanning ${formatWindowSummary(recentGrowth).toLowerCase()}).`
                : 'Source: GitHub Starring Activity API (exact 30-day stargazer timestamps).'
              : recentGrowth.isPartialWindow
                ? `Source: GitHub Repository Activity Events API (latest 300 events spanning ${formatWindowSummary(recentGrowth).toLowerCase()}).`
                : 'Source: GitHub Repository Activity Events API (30-day WatchEvent stream).'}
          </p>
        </div>
      )}
    </section>
  );
}
