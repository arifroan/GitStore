import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Copy,
  Download,
  GitCompareArrows,
  ImageDown,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { fetchGitHubStarHistory, formatCompactNumber } from '../lib/githubApi';
import type {
  GitHubRelease,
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
  releases?: GitHubRelease[];
  defaultRange?: 'all' | '1y' | '90d' | '30d';
  embedded?: boolean;
}

type TimeRangeMode = 'all' | '1y' | '90d' | '30d';
type ScaleMode = 'linear' | 'log';
type ChartViewMode = 'curve' | 'gains';
type AlignMode = 'date' | 'age';
type RecentSeriesMode = 'cumulative' | 'daily';

interface PlotHistoryPoint extends StarHistoryPoint {
  plotStars: number;
  intervalGain: number;
  daysSinceCreation: number;
  nearbyRelease?: string;
}

interface ComparedSeries {
  fullName: string;
  owner: string;
  repo: string;
  history: GitHubStarHistoryResponse;
}

interface MultiSeriesPoint {
  xValue: number;
  label: string;
  values: Record<string, number | null>;
  [seriesKey: string]: number | string | null | Record<string, number | null>;
}

interface MilestoneCrossing {
  threshold: number;
  label: string;
  timestamp: number;
  dateLabel: string;
}

interface ReleaseMarker {
  tag: string;
  shortTag: string;
  timestamp: number;
  dateLabel: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MILESTONE_THRESHOLDS = [
  100, 500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 150_000, 200_000, 250_000,
  300_000, 400_000, 500_000, 1_000_000,
];
const DISPLAY_MILESTONES = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 200_000, 300_000, 500_000];

const SERIES_COLORS_LIGHT = ['#1D4ED8', '#059669', '#D97706'];
const SERIES_COLORS_DARK = ['#60A5FA', '#34D399', '#FBBF24'];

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

function formatAgeTick(days: number): string {
  if (days <= 0) return 'Day 0';
  if (days < 60) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  const years = days / 365.25;
  return years >= 10 ? `${Math.round(years)}y` : `${years.toFixed(1).replace(/\.0$/, '')}y`;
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

function formatRate(val: number): string {
  if (val >= 1000) return formatCompactNumber(Math.round(val));
  if (val >= 10) return Math.round(val).toLocaleString('en-US');
  return val.toFixed(1);
}

function formatEtaFromDays(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '';
  if (days < 1) return '< 1 day';
  if (days < 45) return `~${Math.round(days)}d`;
  if (days < 540) return `~${(days / 30.44).toFixed(1).replace(/\.0$/, '')} mo`;
  const yrs = days / 365.25;
  if (yrs > 25) return '> 25 yrs';
  return `~${yrs.toFixed(1).replace(/\.0$/, '')} yrs`;
}

function parseRepoSlugInput(raw: string): { owner: string; repo: string } | null {
  const trimmed = raw.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
  return { owner, repo };
}

function interpolateStarsAt(points: StarHistoryPoint[], targetTs: number): number | null {
  if (points.length === 0) return null;
  if (targetTs < points[0].timestamp || targetTs > points[points.length - 1].timestamp) {
    return null;
  }
  if (targetTs === points[0].timestamp) return points[0].stars;
  const last = points[points.length - 1];
  if (targetTs === last.timestamp) return last.stars;

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.timestamp >= targetTs) {
      const span = curr.timestamp - prev.timestamp;
      if (span <= 0) return curr.stars;
      const t = (targetTs - prev.timestamp) / span;
      return Math.round(prev.stars + (curr.stars - prev.stars) * t);
    }
  }
  return last.stars;
}

function interpolateStarsAtAge(
  points: StarHistoryPoint[],
  originTs: number,
  targetDays: number
): number | null {
  return interpolateStarsAt(points, originTs + targetDays * DAY_MS);
}

function sliceHistoryToWindow(
  points: StarHistoryPoint[],
  windowDays: number | null
): StarHistoryPoint[] {
  if (!windowDays || points.length < 2) return points;
  const lastTs = points[points.length - 1].timestamp;
  const cutoffTs = lastTs - windowDays * DAY_MS;
  if (points[0].timestamp >= cutoffTs) return points;

  const inside = points.filter((p) => p.timestamp >= cutoffTs);
  if (inside.length === 0) return points.slice(-2);

  const startStars = interpolateStarsAt(points, cutoffTs);
  if (startStars !== null && inside[0].timestamp > cutoffTs + DAY_MS) {
    const anchorDate = new Date(cutoffTs).toISOString();
    const anchor: StarHistoryPoint = {
      date: anchorDate,
      timestamp: cutoffTs,
      label: formatUtcFullDate(cutoffTs),
      stars: startStars,
      delta: 0,
    };
    const nextFirst = {
      ...inside[0],
      delta: Math.max(0, inside[0].stars - startStars),
    };
    return [anchor, nextFirst, ...inside.slice(1)];
  }
  return inside;
}

function computeMilestoneCrossings(points: StarHistoryPoint[]): MilestoneCrossing[] {
  if (points.length < 2) return [];
  const maxStars = points[points.length - 1].stars;
  const results: MilestoneCrossing[] = [];

  for (const threshold of DISPLAY_MILESTONES) {
    if (threshold > maxStars) break;
    if (points[0].stars >= threshold) continue;
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1];
      const curr = points[i];
      if (curr.stars >= threshold && prev.stars < threshold) {
        const diff = curr.stars - prev.stars;
        const frac = diff > 0 ? (threshold - prev.stars) / diff : 1;
        const ts = Math.round(prev.timestamp + (curr.timestamp - prev.timestamp) * frac);
        results.push({
          threshold,
          label: formatCompactNumber(threshold),
          timestamp: ts,
          dateLabel: formatUtcMonthYear(ts),
        });
        break;
      }
    }
  }
  // Keep at most 5 evenly distributed milestones if repo crossed many thresholds
  if (results.length <= 5) return results;
  return [
    results[0],
    results[Math.floor(results.length * 0.33)],
    results[Math.floor(results.length * 0.66)],
    results[results.length - 1],
  ];
}

