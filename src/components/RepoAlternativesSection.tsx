import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  GitCompareArrows,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Star,
} from 'lucide-react';
import type { StoreApp } from '../types/store';
import type { RepoHealthSummary } from '../lib/repoHealth';
import {
  fetchLiveActiveAlternatives,
  findCuratedAlternatives,
  type MaintenanceRiskAssessment,
  type RepoAlternativeRecommendation,
} from '../lib/repoAlternatives';
import { formatCompactNumber, formatRelativeDate } from '../lib/githubApi';

interface RepoAlternativesSectionProps {
  app: StoreApp;
  health: RepoHealthSummary;
  risk: MaintenanceRiskAssessment;
  topics: string[];
  languageColors: Record<string, string>;
  comparedSet?: Set<string>;
  placement: 'elevated' | 'standard';
  onSelectRepo?: (owner: string, repo: string, initialApp?: StoreApp) => void;
  onToggleCompare?: (app: StoreApp) => void;
  onToggleSave?: (app: StoreApp) => void;
}

type FilterMode = 'all' | 'curated' | 'live';

const GRADE_TEXT_CLASS: Record<RepoHealthSummary['tone'], string> = {
  emerald: 'text-emerald-700 dark:text-emerald-400',
  blue: 'text-[#1D4ED8] dark:text-[#60A5FA]',
  amber: 'text-amber-700 dark:text-amber-400',
  red: 'text-rose-700 dark:text-rose-400',
};

