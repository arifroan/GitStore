import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  fetchGitHubTrending,
  fetchStarSparklines,
  formatRelativeDate,
  getCachedStarSparklines,
  mapTrendingItemToStoreApp,
} from '../lib/githubApi';
import type {
  StarSparklineSeries,
  StoreApp,
  TrendingRepoItem,
  TrendingSince,
} from '../types/store';
import AppCard from './AppCard';
import ViewModeToggle, { type RepoViewMode } from './ViewModeToggle';

interface TrendingReposSectionProps {
  savedSet: Set<string>;
  comparedSet: Set<string>;
  viewMode?: RepoViewMode;
  onChangeViewMode?: (next: RepoViewMode) => void;
  onSelectRepo: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
}

const TRENDING_PERIODS: { id: TrendingSince; label: string; suffix: string; noun: string }[] = [
  { id: 'daily', label: 'Today', suffix: 'today', noun: 'daily' },
  { id: 'weekly', label: 'This Week', suffix: 'this week', noun: 'weekly' },
  { id: 'monthly', label: 'This Month', suffix: 'this month', noun: 'monthly' },
];

const TRENDING_LANGUAGES = [
  { value: '', label: 'All Languages' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'c++', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'swift', label: 'Swift' },
  { value: 'zig', label: 'Zig' },
  { value: 'c#', label: 'C#' },
  { value: 'ruby', label: 'Ruby' },
];

const INITIAL_VISIBLE_COUNT = 9;

