import { useMemo, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  Check,
  FolderOpen,
  Layers,
  Rss,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import AppCard from '../components/AppCard';
import {
  CATEGORY_CATALOG,
  getAppsForCategory,
  getCategoryBySlug,
  type ConcreteCategory,
} from '../lib/categories';
import { isPlainLeftClick } from '../lib/profileRoutes';
import { formatCompactNumber } from '../lib/githubApi';
import type { PlatformId, StoreApp } from '../types/store';

interface CategoriesPageProps {
  slug?: string;
  savedSet: Set<string>;
  comparedSet: Set<string>;
  subscribedCategorySlugs?: Set<string>;
  onToggleSubscribeCategory?: (slug: string, name: ConcreteCategory) => void;
  onNavigate: (path: string) => void;
  onSelectApp: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
}

type CategorySort = 'stars' | 'updated' | 'name';

export default function CategoriesPage({
  slug,
  savedSet,
  comparedSet,
  subscribedCategorySlugs,
  onToggleSubscribeCategory,
  onNavigate,
  onSelectApp,
  onToggleSave,
  onToggleCompare,
}: CategoriesPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformId>('all');
  const [languageFilter, setLanguageFilter] = useState('All');
  const [sortBy, setSortBy] = useState<CategorySort>('stars');

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const activeCategory = slug ? getCategoryBySlug(slug) : null;

  const categoryApps = useMemo(() => {
    if (!activeCategory) return [];
    return getAppsForCategory(activeCategory.name);
  }, [activeCategory]);

  const availableLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of categoryApps) {
      if (app.language) {
        counts.set(app.language, (counts.get(app.language) ?? 0) + 1);
      }
    }
    return [
      'All',
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([lang]) => lang),
    ];
  }, [categoryApps]);

  const filteredCategoryApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = categoryApps.filter((app) => {
      if (platformFilter !== 'all' && !app.platforms.includes(platformFilter)) return false;
      if (languageFilter !== 'All' && app.language !== languageFilter) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.tagline.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q) ||
        app.language.toLowerCase().includes(q) ||
        app.id.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'updated') return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      return b.stars - a.stars;
    });
  }, [categoryApps, platformFilter, languageFilter, searchQuery, sortBy]);

  // Unknown category slug
  if (slug && !activeCategory) {
    return (
      <>
        <PageHeader
          eyebrow="Software Categories"
          title="Category not found"
          description={`We couldn’t find a software category matching "${slug}". Browse all curated categories below.`}
          breadcrumbs={[
            { label: 'Home', path: '/' },
            { label: 'Categories', path: '/categories' },
            { label: slug },
          ]}
          onNavigate={onNavigate}
        />
        <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-12 text-center">
          <FolderOpen className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Select one of our {CATEGORY_CATALOG.length} active software domains or explore the full directory.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a
              href="/categories"
              onClick={handleLink('/categories')}
              className="px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors"
            >
              View All Categories
            </a>
            <a
              href="/apps"
              onClick={handleLink('/apps')}
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              Browse Software Directory
            </a>
          </div>
        </section>
      </>
    );
  }

  // Individual Category Page: /categories/:slug
  if (activeCategory) {
    const related = activeCategory.relatedSlugs
      .map((s) => getCategoryBySlug(s))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    const hasFilters =
      Boolean(searchQuery.trim()) || platformFilter !== 'all' || languageFilter !== 'All';

    return (
      <>
        <PageHeader
          eyebrow="Category Directory"
          title={activeCategory.name}
          description={activeCategory.description}
          breadcrumbs={[
            { label: 'Home', path: '/' },
            { label: 'Categories', path: '/categories' },
            { label: activeCategory.name },
          ]}
          onNavigate={onNavigate}
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {categoryApps.length} curated apps
              </span>
              {onToggleSubscribeCategory && (() => {
                const isSub = subscribedCategorySlugs?.has(activeCategory.slug) ?? false;
                return (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleSubscribeCategory(activeCategory.slug, activeCategory.name)
                      }
                      aria-pressed={isSub}
                      className={`h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isSub
                          ? 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6]'
                          : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]'
                      }`}
                    >
                      {isSub ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Subscribed to Feed</span>
                        </>
                      ) : (
                        <>
                          <Rss className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Subscribe to Feed</span>
                        </>
                      )}
                    </button>
                    {isSub && (
                      <a
                        href="/feed"
                        onClick={handleLink('/feed')}
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>Open Reader</span>
                      </a>
                    )}
                  </>
                );
              })()}
            </div>
          }
        />

        <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
          {/* Responsive Filter & Sort Toolbar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${activeCategory.name.toLowerCase()} by name, language, or keyword...`}
                aria-label={`Filter ${activeCategory.name}`}
                className="w-full h-10 pl-9 pr-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex items-center gap-2.5">
              <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="sr-only">Platform</span>
                <select
                  value={platformFilter}
                  onChange={(e) => setPlatformFilter(e.target.value as 'all' | PlatformId)}
                  aria-label="Filter by platform"
                  className="w-full lg:w-auto h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="all">All Platforms</option>
                  <option value="macos">macOS</option>
                  <option value="windows">Windows</option>
                  <option value="linux">Linux</option>
                  <option value="android">Android</option>
                  <option value="web">Web / Self-Hosted</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="sr-only">Language</span>
                <select
                  value={languageFilter}
                  onChange={(e) => setLanguageFilter(e.target.value)}
                  aria-label="Filter by programming language"
                  className="w-full lg:w-auto h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  {availableLanguages.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang === 'All' ? 'All Languages' : lang}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <SlidersHorizontal className="w-3.5 h-3.5 hidden lg:block shrink-0" aria-hidden="true" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as CategorySort)}
                  aria-label="Sort software"
                  className="w-full lg:w-auto h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E14] text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="stars">Most Starred</option>
                  <option value="updated">Recently Updated</option>
                  <option value="name">Name (A–Z)</option>
                </select>
              </label>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Showing {filteredCategoryApps.length} of {categoryApps.length} applications
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPlatformFilter('all');
                  setLanguageFilter('All');
                }}
                className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>

          {filteredCategoryApps.length === 0 ? (
            <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                No matching software in {activeCategory.name}
              </p>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Try clearing a platform or language filter, or browse the complete software directory.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPlatformFilter('all');
                  setLanguageFilter('All');
                }}
                className="mt-4 px-4 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6">
              {filteredCategoryApps.map((app) => (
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
          )}

          {/* Related Categories */}
          {related.length > 0 && (
            <div className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#111318] dark:text-slate-100">
                Related Categories
              </h2>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {related.map((rel) => {
                  const relCount = getAppsForCategory(rel.name).length;
                  return (
                    <a
                      key={rel.slug}
                      href={`/categories/${rel.slug}`}
                      onClick={handleLink(`/categories/${rel.slug}`)}
                      className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 p-5 flex flex-col justify-between transition-colors"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>{relCount} apps</span>
                          <ArrowRight
                            className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-transform group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </div>
                        <h3 className="mt-2 font-display text-base font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                          {rel.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {rel.shortSummary}
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </>
    );
  }

  // Categories Overview Page: /categories
  const visibleCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CATEGORY_CATALOG;
    return CATEGORY_CATALOG.filter(
      (cat) =>
        cat.name.toLowerCase().includes(q) ||
        cat.shortSummary.toLowerCase().includes(q) ||
        cat.description.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  return (
    <>
      <PageHeader
        eyebrow="Browse by Domain"
        title="Software Categories"
        description="Explore curated open-source applications organized across 14 technical domains, complete with verified GitHub release links and platform support."
        breadcrumbs={[{ label: 'Home', path: '/' }, { label: 'Categories' }]}
        onNavigate={onNavigate}
        actions={
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a category..."
              aria-label="Filter software categories"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] text-xs sm:text-sm text-[#111318] dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
        }
      />

      <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {visibleCategories.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
            <Layers className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="mt-3 font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              No matching categories
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-3 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              Show all {CATEGORY_CATALOG.length} categories
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
            {visibleCategories.map((cat) => {
              const apps = getAppsForCategory(cat.name);
              const topThree = [...apps].sort((a, b) => b.stars - a.stars).slice(0, 3);
              const totalStars = apps.reduce((sum, item) => sum + item.stars, 0);
              const isSubscribed = subscribedCategorySlugs?.has(cat.slug) ?? false;

              return (
                <div
                  key={cat.slug}
                  className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 overflow-hidden flex flex-col justify-between transition-colors"
                >
                  <a
                    href={`/categories/${cat.slug}`}
                    onClick={handleLink(`/categories/${cat.slug}`)}
                    className="block"
                  >
                    <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-900 overflow-hidden relative">
                      <img
                        src={cat.coverImage}
                        alt={`${cat.name} open-source software cover`}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14]/75 via-[#0B0E14]/20 to-transparent" />
                      <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-[11px] font-mono text-white/90 tabular-nums">
                        <span>{apps.length} curated apps</span>
                        <span>{formatCompactNumber(totalStars)} ★</span>
                      </div>
                    </div>

                    <div className="p-5 pb-3">
                      <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                        {cat.name}
                      </h2>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {cat.shortSummary}
                      </p>

                      {topThree.length > 0 && (
                        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          Top: {topThree.map((a) => a.name).join(' · ')}
                        </div>
                      )}
                    </div>
                  </a>

                  <div className="px-5 pb-4 pt-1 flex items-center justify-between gap-2">
                    <a
                      href={`/categories/${cat.slug}`}
                      onClick={handleLink(`/categories/${cat.slug}`)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                    >
                      <span>Explore</span>
                      <ArrowRight
                        className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </a>
                    {onToggleSubscribeCategory && (
                      <button
                        type="button"
                        onClick={() => onToggleSubscribeCategory(cat.slug, cat.name)}
                        aria-pressed={isSubscribed}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          isSubscribed
                            ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]'
                        }`}
                      >
                        {isSubscribed ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Subscribed</span>
                          </>
                        ) : (
                          <>
                            <Rss className="w-3 h-3" aria-hidden="true" />
                            <span>Follow Feed</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
