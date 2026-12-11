import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Compass,
  FolderPlus,
  Layers,
  Loader2,
  Newspaper,
  Radio,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  CollectionColor,
  LatestReleaseSummary,
  StoreApp,
} from '../types/store';
import {
  EDITORIAL_SPOTLIGHTS,
  RELEASE_RADAR_REPOS,
  STARTER_STACKS,
} from '../data/discoveryContent';
import {
  fetchLatestReleasesBatch,
  formatCompactNumber,
  formatRelativeDate,
  toSafeExternalUrl,
} from '../lib/githubApi';
import { computeRepoHealth } from '../lib/repoHealth';

type DiscoveryTab = 'stacks' | 'radar' | 'spotlights';

const SPOTLIGHT_GRID_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.04,
    },
  },
};

const SPOTLIGHT_CARD_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 340,
      damping: 28,
      mass: 0.8,
    },
  },
};
type RadarDomain =
  | 'All'
  | 'AI & Agents'
  | 'Web & Mobile'
  | 'Data & Systems'
  | 'Self-Hosted & Cloud';

interface DiscoveryHubSectionProps {
  apps: StoreApp[];
  savedSet: Set<string>;
  onSelectApp: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onSaveBundleToCollection: (
    title: string,
    color: CollectionColor,
    bundleApps: StoreApp[]
  ) => { collectionName: string; addedCount: number };
  onOpenStackFinder: () => void;
}

const RADAR_DOMAINS: RadarDomain[] = [
  'All',
  'AI & Agents',
  'Web & Mobile',
  'Data & Systems',
  'Self-Hosted & Cloud',
];

