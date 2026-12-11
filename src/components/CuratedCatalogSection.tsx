import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { STORE_CATEGORIES } from '../data/curatedApps';
import type {
  PlatformId,
  SortOption,
  StoreApp,
  StoreCategory,
} from '../types/store';
import AppCard from './AppCard';
import ViewModeToggle, { type RepoViewMode } from './ViewModeToggle';

export interface CuratedCatalogState {
  category: StoreCategory;
  query: string;
  platform: PlatformId;
  language: string;
  license: string;
  sortBy: SortOption;
  page: number;
}

export const INITIAL_CURATED_CATALOG_STATE: CuratedCatalogState = {
  category: 'All Apps',
  query: '',
  platform: 'all',
  language: 'all',
  license: 'all',
  sortBy: 'featured',
  page: 1,
};

const ITEMS_PER_PAGE = 12;

interface CuratedCatalogSectionProps {
  apps: StoreApp[];
  state: CuratedCatalogState;
  onChangeState: (next: CuratedCatalogState) => void;
  savedSet: Set<string>;
  comparedSet: Set<string>;
  compareCount: number;
  onSelectApp: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
  onOpenCompare: () => void;
  onOpenSubmit?: () => void;
  onSearchLiveGitHub: (query: string) => void;
  viewMode?: RepoViewMode;
  onChangeViewMode?: (next: RepoViewMode) => void;
}

