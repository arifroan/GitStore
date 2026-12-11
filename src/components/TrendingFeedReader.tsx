import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCheck,
  Circle,
  ExternalLink,
  GitCompareArrows,
  GitFork,
  Plus,
  RefreshCw,
  Rss,
  Search,
  SlidersHorizontal,
  Star,
  TrendingUp,
  X,
} from 'lucide-react';
import PageHeader from './PageHeader';
import SpringCounterBadge from './SpringCounterBadge';
import { CATEGORY_CATALOG, getCategoryBySlug } from '../lib/categories';
import {
  buildTrendingRssUrl,
  fetchTrendingCategoryFeed,
  formatCompactNumber,
  formatRelativeDate,
  mapTrendingFeedItemToStoreApp,
  toSafeExternalUrl,
} from '../lib/githubApi';
import { isPlainLeftClick } from '../lib/profileRoutes';
import type {
  CategoryFeedSubscription,
  StoreApp,
  StoreCategory,
  TrendingFeedItem,
  TrendingFeedResponse,
  TrendingSince,
} from '../types/store';

interface TrendingFeedReaderProps {
  subscriptions: CategoryFeedSubscription[];
  readRepoKeys: Set<string>;
  isSignedIn: boolean;
  savedSet: Set<string>;
  comparedSet: Set<string>;
  onNavigate: (path: string) => void;
  onSelectRepo: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
  onToggleSubscribe: (
    categorySlug: string,
    categoryName: Exclude<StoreCategory, 'All Apps'>,
    since?: TrendingSince
  ) => void;
  onSubscribeMany: (
    categories: Array<{ slug: string; name: Exclude<StoreCategory, 'All Apps'> }>,
    since?: TrendingSince
  ) => void;
  onMarkItemRead: (repoKey: string, read: boolean) => void;
  onMarkManyRead: (repoKeys: string[], categorySlug?: string | null) => void;
}

type FeedFilterMode = 'all' | 'unread' | 'saved';
type FeedSortMode = 'velocity' | 'stars' | 'updated';

const PERIOD_OPTIONS: Array<{
  id: TrendingSince;
  label: string;
  deltaSuffix: string;
  noun: string;
}> = [
  { id: 'daily', label: 'Today', deltaSuffix: 'today', noun: 'daily' },
  { id: 'weekly', label: 'This Week', deltaSuffix: 'this week', noun: 'weekly' },
  { id: 'monthly', label: 'This Month', deltaSuffix: 'this month', noun: 'monthly' },
];

const STARTER_CATEGORY_SLUGS = [
  'ai-local-ml',
  'automation-ai-agents',
  'developer-tools',
  'cli-systems',
];

const PAGE_STEP = 20;

const LANGUAGE_DOT_COLORS: Record<string, string> = {
  TypeScript: '#3178C6',
  JavaScript: '#F1E05A',
  Python: '#3572A5',
  Rust: '#DEA584',
  Go: '#00ADD8',
  'C++': '#F34B7D',
  C: '#555555',
  Java: '#B07219',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Dart: '#00B4AB',
  Zig: '#EC915C',
  Shell: '#89E051',
  Vue: '#41B883',
  Svelte: '#FF3E00',
  CSS: '#563D7C',
  Ruby: '#701516',
  'C#': '#178600',
};

function getLanguageDotColor(item: TrendingFeedItem): string {
  if (item.languageColor && /^#[0-9A-Fa-f]{3,8}$/.test(item.languageColor)) {
    return item.languageColor;
  }
  return LANGUAGE_DOT_COLORS[item.language] ?? '#64748B';
}

