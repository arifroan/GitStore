import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  FolderPlus,
  Loader2,
  Share2,
  Star,
  StickyNote,
  Tag,
} from 'lucide-react';
import type { CollectionColor, StoreApp } from '../types/store';
import type {
  ActiveShareRoute,
  SharedLibrarySnapshot,
  SharedLibrarySnapshotItem,
} from '../lib/libraryShare';
import { fetchSharedLibrarySnapshot } from '../lib/firebase';
import {
  fetchGitHubRepo,
  formatCompactNumber,
  formatShortDate,
  mapGitHubRepoToStoreApp,
} from '../lib/githubApi';

interface SharedLibraryViewProps {
  route: NonNullable<ActiveShareRoute>;
  savedSet: Set<string>;
  onBack: () => void;
  onInspectRepo: (owner: string, repo: string, initialApp?: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onImportCollection: (snapshot: SharedLibrarySnapshot) => {
    collectionName: string;
    addedCount: number;
  };
}

const COLOR_DOT_MAP: Record<CollectionColor, string> = {
  blue: 'bg-blue-600 dark:bg-blue-400',
  emerald: 'bg-emerald-600 dark:bg-emerald-400',
  amber: 'bg-amber-500 dark:bg-amber-400',
  violet: 'bg-violet-600 dark:bg-violet-400',
  rose: 'bg-rose-600 dark:bg-rose-400',
  slate: 'bg-slate-500 dark:bg-slate-400',
};

function toStoreAppFromShared(item: SharedLibrarySnapshotItem): StoreApp {
  return {
    id: item.fullName,
    owner: item.owner,
    repo: item.repo,
    name: item.name || item.repo,
    tagline: item.description || 'Open-source repository on GitHub',
    description: item.description || 'Open-source repository on GitHub.',
    category: 'Developer Tools',
    platforms: ['macos', 'windows', 'linux'],
    language: item.language || 'Multi-language',
    license: 'Open Source',
    stars: item.stars || 0,
    latestVersion: item.defaultBranch || 'main',
    updatedAt: new Date().toISOString(),
    defaultBranch: item.defaultBranch || 'main',
    coverImage: '',
  };
}

export default function SharedLibraryView({
  route,
  savedSet,
  onBack,
  onInspectRepo,
  onToggleSave,
  onImportCollection,
}: SharedLibraryViewProps) {
  const [snapshot, setSnapshot] = useState<SharedLibrarySnapshot | null>(
    route.kind === 'url' ? route.snapshot : null
  );
  const [loading, setLoading] = useState(route.kind === 'cloud');
  const [enriching, setEnriching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setImportNotice(null);
    setError(null);

    if (route.kind === 'cloud') {
      setLoading(true);
      setSnapshot(null);
      fetchSharedLibrarySnapshot(route.shareId)
        .then((loaded) => {
          if (cancelled) return;
          if (!loaded) {
            setError('This shared library link could not be found or may have been removed.');
          } else {
            setSnapshot(loaded);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setError('Unable to load this shared collection right now.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    // URL-encoded compact snapshot: display immediately, then enrich with live GitHub metadata
    setSnapshot(route.snapshot);
    setLoading(false);

    const needsEnrichment = route.snapshot.items.some(
      (i) => i.stars === 0 && i.language === 'GitHub'
    );
    if (!needsEnrichment) return;

    setEnriching(true);
    const itemsToEnrich = route.snapshot.items.slice(0, 20);
    Promise.allSettled(
      itemsToEnrich.map((item) => fetchGitHubRepo(item.owner, item.repo))
    )
      .then((results) => {
        if (cancelled) return;
        const enrichedBySlug = new Map<string, SharedLibrarySnapshotItem>();
        results.forEach((res, idx) => {
          if (res.status === 'fulfilled' && res.value) {
            const app = mapGitHubRepoToStoreApp(res.value);
            const orig = itemsToEnrich[idx];
            enrichedBySlug.set(orig.fullName.toLowerCase(), {
              ...orig,
              name: app.name,
              description: app.description,
              category: app.category,
              language: app.language,
              stars: app.stars,
              defaultBranch: app.defaultBranch,
            });
          }
        });

        if (enrichedBySlug.size > 0) {
          setSnapshot((prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.map(
                    (it) => enrichedBySlug.get(it.fullName.toLowerCase()) ?? it
                  ),
                }
              : prev
          );
        }
      })
      .finally(() => {
        if (!cancelled) setEnriching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [route]);

  const handleCopyCurrentLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleImportAll = () => {
    if (!snapshot) return;
    const outcome = onImportCollection(snapshot);
    setImportNotice(
      outcome.addedCount > 0
        ? `Imported ${outcome.addedCount} ${outcome.addedCount === 1 ? 'repository' : 'repositories'} into "${outcome.collectionName}".`
        : `All repositories are already saved in "${outcome.collectionName}".`
    );
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Storefront</span>
          </button>
          <span aria-hidden="true">/</span>
          <span className="inline-flex items-center gap-1.5 text-[#111318] dark:text-slate-100 font-medium">
            <Share2 className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <span>Shared Collection</span>
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopyCurrentLink}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            copiedUrl
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
          }`}
        >
          {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedUrl ? 'Copied!' : 'Copy Share Link'}</span>
        </button>
      </div>

      {loading ? (
        <div className="my-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-12 flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" />
          <span>Loading shared collection...</span>
        </div>
      ) : error || !snapshot ? (
        <div className="my-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center max-w-xl mx-auto">
          <h1 className="font-display text-2xl font-semibold text-[#111318] dark:text-slate-100">
            Shared collection unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {error || 'This share link appears to be invalid or expired.'}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-6 px-4 py-2 text-sm font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors cursor-pointer"
          >
            Explore Storefront
          </button>
        </div>
      ) : (
        <div className="mt-8">
          {/* Shared Collection Hero Header */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${COLOR_DOT_MAP[snapshot.color]}`}
                />
                <span>Curated Open-Source Collection</span>
                {snapshot.curator && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      by {snapshot.curator}
                    </span>
                  </>
                )}
              </div>
              <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
                {snapshot.title}
              </h1>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {snapshot.items.length}{' '}
                {snapshot.items.length === 1 ? 'repository' : 'repositories'}
                {snapshot.source === 'cloud' && (
                  <>
                    {' · '}Published {formatShortDate(snapshot.createdAt)}
                  </>
                )}
                {enriching && ' · Fetching live GitHub stats...'}
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleImportAll}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 shrink-0" />
                <span>Import Collection to My Library</span>
              </button>
            </div>
          </div>

          {importNotice && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{importNotice}</span>
            </div>
          )}

          {/* Repository Cards Grid */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {snapshot.items.map((item) => {
              const isSaved = savedSet.has(item.fullName);
              const storeApp = toStoreAppFromShared(item);
              return (
                <article
                  key={item.fullName}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 transition-colors p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onInspectRepo(item.owner, item.repo, storeApp)}
                        className="min-w-0 text-left cursor-pointer"
                      >
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {item.owner}
                        </div>
                        <div className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors flex items-center gap-1 truncate">
                          <span className="truncate">{item.name}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleSave(storeApp)}
                        aria-pressed={isSaved}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSaved
                            ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                        }`}
                      >
                        <Bookmark className={`w-3 h-3 ${isSaved ? 'fill-current' : ''}`} />
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                      {item.description || 'Open-source repository on GitHub.'}
                    </p>

                    {item.note && (
                      <div className="mt-3 rounded-lg border border-slate-100 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
                        <StickyNote className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">{item.note}</p>
                      </div>
                    )}

                    {item.tags && item.tags.length > 0 && (
                      <div className="mt-2.5 flex items-center gap-1.5 flex-wrap text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{item.tags.join(' · ')}</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate">{item.language}</span>
                      {item.stars > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#111318] dark:text-slate-200 shrink-0">
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                            <span>{formatCompactNumber(item.stars)}</span>
                          </span>
                        </>
                      )}
                    </div>

                    <a
                      href={`https://github.com/${encodeURIComponent(item.owner)}/${encodeURIComponent(item.repo)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] whitespace-nowrap shrink-0 transition-colors"
                    >
                      <span>GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