function buildPaginationItems(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export default function CuratedCatalogSection({
  apps,
  state,
  onChangeState,
  savedSet,
  comparedSet,
  compareCount,
  onSelectApp,
  onToggleSave,
  onToggleCompare,
  onOpenCompare,
  onOpenSubmit,
  onSearchLiveGitHub,
  viewMode: controlledViewMode,
  onChangeViewMode,
}: CuratedCatalogSectionProps) {
  const [localViewMode, setLocalViewMode] = useState<RepoViewMode>('grid');
  const activeViewMode = controlledViewMode ?? localViewMode;
  const handleViewModeChange = (next: RepoViewMode) => {
    if (onChangeViewMode) {
      onChangeViewMode(next);
    } else {
      setLocalViewMode(next);
    }
  };
  const { category, query, platform, language, license, sortBy, page } = state;

  // Dynamic language & license option lists sorted by repo count (then name)
  const { languageOptions, licenseOptions } = useMemo(() => {
    const langCounts = new Map<string, number>();
    const licCounts = new Map<string, number>();
    for (const app of apps) {
      if (app.language) {
        langCounts.set(app.language, (langCounts.get(app.language) ?? 0) + 1);
      }
      if (app.license) {
        licCounts.set(app.license, (licCounts.get(app.license) ?? 0) + 1);
      }
    }
    const sortEntries = (entries: Array<[string, number]>) =>
      entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    return {
      languageOptions: sortEntries(Array.from(langCounts.entries())),
      licenseOptions: sortEntries(Array.from(licCounts.entries())),
    };
  }, [apps]);

  // Step 1: Apply all non-category filters so category tab counts stay live and accurate
  const baseFilteredApps = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);

    return apps.filter((app) => {
      if (platform !== 'all' && !app.platforms.includes(platform)) return false;
      if (language !== 'all' && app.language !== language) return false;
      if (license !== 'all' && app.license !== license) return false;
      if (tokens.length > 0) {
        const haystack = `${app.name} ${app.owner}/${app.repo} ${app.tagline} ${app.description} ${app.language} ${app.license} ${app.category}`.toLowerCase();
        if (!tokens.every((tok) => haystack.includes(tok))) return false;
      }
      return true;
    });
  }, [apps, query, platform, language, license]);

  // Step 2: Live per-category counts derived from baseFilteredApps
  const categoryCounts = useMemo(() => {
    const counts: Record<StoreCategory, number> = {
      'All Apps': baseFilteredApps.length,
      'Developer Tools': 0,
      'Desktop Apps': 0,
      'AI & Local ML': 0,
      'Automation & AI Agents': 0,
      'Web & UI Frameworks': 0,
      'Mobile & Cross-Platform': 0,
      'Data Science & Engineering': 0,
      'Databases & Backend': 0,
      'Game Dev & 3D Graphics': 0,
      'Creative & Media': 0,
      'CLI & Systems': 0,
      'Self-Hosted': 0,
      'Security & Privacy': 0,
      'DevOps & Cloud': 0,
    };
    for (const app of baseFilteredApps) {
      counts[app.category] = (counts[app.category] ?? 0) + 1;
    }
    return counts;
  }, [baseFilteredApps]);

  // Step 3: Filter by active category & sort
  const filteredCuratedApps = useMemo(() => {
    const inCategory =
      category === 'All Apps'
        ? baseFilteredApps
        : baseFilteredApps.filter((app) => app.category === category);

    return [...inCategory].sort((a, b) => {
      if (sortBy === 'stars') return b.stars - a.stars;
      if (sortBy === 'updated') {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      // featured
      const featDelta = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      return featDelta !== 0 ? featDelta : b.stars - a.stars;
    });
  }, [baseFilteredApps, category, sortBy]);

  const totalItems = filteredCuratedApps.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pagedApps = filteredCuratedApps.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  const showingFrom = totalItems === 0 ? 0 : startIdx + 1;
  const showingTo = Math.min(startIdx + ITEMS_PER_PAGE, totalItems);

  const hasActiveFilters =
    category !== 'All Apps' ||
    query.trim().length > 0 ||
    platform !== 'all' ||
    language !== 'all' ||
    license !== 'all';

  const updateFilter = (patch: Partial<CuratedCatalogState>) => {
    onChangeState({
      ...state,
      ...patch,
      page: 1,
    });
  };

  const handleResetFilters = () => {
    onChangeState({
      ...INITIAL_CURATED_CATALOG_STATE,
      sortBy: state.sortBy,
    });
  };

  const handleGoToPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    if (clamped === safePage) return;
    onChangeState({ ...state, page: clamped });
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const paginationItems = buildPaginationItems(safePage, totalPages);

  return (
    <>
      {/* Curated Catalog Heading + Quick Curated Search & Compare */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
            Curated Open-Source Apps
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {apps.length} verified flagship repositories across {STORE_CATEGORIES.length - 1} categories with live releases, READMEs, and source inspection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Instant Keyword Filter for Curated Catalog */}
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => updateFilter({ query: e.target.value })}
              placeholder="Filter curated catalog..."
              aria-label="Filter curated repositories by keyword"
              className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => updateFilter({ query: '' })}
                aria-label="Clear curated catalog filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenCompare}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              compareCount > 0
                ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]'
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>
              {compareCount > 0 ? `Compare (${compareCount}/2)` : 'Compare Repos'}
            </span>
          </button>

          {onOpenSubmit && (
            <button
              type="button"
              onClick={onOpenSubmit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Submit App</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Category Tabs with Live Tabular Item Counts */}
      <div
        role="tablist"
        aria-label="App categories"
        className="mt-6 flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg overflow-x-auto refined-scrollbar scroll-fade-x"
      >
        {STORE_CATEGORIES.map((cat) => {
          const count = categoryCounts[cat] ?? 0;
          const isSelected = category === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => updateFilter({ category: cat })}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                isSelected
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              <span>{cat}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isSelected
                    ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Facet Filter Bar: Platform / Language / License / Sort + Range Summary */}
      <div className="mt-4 flex flex-col md:flex-row md:items-center justify-between gap-3 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by operating system"
            value={platform}
            onChange={(e) => updateFilter({ platform: e.target.value as PlatformId })}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            <option value="all">All Platforms</option>
            <option value="macos">macOS</option>
            <option value="windows">Windows</option>
            <option value="linux">Linux</option>
            <option value="android">Android</option>
            <option value="web">Web</option>
          </select>

          <select
            aria-label="Filter by programming language"
            value={language}
            onChange={(e) => updateFilter({ language: e.target.value })}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            <option value="all">All Languages</option>
            {languageOptions.map(([lang, count]) => (
              <option key={lang} value={lang}>
                {lang} ({count})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by open-source license"
            value={license}
            onChange={(e) => updateFilter({ license: e.target.value })}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            <option value="all">All Licenses</option>
            {licenseOptions.map(([lic, count]) => (
              <option key={lic} value={lic}>
                {lic} ({count})
              </option>
            ))}
          </select>

          <select
            aria-label="Sort catalog"
            value={sortBy}
            onChange={(e) => updateFilter({ sortBy: e.target.value as SortOption })}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            <option value="featured">Sort: Featured</option>
            <option value="stars">Sort: Most Stars</option>
            <option value="updated">Sort: Recently Updated</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums whitespace-nowrap">
            {totalItems === 0
              ? '0 matching apps'
              : `Showing ${showingFrom}–${showingTo} of ${totalItems} apps`}
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset filters</span>
            </button>
          )}

          <ViewModeToggle
            value={activeViewMode}
            onChange={handleViewModeChange}
            ariaLabel="Curated catalog view mode"
          />
        </div>
      </div>

      {/* 3-Column Uniform Product Grid OR Clean Empty State */}
      {totalItems === 0 ? (
        <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-12 text-center">
          <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
            No curated apps match the current filters
          </p>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Try clearing a language, license, or platform filter, or run a live search across all public GitHub repositories.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors cursor-pointer"
            >
              Reset Catalog Filters
            </button>
            {query.trim() && (
              <button
                type="button"
                onClick={() => onSearchLiveGitHub(query.trim())}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
              >
                Search “{query.trim()}” on Live GitHub
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {activeViewMode === 'list' ? (
            <div className="mt-6 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {pagedApps.map((app) => (
                <AppCard
                  key={app.id}
                  app={app}
                  layout="list"
                  isSaved={savedSet.has(app.id)}
                  isCompared={comparedSet.has(app.id)}
                  onSelect={onSelectApp}
                  onToggleSave={onToggleSave}
                  onToggleCompare={onToggleCompare}
                />
              ))}
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {pagedApps.map((app) => (
                <AppCard
                  key={app.id}
                  app={app}
                  layout="grid"
                  isSaved={savedSet.has(app.id)}
                  isCompared={comparedSet.has(app.id)}
                  onSelect={onSelectApp}
                  onToggleSave={onToggleSave}
                  onToggleCompare={onToggleCompare}
                />
              ))}
            </div>
          )}

          {/* Crisp Paginated Navigation Footer */}
          {totalPages > 1 && (
            <nav
              aria-label="Curated catalog pagination"
              className="mt-10 pt-6 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4"
            >
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                Page {safePage} of {totalPages}
                <span className="mx-2" aria-hidden="true">·</span>
                Showing {showingFrom}–{showingTo} of {totalItems} repositories
              </p>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => handleGoToPage(safePage - 1)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-1">
                  {paginationItems.map((entry, idx) =>
                    entry === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        aria-hidden="true"
                        className="px-2 py-1.5 text-xs font-mono text-slate-400 dark:text-slate-500 select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={entry}
                        type="button"
                        onClick={() => handleGoToPage(entry)}
                        aria-current={entry === safePage ? 'page' : undefined}
                        className={`min-w-[34px] px-2.5 py-2 text-xs font-mono font-medium rounded-lg transition-colors tabular-nums cursor-pointer ${
                          entry === safePage
                            ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                            : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-300 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]'
                        }`}
                      >
                        {entry}
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => handleGoToPage(safePage + 1)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </>
  );
}