export default function TrendingFeedReader({
  subscriptions,
  readRepoKeys,
  isSignedIn,
  savedSet,
  comparedSet,
  onNavigate,
  onSelectRepo,
  onToggleSave,
  onToggleCompare,
  onToggleSubscribe,
  onSubscribeMany,
  onMarkItemRead,
  onMarkManyRead,
}: TrendingFeedReaderProps) {
  const [since, setSince] = useState<TrendingSince>('daily');
  const [activeChannelSlug, setActiveChannelSlug] = useState<string>('all');
  const [filterMode, setFilterMode] = useState<FeedFilterMode>('all');
  const [sortBy, setSortBy] = useState<FeedSortMode>('velocity');
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);

  const [feedData, setFeedData] = useState<TrendingFeedResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedRss, setCopiedRss] = useState(false);

  const subscribedSlugSet = useMemo(
    () => new Set(subscriptions.map((s) => s.categorySlug)),
    [subscriptions]
  );

  const subscribedSlugs = useMemo(
    () => subscriptions.map((s) => s.categorySlug),
    [subscriptions]
  );
  const subscribedSlugsKey = subscribedSlugs.slice().sort().join(',');

  // Reset active channel if user unsubscribed from the currently viewed channel
  useEffect(() => {
    if (activeChannelSlug !== 'all' && !subscribedSlugSet.has(activeChannelSlug)) {
      setActiveChannelSlug('all');
    }
  }, [activeChannelSlug, subscribedSlugSet]);

  const loadFeed = useCallback(
    async (slugs: string[], period: TrendingSince, force = false) => {
      if (slugs.length === 0) {
        setFeedData(null);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }

      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetchTrendingCategoryFeed(slugs, period, force);
        setFeedData(res);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load trending feed updates from GitHub right now.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    setVisibleLimit(PAGE_STEP);
    void loadFeed(subscribedSlugs, since, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribedSlugsKey, since, loadFeed]);

  const activePeriod =
    PERIOD_OPTIONS.find((p) => p.id === since) ?? PERIOD_OPTIONS[0];

  const allItems = useMemo(() => feedData?.items ?? [], [feedData]);

  const isItemRead = useCallback(
    (item: TrendingFeedItem): boolean => readRepoKeys.has(item.fullName.toLowerCase()),
    [readRepoKeys]
  );

  const unreadCountByChannel = useMemo(() => {
    const counts = new Map<string, number>();
    let totalUnread = 0;

    for (const item of allItems) {
      if (isItemRead(item)) continue;
      totalUnread += 1;
      for (const cat of item.categories) {
        counts.set(cat.slug, (counts.get(cat.slug) ?? 0) + 1);
      }
    }
    return { totalUnread, counts };
  }, [allItems, isItemRead]);

  const channelScopedItems = useMemo(() => {
    if (activeChannelSlug === 'all') return allItems;
    return allItems.filter((item) =>
      item.categories.some((c) => c.slug === activeChannelSlug)
    );
  }, [allItems, activeChannelSlug]);

  const channelUnreadCount = useMemo(
    () => channelScopedItems.filter((item) => !isItemRead(item)).length,
    [channelScopedItems, isItemRead]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = channelScopedItems.filter((item) => {
      if (filterMode === 'unread' && isItemRead(item)) return false;
      if (filterMode === 'saved' && !savedSet.has(item.fullName)) return false;
      if (!q) return true;
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        item.primaryCategoryName.toLowerCase().includes(q) ||
        item.topics.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'stars') return b.stars - a.stars;
      if (sortBy === 'updated') {
        return Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '');
      }
      if (b.momentumScore !== a.momentumScore) {
        return b.momentumScore - a.momentumScore;
      }
      return b.stars - a.stars;
    });
  }, [channelScopedItems, filterMode, isItemRead, savedSet, searchQuery, sortBy]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit]
  );

  const filteredDirectoryCategories = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    if (!q) return CATEGORY_CATALOG;
    return CATEGORY_CATALOG.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.shortSummary.toLowerCase().includes(q)
    );
  }, [directorySearch]);

  const activeChannelMeta =
    activeChannelSlug === 'all' ? null : getCategoryBySlug(activeChannelSlug);

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleCopyRssUrl = async () => {
    const targetSlugs =
      activeChannelSlug !== 'all' ? [activeChannelSlug] : subscribedSlugs;
    const rssUrl = buildTrendingRssUrl(targetSlugs, since);
    try {
      await navigator.clipboard.writeText(rssUrl);
      setCopiedRss(true);
      window.setTimeout(() => setCopiedRss(false), 2200);
    } catch {
      // Fallback: ignore if clipboard API unavailable
    }
  };

  const handleMarkCurrentRead = () => {
    const unreadKeys = channelScopedItems
      .filter((item) => !isItemRead(item))
      .map((item) => item.fullName.toLowerCase());
    if (unreadKeys.length === 0) return;
    onMarkManyRead(
      unreadKeys,
      activeChannelSlug === 'all' ? null : activeChannelSlug
    );
  };

  const handleSubscribeStarterPack = () => {
    const starterCats = STARTER_CATEGORY_SLUGS.map((slug) =>
      getCategoryBySlug(slug)
    )
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({ slug: c.slug, name: c.name }));
    onSubscribeMany(starterCats, since);
  };

  return (
    <>
      <PageHeader
        eyebrow="Trending Feed Reader"
        title="Subscribed Category Feed"
        description="Follow rising GitHub repositories across your favorite software categories in one clean reader, with read tracking and live RSS export."
        breadcrumbs={[
          { label: 'Home', path: '/' },
          { label: 'Trending', path: '/trending' },
          { label: 'Feed Reader' },
        ]}
        onNavigate={onNavigate}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Timeframe segmented control */}
            <div
              role="tablist"
              aria-label="Feed trending window"
              className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              {PERIOD_OPTIONS.map((period) => (
                <button
                  key={period.id}
                  type="button"
                  role="tab"
                  aria-selected={since === period.id}
                  onClick={() => setSince(period.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    since === period.id
                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                  }`}
                >
                  {period.label}
                </button>
              ))}
            </div>

            {subscriptions.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void loadFeed(subscribedSlugs, since, true)}
                  disabled={loading || refreshing}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyRssUrl()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap cursor-pointer"
                  title="Copy live RSS 2.0 URL for your subscribed categories"
                >
                  {copiedRss ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>RSS URL Copied</span>
                    </>
                  ) : (
                    <>
                      <Rss className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy RSS</span>
                    </>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setDirectoryOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{directoryOpen ? 'Done Managing' : 'Manage Categories'}</span>
            </button>
          </div>
        }
      />

      <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Collapsible Category Subscription Directory */}
        {directoryOpen && (
          <div className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  Category Channels ({subscriptions.length} / {CATEGORY_CATALOG.length} subscribed)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Subscribe to any software domain below to stream its rising GitHub repositories directly into your reader.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={directorySearch}
                    onChange={(e) => setDirectorySearch(e.target.value)}
                    placeholder="Find a category..."
                    aria-label="Filter available category channels"
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] text-xs text-[#111318] dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setDirectoryOpen(false)}
                  aria-label="Close category manager"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredDirectoryCategories.map((cat) => {
                const isSub = subscribedSlugSet.has(cat.slug);
                return (
                  <div
                    key={cat.slug}
                    className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 transition-colors ${
                      isSub
                        ? 'border-[#1D4ED8]/40 dark:border-[#60A5FA]/40 bg-blue-50/40 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-[#F8F9FB]/60 dark:bg-[#0B0E14]/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-[#111318] dark:text-slate-100 truncate">
                        {cat.name}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {cat.shortSummary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSubscribe(cat.slug, cat.name, since)}
                      aria-pressed={isSub}
                      className={`shrink-0 h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                        isSub
                          ? 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6]'
                          : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA]'
                      }`}
                    >
                      {isSub ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Subscribed</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Subscribe</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty Onboarding State when user has 0 subscribed categories */}
        {subscriptions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 sm:p-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200/80 dark:border-slate-800/80">
              <div className="max-w-xl">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                  <Rss className="w-4 h-4" aria-hidden="true" />
                  <span>Build Your Trending Feed</span>
                </div>
                <h2 className="mt-2 font-display text-xl sm:text-2xl font-bold text-[#111318] dark:text-slate-100">
                  Subscribe to categories you care about
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Choose one or more open-source categories below to track breakout GitHub repositories, star momentum, and fresh releases in a unified reader.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSubscribeStarterPack}
                className="shrink-0 h-10 px-4 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                Subscribe to Starter Pack (4)
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {CATEGORY_CATALOG.map((cat) => (
                <div
                  key={cat.slug}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB]/70 dark:bg-[#0B0E14]/60 p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                      {cat.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {cat.shortSummary}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                    <a
                      href={`/categories/${cat.slug}`}
                      onClick={handleLink(`/categories/${cat.slug}`)}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200 transition-colors"
                    >
                      Browse apps
                    </a>
                    <button
                      type="button"
                      onClick={() => onToggleSubscribe(cat.slug, cat.name, since)}
                      className="h-8 px-3 rounded-md bg-white dark:bg-[#121620] border border-slate-200 dark:border-slate-700 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Subscribe</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* Two-Pane Feed Reader Layout */
          <div className="grid grid-cols-1 lg:grid-cols-[276px_minmax(0,1fr)] gap-6 items-start">
            {/* Left Subscriptions Sidebar */}
            <aside
              aria-label="Subscribed category channels"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden lg:sticky lg:top-22"
            >
              <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#111318] dark:text-slate-100">
                  Subscriptions ({subscriptions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setDirectoryOpen((prev) => !prev)}
                  className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  {directoryOpen ? 'Close' : '+ Add'}
                </button>
              </div>

              <nav className="p-2 space-y-0.5" aria-label="Feed channels">
                {/* Unified All Subscribed Inbox */}
                <button
                  type="button"
                  onClick={() => setActiveChannelSlug('all')}
                  aria-current={activeChannelSlug === 'all' ? 'true' : undefined}
                  className={`w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    activeChannelSlug === 'all'
                      ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Rss className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">All Subscribed</span>
                  </span>
                  <SpringCounterBadge
                    count={unreadCountByChannel.totalUnread}
                    hideWhenZero={false}
                    className="font-mono text-[11px] tabular-nums shrink-0"
                  />
                </button>

                <div className="my-1.5 border-t border-slate-100 dark:border-slate-800/80" />

                {subscriptions.map((sub) => {
                  const isActive = activeChannelSlug === sub.categorySlug;
                  const unread = unreadCountByChannel.counts.get(sub.categorySlug) ?? 0;
                  return (
                    <div
                      key={sub.categorySlug}
                      className={`group rounded-lg flex items-center justify-between gap-1 transition-colors ${
                        isActive
                          ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveChannelSlug(sub.categorySlug)}
                        aria-current={isActive ? 'true' : undefined}
                        className="flex-1 min-w-0 px-3 py-2 text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate">{sub.categoryName}</span>
                        <SpringCounterBadge
                          count={unread}
                          hideWhenZero={false}
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            unread > 0
                              ? 'font-semibold text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleSubscribe(sub.categorySlug, sub.categoryName, since)
                        }
                        aria-label={`Unsubscribe from ${sub.categoryName}`}
                        title={`Unsubscribe from ${sub.categoryName}`}
                        className="mr-1.5 w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </nav>

              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 space-y-2">
                {isSignedIn ? (
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Subscriptions synced to your account</span>
                  </div>
                ) : (
                  <p className="leading-relaxed">
                    Saved in this browser.{' '}
                    <a
                      href="/login"
                      onClick={handleLink('/login')}
                      className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                    >
                      Sign in
                    </a>{' '}
                    to sync across devices.
                  </p>
                )}
              </div>
            </aside>

            {/* Right Main Reader Stream */}
            <div className="min-w-0 space-y-4">
              {/* Stream Header & Controls */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display text-lg font-bold text-[#111318] dark:text-slate-100 truncate">
                        {activeChannelMeta ? activeChannelMeta.name : 'All Subscribed Channels'}
                      </h2>
                      {activeChannelMeta && (
                        <a
                          href={`/categories/${activeChannelMeta.slug}`}
                          onClick={handleLink(`/categories/${activeChannelMeta.slug}`)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                        >
                          <span>Directory</span>
                          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {channelUnreadCount} unread of {channelScopedItems.length} {activePeriod.noun} repositories
                      {feedData?.fetchedAt
                        ? ` · Updated ${formatRelativeDate(feedData.fetchedAt)}`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleMarkCurrentRead}
                    disabled={channelUnreadCount === 0}
                    className="self-start sm:self-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mark all read</span>
                  </button>
                </div>

                {/* Filter Tabs + Search + Sort */}
                <div className="flex flex-col md:flex-row md:items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <div
                    role="tablist"
                    aria-label="Filter feed items"
                    className="inline-flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg self-start"
                  >
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'unread', label: `Unread (${channelUnreadCount})` },
                        { id: 'saved', label: 'Saved' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={filterMode === tab.id}
                        onClick={() => setFilterMode(tab.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                          filterMode === tab.id
                            ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter repos, language, or topic..."
                      aria-label="Filter feed stream"
                      className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] text-xs text-[#111318] dark:text-slate-100 placeholder:text-slate-400"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear feed search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                    <SlidersHorizontal className="w-3.5 h-3.5 hidden sm:block" aria-hidden="true" />
                    <select
                      aria-label="Sort feed repositories"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as FeedSortMode)}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <option value="velocity">Rising Velocity</option>
                      <option value="stars">Most Stars</option>
                      <option value="updated">Recently Pushed</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Rate-limit or Partial Error Banner */}
              {(error || feedData?.rateLimited) && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200"
                >
                  <span>
                    {error ||
                      'GitHub API rate limit reached for one or more channels. Cached and available repositories are shown below.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadFeed(subscribedSlugs, since, true)}
                    className="font-semibold underline underline-offset-2 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Feed Stream Content States */}
              {loading ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="p-4 sm:p-5 animate-pulse space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="h-3 w-40 bg-slate-100 dark:bg-slate-800 rounded" />
                        <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                      </div>
                      <div className="h-5 w-64 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="h-3.5 w-full bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="h-3.5 w-3/4 bg-slate-100 dark:bg-slate-800 rounded" />
                    </div>
                  ))}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
                  <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                    {filterMode === 'unread'
                      ? 'All caught up in this feed'
                      : filterMode === 'saved'
                        ? 'No saved repositories in this stream'
                        : 'No matching repositories found'}
                  </p>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    {filterMode === 'unread'
                      ? 'Switch back to All to review items you have already read, or try another timeframe.'
                      : 'Try clearing your search query or switching back to All Subscribed channels.'}
                  </p>
                  {(filterMode !== 'all' || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterMode('all');
                        setSearchQuery('');
                      }}
                      className="mt-4 px-4 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer"
                    >
                      Show all feed items
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden">
                    {visibleItems.map((item) => {
                      const read = isItemRead(item);
                      const isSaved = savedSet.has(item.fullName);
                      const isCompared = comparedSet.has(item.fullName);
                      const storeApp = mapTrendingFeedItemToStoreApp(item);
                      const safeGitHubUrl = toSafeExternalUrl(item.htmlUrl);

                      return (
                        <article
                          key={item.id}
                          className={`relative p-4 sm:px-5 sm:py-4 transition-colors ${
                            read
                              ? 'bg-slate-50/40 dark:bg-[#0E121B]/50'
                              : 'bg-white dark:bg-[#121620] hover:bg-[#F8F9FB]/80 dark:hover:bg-[#161B28]'
                          }`}
                        >
                          {/* Unread left indicator strip */}
                          <span
                            aria-hidden="true"
                            className={`absolute inset-y-3 left-0 w-1 rounded-r ${
                              read ? 'bg-transparent' : 'bg-[#1D4ED8] dark:bg-[#60A5FA]'
                            }`}
                          />

                          <div className="pl-2 flex flex-col gap-2">
                            {/* Top metadata row */}
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                                {!read && (
                                  <span className="font-mono text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                                    New
                                  </span>
                                )}
                                {item.categories.map((cat, idx) => (
                                  <span key={cat.slug} className="inline-flex items-center gap-1.5">
                                    {idx > 0 && <span aria-hidden="true">·</span>}
                                    <button
                                      type="button"
                                      onClick={() => setActiveChannelSlug(cat.slug)}
                                      className="font-medium text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline cursor-pointer"
                                    >
                                      {cat.name}
                                    </button>
                                  </span>
                                ))}
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: getLanguageDotColor(item) }}
                                    aria-hidden="true"
                                  />
                                  <span>{item.language}</span>
                                </span>
                                {item.license && item.license !== 'Open Source' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-[11px]">{item.license}</span>
                                  </>
                                )}
                              </div>

                              <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
                                {item.starsDelta !== null && item.starsDelta > 0 && (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                    <TrendingUp className="w-3 h-3" aria-hidden="true" />
                                    +{formatCompactNumber(item.starsDelta)} {activePeriod.deltaSuffix}
                                  </span>
                                )}
                                <span>{formatRelativeDate(item.updatedAt)}</span>
                              </div>
                            </div>

                            {/* Repo Title + Description */}
                            <div>
                              <button
                                type="button"
                                onClick={() => {
                                  onMarkItemRead(item.fullName.toLowerCase(), true);
                                  onSelectRepo(storeApp);
                                }}
                                className={`text-left font-display text-base tracking-tight hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer ${
                                  read
                                    ? 'font-medium text-slate-700 dark:text-slate-300'
                                    : 'font-semibold text-[#111318] dark:text-slate-100'
                                }`}
                              >
                                <span className="text-slate-500 dark:text-slate-400 font-normal">
                                  {item.owner}/
                                </span>
                                <span>{item.repo}</span>
                              </button>
                              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                                {item.description ||
                                  'Open-source repository trending on GitHub.'}
                              </p>
                            </div>

                            {/* Bottom metrics + quick actions */}
                            <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                                <span className="inline-flex items-center gap-1 font-medium text-[#111318] dark:text-slate-200">
                                  <Star className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                                  {formatCompactNumber(item.stars)}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <GitFork className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                  {formatCompactNumber(item.forks)}
                                </span>
                                {item.topics.length > 0 && (
                                  <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400">
                                    {item.topics.slice(0, 3).map((t) => `#${t}`).join('  ')}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onMarkItemRead(item.fullName.toLowerCase(), !read)
                                  }
                                  className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  title={read ? 'Mark as unread' : 'Mark as read'}
                                >
                                  {read ? (
                                    <>
                                      <Circle className="w-3 h-3" aria-hidden="true" />
                                      <span className="hidden sm:inline">Unread</span>
                                    </>
                                  ) : (
                                    <>
                                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span className="hidden sm:inline">Mark read</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onToggleSave(storeApp)}
                                  aria-pressed={isSaved}
                                  className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                    isSaved
                                      ? 'border-[#1D4ED8]/40 dark:border-[#60A5FA]/40 bg-blue-50/70 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-[#60A5FA]'
                                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                                  }`}
                                >
                                  {isSaved ? (
                                    <>
                                      <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Saved</span>
                                    </>
                                  ) : (
                                    <>
                                      <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Save</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onToggleCompare(storeApp)}
                                  aria-pressed={isCompared}
                                  aria-label={
                                    isCompared
                                      ? `Remove ${item.fullName} from compare`
                                      : `Add ${item.fullName} to compare`
                                  }
                                  title={isCompared ? 'In compare list' : 'Compare'}
                                  className={`h-8 w-8 inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer ${
                                    isCompared
                                      ? 'border-[#1D4ED8]/40 dark:border-[#60A5FA]/40 bg-blue-50/70 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-[#60A5FA]'
                                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-white'
                                  }`}
                                >
                                  <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>

                                {safeGitHubUrl && (
                                  <a
                                    href={safeGitHubUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open ${item.fullName} on GitHub`}
                                    title="Open on GitHub"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-white transition-colors"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {filteredItems.length > visibleLimit && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((prev) => prev + PAGE_STEP)}
                        className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer tabular-nums"
                      >
                        Load more ({filteredItems.length - visibleLimit} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </>
  );
}