function selectReleaseMarkers(
  releases: GitHubRelease[] | undefined,
  minTs: number,
  maxTs: number
): ReleaseMarker[] {
  if (!releases || releases.length === 0 || maxTs <= minTs) return [];
  const span = maxTs - minTs;
  const minGap = span * 0.12;

  const candidates = releases
    .filter((r) => !r.draft && !r.prerelease && r.published_at)
    .map((r) => {
      const ts = Date.parse(r.published_at);
      const cleanTag = r.tag_name.trim();
      const isMajor = /^v?\d+\.0(\.0)?$/i.test(cleanTag);
      const isMinor = /^v?\d+\.\d+(\.0)?$/i.test(cleanTag);
      return {
        tag: cleanTag,
        shortTag: cleanTag.length > 10 ? `${cleanTag.slice(0, 9)}…` : cleanTag,
        timestamp: ts,
        dateLabel: formatUtcFullDate(ts),
        priority: isMajor ? 3 : isMinor ? 2 : 1,
      };
    })
    .filter((r) => !Number.isNaN(r.timestamp) && r.timestamp >= minTs + span * 0.04 && r.timestamp <= maxTs - span * 0.04)
    .sort((a, b) => b.priority - a.priority || b.timestamp - a.timestamp);

  const selected: ReleaseMarker[] = [];
  for (const item of candidates) {
    if (selected.length >= 5) break;
    const tooClose = selected.some((existing) => Math.abs(existing.timestamp - item.timestamp) < minGap);
    if (!tooClose) {
      selected.push({
        tag: item.tag,
        shortTag: item.shortTag,
        timestamp: item.timestamp,
        dateLabel: item.dateLabel,
      });
    }
  }
  return selected.sort((a, b) => a.timestamp - b.timestamp);
}

interface HistoryTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PlotHistoryPoint }>;
  chartView: ChartViewMode;
}

function HistoryTooltip({ active, payload, chartView }: HistoryTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const point = payload[0].payload;
  const formattedDate = formatUtcFullDate(point.timestamp) || point.label;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] px-3 py-2.5 shadow-sm text-xs min-w-[184px]">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-[#111318] dark:text-slate-100 tabular-nums">
          {formattedDate}
        </span>
        {point.isLiveTotal && (
          <span className="font-mono text-[10px] tracking-wide text-[#1D4ED8] dark:text-[#60A5FA]">
            Live
          </span>
        )}
      </div>

      {chartView === 'gains' ? (
        <>
          <div className="mt-1.5 flex items-center justify-between gap-4 font-mono tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">Stars gained</span>
            <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              +{point.intervalGain.toLocaleString('en-US')}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-4 font-mono tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">Cumulative</span>
            <span className="font-medium text-[#111318] dark:text-slate-100">
              {point.stars.toLocaleString('en-US')}
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="mt-1.5 flex items-center justify-between gap-4 font-mono tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">Total stars</span>
            <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              {point.stars.toLocaleString('en-US')}
            </span>
          </div>
          {point.intervalGain > 0 && (
            <div className="mt-0.5 flex items-center justify-between gap-4 font-mono tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">Interval gain</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                +{point.intervalGain.toLocaleString('en-US')}
              </span>
            </div>
          )}
        </>
      )}

      {point.nearbyRelease && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
          <span className="text-slate-400 dark:text-slate-500">Release</span>
          <span className="font-medium">{point.nearbyRelease}</span>
        </div>
      )}
    </div>
  );
}

interface CompareTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string | number;
    value?: number;
    color?: string;
    payload?: MultiSeriesPoint;
  }>;
  seriesMeta: Array<{ key: string; name: string; color: string }>;
  alignMode: AlignMode;
}