export default function TrendingReposSection({
  savedSet,
  comparedSet,
  viewMode: controlledViewMode,
  onChangeViewMode,
  onSelectRepo,
  onToggleSave,
  onToggleCompare,
}: TrendingReposSectionProps) {
  const [localViewMode, setLocalViewMode] = useState<RepoViewMode>('grid');
  const activeViewMode = controlledViewMode ?? localViewMode;
  const handleViewModeChange = (next: RepoViewMode) => {
    if (onChangeViewMode) {
      onChangeViewMode(next);
    } else {
      setLocalViewMode(next);
    }
  };
  const [since, setSince] = useState<TrendingSince>('daily');
  const [selectedLanguage, setSelectedLanguage] = useState('');
  const [items, setItems] = useState<TrendingRepoItem[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [sparklines, setSparklines] = useState<
    Record<string, StarSparklineSeries | null>
  >({});
  const [loadingSparklines, setLoadingSparklines] = useState<Set<string>>(
    () => new Set()
  );
  const fetchedAtMsRef = useRef<number>(0);

  const activePeriod =
    TRENDING_PERIODS.find((p) => p.id === since) ?? TRENDING_PERIODS[0];

  const loadTrending = async (
    period: TrendingSince,
    language: string,
    force = false
  ) => {
    if (force) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const response = await fetchGitHubTrending(period, language, force);
      setItems(response.items || []);
      const nextFetchedAt = response.fetchedAt || new Date().toISOString();
      setFetchedAt(nextFetchedAt);
      const parsedMs = Date.parse(nextFetchedAt);
      fetchedAtMsRef.current = Number.isFinite(parsedMs) ? parsedMs : Date.now();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load trending repositories from GitHub right now.'
      );
      if (!force) {
        setItems([]);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setShowAll(false);
    void loadTrending(since, selectedLanguage, false);
  }, [since, selectedLanguage]);

  useEffect(() => {
    const STALE_REVALIDATE_MS = 5 * 60 * 1000;
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (fetchedAtMsRef.current > 0 && Date.now() - fetchedAtMsRef.current >= STALE_REVALIDATE_MS) {
        void loadTrending(since, selectedLanguage, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [since, selectedLanguage]);

  const visibleItems = useMemo(
    () => (showAll ? items : items.slice(0, INITIAL_VISIBLE_COUNT)),
    [items, showAll]
  );

  const visibleFullNames = useMemo(
    () => visibleItems.map((item) => item.fullName),
    [visibleItems]
  );
  const visibleFullNamesKey = visibleFullNames.join('|');

  useEffect(() => {
    if (visibleFullNames.length === 0) return;

    let cancelled = false;
    const cached = getCachedStarSparklines(visibleFullNames);
    if (Object.keys(cached).length > 0) {
      setSparklines((prev) => ({ ...prev, ...cached }));
    }

    const missing = visibleFullNames.filter((name) => !(name in cached));
    if (missing.length === 0) return;

    setLoadingSparklines((prev) => {
      const next = new Set(prev);
      for (const name of missing) next.add(name);
      return next;
    });

    void fetchStarSparklines(missing)
      .then((fetched) => {
        if (cancelled) return;
        setSparklines((prev) => ({ ...prev, ...fetched }));
      })
      .catch(() => {
        if (cancelled) return;
        setSparklines((prev) => {
          const next = { ...prev };
          for (const name of missing) {
            if (!(name in next)) next[name] = null;
          }
          return next;
        });
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingSparklines((prev) => {
          const next = new Set(prev);
          for (const name of missing) next.delete(name);
          return next;
        });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleFullNamesKey]);

  return (
    <section
      id="trending"
      className="border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]"
    >
      <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {/* Heading + Timeframe Switcher + Language Filter */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
              Trending Repos
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Live {activePeriod.noun} trending repositories on GitHub with star velocity and direct repository inspection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Daily / Weekly / Monthly segmented switcher */}
            <div
              role="tablist"
              aria-label="Trending timeframe"
              className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
            >
              {TRENDING_PERIODS.map((period) => (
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

            <select
              aria-label="Filter trending repositories by language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
            >
              {TRENDING_LANGUAGES.map((lang) => (
                <option key={lang.value || 'all'} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>

            <ViewModeToggle
              value={activeViewMode}
              onChange={handleViewModeChange}
              ariaLabel="Trending repositories view mode"
            />

            <button
              type="button"
              onClick={() => void loadTrending(since, selectedLanguage, true)}
              disabled={loading || refreshing}
              aria-label={`Refresh ${activePeriod.noun} trending repositories`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Summary count + expand toggle */}
        {!loading && !error && items.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <div>
              Showing{' '}
              <span className="font-mono font-medium text-[#111318] dark:text-slate-100">
                {visibleItems.length}
              </span>{' '}
              of{' '}
              <span className="font-mono font-medium text-[#111318] dark:text-slate-100">
                {items.length}
              </span>{' '}
              {activePeriod.noun} trending repositories
              {selectedLanguage
                ? ` in ${TRENDING_LANGUAGES.find((l) => l.value === selectedLanguage)?.label ?? selectedLanguage}`
                : ''}
              {fetchedAt ? (
                <span className="text-slate-400 dark:text-slate-500">
                  {' '}
                  · Updated {formatRelativeDate(fetchedAt)}
                </span>
              ) : null}
            </div>
            {items.length > INITIAL_VISIBLE_COUNT && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
              >
                {showAll
                  ? `Show top ${INITIAL_VISIBLE_COUNT}`
                  : `Show all ${items.length} trending`}
              </button>
            )}
          </div>
        )}

        {/* Content States */}
        <div className="mt-6">
          {loading ? (
            activeViewMode === 'list' ? (
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden animate-pulse">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="px-5 py-4 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="h-4 w-56 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="h-3 w-3/4 bg-slate-100 dark:bg-slate-800 rounded" />
                    </div>
                    <div className="h-8 w-36 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 flex flex-col justify-between min-h-[272px] animate-pulse"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                        <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                      </div>
                      <div className="mt-3 h-5 w-2/3 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="mt-2.5 h-3.5 w-full bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="mt-1.5 h-3.5 w-4/5 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                          <div className="h-3 w-10 bg-slate-100 dark:bg-slate-800 rounded" />
                        </div>
                        <div className="h-11 w-full bg-slate-100 dark:bg-slate-800/80 rounded-md" />
                      </div>
                    </div>
                    <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                      <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="h-8 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : error ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                Could not load {activePeriod.noun} trending repositories
              </p>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void loadTrending(since, selectedLanguage, true)}
                className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors cursor-pointer"
              >
                Retry Loading
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                No trending repositories found for this filter
              </p>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Try switching back to all languages or another timeframe to view trending projects on GitHub.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedLanguage('');
                  setSince('daily');
                }}
                className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors cursor-pointer"
              >
                Reset Trending Filters
              </button>
            </div>
          ) : activeViewMode === 'list' ? (
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {visibleItems.map((item) => {
                const storeApp = mapTrendingItemToStoreApp(item);
                const sparklineData = sparklines[item.fullName];
                const isSparklineLoading =
                  loadingSparklines.has(item.fullName) &&
                  sparklineData === undefined;
                return (
                  <AppCard
                    key={`${since}-${item.fullName}`}
                    app={storeApp}
                    variant="trending"
                    layout="list"
                    trendingMeta={{
                      rank: item.rank,
                      starsDelta: item.starsToday,
                      periodSuffix: activePeriod.suffix,
                    }}
                    showStarSparkline
                    sparklineData={sparklineData}
                    sparklineLoading={isSparklineLoading}
                    isSaved={savedSet.has(item.fullName)}
                    isCompared={comparedSet.has(item.fullName)}
                    onSelect={onSelectRepo}
                    onToggleSave={onToggleSave}
                    onToggleCompare={onToggleCompare}
                  />
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleItems.map((item) => {
                const storeApp = mapTrendingItemToStoreApp(item);
                const isSaved = savedSet.has(item.fullName);
                const isCompared = comparedSet.has(item.fullName);
                const sparklineData = sparklines[item.fullName];
                const isSparklineLoading =
                  loadingSparklines.has(item.fullName) &&
                  sparklineData === undefined;

                return (
                  <AppCard
                    key={`${since}-${item.fullName}`}
                    app={storeApp}
                    variant="trending"
                    layout="grid"
                    trendingMeta={{
                      rank: item.rank,
                      starsDelta: item.starsToday,
                      periodSuffix: activePeriod.suffix,
                    }}
                    showStarSparkline
                    sparklineData={sparklineData}
                    sparklineLoading={isSparklineLoading}
                    isSaved={isSaved}
                    isCompared={isCompared}
                    onSelect={onSelectRepo}
                    onToggleSave={onToggleSave}
                    onToggleCompare={onToggleCompare}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
