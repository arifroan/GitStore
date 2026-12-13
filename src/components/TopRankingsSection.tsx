import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Download,
  GitCompareArrows,
  LayoutGrid,
  List,
  Search,
  X,
} from 'lucide-react';
import {
  fetchGitHubRankings,
  formatCompactNumber,
  formatRelativeDate,
  getSourceZipUrl,
  type RankingType,
} from '../lib/githubApi';
import type { StoreApp } from '../types/store';
import AppCard from './AppCard';
import { LanguageBadge } from './RepoMetaBadge';

interface TopRankingsSectionProps {
  savedSet: Set<string>;
  comparedSet: Set<string>;
  onSelectApp: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
  onOpenRepoModal: () => void;
}

const PAGE_SIZE = 25;

export default function TopRankingsSection({
  savedSet,
  comparedSet,
  onSelectApp,
  onToggleSave,
  onToggleCompare,
  onOpenRepoModal,
}: TopRankingsSectionProps) {
  const [rankingType, setRankingType] = useState<RankingType>('starred');
  const [reposByType, setReposByType] = useState<Partial<Record<RankingType, StoreApp[]>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterText, setFilterText] = useState('');
  const [selectedLang, setSelectedLang] = useState('All Languages');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  const loadRankings = async (type: RankingType, force = false) => {
    if (!force && reposByType[type] && reposByType[type]!.length > 0) {
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const items = await fetchGitHubRankings(type);
      setReposByType((prev) => ({ ...prev, [type]: items }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Top 100 rankings from GitHub right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRankings(rankingType);
  }, [rankingType]);

  // Reset pagination when filters or ranking list change
  useEffect(() => {
    setPage(1);
  }, [rankingType, filterText, selectedLang, showAll]);

  const currentList = reposByType[rankingType] ?? [];

  // Preserve each repository's true #1..#100 rank even when filtered
  const rankedList = useMemo(
    () => currentList.map((app, index) => ({ rank: index + 1, app })),
    [currentList]
  );

  const availableLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of currentList) {
      const lang = app.language || 'Multi-language';
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
    }
    return [
      'All Languages',
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([lang]) => lang),
    ];
  }, [currentList]);

  const filteredList = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return rankedList.filter(({ app }) => {
      const matchesLang =
        selectedLang === 'All Languages' || app.language === selectedLang;
      if (!matchesLang) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.owner.toLowerCase().includes(q) ||
        app.id.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q)
      );
    });
  }, [rankedList, filterText, selectedLang]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const visibleItems = useMemo(() => {
    if (showAll) return filteredList;
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredList.slice(start, start + PAGE_SIZE);
  }, [filteredList, safePage, showAll]);

  return (
    <section id="rankings" className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {/* Heading + Inspect Any Repo CTA */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
              Top 100 GitHub Repositories
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Live rankings of the 100 most starred and 100 most popular (most forked) public repositories on GitHub. Inspect documentation, browse source trees, or download directly.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenRepoModal}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
          >
            Inspect Any Repository
          </button>
        </div>

        {/* Interactive Ranking Switcher + Filter Toolbar */}
        <div className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Segmented Tabs: Top 100 Most Starred | Top 100 Most Popular */}
          <div
            role="tablist"
            aria-label="Top 100 repository rankings"
            className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg w-fit max-w-full overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={rankingType === 'starred'}
              onClick={() => {
                setRankingType('starred');
                setSelectedLang('All Languages');
                setFilterText('');
              }}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rankingType === 'starred'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              Top 100 Most Starred
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rankingType === 'popular'}
              onClick={() => {
                setRankingType('popular');
                setSelectedLang('All Languages');
                setFilterText('');
              }}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rankingType === 'popular'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              Top 100 Most Popular
            </button>
          </div>

          {/* Search + Language + View Mode Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter these 100 repos..."
                aria-label="Filter Top 100 repositories"
                className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  aria-label="Clear filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter Top 100 by language"
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
            >
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-0.5 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                aria-label="Card grid view"
                aria-pressed={viewMode === 'cards'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Status summary bar */}
        {!loading && !error && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <div>
              Showing{' '}
              <span className="font-mono font-medium text-[#111318] dark:text-slate-100">
                {filteredList.length === 0
                  ? '0'
                  : showAll
                    ? `1–${filteredList.length}`
                    : `${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(
                        safePage * PAGE_SIZE,
                        filteredList.length
                      )}`}
              </span>{' '}
              of{' '}
              <span className="font-mono font-medium text-[#111318] dark:text-slate-100">
                {filteredList.length}
              </span>{' '}
              {rankingType === 'starred' ? 'most starred' : 'most popular (most forked)'} repositories
            </div>
            {filteredList.length > PAGE_SIZE && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
              >
                {showAll ? 'Paginate (25 per page)' : `Show all ${filteredList.length}`}
              </button>
            )}
          </div>
        )}

        {/* Main Content: Loading | Error | Empty | Table or Cards */}
        <div className="mt-4">
          {loading ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#121620]">
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse"
                  >
                    <div className="flex items-center gap-4 flex-1">
                      <div className="h-4 w-7 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="space-y-1.5 flex-1 max-w-md">
                        <div className="h-4 w-48 bg-slate-100 dark:bg-slate-800 rounded" />
                        <div className="h-3 w-72 bg-slate-100 dark:bg-slate-800 rounded" />
                      </div>
                    </div>
                    <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                    <div className="h-4 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] p-10 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                Could not load Top 100 rankings
              </p>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void loadRankings(rankingType, true)}
                className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors cursor-pointer"
              >
                Retry Loading
              </button>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] p-10 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                No repositories match your filter
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilterText('');
                  setSelectedLang('All Languages');
                }}
                className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors cursor-pointer"
              >
                Reset Filter
              </button>
            </div>
          ) : viewMode === 'cards' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {visibleItems.map(({ app }) => (
                <AppCard
                  key={app.id}
                  app={app}
                  isSaved={savedSet.has(app.id)}
                  isCompared={comparedSet.has(app.id)}
                  onSelect={onSelectApp}
                  onToggleSave={onToggleSave}
                  onToggleCompare={onToggleCompare}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F9FB] dark:bg-[#121620] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-5 pr-3 font-medium w-14">Rank</th>
                    <th className="py-3 px-4 font-medium">Repository</th>
                    <th className="py-3 px-4 font-medium">Language</th>
                    <th className="py-3 px-4 font-medium text-right">Stars</th>
                    <th className="py-3 px-4 font-medium text-right">Forks</th>
                    <th className="py-3 px-4 font-medium text-right">Updated</th>
                    <th className="py-3 pl-4 pr-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm bg-white dark:bg-[#121620]">
                  {visibleItems.map(({ rank, app }) => {
                    const isSaved = savedSet.has(app.id);
                    const isCompared = comparedSet.has(app.id);
                    return (
                      <tr
                        key={app.id}
                        className="hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B] transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-3 font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                          #{rank}
                        </td>
                        <td className="py-3.5 px-4 max-w-[380px]">
                          <button
                            type="button"
                            onClick={() => onSelectApp(app)}
                            className="text-left group cursor-pointer block w-full"
                          >
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span className="font-medium text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                                {app.name}
                              </span>
                              <span className="font-mono text-xs text-slate-400 dark:text-slate-500 truncate">
                                {app.owner}/{app.repo}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                              {app.tagline}
                            </p>
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <LanguageBadge language={app.language} />
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#111318] dark:text-slate-100 text-right tabular-nums whitespace-nowrap">
                          {formatCompactNumber(app.stars)}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                          {formatCompactNumber(app.forks ?? 0)}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                          {formatRelativeDate(app.updatedAt)}
                        </td>
                        <td className="py-3.5 pl-4 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3 text-xs font-medium">
                            <button
                              type="button"
                              onClick={() => onToggleCompare(app)}
                              aria-pressed={isCompared}
                              aria-label={
                                isCompared
                                  ? `Remove ${app.name} from comparison`
                                  : `Select ${app.name} to compare`
                              }
                              className={`inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isCompared
                                  ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                              }`}
                            >
                              <GitCompareArrows className="w-3.5 h-3.5" />
                              <span>{isCompared ? 'Comparing' : 'Compare'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleSave(app)}
                              aria-label={
                                isSaved
                                  ? `Remove ${app.name} from library`
                                  : `Save ${app.name} to library`
                              }
                              className={`inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isSaved
                                  ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                              }`}
                            >
                              {isSaved ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" />
                              )}
                              <span>{isSaved ? 'Saved' : 'Save'}</span>
                            </button>
                            <a
                              href={getSourceZipUrl(app.owner, app.repo, app.defaultBranch)}
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>ZIP</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => onSelectApp(app)}
                              className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
                            >
                              <span>View</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination bar */}
          {!loading && !error && !showAll && totalPages > 1 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalPages }).map((_, idx) => {
                  const p = idx + 1;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPage(p)}
                      className={`w-9 h-9 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                        safePage === p
                          ? 'bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14]'
                          : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
