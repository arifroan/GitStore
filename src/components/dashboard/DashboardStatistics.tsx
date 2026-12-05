import { useId, useMemo } from 'react';
import {
  ArrowUpRight,
  Award,
  Bookmark,
  FolderKanban,
  MessageSquare,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from 'recharts';
import { useTheme } from '../../contexts/ThemeContext';
import type {
  LibraryCollection,
  LibraryItem,
  ReputationSummary,
  UserCommunityActivityItem,
} from '../../types/store';
import { isPlainLeftClick } from '../../lib/profileRoutes';

interface DashboardStatisticsProps {
  items: LibraryItem[];
  collections: LibraryCollection[];
  communityActivity: UserCommunityActivityItem[];
  reputation: ReputationSummary;
  onNavigate: (path: string) => void;
}

interface DailyAdditionPoint {
  dateKey: string;
  label: string;
  added: number;
  cumulative: number;
}

interface AdditionsTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyAdditionPoint }>;
}

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
});

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function AdditionsSparklineTooltip({ active, payload }: AdditionsTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#161B27]/95 px-2.5 py-1.5 shadow-md text-[11px] font-mono tabular-nums pointer-events-none">
      <div className="text-slate-500 dark:text-slate-400">{pt.label}</div>
      <div className="mt-0.5 flex items-center gap-2">
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          {pt.added > 0 ? `+${pt.added.toLocaleString('en-US')}` : '0'}{' '}
          {pt.added === 1 ? 'repo' : 'repos'}
        </span>
        <span className="text-slate-400 dark:text-slate-500">
          ({pt.cumulative.toLocaleString('en-US')} in 30d)
        </span>
      </div>
    </div>
  );
}

