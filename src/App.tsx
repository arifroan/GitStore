import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Search,
  X,
} from 'lucide-react';
import {
  CURATED_APPS,
  HERO_SHOWCASE_IMAGE,
  STORE_CATEGORIES,
} from './data/curatedApps';
import {
  formatCompactNumber,
  formatRelativeDate,
  getSourceZipUrl,
  mapGitHubRepoToStoreApp,
  parseRepoInput,
  searchGitHubRepos,
} from './lib/githubApi';
import type {
  LibraryItem,
  PlatformId,
  SortOption,
  StoreApp,
  StoreCategory,
} from './types/store';
import Header from './components/Header';
import AppCard from './components/AppCard';
import RepoDetailView from './components/RepoDetailView';
import LibraryDrawer from './components/LibraryDrawer';
import OpenRepoModal from './components/OpenRepoModal';
import AuthModal from './components/AuthModal';
import { useFirebaseAuth } from './contexts/FirebaseAuthContext';
import {
  clearSavedRepositories,
  deleteSavedRepository,
  ensureUserProfile,
  subscribeUserLibrary,
  upsertSavedRepository,
} from './lib/firebase';

const LIBRARY_STORAGE_KEY = 'gitshelf_library_v1';

function loadLibrary(): LibraryItem[] {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  // Navigation & Selected Repo State
  const [selectedRepo, setSelectedRepo] = useState<{
    owner: string;
    repo: string;
    initialApp?: StoreApp | null;
  } | null>(null);

  // Storefront Filter State
  const [category, setCategory] = useState<StoreCategory>('All Apps');
  const [platform, setPlatform] = useState<PlatformId>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  // Live GitHub Search State
  const [searchInput, setSearchInput] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [searchSort, setSearchSort] = useState<'stars' | 'updated' | 'best-match'>('stars');
  const [searchResults, setSearchResults] = useState<StoreApp[]>([]);
  const [searchTotalCount, setSearchTotalCount] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Firebase Auth & Sync State
  const {
    user,
    githubUsername,
    authReady,
    authLoading,
    verificationSent,
    setSyncedGitHubUsername,
    signOutUser,
    sendVerification,
    refreshAuthUser,
  } = useFirebaseAuth();

  // Saved Library & Modals
  const [library, setLibrary] = useState<LibraryItem[]>(loadLibrary);
  const [syncStatus, setSyncStatus] = useState<
    'local' | 'syncing' | 'synced' | 'unverified' | 'error'
  >('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [openRepoModalOpen, setOpenRepoModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const canSyncCloud = Boolean(authReady && user && user.emailVerified);

  // Persist guest library to localStorage when signed out
  useEffect(() => {
    if (!canSyncCloud) {
      try {
        localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(library));
      } catch {
        // Storage quota or restricted iframe
      }
    }
  }, [library, canSyncCloud]);

  // Synchronize saved library with Firestore when signed in
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      setSyncStatus('local');
      setSyncError(null);
      setLibrary(loadLibrary());
      return;
    }

    if (!user.emailVerified) {
      setSyncStatus('unverified');
      setSyncError(null);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    setSyncStatus('syncing');
    setSyncError(null);

    async function initCloudSync() {
      if (!user) return;
      try {
        // Ensure Master Gate parent /users/{uid} exists before reading/writing subcollection
        const profile = await ensureUserProfile(user, githubUsername);
        if (cancelled) return;
        if (profile.githubUsername && profile.githubUsername !== githubUsername) {
          setSyncedGitHubUsername(profile.githubUsername);
        }

        // Merge any locally saved repositories into Firestore once on sign-in
        const localItems = loadLibrary();
        if (localItems.length > 0) {
          await Promise.all(
            localItems.map((item) => upsertSavedRepository(user, item))
          );
          try {
            localStorage.removeItem(LIBRARY_STORAGE_KEY);
          } catch {
            // Ignore storage clear errors
          }
        }
        if (cancelled) return;

        unsubscribe = subscribeUserLibrary(
          user,
          (remoteItems) => {
            if (!cancelled) {
              setLibrary(remoteItems);
              setSyncStatus('synced');
              setSyncError(null);
            }
          },
          (err) => {
            if (!cancelled) {
              setSyncStatus('error');
              setSyncError(err.message);
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error ? err.message : 'Unable to sync library with cloud.'
          );
        }
      }
    }

    void initCloudSync();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [authReady, user]);

  const savedSet = useMemo(() => new Set(library.map((item) => item.fullName)), [library]);

  const handleToggleSave = (app: StoreApp) => {
    const fullName = `${app.owner}/${app.repo}`;
    const alreadySaved = library.some((i) => i.fullName === fullName);

    if (alreadySaved) {
      setLibrary((prev) => prev.filter((i) => i.fullName !== fullName));
      if (canSyncCloud && user) {
        void deleteSavedRepository(user, app.owner, app.repo).catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to remove item from cloud.');
        });
      }
      return;
    }

    const next: LibraryItem = {
      fullName,
      owner: app.owner,
      repo: app.repo,
      name: app.name,
      description: app.description,
      category: app.category,
      language: app.language,
      stars: app.stars,
      defaultBranch: app.defaultBranch,
      installCommand: app.installHint?.command,
      savedAt: new Date().toISOString(),
    };

    setLibrary((prev) => [next, ...prev]);
    if (canSyncCloud && user) {
      void ensureUserProfile(user, githubUsername)
        .then(() => upsertSavedRepository(user, next))
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to save item to cloud.');
        });
    }
  };

  const handleRemoveLibraryItem = (fullName: string) => {
    const target = library.find((item) => item.fullName === fullName);
    setLibrary((prev) => prev.filter((item) => item.fullName !== fullName));
    if (canSyncCloud && user && target) {
      void deleteSavedRepository(user, target.owner, target.repo).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to remove item from cloud.');
      });
    }
  };

  const handleClearLibrary = () => {
    const snapshot = [...library];
    setLibrary([]);
    if (canSyncCloud && user && snapshot.length > 0) {
      void clearSavedRepositories(user, snapshot).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to clear cloud library.');
      });
    }
  };

  const openRepository = (owner: string, repo: string, initialApp?: StoreApp | null) => {
    const matched =
      initialApp ??
      CURATED_APPS.find(
        (a) =>
          a.owner.toLowerCase() === owner.toLowerCase() &&
          a.repo.toLowerCase() === repo.toLowerCase()
      ) ??
      null;
    setSelectedRepo({ owner, repo, initialApp: matched });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Run live GitHub search
  const runGitHubSearch = async (
    query: string,
    sort: 'stars' | 'updated' | 'best-match' = searchSort,
    page = 1
  ) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setActiveSearchQuery('');
      setSearchResults([]);
      setSearchError(null);
      return;
    }

    // If the user pasted a direct GitHub URL or owner/repo slug, open it right away
    const directRepo = parseRepoInput(trimmed);
    if (directRepo) {
      openRepository(directRepo.owner, directRepo.repo);
      return;
    }

    setActiveSearchQuery(trimmed);
    setSearchPage(page);
    setSearchLoading(true);
    setSearchError(null);

    try {
      const response = await searchGitHubRepos(trimmed, sort, page);
      const mapped = (response.items || []).map(mapGitHubRepoToStoreApp);
      setSearchResults(mapped);
      setSearchTotalCount(response.total_count || mapped.length);
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? err.message
          : 'GitHub search failed. Try again in a moment.'
      );
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runGitHubSearch(searchInput, searchSort, 1);
    const catalogEl = document.getElementById('catalog');
    if (catalogEl && !parseRepoInput(searchInput)) {
      catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const clearSearch = () => {
    setSearchInput('');
    setActiveSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
  };

  const handleJumpToSection = (sectionId: string) => {
    if (selectedRepo) {
      setSelectedRepo(null);
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Filtered & sorted curated apps
  const filteredCuratedApps = useMemo(() => {
    const filtered = CURATED_APPS.filter((app) => {
      const matchesCat = category === 'All Apps' || app.category === category;
      const matchesPlatform =
        platform === 'all' || app.platforms.includes(platform);
      return matchesCat && matchesPlatform;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'stars') return b.stars - a.stars;
      if (sortBy === 'updated') {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
      // featured
      const featDelta = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      return featDelta !== 0 ? featDelta : b.stars - a.stars;
    });
  }, [category, platform, sortBy]);

  // Spotlight app for Hero right column
  const spotlightApp = CURATED_APPS[0];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] text-[#111318]">
      <Header
        libraryCount={library.length}
        isSignedIn={Boolean(user)}
        activeView={selectedRepo ? 'detail' : 'store'}
        onGoHome={() => {
          setSelectedRepo(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onJumpToSection={handleJumpToSection}
        onOpenRepoModal={() => setOpenRepoModalOpen(true)}
        onOpenAuth={() => (user ? setLibraryOpen(true) : setAuthModalOpen(true))}
        onOpenLibrary={() => setLibraryOpen(true)}
      />

      <main className="flex-1">
        {selectedRepo ? (
          <RepoDetailView
            owner={selectedRepo.owner}
            repo={selectedRepo.repo}
            initialApp={selectedRepo.initialApp}
            isSaved={savedSet.has(`${selectedRepo.owner}/${selectedRepo.repo}`)}
            onBack={() => setSelectedRepo(null)}
            onToggleSave={handleToggleSave}
          />
        ) : (
          <>
            {/* Section 1: Storefront Hero (Balanced 2-column split, items-stretch) */}
            <section className="border-b border-slate-200/80 bg-white">
              <div className="max-w-[1280px] mx-auto px-6 py-12 lg:py-16">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                  {/* Left: Editorial Headline + Live GitHub Search & Repo URL Bar */}
                  <div className="lg:col-span-7 flex flex-col justify-between py-1">
                    <div>
                      <p className="text-xs font-medium text-[#1D4ED8] tracking-wide">
                        Open-Source Software Directory
                      </p>
                      <h1 className="mt-3 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-[#111318] text-balance max-w-2xl">
                        Open-source software, ready to install.
                      </h1>
                      <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
                        Search every public repository on GitHub, inspect documentation and source trees, and download official macOS, Windows, Linux, or archive builds in one place.
                      </p>

                      {/* Unified Live Search + Direct Repo Input */}
                      <form onSubmit={handleSearchSubmit} className="mt-7 max-w-xl">
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <div className="relative flex-1">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={searchInput}
                              onChange={(e) => setSearchInput(e.target.value)}
                              placeholder="Search GitHub apps or paste owner/repo..."
                              aria-label="Search GitHub repositories or paste owner/repo"
                              className="w-full pl-10 pr-9 py-3 text-sm rounded-lg border border-slate-300 bg-white text-[#111318] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                            />
                            {searchInput && (
                              <button
                                type="button"
                                onClick={clearSearch}
                                aria-label="Clear search"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <button
                            type="submit"
                            className="px-5 py-3 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Search GitHub
                          </button>
                        </div>
                      </form>

                      {/* Quiet quick-search text links (no pill spam) */}
                      <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                        <span>Popular searches:</span>
                        {['markdown editor', 'local llm', 'terminal emulator', 'video editor'].map(
                          (term, idx) => (
                            <span key={term} className="inline-flex items-center gap-3">
                              {idx > 0 && <span aria-hidden="true">·</span>}
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchInput(term);
                                  runGitHubSearch(term, 'stars', 1);
                                  document
                                    .getElementById('catalog')
                                    ?.scrollIntoView({ behavior: 'smooth' });
                                }}
                                className="text-slate-700 hover:text-[#1D4ED8] hover:underline underline-offset-2 transition-colors cursor-pointer"
                              >
                                {term}
                              </button>
                            </span>
                          )
                        )}
                      </div>
                    </div>

                    {/* Clean quantitative proof strip below copy */}
                    <div className="mt-10 pt-6 border-t border-slate-100 grid grid-cols-3 gap-6 max-w-lg">
                      <div>
                        <div className="font-mono text-lg font-semibold text-[#111318] tabular-nums">
                          100%
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">Official GitHub binaries</div>
                      </div>
                      <div>
                        <div className="font-mono text-lg font-semibold text-[#111318] tabular-nums">
                          Direct
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">ZIP, TAR & OS installers</div>
                      </div>
                      <div>
                        <div className="font-mono text-lg font-semibold text-[#111318] tabular-nums">
                          Live API
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">README & source explorer</div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Featured Release Spotlight Card */}
                  <div className="lg:col-span-5 flex">
                    <div className="relative w-full min-h-[320px] lg:h-full rounded-xl overflow-hidden border border-slate-200 bg-[#ECEFF4] group">
                      <img
                        src={HERO_SHOWCASE_IMAGE}
                        alt="Featured open-source workstation showcase"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                      />
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-[#0D1017]/90 via-[#0D1017]/35 to-transparent"
                        aria-hidden="true"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                        <div className="flex items-center gap-2 text-xs text-white/80 font-mono tabular-nums">
                          <span>Editor’s Spotlight</span>
                          <span aria-hidden="true">·</span>
                          <span>{spotlightApp.language}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatCompactNumber(spotlightApp.stars)} stars</span>
                        </div>
                        <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight">
                          {spotlightApp.name}
                        </h2>
                        <p className="mt-1 text-sm text-white/85 leading-relaxed line-clamp-2">
                          {spotlightApp.tagline}
                        </p>
                        <div className="mt-4 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              openRepository(spotlightApp.owner, spotlightApp.repo, spotlightApp)
                            }
                            className="px-4 py-2 rounded-lg bg-white text-[#111318] hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <span>Inspect Release</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={getSourceZipUrl(
                              spotlightApp.owner,
                              spotlightApp.repo,
                              spotlightApp.defaultBranch
                            )}
                            rel="noopener noreferrer"
                            className="px-3.5 py-2 rounded-lg border border-white/30 bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Source ZIP</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Curated Collection OR Live GitHub Search Results */}
            <section id="catalog" className="max-w-[1280px] mx-auto px-6 py-14">
              {activeSearchQuery ? (
                <>
                  {/* Live Search Header & Controls */}
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
                    <div>
                      <div className="text-xs text-slate-500">Live GitHub Search</div>
                      <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
                        Results for “{activeSearchQuery}”
                      </h2>
                      {!searchLoading && !searchError && (
                        <p className="mt-1 text-sm text-slate-500 tabular-nums">
                          {searchTotalCount.toLocaleString('en-US')} matching repositories on GitHub
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1 p-1 bg-[#ECEFF4] rounded-lg">
                        {(
                          [
                            { id: 'stars', label: 'Most Stars' },
                            { id: 'updated', label: 'Recently Updated' },
                            { id: 'best-match', label: 'Best Match' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setSearchSort(opt.id);
                              runGitHubSearch(activeSearchQuery, opt.id, 1);
                            }}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              searchSort === opt.id
                                ? 'bg-white text-[#111318] shadow-xs'
                                : 'text-slate-600 hover:text-[#111318]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={clearSearch}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Back to Curated
                      </button>
                    </div>
                  </div>

                  {searchLoading ? (
                    <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-white overflow-hidden animate-pulse"
                        >
                          <div className="aspect-[4/3] bg-slate-100" />
                          <div className="p-5 space-y-3">
                            <div className="h-3 bg-slate-100 rounded w-1/2" />
                            <div className="h-5 bg-slate-100 rounded w-2/3" />
                            <div className="h-4 bg-slate-100 rounded w-full" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : searchError ? (
                    <div className="mt-8 rounded-xl border border-slate-200 bg-white p-10 text-center">
                      <p className="font-display text-lg font-semibold text-[#111318]">
                        Search temporarily unavailable
                      </p>
                      <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
                        {searchError}
                      </p>
                      <div className="mt-5 flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => runGitHubSearch(activeSearchQuery, searchSort, searchPage)}
                          className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors cursor-pointer"
                        >
                          Retry Search
                        </button>
                        <button
                          type="button"
                          onClick={clearSearch}
                          className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:border-slate-300 transition-colors cursor-pointer"
                        >
                          Browse Curated Apps
                        </button>
                      </div>
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="mt-8 rounded-xl border border-slate-200 bg-white p-10 text-center">
                      <p className="font-display text-lg font-semibold text-[#111318]">
                        No repositories found
                      </p>
                      <p className="mt-1.5 text-sm text-slate-600">
                        Try a broader keyword or open a repository directly by its owner/repo slug.
                      </p>
                      <button
                        type="button"
                        onClick={clearSearch}
                        className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                      >
                        Reset Search
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {searchResults.map((app) => (
                          <AppCard
                            key={app.id}
                            app={app}
                            isSaved={savedSet.has(app.id)}
                            onSelect={(selected) =>
                              openRepository(selected.owner, selected.repo, selected)
                            }
                            onToggleSave={handleToggleSave}
                          />
                        ))}
                      </div>

                      {/* Clean Pagination */}
                      <div className="mt-10 flex items-center justify-center gap-3">
                        <button
                          type="button"
                          disabled={searchPage <= 1 || searchLoading}
                          onClick={() =>
                            runGitHubSearch(activeSearchQuery, searchSort, searchPage - 1)
                          }
                          className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Previous Page
                        </button>
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          Page {searchPage}
                        </span>
                        <button
                          type="button"
                          disabled={searchResults.length < 12 || searchLoading}
                          onClick={() =>
                            runGitHubSearch(activeSearchQuery, searchSort, searchPage + 1)
                          }
                          className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Next Page
                        </button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  {/* Curated Catalog Heading + Category / Platform / Sort Controls */}
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
                        Curated Open-Source Apps
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Verified flagship repositories with live release assets, READMEs, and source inspection.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        aria-label="Filter by operating system"
                        value={platform}
                        onChange={(e) => setPlatform(e.target.value as PlatformId)}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-[#1D4ED8] focus:outline-none cursor-pointer"
                      >
                        <option value="all">All Platforms</option>
                        <option value="macos">macOS</option>
                        <option value="windows">Windows</option>
                        <option value="linux">Linux</option>
                        <option value="android">Android</option>
                        <option value="web">Web</option>
                      </select>

                      <select
                        aria-label="Sort catalog"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortOption)}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-[#1D4ED8] focus:outline-none cursor-pointer"
                      >
                        <option value="featured">Sort: Featured</option>
                        <option value="stars">Sort: Most Stars</option>
                        <option value="updated">Sort: Recently Updated</option>
                      </select>
                    </div>
                  </div>

                  {/* Interactive Category Tabs */}
                  <div
                    role="tablist"
                    aria-label="App categories"
                    className="mt-6 flex items-center gap-1 p-1 bg-[#ECEFF4] rounded-lg overflow-x-auto"
                  >
                    {STORE_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        role="tab"
                        aria-selected={category === cat}
                        onClick={() => setCategory(cat)}
                        className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          category === cat
                            ? 'bg-white text-[#111318] shadow-xs'
                            : 'text-slate-600 hover:text-[#111318]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* 3-Column Uniform Product Grid */}
                  {filteredCuratedApps.length === 0 ? (
                    <div className="mt-8 rounded-xl border border-slate-200 bg-white p-12 text-center">
                      <p className="font-display text-base font-semibold text-[#111318]">
                        No apps match the selected filters
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCategory('All Apps');
                          setPlatform('all');
                        }}
                        className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    </div>
                  ) : (
                    <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {filteredCuratedApps.map((app) => (
                        <AppCard
                          key={app.id}
                          app={app}
                          isSaved={savedSet.has(app.id)}
                          onSelect={(selected) =>
                            openRepository(selected.owner, selected.repo, selected)
                          }
                          onToggleSave={handleToggleSave}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Section 3: High-Density Releases & Quick Download Index */}
            <section
              id="releases"
              className="border-t border-slate-200/80 bg-white"
            >
              <div className="max-w-[1280px] mx-auto px-6 py-14">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
                      Release Directory
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Quick-access version index with direct source archives and live GitHub inspection.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenRepoModalOpen(true)}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-[#111318] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Inspect Any Repository
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F8F9FB] border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-3 px-5 font-medium">Application</th>
                        <th className="py-3 px-4 font-medium">Category</th>
                        <th className="py-3 px-4 font-medium">Version</th>
                        <th className="py-3 px-4 font-medium">License</th>
                        <th className="py-3 px-4 font-medium text-right">Stars</th>
                        <th className="py-3 px-4 font-medium text-right">Updated</th>
                        <th className="py-3 px-5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm bg-white">
                      {CURATED_APPS.map((app) => (
                        <tr
                          key={app.id}
                          className="hover:bg-[#F8F9FB] transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <button
                              type="button"
                              onClick={() => openRepository(app.owner, app.repo, app)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-medium text-[#111318] group-hover:text-[#1D4ED8] transition-colors">
                                {app.name}
                              </div>
                              <div className="font-mono text-xs text-slate-500">
                                {app.owner}/{app.repo}
                              </div>
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {app.category}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#111318] tabular-nums whitespace-nowrap">
                            {app.latestVersion}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {app.license}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-slate-700 text-right tabular-nums whitespace-nowrap">
                            {formatCompactNumber(app.stars)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                            {formatRelativeDate(app.updatedAt)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-4 text-xs font-medium">
                              <a
                                href={getSourceZipUrl(app.owner, app.repo, app.defaultBranch)}
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-600 hover:text-[#111318]"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>ZIP</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => openRepository(app.owner, app.repo, app)}
                                className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline underline-offset-2 cursor-pointer"
                              >
                                <span>Releases</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Minimal Clean Footer */}
      <footer className="border-t border-slate-200/80 bg-[#F8F9FB]">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-display font-semibold text-[#111318]">GitShelf</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Open-source repository storefront powered by the GitHub REST API.</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => (user ? setLibraryOpen(true) : setAuthModalOpen(true))}
              className="hover:text-[#111318] transition-colors cursor-pointer"
            >
              {user
                ? githubUsername
                  ? `@${githubUsername}`
                  : `Account (${user.displayName || 'Synced'})`
                : 'Sign in with GitHub'}
            </button>
            <button
              type="button"
              onClick={() => setOpenRepoModalOpen(true)}
              className="hover:text-[#111318] transition-colors cursor-pointer"
            >
              Open Any Repo
            </button>
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="hover:text-[#111318] transition-colors cursor-pointer tabular-nums"
            >
              Library ({library.length})
            </button>
            <a
              href="https://github.com/explore"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#111318] transition-colors"
            >
              GitHub Explore
            </a>
          </div>
        </div>
      </footer>

      {/* Slide-over Library Drawer */}
      <LibraryDrawer
        open={libraryOpen}
        items={library}
        user={user}
        githubUsername={githubUsername}
        syncStatus={syncStatus}
        syncError={syncError}
        verificationSent={verificationSent}
        authLoading={authLoading}
        onClose={() => setLibraryOpen(false)}
        onOpenAuth={() => {
          setLibraryOpen(false);
          setAuthModalOpen(true);
        }}
        onSignOut={() => void signOutUser()}
        onSendVerification={() => void sendVerification()}
        onRefreshAuth={() => void refreshAuthUser()}
        onRemove={handleRemoveLibraryItem}
        onClearAll={handleClearLibrary}
        onInspect={(owner, repo) => openRepository(owner, repo)}
      />

      {/* Open Any Repo Modal */}
      <OpenRepoModal
        open={openRepoModalOpen}
        onClose={() => setOpenRepoModalOpen(false)}
        onOpenRepo={(owner, repo) => openRepository(owner, repo)}
      />

      {/* Firebase Authentication Modal (GitHub & Google) */}
      <AuthModal
        open={authModalOpen}
        localItemCount={user ? 0 : library.length}
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
}