function CompareTooltip({ active, payload, seriesMeta, alignMode }: CompareTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const row = payload[0].payload;
  const header =
    alignMode === 'age'
      ? `Age: ${formatAgeTick(row.xValue)}`
      : formatUtcFullDate(row.xValue) || row.label;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] px-3 py-2.5 shadow-sm text-xs min-w-[205px]">
      <div className="font-medium text-[#111318] dark:text-slate-100 tabular-nums mb-1.5">
        {header}
      </div>
      <div className="space-y-1">
        {seriesMeta.map((series) => {
          const rawVal = row.values[series.key];
          if (typeof rawVal !== 'number') return null;
          return (
            <div
              key={series.key}
              className="flex items-center justify-between gap-4 font-mono tabular-nums"
            >
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate max-w-[130px]">
                <span
                  className="inline-block w-2 h-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: series.color }}
                />
                <span className="truncate">{series.name}</span>
              </span>
              <span className="font-semibold text-[#111318] dark:text-slate-100">
                {rawVal.toLocaleString('en-US')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface RecentTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: StarGrowthPoint }>;
  granularity: 'daily' | 'hourly';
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
  releases,
  defaultRange = 'all',
  embedded = false,
}: StarHistoryChartProps) {
  const { isDark } = useTheme();
  const [rangeMode, setRangeMode] = useState<TimeRangeMode>(defaultRange);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('linear');
  const [chartView, setChartView] = useState<ChartViewMode>('curve');
  const [recentSeriesMode, setRecentSeriesMode] = useState<RecentSeriesMode>('cumulative');
  const [showReleases, setShowReleases] = useState<boolean>(true);
  const [alignMode, setAlignMode] = useState<AlignMode>('date');

  // Comparison state (up to 2 extra GitHub repos overlaid on the star history chart)
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareInput, setCompareInput] = useState('');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparedSeries, setComparedSeries] = useState<ComparedSeries[]>([]);

  // Export feedback state
  const [copiedMd, setCopiedMd] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  const primaryFullName = `${owner}/${repo}`;

  // Reset comparison overlays when switching to a different repository
  useEffect(() => {
    setComparedSeries([]);
    setCompareInput('');
    setCompareError(null);
    setCompareOpen(false);
    setAlignMode('date');
  }, [primaryFullName]);

  const rawId = useId().replace(/:/g, '');
  const historyGradientId = `star-history-area-${rawId}`;
  const recentGradientId = `star-recent-area-${rawId}`;

  const palette = isDark ? SERIES_COLORS_DARK : SERIES_COLORS_LIGHT;
  const strokeColor = palette[0];
  const gridColor = isDark ? '#1E2535' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const cursorColor = isDark ? '#334155' : '#CBD5E1';
  const dotStrokeColor = isDark ? '#121620' : '#FFFFFF';
  const releaseLineColor = isDark ? '#475569' : '#94A3B8';

  const windowDays = rangeMode === '1y' ? 365 : rangeMode === '90d' ? 90 : null;
  const isComparing = comparedSeries.length > 0 && rangeMode !== '30d';

  const visibleHistoryPoints = useMemo<StarHistoryPoint[]>(() => {
    if (!history?.points || history.points.length === 0) return [];
    return sliceHistoryToWindow(history.points, windowDays);
  }, [history, windowDays]);

  const spanDays = useMemo(() => {
    if (visibleHistoryPoints.length < 2) return 365;
    const first = visibleHistoryPoints[0].timestamp;
    const last = visibleHistoryPoints[visibleHistoryPoints.length - 1].timestamp;
    return Math.max(1, (last - first) / DAY_MS);
  }, [visibleHistoryPoints]);

  const releaseMarkers = useMemo<ReleaseMarker[]>(() => {
    if (visibleHistoryPoints.length < 2) return [];
    const minTs = visibleHistoryPoints[0].timestamp;
    const maxTs = visibleHistoryPoints[visibleHistoryPoints.length - 1].timestamp;
    return selectReleaseMarkers(releases, minTs, maxTs);
  }, [releases, visibleHistoryPoints]);

  const plotHistoryData = useMemo<PlotHistoryPoint[]>(() => {
    if (visibleHistoryPoints.length === 0) return [];
    const originTs =
      (history?.createdAt ? Date.parse(history.createdAt) : NaN) || visibleHistoryPoints[0].timestamp;
    const spanMs =
      visibleHistoryPoints.length >= 2
        ? Math.max(DAY_MS, visibleHistoryPoints[visibleHistoryPoints.length - 1].timestamp - visibleHistoryPoints[0].timestamp)
        : 365 * DAY_MS;
    const releaseMatchTolerance = Math.min(20 * DAY_MS, spanMs * 0.045);

    return visibleHistoryPoints.map((pt, idx) => {
      const prevStars = idx > 0 ? visibleHistoryPoints[idx - 1].stars : pt.stars;
      const intervalGain = idx === 0 ? 0 : Math.max(0, pt.stars - prevStars);
      const nearestRelease =
        showReleases && releaseMarkers.length > 0
          ? releaseMarkers.find((rm) => Math.abs(rm.timestamp - pt.timestamp) <= releaseMatchTolerance)
          : undefined;
      return {
        ...pt,
        plotStars: scaleMode === 'log' ? Math.max(1, pt.stars) : pt.stars,
        intervalGain,
        daysSinceCreation: Math.max(0, (pt.timestamp - originTs) / DAY_MS),
        nearbyRelease: nearestRelease?.tag,
      };
    });
  }, [visibleHistoryPoints, history?.createdAt, scaleMode, showReleases, releaseMarkers]);

  // Average gain per bar in Gains view
  const avgIntervalGain = useMemo(() => {
    const activeBars = plotHistoryData.slice(1).filter((p) => p.intervalGain > 0);
    if (activeBars.length === 0) return 0;
    const sum = activeBars.reduce((acc, p) => acc + p.intervalGain, 0);
    return Math.round(sum / activeBars.length);
  }, [plotHistoryData]);

  // Multi-repo comparison merged dataset (date-aligned or age-aligned)
  const comparisonSeriesMeta = useMemo(() => {
    const items = [
      { key: 's0', name: primaryFullName, color: palette[0] },
      ...comparedSeries.map((c, idx) => ({
        key: `s${idx + 1}`,
        name: c.fullName,
        color: palette[(idx + 1) % palette.length],
      })),
    ];
    return items;
  }, [primaryFullName, comparedSeries, palette]);

  const multiSeriesData = useMemo<MultiSeriesPoint[]>(() => {
    if (!isComparing || !history || history.points.length < 2) return [];

    const allSeries = [
      { key: 's0', points: sliceHistoryToWindow(history.points, windowDays), createdAt: history.createdAt },
      ...comparedSeries.map((c, idx) => ({
        key: `s${idx + 1}`,
        points: sliceHistoryToWindow(c.history.points, windowDays),
        createdAt: c.history.createdAt,
      })),
    ];

    if (alignMode === 'age') {
      const originByKey = new Map<string, number>();
      const daySet = new Set<number>();

      for (const s of allSeries) {
        if (s.points.length === 0) continue;
        const origin = Date.parse(s.createdAt) || s.points[0].timestamp;
        originByKey.set(s.key, origin);
        for (const p of s.points) {
          const ageDays = Math.max(0, Math.round((p.timestamp - origin) / DAY_MS));
          daySet.add(ageDays);
        }
      }

      const sortedDays = Array.from(daySet).sort((a, b) => a - b);
      // Sample cleanly if merged grid exceeds 90 points
      const step = Math.max(1, Math.ceil(sortedDays.length / 80));
      const sampledDays = sortedDays.filter((_, i) => i % step === 0 || i === sortedDays.length - 1);

      return sampledDays.map((day) => {
        const values: Record<string, number | null> = {};
        const row: MultiSeriesPoint = {
          xValue: day,
          label: formatAgeTick(day),
          values,
        };
        for (const s of allSeries) {
          const origin = originByKey.get(s.key);
          const rawVal = origin !== undefined ? interpolateStarsAtAge(s.points, origin, day) : null;
          values[s.key] = rawVal;
          row[s.key] = rawVal === null ? null : scaleMode === 'log' ? Math.max(1, rawVal) : rawVal;
        }
        return row;
      });
    }

    // Date-aligned merge across all repos
    const tsSet = new Set<number>();
    for (const s of allSeries) {
      for (const p of s.points) {
        tsSet.add(p.timestamp);
      }
    }
    const sortedTs = Array.from(tsSet).sort((a, b) => a - b);
    const step = Math.max(1, Math.ceil(sortedTs.length / 80));
    const sampledTs = sortedTs.filter((_, i) => i % step === 0 || i === sortedTs.length - 1);

    return sampledTs.map((ts) => {
      const values: Record<string, number | null> = {};
      const row: MultiSeriesPoint = {
        xValue: ts,
        label: formatUtcFullDate(ts),
        values,
      };
      for (const s of allSeries) {
        const rawVal = interpolateStarsAt(s.points, ts);
        values[s.key] = rawVal;
        row[s.key] = rawVal === null ? null : scaleMode === 'log' ? Math.max(1, rawVal) : rawVal;
      }
      return row;
    });
  }, [isComparing, history, comparedSeries, windowDays, alignMode, scaleMode]);

  const compareSpanDays = useMemo(() => {
    if (multiSeriesData.length < 2) return 365;
    if (alignMode === 'age') {
      return Math.max(1, multiSeriesData[multiSeriesData.length - 1].xValue);
    }
    return Math.max(
      1,
      (multiSeriesData[multiSeriesData.length - 1].xValue - multiSeriesData[0].xValue) / DAY_MS
    );
  }, [multiSeriesData, alignMode]);

  // Identify the 40k boundary sample point when GitHub caps stargazer pagination
  const capBoundaryPoint = useMemo(() => {
    if (!history?.cappedAt40k || plotHistoryData.length < 3 || rangeMode !== 'all') return null;
    for (let i = plotHistoryData.length - 2; i >= 1; i -= 1) {
      if (!plotHistoryData[i].isLiveTotal) {
        return plotHistoryData[i];
      }
    }
    return null;
  }, [history?.cappedAt40k, plotHistoryData, rangeMode]);

  const recentPoints = useMemo(() => recentGrowth?.points ?? [], [recentGrowth]);

  const recentAveragePerDay = useMemo(() => {
    if (!recentGrowth || recentGrowth.totalAdded <= 0) return 0;
    const divisor =
      recentGrowth.granularity === 'hourly'
        ? Math.max(recentGrowth.observedHours / 24, 1 / 24)
        : Math.max(recentGrowth.observedDays, 1);
    return recentGrowth.totalAdded / divisor;
  }, [recentGrowth]);

  const recentAveragePerBucket = useMemo(() => {
    if (recentPoints.length === 0) return 0;
    const total = recentPoints.reduce((acc, pt) => acc + pt.stars, 0);
    return Math.round((total / recentPoints.length) * 10) / 10;
  }, [recentPoints]);

  // Derived period metrics, momentum, milestones, and next milestone ETA
  const analyticsMetrics = useMemo(() => {
    if (!history || plotHistoryData.length < 2) return null;
    const first = plotHistoryData[0];
    const last = plotHistoryData[plotHistoryData.length - 1];
    const periodGain = Math.max(0, last.stars - first.stars);
    const periodPct = first.stars > 0 ? (periodGain / first.stars) * 100 : null;
    const monthsInSpan = Math.max(spanDays / 30.44, 0.25);
    const periodMonthlyPace = periodGain / monthsInSpan;
    const periodDailyPace = periodGain / Math.max(spanDays, 1);

    // Peak interval within the visible window
    let peakDelta = 0;
    let peakRange = '';
    for (let i = 1; i < plotHistoryData.length; i += 1) {
      const gain = plotHistoryData[i].intervalGain;
      if (gain > peakDelta) {
        peakDelta = gain;
        const fromLbl = formatUtcMonthYear(plotHistoryData[i - 1].timestamp);
        const toLbl = formatUtcMonthYear(plotHistoryData[i].timestamp);
        peakRange = fromLbl === toLbl ? toLbl : `${fromLbl}–${toLbl}`;
      }
    }

    // Momentum comparison: recent 30d pace vs lifetime average
    const lifetimeMonthly = history.avgStarsPerMonth;
    const recentMonthly = recentAveragePerDay > 0 ? recentAveragePerDay * 30.44 : 0;
    let momentum: { label: string; ratio: string; tone: 'up' | 'steady' | 'down' } | null = null;
    if (lifetimeMonthly > 0 && recentMonthly > 0) {
      const ratio = recentMonthly / lifetimeMonthly;
      if (ratio >= 1.25) {
        momentum = { label: 'Accelerating', ratio: `${ratio.toFixed(1)}× avg`, tone: 'up' };
      } else if (ratio <= 0.65) {
        momentum = { label: 'Cooling', ratio: `${ratio.toFixed(1)}× avg`, tone: 'down' };
      } else {
        momentum = { label: 'Steady', ratio: `${ratio.toFixed(1)}× avg`, tone: 'steady' };
      }
    }

    // Next star milestone + honest pace-based ETA
    const nextThreshold =
      MILESTONE_THRESHOLDS.find((m) => m > history.totalStars) ??
      Math.ceil((history.totalStars + 50_000) / 100_000) * 100_000;
    const remaining = Math.max(0, nextThreshold - history.totalStars);
    const activeDailyPace = recentAveragePerDay > 0 ? recentAveragePerDay : periodDailyPace;
    const etaText =
      activeDailyPace > 0.05 ? formatEtaFromDays(remaining / activeDailyPace) : 'Tracking';

    return {
      periodGain,
      periodPct,
      periodMonthlyPace,
      periodDailyPace,
      peakDelta: rangeMode === 'all' && history.peakInterval ? history.peakInterval.delta : peakDelta,
      peakRange:
        rangeMode === 'all' && history.peakInterval
          ? `${history.peakInterval.fromLabel}–${history.peakInterval.toLabel}`
          : peakRange,
      momentum,
      nextMilestoneLabel: formatCompactNumber(nextThreshold),
      nextMilestoneRemaining: remaining,
      nextMilestoneEta: etaText,
    };
  }, [history, plotHistoryData, spanDays, recentAveragePerDay, rangeMode]);

  const milestones = useMemo(
    () => (history?.points ? computeMilestoneCrossings(history.points) : []),
    [history?.points]
  );

  const recentDataKey: 'cumulative' | 'stars' =
    recentSeriesMode === 'daily' ? 'stars' : 'cumulative';

  const canUseLogScale = (history?.totalStars ?? 0) >= 10;

  // Add a comparison GitHub repository
  const handleAddCompareRepo = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setCompareError(null);
      if (comparedSeries.length >= 2) {
        setCompareError('Compare up to 3 repositories at once.');
        return;
      }
      const parsed = parseRepoSlugInput(compareInput);
      if (!parsed) {
        setCompareError('Enter a valid owner/repo (e.g. facebook/react).');
        return;
      }
      const normalized = `${parsed.owner}/${parsed.repo}`.toLowerCase();
      if (
        normalized === primaryFullName.toLowerCase() ||
        comparedSeries.some((s) => s.fullName.toLowerCase() === normalized)
      ) {
        setCompareError('This repository is already on the chart.');
        return;
      }

      setCompareLoading(true);
      try {
        const fetched = await fetchGitHubStarHistory(parsed.owner, parsed.repo);
        if (!fetched.points || fetched.points.length < 2) {
          throw new Error(`Not enough star history data for ${parsed.owner}/${parsed.repo}.`);
        }
        setComparedSeries((prev) => [
          ...prev,
          {
            fullName: `${fetched.owner}/${fetched.repo}`,
            owner: fetched.owner,
            repo: fetched.repo,
            history: fetched,
          },
        ]);
        setCompareInput('');
        setChartView('curve');
      } catch (err) {
        setCompareError(
          err instanceof Error ? err.message : `Could not load star history for ${parsed.owner}/${parsed.repo}.`
        );
      } finally {
        setCompareLoading(false);
      }
    },
    [compareInput, comparedSeries, primaryFullName]
  );

  const handleRemoveCompareRepo = useCallback((fullName: string) => {
    setComparedSeries((prev) => prev.filter((item) => item.fullName !== fullName));
    setCompareError(null);
  }, []);

  // Export CSV
  const handleExportCsv = useCallback(() => {
    let lines: string[] = [];
    if (rangeMode === '30d' && recentPoints.length > 0) {
      lines = ['date,label,new_stars,cumulative_added'];
      for (const pt of recentPoints) {
        lines.push(`${pt.date},"${pt.label}",${pt.stars},${pt.cumulative}`);
      }
    } else if (isComparing && multiSeriesData.length > 0) {
      const headers = [
        alignMode === 'age' ? 'days_since_creation' : 'date',
        ...comparisonSeriesMeta.map((s) => `"${s.name}"`),
      ];
      lines = [headers.join(',')];
      for (const row of multiSeriesData) {
        const xCol =
          alignMode === 'age'
            ? String(row.xValue)
            : new Date(row.xValue).toISOString().slice(0, 10);
        const cols = comparisonSeriesMeta.map((s) =>
          typeof row.values[s.key] === 'number' ? String(row.values[s.key]) : ''
        );
        lines.push([xCol, ...cols].join(','));
      }
    } else if (plotHistoryData.length > 0) {
      lines = ['date,total_stars,interval_gain'];
      for (const pt of plotHistoryData) {
        lines.push(`${pt.date.slice(0, 10)},${pt.stars},${pt.intervalGain}`);
      }
    }
    if (lines.length === 0) return;

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${owner}-${repo}-star-history-${rangeMode}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [rangeMode, recentPoints, isComparing, multiSeriesData, alignMode, comparisonSeriesMeta, plotHistoryData, owner, repo]);

  // Export standalone high-DPI PNG chart image
  const handleExportPng = useCallback(async () => {
    const container = chartContainerRef.current;
    if (!container) return;
    const svgEl = container.querySelector('svg');
    if (!svgEl) return;

    setExportingPng(true);
    try {
      const rect = svgEl.getBoundingClientRect();
      const width = Math.max(640, Math.round(rect.width));
      const height = Math.max(240, Math.round(rect.height));
      const padX = 28;
      const headerH = 56;
      const footerH = 34;
      const totalW = width + padX * 2;
      const totalH = height + headerH + footerH;
      const dpr = 2;

      const cloned = svgEl.cloneNode(true) as SVGSVGElement;
      cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      cloned.setAttribute('width', String(width));
      cloned.setAttribute('height', String(height));

      const svgMarkup = new XMLSerializer().serializeToString(cloned);
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('SVG render failed'));
          el.src = svgUrl;
        });

        const canvas = document.createElement('canvas');
        canvas.width = totalW * dpr;
        canvas.height = totalH * dpr;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.scale(dpr, dpr);
        ctx.fillStyle = isDark ? '#121620' : '#FFFFFF';
        ctx.fillRect(0, 0, totalW, totalH);

        // Title & subtitle
        ctx.fillStyle = isDark ? '#F1F5F9' : '#111318';
        ctx.font = '600 16px system-ui, -apple-system, sans-serif';
        const titleText = isComparing
          ? `Star History · ${comparisonSeriesMeta.map((s) => s.name).join(' vs ')}`
          : `Star History · ${primaryFullName}`;
        ctx.fillText(titleText, padX, 28);

        ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
        ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
        const rangeLabel =
          rangeMode === 'all'
            ? 'All Time'
            : rangeMode === '1y'
              ? 'Last 12 Months'
              : rangeMode === '90d'
                ? 'Last 90 Days'
                : 'Last 30 Days';
        const statSub = history
          ? `${history.totalStars.toLocaleString('en-US')} stars · ${rangeLabel} · ${formatUtcFullDate(Date.now())}`
          : `${rangeLabel} · ${formatUtcFullDate(Date.now())}`;
        ctx.fillText(statSub, padX, 46);

        ctx.drawImage(img, padX, headerH, width, height);

        // Footer caption
        ctx.fillStyle = isDark ? '#64748B' : '#94A3B8';
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('Generated on GitiHub · GitHub Star History', padX, totalH - 12);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `${owner}-${repo}-star-history-${rangeMode}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } finally {
        URL.revokeObjectURL(svgUrl);
      }
    } catch {
      // Non-fatal fallback
    } finally {
      setExportingPng(false);
    }
  }, [isDark, isComparing, comparisonSeriesMeta, primaryFullName, rangeMode, history, owner, repo]);

  // Copy Markdown summary
  const handleCopyMarkdown = useCallback(async () => {
    if (!history) return;
    const rows = [
      `### Star History — ${primaryFullName}`,
      '',
      `| Metric | Value |`,
      `| :--- | ---: |`,
      `| Total Stars | ${history.totalStars.toLocaleString('en-US')} |`,
      history.createdAt ? `| Created | ${formatUtcMonthYear(history.createdAt)} |` : null,
      history.avgStarsPerMonth > 0
        ? `| Lifetime Pace | ~${formatRate(history.avgStarsPerMonth)} / month |`
        : null,
      analyticsMetrics?.peakDelta
        ? `| Peak Surge | +${analyticsMetrics.peakDelta.toLocaleString('en-US')} (${analyticsMetrics.peakRange}) |`
        : null,
      recentGrowth && recentGrowth.totalAdded > 0
        ? `| ${formatWindowSummary(recentGrowth)} | +${recentGrowth.totalAdded.toLocaleString('en-US')} stars |`
        : null,
      milestones.length > 0
        ? `| Milestones | ${milestones.map((m) => `${m.label} (${m.dateLabel})`).join(' · ')} |`
        : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(rows.join('\n'));
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, [history, primaryFullName, analyticsMetrics, recentGrowth, milestones]);

  const containerClass = embedded
    ? ''
    : 'mb-6 bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6';

  const hasChartData =
    rangeMode === '30d'
      ? Boolean(recentGrowth && recentGrowth.totalAdded > 0 && recentPoints.length > 0)
      : Boolean(history && history.totalStars > 0 && plotHistoryData.length >= 2);

  return (
    <section aria-label={`Star history for ${primaryFullName}`} className={containerClass}>
      {/* Header & Primary Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#111318] dark:text-slate-100">
              Star History
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isComparing
              ? `Comparing ${comparisonSeriesMeta.length} repositories (${
                  alignMode === 'age' ? 'aligned by repository age' : 'aligned by calendar date'
                })`
              : history?.createdAt
                ? `Tracking ${primaryFullName} since ${formatUtcMonthYear(history.createdAt)}`
                : `Growth trajectory and velocity for ${primaryFullName}`}
          </p>
        </div>

        {/* Segmented controls row */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Time Range Selector */}
          <div
            role="group"
            aria-label="Star history time range"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: '1y', label: '1Y' },
                { id: '90d', label: '90D' },
                { id: '30d', label: '30D' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRangeMode(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rangeMode === opt.id
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Curve vs Gains (Velocity) Toggle for lifetime/windowed modes */}
          {rangeMode !== '30d' && !isComparing && history && plotHistoryData.length >= 2 && (
            <div
              role="group"
              aria-label="Star chart visualization"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setChartView('curve')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartView === 'curve'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Curve
              </button>
              <button
                type="button"
                onClick={() => setChartView('gains')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartView === 'gains'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                <BarChart3 className="w-3 h-3" />
                <span>Gains</span>
              </button>
            </div>
          )}

          {/* Linear vs Log scale */}
          {rangeMode !== '30d' && chartView === 'curve' && history && canUseLogScale && (
            <div
              role="group"
              aria-label="Y-axis scale"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setScaleMode('linear')}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scaleMode === 'log'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Log
              </button>
            </div>
          )}

          {/* Date vs Age alignment when comparing multiple repos */}
          {isComparing && (
            <div
              role="group"
              aria-label="Comparison alignment"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setAlignMode('date')}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  alignMode === 'date'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Date
              </button>
              <button
                type="button"
                onClick={() => setAlignMode('age')}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  alignMode === 'age'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                Age
              </button>
            </div>
          )}

          {/* 30D Cumulative vs Daily/Hourly toggle */}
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

          {/* Release Markers toggle */}
          {rangeMode !== '30d' && !isComparing && chartView === 'curve' && releaseMarkers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowReleases((prev) => !prev)}
              aria-pressed={showReleases}
              title="Overlay major release tags on the timeline"
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showReleases
                  ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              <Tag className="w-3 h-3" />
              <span>Releases</span>
            </button>
          )}

          {/* Compare Repo toggle */}
          {rangeMode !== '30d' && history && plotHistoryData.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen((prev) => !prev)}
              aria-expanded={compareOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                compareOpen || isComparing
                  ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              <GitCompareArrows className="w-3 h-3" />
              <span>Compare{comparedSeries.length > 0 ? ` (${comparedSeries.length + 1})` : ''}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Comparison Drawer */}
      {rangeMode !== '30d' && (compareOpen || isComparing) && (
        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
          {compareOpen && (
            <form
              onSubmit={(e) => void handleAddCompareRepo(e)}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={compareInput}
                onChange={(e) => {
                  setCompareInput(e.target.value);
                  if (compareError) setCompareError(null);
                }}
                placeholder="Compare with owner/repo (e.g. facebook/react)"
                aria-label="GitHub repository to compare star history"
                disabled={compareLoading || comparedSeries.length >= 2}
                className="flex-1 min-w-[220px] px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={compareLoading || !compareInput.trim() || comparedSeries.length >= 2}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {compareLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Add Repo</span>
              </button>
              {compareError && (
                <span className="text-xs text-rose-600 dark:text-rose-400">{compareError}</span>
              )}
            </form>
          )}

          {/* Legend Row for Active Comparison Series */}
          {isComparing && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums">
              {comparisonSeriesMeta.map((series, idx) => (
                <div key={series.key} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <span
                    className="inline-block w-3 h-0.5 rounded-full shrink-0"
                    style={{ backgroundColor: series.color }}
                  />
                  <span>{series.name}</span>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCompareRepo(series.name)}
                      aria-label={`Remove ${series.name} from comparison`}
                      className="p-0.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4-Column Unboxed Tabular KPI Strip (No nested cards) */}
      {rangeMode !== '30d' && history && analyticsMetrics && (
        <div className="mt-4 py-3 border-y border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-y-3 gap-x-4">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {rangeMode === 'all' ? 'Total stars' : `Gain (${rangeMode.toUpperCase()})`}
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {rangeMode === 'all'
                ? formatCompactNumber(history.totalStars)
                : `+${formatCompactNumber(analyticsMetrics.periodGain)}`}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {rangeMode === 'all'
                ? `${history.totalStars.toLocaleString('en-US')} total`
                : analyticsMetrics.periodPct !== null
                  ? `+${analyticsMetrics.periodPct.toFixed(1)}% over period`
                  : `${formatCompactNumber(history.totalStars)} total`}
            </div>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-100 dark:sm:border-slate-800/80 sm:pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Growth pace</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {rangeMode === '90d'
                ? `${formatRate(analyticsMetrics.periodDailyPace)}/day`
                : `~${formatRate(
                    rangeMode === 'all' ? history.avgStarsPerMonth : analyticsMetrics.periodMonthlyPace
                  )}/mo`}
            </div>
            {analyticsMetrics.momentum ? (
              <div
                className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                  analyticsMetrics.momentum.tone === 'up'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : analyticsMetrics.momentum.tone === 'down'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {analyticsMetrics.momentum.tone === 'up' ? (
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                ) : analyticsMetrics.momentum.tone === 'down' ? (
                  <ArrowDownRight className="w-3 h-3 shrink-0" />
                ) : (
                  <Minus className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">
                  {analyticsMetrics.momentum.label} ({analyticsMetrics.momentum.ratio})
                </span>
              </div>
            ) : (
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {formatRate(analyticsMetrics.periodDailyPace)}/day avg
              </div>
            )}
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-100 dark:sm:border-slate-800/80 sm:pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Peak surge</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {analyticsMetrics.peakDelta > 0
                ? `+${formatCompactNumber(analyticsMetrics.peakDelta)}`
                : '—'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {analyticsMetrics.peakRange || 'Single interval max'}
            </div>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-100 dark:sm:border-slate-800/80 sm:pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Next milestone ({analyticsMetrics.nextMilestoneLabel})
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
              {analyticsMetrics.nextMilestoneEta}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {formatCompactNumber(analyticsMetrics.nextMilestoneRemaining)} stars away
            </div>
          </div>
        </div>
      )}

      {rangeMode === '30d' && recentGrowth && (
        <div className="mt-4 py-3 border-y border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-y-3 gap-x-4">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {formatWindowSummary(recentGrowth)}
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
              +{recentGrowth.totalAdded.toLocaleString('en-US')}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              New stars added
            </div>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-100 dark:sm:border-slate-800/80 sm:pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Daily pace</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {recentAveragePerDay > 0 ? `${formatRate(recentAveragePerDay)}/day` : '0/day'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              ~{formatCompactNumber(Math.round(recentAveragePerDay * 30))}/mo run-rate
            </div>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-100 dark:sm:border-slate-800/80 sm:pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Peak {recentGrowth.granularity === 'hourly' ? 'hour' : 'day'}
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {recentGrowth.peakBucket ? `+${recentGrowth.peakBucket.stars.toLocaleString('en-US')}` : '—'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {recentGrowth.peakBucket?.label || 'No spikes yet'}
            </div>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-100 dark:sm:border-slate-800/80 sm:pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Granularity</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums capitalize">
              {recentGrowth.granularity}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {recentPoints.length} data buckets
            </div>
          </div>
        </div>
      )}

      {/* Chart Canvas */}
      {rangeMode !== '30d' ? (
        historyLoading && !history ? (
          <div className="mt-5 space-y-3 animate-pulse">
            <div className="h-[240px] w-full rounded-lg bg-slate-100 dark:bg-slate-800/75" />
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
              ref={chartContainerRef}
              className="h-[245px] sm:h-[275px] w-full"
              role="img"
              aria-label={`Star history chart for ${primaryFullName} growing to ${history.totalStars.toLocaleString('en-US')} stars`}
            >
              <ResponsiveContainer width="100%" height="100%">
                {isComparing ? (
                  <LineChart
                    data={multiSeriesData}
                    margin={{ top: 12, right: 12, left: 0, bottom: 2 }}
                  >
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="xValue"
                      type="number"
                      scale={alignMode === 'date' ? 'time' : 'linear'}
                      domain={['dataMin', 'dataMax']}
                      tickCount={6}
                      minTickGap={42}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val: number) =>
                        alignMode === 'age'
                          ? formatAgeTick(val)
                          : formatAxisTick(val, compareSpanDays)
                      }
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
                      width={50}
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
                      content={
                        <CompareTooltip
                          seriesMeta={comparisonSeriesMeta}
                          alignMode={alignMode}
                        />
                      }
                    />
                    {comparisonSeriesMeta.map((series) => (
                      <Line
                        key={series.key}
                        type="monotone"
                        dataKey={series.key}
                        stroke={series.color}
                        strokeWidth={series.key === 's0' ? 2.25 : 2}
                        dot={false}
                        connectNulls
                        isAnimationActive={false}
                        activeDot={{
                          r: 4,
                          fill: series.color,
                          stroke: dotStrokeColor,
                          strokeWidth: 2,
                        }}
                      />
                    ))}
                  </LineChart>
                ) : chartView === 'gains' ? (
                  <BarChart
                    data={plotHistoryData.slice(1)}
                    margin={{ top: 12, right: 12, left: 0, bottom: 2 }}
                  >
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="timestamp"
                      type="category"
                      minTickGap={36}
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
                      width={50}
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
                      cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                      content={<HistoryTooltip chartView="gains" />}
                    />
                    {avgIntervalGain > 0 && (
                      <ReferenceLine
                        y={avgIntervalGain}
                        stroke={releaseLineColor}
                        strokeDasharray="4 4"
                        label={{
                          value: `Avg +${formatCompactNumber(avgIntervalGain)}`,
                          position: 'insideTopRight',
                          fill: tickColor,
                          fontSize: 10,
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        }}
                      />
                    )}
                    <Bar
                      dataKey="intervalGain"
                      fill={strokeColor}
                      fillOpacity={isDark ? 0.85 : 0.82}
                      radius={[3, 3, 0, 0]}
                      maxBarSize={26}
                      isAnimationActive={false}
                    />
                  </BarChart>
                ) : (
                  <AreaChart
                    data={plotHistoryData}
                    margin={{ top: 18, right: 12, left: 0, bottom: 2 }}
                  >
                    <defs>
                      <linearGradient id={historyGradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="0%"
                          stopColor={strokeColor}
                          stopOpacity={isDark ? 0.28 : 0.16}
                        />
                        <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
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
                      width={50}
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
                      content={<HistoryTooltip chartView="curve" />}
                    />
                    {showReleases &&
                      releaseMarkers.map((rm) => (
                        <ReferenceLine
                          key={rm.tag}
                          x={rm.timestamp}
                          stroke={releaseLineColor}
                          strokeDasharray="3 3"
                          strokeOpacity={0.65}
                          label={{
                            value: rm.shortTag,
                            position: 'top',
                            fill: tickColor,
                            fontSize: 10,
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          }}
                        />
                      ))}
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
                )}
              </ResponsiveContainer>
            </div>

            {/* Reached Star Milestones Row (Clean unboxed metadata) */}
            {rangeMode === 'all' && !isComparing && milestones.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span className="font-sans text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Milestones
                </span>
                {milestones.map((m, idx) => (
                  <span key={m.threshold} className="inline-flex items-center gap-1.5">
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                    )}
                    <span className="font-semibold text-[#111318] dark:text-slate-200">{m.label}</span>
                    <span>({m.dateLabel})</span>
                  </span>
                ))}
              </div>
            )}

            {/* Attribution + Export Actions Footer */}
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed min-w-0">
                {history.source === 'ossinsight'
                  ? `Monthly lifetime star history from GitHub Archive (${history.sampledPages} ${
                      history.sampledPages === 1 ? 'month' : 'months'
                    }) anchored to live GitHub star count.`
                  : history.cappedAt40k
                    ? `Sampled across ${history.sampledPages} GitHub Stargazers API milestones up to 40k stars and connected to today's live count of ${history.totalStars.toLocaleString('en-US')} stars.`
                    : `Sampled across ${history.sampledPages} GitHub Stargazers API ${
                        history.sampledPages === 1 ? 'page' : 'milestone pages'
                      } from repository creation to today.`}
              </p>

              {hasChartData && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingPng}
                    onClick={() => void handleExportPng()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <ImageDown className="w-3 h-3" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyMarkdown()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedMd ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Markdown</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        )
      ) : recentLoading && !recentGrowth ? (
        <div className="mt-5 space-y-3 animate-pulse">
          <div className="h-[240px] w-full rounded-lg bg-slate-100 dark:bg-slate-800/75" />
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
            ref={chartContainerRef}
            className="h-[245px] sm:h-[275px] w-full"
            role="img"
            aria-label={`Recent stargazing growth chart showing +${recentGrowth.totalAdded.toLocaleString('en-US')} stars over ${formatWindowSummary(recentGrowth)}`}
          >
            <ResponsiveContainer width="100%" height="100%">
              {recentSeriesMode === 'daily' ? (
                <BarChart
                  data={recentPoints}
                  margin={{ top: 12, right: 12, left: 0, bottom: 2 }}
                >
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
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
                    width={50}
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
                    cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                    content={<RecentTooltip granularity={recentGrowth.granularity} />}
                  />
                  {recentAveragePerBucket > 0 && (
                    <ReferenceLine
                      y={recentAveragePerBucket}
                      stroke={releaseLineColor}
                      strokeDasharray="4 4"
                      label={{
                        value: `Avg +${recentAveragePerBucket}`,
                        position: 'insideTopRight',
                        fill: tickColor,
                        fontSize: 10,
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      }}
                    />
                  )}
                  <Bar
                    dataKey="stars"
                    fill={strokeColor}
                    fillOpacity={isDark ? 0.85 : 0.82}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={22}
                    isAnimationActive={false}
                  />
                </BarChart>
              ) : (
                <AreaChart
                  data={recentPoints}
                  margin={{ top: 12, right: 12, left: 0, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id={recentGradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={strokeColor}
                        stopOpacity={isDark ? 0.28 : 0.16}
                      />
                      <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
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
                    width={50}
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
              )}
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed min-w-0">
              {recentGrowth.source === 'stargazers'
                ? recentGrowth.isPartialWindow
                  ? `Source: GitHub Starring Activity API (latest 300 stargazers spanning ${formatWindowSummary(recentGrowth).toLowerCase()}).`
                  : 'Source: GitHub Starring Activity API (exact 30-day stargazer timestamps).'
                : recentGrowth.isPartialWindow
                  ? `Source: GitHub Repository Activity Events API (latest 300 events spanning ${formatWindowSummary(recentGrowth).toLowerCase()}).`
                  : 'Source: GitHub Repository Activity Events API (30-day WatchEvent stream).'}
            </p>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                disabled={exportingPng}
                onClick={() => void handleExportPng()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <ImageDown className="w-3 h-3" />
                <span>PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