export default function RepoAlternativesSection({
  app,
  health,
  risk,
  topics,
  languageColors,
  comparedSet,
  placement,
  onSelectRepo,
  onToggleCompare,
  onToggleSave,
}: RepoAlternativesSectionProps) {
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [liveItems, setLiveItems] = useState<RepoAlternativeRecommendation[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveLoaded, setLiveLoaded] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [savedLocalIds, setSavedLocalIds] = useState<Set<string>>(new Set());
  const requestIdRef = useRef(0);

  const topicsKey = topics.slice(0, 6).join(',');

  // Immediate deterministic curated & catalog alternatives
  const curatedResult = useMemo(
    () => findCuratedAlternatives(app, topics, 6),
    [app, topicsKey]
  );

  // Reset live search state when navigating to a different repo
  useEffect(() => {
    requestIdRef.current += 1;
    setFilterMode('all');
    setLiveItems([]);
    setLiveLoaded(false);
    setLiveLoading(false);
    setLiveError(null);
    setSavedLocalIds(new Set());
  }, [app.id]);

  const runLiveSearch = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const excludeIds = new Set(
        curatedResult.items.map((item) => item.app.id.toLowerCase())
      );
      const { items } = await fetchLiveActiveAlternatives(app, topics, excludeIds, 6);
      if (requestIdRef.current !== reqId) return;
      setLiveItems(items);
      setLiveLoaded(true);
    } catch (err) {
      if (requestIdRef.current !== reqId) return;
      setLiveError(
        err instanceof Error
          ? err.message
          : 'Live GitHub alternative search is temporarily unavailable.'
      );
    } finally {
      if (requestIdRef.current === reqId) {
        setLiveLoading(false);
      }
    }
  }, [app, topicsKey, curatedResult.items]);

  // Automatically trigger live GitHub active-alternatives search when:
  // 1. Current repository has low maintenance activity and needs rich alternatives, OR
  // 2. Fewer than 3 curated/catalog matches exist, OR
  // 3. User switches to the Live GitHub Search filter
  useEffect(() => {
    if (liveLoaded || liveLoading || liveError) return;
    const shouldAutoFetch =
      filterMode === 'live' ||
      (risk.isLowMaintenance && curatedResult.items.length < 4) ||
      curatedResult.items.length < 3;
    if (shouldAutoFetch) {
      void runLiveSearch();
    }
  }, [
    filterMode,
    risk.isLowMaintenance,
    curatedResult.items.length,
    liveLoaded,
    liveLoading,
    liveError,
    runLiveSearch,
  ]);

  const combinedItems = useMemo(() => {
    const merged: RepoAlternativeRecommendation[] = [];
    const seen = new Set<string>();

    for (const item of curatedResult.items) {
      const key = item.app.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    for (const item of liveItems) {
      const key = item.app.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged;
  }, [curatedResult.items, liveItems]);

  const visibleItems = useMemo(() => {
    if (filterMode === 'curated') return curatedResult.items;
    if (filterMode === 'live') return liveItems;
    return combinedItems.slice(0, 6);
  }, [filterMode, curatedResult.items, liveItems, combinedItems]);

  const handleOpenAlternative = (altApp: StoreApp) => {
    if (!onSelectRepo) return;
    onSelectRepo(altApp.owner, altApp.repo, altApp);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveAlternative = (altApp: StoreApp) => {
    if (!onToggleSave) return;
    onToggleSave(altApp);
    setSavedLocalIds((prev) => {
      const next = new Set(prev);
      next.add(altApp.id.toLowerCase());
      return next;
    });
  };

  const isLow = risk.isLowMaintenance;
  const isCritical = risk.severity === 'critical';

  const containerClasses =
    placement === 'elevated'
      ? `mb-6 rounded-xl border p-5 sm:p-6 bg-white dark:bg-[#121620] ${
          isCritical
            ? 'border-rose-300/80 dark:border-rose-800/70'
            : 'border-amber-300/80 dark:border-amber-800/70'
        }`
      : 'mt-12 pt-10 border-t border-slate-200 dark:border-slate-800';

  const innerCardClasses =
    placement === 'elevated'
      ? ''
      : 'mt-5 bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden';

  return (
    <section
      id="alternatives"
      aria-labelledby="alternatives-heading"
      className={containerClasses}
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isLow ? (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  isCritical
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
                aria-hidden="true"
              />
            ) : (
              <ArrowRightLeft
                className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                aria-hidden="true"
              />
            )}
            <h2
              id="alternatives-heading"
              className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#111318] dark:text-slate-100"
            >
              {isLow ? 'Recommended Well-Maintained Alternatives' : 'Alternatives'}
            </h2>
            <span
              className={`font-mono text-xs font-medium tabular-nums ${
                isCritical
                  ? 'text-rose-700 dark:text-rose-400'
                  : isLow
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              · {isLow ? risk.headline.split('—')[0].trim() : `Actively maintained (Grade ${health.grade})`}
            </span>
          </div>

          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            {curatedResult.mappingNote || risk.summary}
          </p>

          {/* Explicit Low-Maintenance Signals (clean unboxed monospace metadata) */}
          {isLow && risk.signals.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span
                className={
                  isCritical
                    ? 'text-rose-700 dark:text-rose-400 font-medium'
                    : 'text-amber-700 dark:text-amber-400 font-medium'
                }
              >
                Signals:
              </span>
              {risk.signals.map((sig, idx) => (
                <span key={sig} className="inline-flex items-center gap-2">
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                  )}
                  <span>{sig}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Source Filter & Live Search Trigger */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Filter alternative sources"
            className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg"
          >
            {(
              [
                { id: 'all', label: `All (${combinedItems.length})` },
                { id: 'curated', label: `Curated (${curatedResult.items.length})` },
                {
                  id: 'live',
                  label: liveLoaded ? `Live Search (${liveItems.length})` : 'Live Search',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filterMode === tab.id}
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  filterMode === tab.id
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={liveLoading}
            onClick={() => void runLiveSearch()}
            aria-label="Search GitHub for active alternatives"
            title="Search GitHub for actively maintained alternatives"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {liveLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{liveLoaded ? 'Refresh' : 'Scan GitHub'}</span>
          </button>
        </div>
      </div>

      {/* Alternatives List (Single-Elevation Hairline Rows) */}
      <div className={innerCardClasses || 'mt-4 border-t border-slate-100 dark:border-slate-800/80'}>
        {liveLoading && visibleItems.length === 0 ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="py-4 px-5 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-48 rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="h-8 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
              </div>
            ))}
          </div>
        ) : liveError && visibleItems.length === 0 ? (
          <div className="p-6 text-center">
            <p className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              Could not scan GitHub for active alternatives
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{liveError}</p>
            <button
              type="button"
              onClick={() => void runLiveSearch()}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#111318] dark:text-slate-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Search</span>
            </button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-6 text-center">
            <p className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              No active alternatives in this filter yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {filterMode === 'live'
                ? 'Try scanning GitHub or switching back to All alternatives.'
                : 'Scan GitHub to discover actively maintained repositories sharing similar topics.'}
            </p>
            <div className="mt-3 flex items-center justify-center gap-2">
              {filterMode !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#111318] dark:text-slate-100 cursor-pointer"
                >
                  Show All
                </button>
              )}
              <button
                type="button"
                onClick={() => void runLiveSearch()}
                className="px-3 py-1.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer"
              >
                Scan GitHub
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visibleItems.map((rec) => {
              const alt = rec.app;
              const slugLower = alt.id.toLowerCase();
              const isItemCompared = Boolean(
                comparedSet &&
                  (comparedSet.has(alt.id) ||
                    Array.from(comparedSet).some((id) => id.toLowerCase() === slugLower))
              );
              const isSavedLocal = savedLocalIds.has(slugLower);
              const langColor = languageColors[alt.language] || '#64748B';
              const gradeDelta = rec.health.score - health.score;

              return (
                <article
                  key={alt.id}
                  className={`py-4 ${
                    placement === 'standard' ? 'px-5' : ''
                  } flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F8F9FB]/60 dark:hover:bg-[#181E2B]/40 transition-colors`}
                >
                  <div className="min-w-0 flex-1">
                    {/* Top Line: Name + Slug + Source */}
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => handleOpenAlternative(alt)}
                        className="font-display text-sm sm:text-[15px] font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                      >
                        {alt.name}
                      </button>
                      <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                        {alt.id}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                        {rec.sourceLabel}
                      </span>
                    </div>

                    {/* Description */}
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {alt.tagline || alt.description}
                    </p>

                    {/* Match Reason + Unboxed Quantitative Health Metadata */}
                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${GRADE_TEXT_CLASS[rec.health.tone]}`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Grade {rec.health.grade} ({rec.health.score}/100)
                        </span>
                      </span>
                      {isLow && gradeDelta >= 10 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            +{gradeDelta} pts healthier
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: langColor }}
                        />
                        <span>{alt.language}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#111318] dark:text-slate-200">
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                        <span>{formatCompactNumber(alt.stars)}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span>Updated {formatRelativeDate(alt.updatedAt)}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden md:inline">
                        ·
                      </span>
                      <span className="font-sans text-slate-500 dark:text-slate-400 hidden md:inline truncate max-w-[260px]">
                        {rec.reason}
                      </span>
                    </div>
                  </div>

                  {/* Interactive Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {onToggleCompare && (
                      <button
                        type="button"
                        onClick={() => onToggleCompare(alt)}
                        aria-pressed={isItemCompared}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isItemCompared
                            ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        {isItemCompared ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <GitCompareArrows className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{isItemCompared ? 'Comparing' : 'Compare'}</span>
                      </button>
                    )}

                    {onToggleSave && (
                      <button
                        type="button"
                        onClick={() => handleSaveAlternative(alt)}
                        aria-label={`Save ${alt.name} to library`}
                        className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                          isSavedLocal
                            ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:text-[#60A5FA]'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        {isSavedLocal ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenAlternative(alt)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Inspect</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
