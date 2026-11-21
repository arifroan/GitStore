import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Download,
  ExternalLink,
  GitCompareArrows,
  Loader2,
  Package,
  RefreshCw,
  X,
} from 'lucide-react';
import type { GitHubRepoResponse, StoreApp } from '../types/store';
import {
  fetchGitHubRepo,
  formatCompactNumber,
  formatRelativeDate,
  formatShortDate,
  getSourceZipUrl,
  mapGitHubRepoToStoreApp,
  parseRepoInput,
} from '../lib/githubApi';
import { computeRepoHealth, type HealthTone } from '../lib/repoHealth';

interface RepoCompareModalProps {
  open: boolean;
  repos: StoreApp[];
  curatedApps: StoreApp[];
  onClose: () => void;
  onReplaceSlot: (index: 0 | 1, app: StoreApp) => void;
  onRemoveSlot: (index: 0 | 1) => void;
  onSwap: () => void;
  onInspect: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
}

interface HydratedSlotState {
  live: GitHubRepoResponse | null;
  loading: boolean;
  error: string | null;
}

const LANGUAGE_DOT_COLORS: Record<string, string> = {
  TypeScript: '#3178C6',
  JavaScript: '#D97706',
  Rust: '#B45309',
  Go: '#0284C7',
  Python: '#2563EB',
  'C++': '#DB2777',
  C: '#475569',
  'C#': '#15803D',
  Zig: '#EA580C',
  Dart: '#0EA5E9',
  Shell: '#16A34A',
  Swift: '#F97316',
  Kotlin: '#7C3AED',
  Java: '#B91C1C',
  Ruby: '#DC2626',
  PHP: '#4338CA',
  Vue: '#059669',
  Svelte: '#EA580C',
};

const HEALTH_TONE_CLASSES: Record<HealthTone, { text: string; bar: string }> = {
  emerald: {
    text: 'text-emerald-700 dark:text-emerald-400',
    bar: 'bg-emerald-600 dark:bg-emerald-400',
  },
  blue: {
    text: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    bar: 'bg-[#1D4ED8] dark:bg-[#60A5FA]',
  },
  amber: {
    text: 'text-amber-700 dark:text-amber-400',
    bar: 'bg-amber-600 dark:bg-amber-400',
  },
  red: {
    text: 'text-red-700 dark:text-red-400',
    bar: 'bg-red-600 dark:bg-red-400',
  },
};

function mergeStoreAppWithLive(
  base: StoreApp,
  live: GitHubRepoResponse | null
): StoreApp & { licenseFullName: string } {
  if (!live) {
    return {
      ...base,
      licenseFullName: base.license || 'Not specified',
    };
  }

  const spdx =
    live.license?.spdx_id && live.license.spdx_id !== 'NOASSERTION'
      ? live.license.spdx_id
      : null;

  return {
    ...base,
    name: base.name || live.name,
    tagline: live.description || base.tagline,
    description: live.description || base.description,
    language: live.language || base.language || 'Multi-language',
    license: spdx || live.license?.name || base.license || 'Not specified',
    licenseFullName: live.license?.name || spdx || base.license || 'No license specified',
    stars: live.stargazers_count,
    forks: live.forks_count,
    openIssues: live.open_issues_count,
    updatedAt: live.pushed_at || live.updated_at || base.updatedAt,
    createdAt: live.created_at || base.createdAt,
    archived: Boolean(live.archived),
    defaultBranch: live.default_branch || base.defaultBranch,
    avatarUrl: live.owner?.avatar_url || base.avatarUrl,
  };
}