export default function DashboardStatistics({
  items,
  collections,
  communityActivity,
  reputation,
  onNavigate,
}: DashboardStatisticsProps) {
  const { isDark } = useTheme();
  const rawGradientId = useId();
  const gradientId = `lib-additions-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const pinnedCount = items.filter((i) => i.pinned).length;
  const wishlistedCount = items.filter((i) => i.wishlisted).length;
  const publicCollectionsCount = collections.filter((c) => c.isPublic).length;

  const reviews = communityActivity.filter((a) => a.kind === 'review');
  const upvotesCount = communityActivity.filter((a) => a.kind === 'upvote').length;
  const ratedReviews = reviews.filter((r) => typeof r.rating === 'number' && r.rating > 0);
  const avgRating =
    ratedReviews.length > 0
      ? (
          ratedReviews.reduce((sum, r) => sum + (r.rating ?? 0), 0) / ratedReviews.length
        ).toFixed(1)
      : null;

  const additions30d = useMemo(() => {
    const countsByDay = new Map<string, number>();

    for (const item of items) {
      if (!item.savedAt) continue;
      const parsed = new Date(item.savedAt);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = toLocalDateKey(parsed);
      countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const points: DailyAdditionPoint[] = [];
    let cumulative = 0;
    let activeDays = 0;
    let peakDay: DailyAdditionPoint | null = null;

    for (let offset = 29; offset >= 0; offset -= 1) {
      const day = new Date(today);
      day.setDate(today.getDate() - offset);
      const dateKey = toLocalDateKey(day);
      const added = countsByDay.get(dateKey) ?? 0;
      cumulative += added;
      if (added > 0) activeDays += 1;

      const point: DailyAdditionPoint = {
        dateKey,
        label: SHORT_DATE_FORMATTER.format(day),
        added,
        cumulative,
      };
      points.push(point);

      if (added > 0 && (!peakDay || added >= peakDay.added)) {
        peakDay = point;
      }
    }

    return {
      points,
      totalAdded: cumulative,
      activeDays,
      peakDay,
      maxDaily: peakDay?.added ?? 0,
      startLabel: points[0]?.label ?? '',
      midLabel: points[14]?.label ?? '',
      endLabel: points[points.length - 1]?.label ?? 'Today',
    };
  }, [items]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const cards = [
    {
      label: 'Saved Software',
      value: items.length.toLocaleString(),
      detail:
        items.length === 0
          ? 'No repositories saved yet'
          : `${pinnedCount} pinned · ${wishlistedCount} wishlisted`,
      path: '/dashboard/apps',
      icon: Bookmark,
      iconClass: 'text-blue-700 dark:text-blue-400',
    },
    {
      label: 'Collections',
      value: collections.length.toLocaleString(),
      detail:
        collections.length === 0
          ? 'Create your first collection'
          : `${publicCollectionsCount} public · ${collections.length - publicCollectionsCount} private`,
      path: '/dashboard/collections',
      icon: FolderKanban,
      iconClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Reviews & Votes',
      value: reviews.length.toLocaleString(),
      detail:
        reviews.length === 0 && upvotesCount === 0
          ? 'No community reviews yet'
          : avgRating
            ? `${avgRating}/5 avg rating · ${upvotesCount} upvotes`
            : `${upvotesCount} repo ${upvotesCount === 1 ? 'upvote' : 'upvotes'}`,
      path: '/dashboard/reviews',
      icon: MessageSquare,
      iconClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      label: 'Reputation',
      value: `${reputation.totalPoints.toLocaleString()} pts`,
      detail: `${reputation.level} · ${reputation.earnedAchievements.length}/${reputation.achievements.length} badges`,
      path: '/dashboard/reputation',
      icon: Award,
      iconClass: 'text-violet-700 dark:text-violet-400',
    },
  ];

  const hasRecentAdditions = additions30d.totalAdded > 0;
  const strokeColor = hasRecentAdditions
    ? isDark
      ? '#60A5FA'
      : '#1D4ED8'
    : isDark
      ? '#64748B'
      : '#94A3B8';
  const fillStartOpacity = hasRecentAdditions ? (isDark ? 0.24 : 0.16) : 0.08;

  return (
    <section aria-label="Account statistics" className="space-y-3 sm:space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <a
              key={card.label}
              href={card.path}
              onClick={(e) => handleLink(e, card.path)}
              className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <div className="flex items-center gap-1">
                  <Icon className={`h-4 w-4 ${card.iconClass}`} />
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors" />
                </div>
              </div>

              <div className="mt-2.5">
                <p className="text-2xl font-display font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {card.detail}
                </p>
              </div>
            </a>
          );
        })}
      </div>

      {/* 30-Day Library Additions Sparkline Summary Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          <div className="min-w-0 md:w-72 lg:w-80 shrink-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Library Additions
              </span>
              <span aria-hidden="true">·</span>
              <span>Last 30 days</span>
            </div>

            <div className="mt-2 flex items-baseline gap-2 flex-wrap">
              <p className="text-2xl font-display font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                {hasRecentAdditions
                  ? `+${additions30d.totalAdded.toLocaleString('en-US')}`
                  : '0'}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {additions30d.totalAdded === 1 ? 'repository saved' : 'repositories saved'}
              </span>
            </div>

            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
              {hasRecentAdditions && additions30d.peakDay ? (
                <>
                  <span className="font-mono tabular-nums">
                    {additions30d.activeDays}
                  </span>{' '}
                  active {additions30d.activeDays === 1 ? 'day' : 'days'}
                  <span aria-hidden="true"> · </span>
                  Peak{' '}
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    +{additions30d.peakDay.added}
                  </span>{' '}
                  on {additions30d.peakDay.label}
                </>
              ) : items.length > 0 ? (
                <>
                  No additions in the last 30 days
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    {items.length.toLocaleString('en-US')}
                  </span>{' '}
                  total saved
                </>
              ) : (
                'Save software or sync GitHub Stars to track daily additions'
              )}
            </p>
          </div>

          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Daily save velocity
              </span>
              <a
                href="/dashboard/apps"
                onClick={(e) => handleLink(e, '/dashboard/apps')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                <span>View library</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>

            <div
              className="h-[68px] w-full min-w-0"
              role="img"
              aria-label={`Library additions over the last 30 days: ${
                hasRecentAdditions
                  ? `${additions30d.totalAdded} repositories added across ${additions30d.activeDays} active days`
                  : '0 repositories added in the last 30 days'
              }`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={additions30d.points}
                  margin={{ top: 6, right: 4, left: 4, bottom: 2 }}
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
                    domain={[0, additions30d.maxDaily > 0 ? additions30d.maxDaily : 1]}
                  />
                  <Tooltip
                    content={<AdditionsSparklineTooltip />}
                    cursor={{
                      stroke: isDark ? '#334155' : '#CBD5E1',
                      strokeWidth: 1,
                      strokeDasharray: '2 2',
                    }}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="added"
                    stroke={strokeColor}
                    strokeWidth={2}
                    fill={`url(#${gradientId})`}
                    dot={false}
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

            <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              <span>{additions30d.startLabel}</span>
              <span className="hidden sm:inline">{additions30d.midLabel}</span>
              <span>{additions30d.endLabel}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