export default function DiscoveryHubSection({
  apps,
  savedSet,
  onSelectApp,
  onToggleSave,
  onSaveBundleToCollection,
  onOpenStackFinder,
}: DiscoveryHubSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('stacks');

  // Starter Stacks save feedback
  const [savedStackFeedback, setSavedStackFeedback] = useState<
    Record<string, { collectionName: string; addedCount: number }>
  >({});

  // Live Release Radar state
  const [radarDomain, setRadarDomain] = useState<RadarDomain>('All');
  const [radarReleases, setRadarReleases] = useState<
    Record<string, LatestReleaseSummary | null>
  >({});
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarLoadedOnce, setRadarLoadedOnce] = useState(false);
  const [radarLastFetchedAt, setRadarLastFetchedAt] = useState<string | null>(null);
  const radarAbortRef = useRef<AbortController | null>(null);

  // Fast lookup map of all curated apps by lowercase owner/repo id
  const appById = useMemo(() => {
    const map = new Map<string, StoreApp>();
    for (const app of apps) {
      map.set(app.id.toLowerCase(), app);
    }
    return map;
  }, [apps]);

  const resolveApps = useCallback(
    (repoIds: string[]): StoreApp[] => {
      const resolved: StoreApp[] = [];
      for (const id of repoIds) {
        const match = appById.get(id.toLowerCase());
        if (match) resolved.push(match);
      }
      return resolved;
    },
    [appById]
  );

  // Live Release Radar loader (chunks into 2 batches of 10 since batch endpoint caps at 12)
  const loadReleaseRadar = useCallback(async () => {
    radarAbortRef.current?.abort();
    const controller = new AbortController();
    radarAbortRef.current = controller;

    setRadarLoading(true);
    try {
      const slugs = RELEASE_RADAR_REPOS.map((r) => r.fullName);
      const batchA = slugs.slice(0, 10);
      const batchB = slugs.slice(10, 20);
      const [resA, resB] = await Promise.all([
        fetchLatestReleasesBatch(batchA, controller.signal),
        batchB.length > 0
          ? fetchLatestReleasesBatch(batchB, controller.signal)
          : Promise.resolve({} as Record<string, LatestReleaseSummary | null>),
      ]);
      if (controller.signal.aborted) return;
      setRadarReleases({ ...resA, ...resB });
      setRadarLoadedOnce(true);
      setRadarLastFetchedAt(new Date().toISOString());
    } catch {
      if (!controller.signal.aborted) {
        setRadarLoadedOnce(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setRadarLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'radar' && !radarLoadedOnce && !radarLoading) {
      void loadReleaseRadar();
    }
  }, [activeTab, radarLoadedOnce, radarLoading, loadReleaseRadar]);

  useEffect(() => {
    return () => {
      radarAbortRef.current?.abort();
    };
  }, []);

  const radarItems = useMemo(() => {
    return RELEASE_RADAR_REPOS.filter(
      (entry) => radarDomain === 'All' || entry.domain === radarDomain
    )
      .map((entry) => {
        const app = appById.get(entry.fullName.toLowerCase());
        if (!app) return null;
        const live = radarReleases[entry.fullName.toLowerCase()] ?? null;
        const publishedAt = live?.publishedAt || app.updatedAt;
        const tag = live?.tagName || app.latestVersion;
        const isLive = Boolean(live?.tagName && live?.publishedAt);
        return {
          app,
          domain: entry.domain,
          tag,
          releaseName: live?.name || tag,
          publishedAt,
          releaseUrl: toSafeExternalUrl(live?.htmlUrl),
          prerelease: Boolean(live?.prerelease),
          isLive,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  }, [radarDomain, appById, radarReleases]);

  const handleSaveStack = (
    stackId: string,
    title: string,
    color: CollectionColor,
    stackApps: StoreApp[]
  ) => {
    const outcome = onSaveBundleToCollection(title, color, stackApps);
    setSavedStackFeedback((prev) => ({ ...prev, [stackId]: outcome }));
    window.setTimeout(() => {
      setSavedStackFeedback((prev) => {
        const next = { ...prev };
        delete next[stackId];
        return next;
      });
    }, 3200);
  };

  return (
    <section
      id="discover"
      aria-labelledby="discover-heading"
      className="border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {/* Section Header + Stack Finder Launcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tracking-wide">
              Curated Discovery Hub
            </p>
            <h2
              id="discover-heading"
              className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100"
            >
              Starter stacks, live releases & spotlights
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Save role-ready repository bundles, track fresh GitHub release tags, explore editorial themes, or build a tailored stack in four quick steps.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenStackFinder}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Launch Stack Finder</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive 3-Tab Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Discovery views"
            className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg w-fit max-w-full overflow-x-auto"
          >
            {(
              [
                {
                  id: 'stacks',
                  label: `Starter Stacks (${STARTER_STACKS.length})`,
                  icon: Layers,
                },
                {
                  id: 'radar',
                  label: 'Live Release Radar',
                  icon: Radio,
                },
                {
                  id: 'spotlights',
                  label: `Editorial Spotlights (${EDITORIAL_SPOTLIGHTS.length})`,
                  icon: Newspaper,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {apps.length} curated repositories indexed
          </span>
        </div>

        {/* TAB 1: STARTER STACKS */}
        {activeTab === 'stacks' && (
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {STARTER_STACKS.map((stack) => {
              const stackApps = resolveApps(stack.repoIds);
              const totalStars = stackApps.reduce((acc, a) => acc + a.stars, 0);
              const savedCount = stackApps.filter((a) => savedSet.has(a.id)).length;
              const feedback = savedStackFeedback[stack.id];

              return (
                <article
                  key={stack.id}
                  className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                      <span className="text-[#1D4ED8] dark:text-[#60A5FA] font-medium">
                        {stack.role}
                      </span>
                      <span className="tabular-nums">
                        {stackApps.length} repos · {formatCompactNumber(totalStars)} combined stars
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-lg font-semibold text-[#111318] dark:text-slate-100 tracking-tight">
                      {stack.title}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {stack.summary}
                    </p>

                    {/* Clean single-elevation hairline list of repos in stack */}
                    <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-100 dark:border-slate-800/80">
                      {stackApps.map((app) => {
                        const health = computeRepoHealth(app);
                        return (
                          <div
                            key={app.id}
                            className="py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectApp(app)}
                              className="min-w-0 flex-1 text-left group cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-medium text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] truncate transition-colors">
                                  {app.name}
                                </span>
                                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate hidden sm:inline">
                                  {app.id}
                                </span>
                              </div>
                            </button>
                            <div className="flex items-center gap-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                              <span>{app.language}</span>
                              <span aria-hidden="true">·</span>
                              <span>Grade {health.grade}</span>
                              <span aria-hidden="true">·</span>
                              <span>★ {formatCompactNumber(app.stars)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-4 pt-1 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 min-w-0 flex-1">
                      {stack.installNote}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveStack(stack.id, stack.title, stack.color, stackApps)
                      }
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        feedback
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'
                          : savedCount === stackApps.length && stackApps.length > 0
                            ? 'border border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                            : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white'
                      }`}
                    >
                      {feedback ? (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {feedback.addedCount > 0
                              ? `Added ${feedback.addedCount} to “${feedback.collectionName}”`
                              : `Already in “${feedback.collectionName}”`}
                          </span>
                        </>
                      ) : (
                        <>
                          <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {savedCount === stackApps.length && stackApps.length > 0
                              ? 'Stack Saved'
                              : 'Save Stack to Collection'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* TAB 2: LIVE RELEASE RADAR */}
        {activeTab === 'radar' && (
          <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
              <div className="flex flex-wrap items-center gap-1.5">
                {RADAR_DOMAINS.map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => setRadarDomain(domain)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      radarDomain === domain
                        ? 'bg-[#111318] text-white border-[#111318] dark:bg-slate-100 dark:text-[#0B0E14] dark:border-slate-100'
                        : 'bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {domain}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                {radarLastFetchedAt && (
                  <span className="font-mono tabular-nums hidden sm:inline">
                    Checked {formatRelativeDate(radarLastFetchedAt)}
                  </span>
                )}
                <button
                  type="button"
                  disabled={radarLoading}
                  onClick={() => void loadReleaseRadar()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {radarLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{radarLoading ? 'Syncing releases...' : 'Refresh Radar'}</span>
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {radarItems.map((item) => {
                  const isSaved = savedSet.has(item.app.id);
                  return (
                    <div
                      key={item.app.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F8F9FB]/70 dark:hover:bg-[#181E2B]/50 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono">
                          <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                            {item.tag}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatRelativeDate(item.publishedAt)}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {item.domain}
                          </span>
                          {item.prerelease && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-amber-700 dark:text-amber-400">Pre-release</span>
                            </>
                          )}
                          {item.isLive && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-emerald-700 dark:text-emerald-400">Live GitHub tag</span>
                            </>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => onSelectApp(item.app)}
                            className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                          >
                            {item.app.name}
                          </button>
                          <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                            {item.app.id}
                          </span>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            · {item.app.language} · ★ {formatCompactNumber(item.app.stars)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                          {item.app.tagline}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleSave(item.app)}
                          aria-pressed={isSaved}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSaved
                              ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          {isSaved ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{isSaved ? 'Saved' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectApp(item.app)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Inspect Release</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: EDITORIAL SPOTLIGHTS */}
        {activeTab === 'spotlights' && (
          <motion.div
            initial={prefersReducedMotion ? false : 'hidden'}
            animate="visible"
            variants={SPOTLIGHT_GRID_VARIANTS}
            className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {EDITORIAL_SPOTLIGHTS.map((spotlight) => {
              const spotlightApps = resolveApps(spotlight.repoIds);
              return (
                <motion.article
                  key={spotlight.id}
                  variants={SPOTLIGHT_CARD_VARIANTS}
                  whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                  className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 p-6 flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{spotlight.kicker}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
                      {spotlight.title}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {spotlight.thesis}
                    </p>

                    <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
                      {spotlightApps.map((app) => {
                        const isSaved = savedSet.has(app.id);
                        return (
                          <div
                            key={app.id}
                            className="py-3 flex items-center justify-between gap-3"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectApp(app)}
                              className="min-w-0 flex-1 text-left group cursor-pointer"
                            >
                              <div className="flex items-baseline gap-2 min-w-0">
                                <span className="text-sm font-medium text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] truncate transition-colors">
                                  {app.name}
                                </span>
                                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                                  {app.language} · ★ {formatCompactNumber(app.stars)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                                {app.tagline}
                              </p>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onToggleSave(app)}
                                aria-label={isSaved ? `Remove ${app.name} from library` : `Save ${app.name}`}
                                aria-pressed={isSaved}
                                className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                                  isSaved
                                    ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:text-[#60A5FA]'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                                }`}
                              >
                                {isSaved ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectApp(app)}
                                aria-label={`Inspect ${app.name}`}
                                className="p-1.5 rounded-md text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </motion.div>
        )}
      </div>
    </section>
  );
}