function getTimestamp(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export default function RepoCompareModal({
  open,
  repos,
  curatedApps,
  onClose,
  onReplaceSlot,
  onRemoveSlot,
  onSwap,
  onInspect,
}: RepoCompareModalProps) {
  const [hydrated, setHydrated] = useState<Record<string, HydratedSlotState>>({});
  const [editingSlot, setEditingSlot] = useState<0 | 1 | null>(null);
  const [slugInput, setSlugInput] = useState('');
  const [slotError, setSlotError] = useState<string | null>(null);
  const [slotLoading, setSlotLoading] = useState(false);

  const slotA = repos[0] ?? null;
  const slotB = repos[1] ?? null;

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  // Reset inline editor state when modal closes
  useEffect(() => {
    if (!open) {
      setEditingSlot(null);
      setSlugInput('');
      setSlotError(null);
      setSlotLoading(false);
    }
  }, [open]);

  // Hydrate live GitHub repository data when modal is open
  useEffect(() => {
    if (!open) return;
    const activeRepos = [slotA, slotB].filter((r): r is StoreApp => Boolean(r));
    if (activeRepos.length === 0) return;

    let cancelled = false;

    for (const item of activeRepos) {
      const key = item.id.toLowerCase();
      setHydrated((prev) => {
        if (prev[key]?.live || prev[key]?.loading) return prev;
        return {
          ...prev,
          [key]: { live: null, loading: true, error: null },
        };
      });

      fetchGitHubRepo(item.owner, item.repo)
        .then((liveData) => {
          if (cancelled) return;
          setHydrated((prev) => ({
            ...prev,
            [key]: { live: liveData, loading: false, error: null },
          }));
        })
        .catch((err) => {
          if (cancelled) return;
          setHydrated((prev) => ({
            ...prev,
            [key]: {
              live: prev[key]?.live ?? null,
              loading: false,
              error: err instanceof Error ? err.message : 'Live refresh unavailable',
            },
          }));
        });
    }

    return () => {
      cancelled = true;
    };
  }, [open, slotA?.id, slotB?.id]);

  const mergedA = useMemo(() => {
    if (!slotA) return null;
    const live = hydrated[slotA.id.toLowerCase()]?.live ?? null;
    return mergeStoreAppWithLive(slotA, live);
  }, [slotA, hydrated]);

  const mergedB = useMemo(() => {
    if (!slotB) return null;
    const live = hydrated[slotB.id.toLowerCase()]?.live ?? null;
    return mergeStoreAppWithLive(slotB, live);
  }, [slotB, hydrated]);

  const healthA = useMemo(() => (mergedA ? computeRepoHealth(mergedA) : null), [mergedA]);
  const healthB = useMemo(() => (mergedB ? computeRepoHealth(mergedB) : null), [mergedB]);

  const isAnyHydrating = Boolean(
    (slotA && hydrated[slotA.id.toLowerCase()]?.loading) ||
      (slotB && hydrated[slotB.id.toLowerCase()]?.loading)
  );

  const handleRefreshLive = () => {
    const activeRepos = [slotA, slotB].filter((r): r is StoreApp => Boolean(r));
    for (const item of activeRepos) {
      const key = item.id.toLowerCase();
      setHydrated((prev) => ({
        ...prev,
        [key]: { live: prev[key]?.live ?? null, loading: true, error: null },
      }));
      fetchGitHubRepo(item.owner, item.repo)
        .then((liveData) => {
          setHydrated((prev) => ({
            ...prev,
            [key]: { live: liveData, loading: false, error: null },
          }));
        })
        .catch((err) => {
          setHydrated((prev) => ({
            ...prev,
            [key]: {
              live: prev[key]?.live ?? null,
              loading: false,
              error: err instanceof Error ? err.message : 'Live refresh unavailable',
            },
          }));
        });
    }
  };

  const handleSelectCuratedForSlot = (slotIndex: 0 | 1, repoId: string) => {
    if (!repoId) return;
    const found = curatedApps.find((a) => a.id === repoId);
    if (!found) return;
    onReplaceSlot(slotIndex, found);
    setEditingSlot(null);
    setSlugInput('');
    setSlotError(null);
  };

  const handleSubmitSlugForSlot = async (slotIndex: 0 | 1, e: FormEvent) => {
    e.preventDefault();
    const parsed = parseRepoInput(slugInput);
    if (!parsed) {
      setSlotError('Enter a valid owner/repo slug or GitHub URL (e.g. facebook/react).');
      return;
    }

    const otherSlot = slotIndex === 0 ? slotB : slotA;
    if (
      otherSlot &&
      otherSlot.owner.toLowerCase() === parsed.owner.toLowerCase() &&
      otherSlot.repo.toLowerCase() === parsed.repo.toLowerCase()
    ) {
      setSlotError('This repository is already selected in the other column.');
      return;
    }

    setSlotLoading(true);
    setSlotError(null);

    try {
      const live = await fetchGitHubRepo(parsed.owner, parsed.repo);
      const curatedMatch = curatedApps.find(
        (a) =>
          a.owner.toLowerCase() === live.owner.login.toLowerCase() &&
          a.repo.toLowerCase() === live.name.toLowerCase()
      );
      const mapped = curatedMatch
        ? mergeStoreAppWithLive(curatedMatch, live)
        : mapGitHubRepoToStoreApp(live);

      const key = mapped.id.toLowerCase();
      setHydrated((prev) => ({
        ...prev,
        [key]: { live, loading: false, error: null },
      }));
      onReplaceSlot(slotIndex, mapped);
      setEditingSlot(null);
      setSlugInput('');
    } catch (err) {
      setSlotError(
        err instanceof Error ? err.message : 'Could not fetch that repository from GitHub.'
      );
    } finally {
      setSlotLoading(false);
    }
  };

  const handleApplyPresetPair = (idA: string, idB: string) => {
    const a = curatedApps.find((item) => item.id === idA);
    const b = curatedApps.find((item) => item.id === idB);
    if (a) onReplaceSlot(0, a);
    if (b) onReplaceSlot(1, b);
    setEditingSlot(null);
  };

  if (!open) return null;

  const starsDiff = mergedA && mergedB ? mergedA.stars - mergedB.stars : 0;
  const forksA = mergedA?.forks ?? 0;
  const forksB = mergedB?.forks ?? 0;
  const forksDiff = forksA - forksB;

  const issuesA = typeof mergedA?.openIssues === 'number' ? mergedA.openIssues : null;
  const issuesB = typeof mergedB?.openIssues === 'number' ? mergedB.openIssues : null;

  const updatedMsA = getTimestamp(mergedA?.updatedAt);
  const updatedMsB = getTimestamp(mergedB?.updatedAt);

  const sameLanguage = Boolean(
    mergedA &&
      mergedB &&
      mergedA.language.toLowerCase() === mergedB.language.toLowerCase()
  );
  const sameLicense = Boolean(
    mergedA &&
      mergedB &&
      mergedA.license.toLowerCase() === mergedB.license.toLowerCase()
  );

  const renderSlotCard = (slotIndex: 0 | 1, item: (StoreApp & { licenseFullName: string }) | null) => {
    const otherId = (slotIndex === 0 ? slotB?.id : slotA?.id) ?? '';
    const isEditing = editingSlot === slotIndex || !item;

    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-4 flex flex-col justify-between gap-3 min-w-0">
        {item && !isEditing ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {item.avatarUrl ? (
                  <img
                    src={item.avatarUrl}
                    alt={`${item.owner} avatar`}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-white dark:bg-[#121620] shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                    <Package className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    Repository {slotIndex === 0 ? 'A' : 'B'} · {item.owner}/{item.repo}
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 truncate">
                    {item.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                    {item.tagline}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingSlot(slotIndex);
                    setSlugInput('');
                    setSlotError(null);
                  }}
                  className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  Change
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveSlot(slotIndex)}
                  aria-label={`Remove ${item.owner}/${item.repo}`}
                  className="p-1 text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#111318] dark:text-slate-100">
                Select Repository {slotIndex === 0 ? 'A' : 'B'}
              </span>
              {item && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSlot(null);
                    setSlotError(null);
                  }}
                  className="text-xs text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <select
              aria-label={`Choose curated repository for slot ${slotIndex === 0 ? 'A' : 'B'}`}
              value=""
              onChange={(e) => handleSelectCuratedForSlot(slotIndex, e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
            >
              <option value="">Pick from curated catalog...</option>
              {curatedApps
                .filter((a) => a.id !== otherId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.owner}/{a.repo})
                  </option>
                ))}
            </select>

            <form
              onSubmit={(e) => void handleSubmitSlugForSlot(slotIndex, e)}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={editingSlot === slotIndex || (!item && editingSlot === null) ? slugInput : ''}
                onFocus={() => {
                  if (editingSlot !== slotIndex) {
                    setEditingSlot(slotIndex);
                    setSlotError(null);
                  }
                }}
                onChange={(e) => {
                  setEditingSlot(slotIndex);
                  setSlugInput(e.target.value);
                  if (slotError) setSlotError(null);
                }}
                placeholder="Or enter owner/repo (e.g. facebook/react)"
                className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
              <button
                type="submit"
                disabled={slotLoading}
                className="px-3 py-1.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {slotLoading && editingSlot === slotIndex ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  'Load'
                )}
              </button>
            </form>

            {slotError && editingSlot === slotIndex && (
              <p className="text-[11px] text-red-600 dark:text-red-400">{slotError}</p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/50 dark:bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="compare-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[960px] max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] shadow-2xl overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <GitCompareArrows className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            <div className="min-w-0">
              <h2
                id="compare-modal-title"
                className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100 truncate"
              >
                Compare Repositories
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Side-by-side metrics hydrated live from the GitHub REST API.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(slotA || slotB) && (
              <button
                type="button"
                onClick={handleRefreshLive}
                disabled={isAnyHydrating}
                aria-label="Refresh live GitHub metrics"
                title="Refresh live GitHub metrics"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isAnyHydrating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {isAnyHydrating ? 'Syncing...' : 'Refresh'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparison modal"
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Two-column Repo Slot Picker + Swap */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
            {renderSlotCard(0, mergedA)}

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={onSwap}
                disabled={!slotA || !slotB}
                aria-label="Swap repositories A and B"
                title="Swap repositories"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {renderSlotCard(1, mergedB)}
          </div>

          {/* Comparison Table OR Prompt */}
          {mergedA && mergedB ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5 font-medium w-[22%]">Metric</th>
                    <th className="py-3.5 px-5 font-medium w-[39%] text-[#111318] dark:text-slate-100">
                      <span className="font-display font-semibold">{mergedA.name}</span>{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-400 dark:text-slate-500">
                        ({mergedA.owner}/{mergedA.repo})
                      </span>
                    </th>
                    <th className="py-3.5 px-5 font-medium w-[39%] text-[#111318] dark:text-slate-100">
                      <span className="font-display font-semibold">{mergedB.name}</span>{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-400 dark:text-slate-500">
                        ({mergedB.owner}/{mergedB.repo})
                      </span>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm bg-white dark:bg-[#121620]">
                  {/* 1. Star Counts */}
                  <tr>
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                      Stars
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-mono text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                          {mergedA.stars.toLocaleString('en-US')}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          ({formatCompactNumber(mergedA.stars)})
                        </span>
                      </div>
                      {starsDiff > 0 && (
                        <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>+{formatCompactNumber(starsDiff)} more stars</span>
                        </div>
                      )}
                      {starsDiff === 0 && (
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Equal star count
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-mono text-base font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                          {mergedB.stars.toLocaleString('en-US')}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          ({formatCompactNumber(mergedB.stars)})
                        </span>
                      </div>
                      {starsDiff < 0 && (
                        <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>+{formatCompactNumber(Math.abs(starsDiff))} more stars</span>
                        </div>
                      )}
                      {starsDiff === 0 && (
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Equal star count
                        </div>
                      )}
                    </td>
                  </tr>

                  {/* 2. License */}
                  <tr>
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                      License
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="font-mono text-sm font-medium text-[#111318] dark:text-slate-100">
                        {mergedA.license}
                      </div>
                      {mergedA.licenseFullName !== mergedA.license && (
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {mergedA.licenseFullName}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-medium text-[#111318] dark:text-slate-100">
                          {mergedB.license}
                        </span>
                        {sameLicense && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · Same license
                          </span>
                        )}
                      </div>
                      {mergedB.licenseFullName !== mergedB.license && (
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {mergedB.licenseFullName}
                        </div>
                      )}
                    </td>
                  </tr>

                  {/* 3. Primary Language */}
                  <tr>
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                      Primary Language
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="inline-flex items-center gap-2 text-sm font-medium text-[#111318] dark:text-slate-100">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              LANGUAGE_DOT_COLORS[mergedA.language] || '#64748B',
                          }}
                          aria-hidden="true"
                        />
                        <span>{mergedA.language}</span>
                      </div>
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="inline-flex items-center gap-2 text-sm font-medium text-[#111318] dark:text-slate-100">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              LANGUAGE_DOT_COLORS[mergedB.language] || '#64748B',
                          }}
                          aria-hidden="true"
                        />
                        <span>{mergedB.language}</span>
                        {sameLanguage && (
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            · Same language
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* 4. Open Issues */}
                  <tr>
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                      Open Issues
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                        {issuesA !== null ? issuesA.toLocaleString('en-US') : 'Unavailable'}
                      </div>
                      {issuesA !== null && mergedA.stars > 0 && (
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            {((issuesA / Math.max(mergedA.stars, 1)) * 1000).toFixed(1)} per 1k stars
                          </span>
                          {issuesB !== null && issuesA < issuesB && (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              · Fewer open
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                        {issuesB !== null ? issuesB.toLocaleString('en-US') : 'Unavailable'}
                      </div>
                      {issuesB !== null && mergedB.stars > 0 && (
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            {((issuesB / Math.max(mergedB.stars, 1)) * 1000).toFixed(1)} per 1k stars
                          </span>
                          {issuesA !== null && issuesB < issuesA && (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              · Fewer open
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>

                  {/* 5. Last Update Date */}
                  <tr>
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                      Last Updated
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="font-mono text-sm font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                        {formatShortDate(mergedA.updatedAt)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{formatRelativeDate(mergedA.updatedAt)}</span>
                        {updatedMsA > updatedMsB && (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            · More recent
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="font-mono text-sm font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                        {formatShortDate(mergedB.updatedAt)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{formatRelativeDate(mergedB.updatedAt)}</span>
                        {updatedMsB > updatedMsA && (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            · More recent
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* 6. Forks */}
                  <tr>
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                      Forks
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-sm font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                          {forksA.toLocaleString('en-US')}
                        </span>
                        {forksDiff > 0 && (
                          <span className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                            +{formatCompactNumber(forksDiff)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-5 align-top">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-sm font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                          {forksB.toLocaleString('en-US')}
                        </span>
                        {forksDiff < 0 && (
                          <span className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                            +{formatCompactNumber(Math.abs(forksDiff))}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* 7. Health Score */}
                  {healthA && healthB && (
                    <tr>
                      <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 align-top">
                        Health Score
                      </td>
                      <td className="py-4 px-5 align-top">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-mono font-semibold tabular-nums ${HEALTH_TONE_CLASSES[healthA.tone].text}`}
                          >
                            {healthA.score}/100 · {healthA.tier}
                          </span>
                          {healthA.score > healthB.score && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Higher
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${HEALTH_TONE_CLASSES[healthA.tone].bar}`}
                            style={{ width: `${healthA.score}%` }}
                          />
                        </div>
                        <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {healthA.cadenceLabel} · {healthA.issuesLabel}
                        </div>
                      </td>
                      <td className="py-4 px-5 align-top">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-mono font-semibold tabular-nums ${HEALTH_TONE_CLASSES[healthB.tone].text}`}
                          >
                            {healthB.score}/100 · {healthB.tier}
                          </span>
                          {healthB.score > healthA.score && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Higher
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${HEALTH_TONE_CLASSES[healthB.tone].bar}`}
                            style={{ width: `${healthB.score}%` }}
                          />
                        </div>
                        <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {healthB.cadenceLabel} · {healthB.issuesLabel}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* 8. Quick Actions */}
                  <tr className="bg-[#FAFBFD] dark:bg-[#0E121B]">
                    <td className="py-4 px-5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      Actions
                    </td>
                    {[mergedA, mergedB].map((repoItem) => (
                      <td key={repoItem.id} className="py-4 px-5">
                        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onInspect(repoItem.owner, repoItem.repo, repoItem);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <span>Inspect</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={getSourceZipUrl(
                              repoItem.owner,
                              repoItem.repo,
                              repoItem.defaultBranch
                            )}
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>ZIP</span>
                          </a>
                          <a
                            href={`https://github.com/${encodeURIComponent(repoItem.owner)}/${encodeURIComponent(repoItem.repo)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
                          >
                            <span>GitHub</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-8 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                {slotA || slotB
                  ? 'Select one more repository to view the comparison table'
                  : 'Select two repositories to compare side by side'}
              </p>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Pick from the curated catalog above, enter any public GitHub{' '}
                <code className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  owner/repo
                </code>
                , or try a popular matchup below.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {[
                  {
                    label: 'Ollama vs llama.cpp',
                    a: 'ollama/ollama',
                    b: 'ggml-org/llama.cpp',
                  },
                  {
                    label: 'Zed vs Ghostty',
                    a: 'zed-industries/zed',
                    b: 'ghostty-org/ghostty',
                  },
                  {
                    label: 'Immich vs PocketBase',
                    a: 'immich-app/immich',
                    b: 'pocketbase/pocketbase',
                  },
                ]
                  .filter(
                    (pair) =>
                      curatedApps.some((c) => c.id === pair.a) &&
                      curatedApps.some((c) => c.id === pair.b)
                  )
                  .map((pair) => (
                    <button
                      key={pair.label}
                      type="button"
                      onClick={() => handleApplyPresetPair(pair.a, pair.b)}
                      className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                    >
                      {pair.label}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
