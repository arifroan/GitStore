import { useCallback, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  GitCompareArrows,
  Plus,
  Replace,
  Search,
  X,
} from 'lucide-react';
import type {
  CollectionColor,
  LibraryCollection,
  OpenSourceAlternative,
  StoreApp,
} from '../types/store';
import { OPEN_SOURCE_ALTERNATIVES } from '../data/discoveryContent';
import { useStoreQuickActions } from '../context/StoreQuickActionsContext';
import { formatCompactNumber } from '../lib/githubApi';
import { computeRepoHealth } from '../lib/repoHealth';

type AlternativeGroupFilter =
  | 'All'
  | 'Productivity & Docs'
  | 'Design & Creative'
  | 'Developer & DevOps'
  | 'AI & Automation'
  | 'Privacy & Self-Hosted'
  | 'Data & Business';

interface OpenSourceAlternativesSectionProps {
  apps: StoreApp[];
  savedSet: Set<string>;
  savedCollectionByRepo: Record<string, string | null>;
  collections: LibraryCollection[];
  comparedSet: Set<string>;
  onSelectApp: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
  onSaveBundleToCollection: (
    title: string,
    color: CollectionColor,
    bundleApps: StoreApp[]
  ) => { collectionName: string; addedCount: number };
}

const GROUP_FILTERS: AlternativeGroupFilter[] = [
  'All',
  'Productivity & Docs',
  'Design & Creative',
  'Developer & DevOps',
  'AI & Automation',
  'Privacy & Self-Hosted',
  'Data & Business',
];

const DOMAIN_TO_GROUP: Record<string, Exclude<AlternativeGroupFilter, 'All'>> = {
  'Docs & Knowledge': 'Productivity & Docs',
  'Scheduling': 'Productivity & Docs',
  'Document Signing': 'Productivity & Docs',
  'Design & Prototyping': 'Design & Creative',
  'Image & Painting': 'Design & Creative',
  'Video Editing': 'Design & Creative',
  'Game Engines': 'Design & Creative',
  'API Testing': 'Developer & DevOps',
  'PaaS & Deployment': 'Developer & DevOps',
  'Backend as a Service': 'Developer & DevOps',
  'Observability': 'Developer & DevOps',
  'Secrets Management': 'Developer & DevOps',
  'Containers': 'Developer & DevOps',
  'Identity & SSO': 'Developer & DevOps',
  'Workflow Automation': 'AI & Automation',
  'AI Chat & Copilots': 'AI & Automation',
  'Photos & Media': 'Privacy & Self-Hosted',
  'Password Manager': 'Privacy & Self-Hosted',
  'Media Server': 'Privacy & Self-Hosted',
  'File Sync & Cloud': 'Privacy & Self-Hosted',
  'Remote Desktop': 'Privacy & Self-Hosted',
  'Business Intelligence': 'Data & Business',
  'Web Analytics': 'Data & Business',
  'CRM & Sales': 'Data & Business',
};

const GROUP_COLLECTION_COLORS: Record<
  Exclude<AlternativeGroupFilter, 'All'>,
  CollectionColor
> = {
  'Productivity & Docs': 'blue',
  'Design & Creative': 'rose',
  'Developer & DevOps': 'slate',
  'AI & Automation': 'violet',
  'Privacy & Self-Hosted': 'emerald',
  'Data & Business': 'amber',
};

// Pin flagship well-known software replacements to the first visible grid rows
const FLAGSHIP_ORDER = [
  'alt-notion',
  'alt-photoshop',
  'alt-figma',
  'alt-postman',
  'alt-zapier',
  'alt-1password',
  'alt-google-photos',
  'alt-chatgpt-plus',
  'alt-firebase',
  'alt-premiere',
  'alt-unity',
  'alt-datadog',
];

const INITIAL_VISIBLE_COUNT = 9;

function formatAlternativesHeading(proprietaryName: string): string {
  const cleaned = proprietaryName.replace(/^Adobe\s+/i, '').trim();
  return `${cleaned} Alternatives`;
}

export default function OpenSourceAlternativesSection({
  apps,
  savedSet,
  savedCollectionByRepo,
  collections,
  comparedSet,
  onSelectApp,
  onToggleSave,
  onToggleCompare,
  onSaveBundleToCollection,
}: OpenSourceAlternativesSectionProps) {
  const quickActions = useStoreQuickActions();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<AlternativeGroupFilter>('All');
  const [showAll, setShowAll] = useState(false);
  const [bundleFeedback, setBundleFeedback] = useState<
    Record<string, { collectionName: string; addedCount: number }>
  >({});

  const appById = useMemo(() => {
    const map = new Map<string, StoreApp>();
    for (const app of apps) {
      map.set(app.id.toLowerCase(), app);
    }
    return map;
  }, [apps]);

  const collectionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of collections) {
      map.set(col.id, col.name);
    }
    return map;
  }, [collections]);

  const resolveReplacements = useCallback(
    (repoIds: string[]): StoreApp[] => {
      const list: StoreApp[] = [];
      for (const id of repoIds) {
        const match = appById.get(id.toLowerCase());
        if (match) list.push(match);
      }
      return list;
    },
    [appById]
  );

  // Order flagship paid software replacements first
  const orderedAlternatives = useMemo(() => {
    const rankOf = (entry: OpenSourceAlternative) => {
      const idx = FLAGSHIP_ORDER.indexOf(entry.id);
      return idx === -1 ? 999 : idx;
    };
    return [...OPEN_SOURCE_ALTERNATIVES].sort((a, b) => rankOf(a) - rankOf(b));
  }, []);

  const filteredAlternatives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedAlternatives.filter((entry) => {
      const group = DOMAIN_TO_GROUP[entry.proprietaryDomain] ?? 'Developer & DevOps';
      if (activeGroup !== 'All' && group !== activeGroup) {
        return false;
      }
      if (!q) return true;
      const replacements = resolveReplacements(entry.replacementRepoIds);
      const haystack = [
        entry.proprietaryName,
        formatAlternativesHeading(entry.proprietaryName),
        entry.proprietaryDomain,
        group,
        entry.summary,
        ...replacements.flatMap((r) => [r.name, r.id, r.language, r.license, r.tagline]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orderedAlternatives, activeGroup, searchQuery, resolveReplacements]);

  const isFiltering = activeGroup !== 'All' || searchQuery.trim().length > 0;
  const visibleAlternatives =
    showAll || isFiltering
      ? filteredAlternatives
      : filteredAlternatives.slice(0, INITIAL_VISIBLE_COUNT);

  const handleSaveGroupBundle = (
    entry: OpenSourceAlternative,
    replacements: StoreApp[]
  ) => {
    if (replacements.length === 0) return;
    const group = DOMAIN_TO_GROUP[entry.proprietaryDomain] ?? 'Developer & DevOps';
    const color = GROUP_COLLECTION_COLORS[group] ?? 'blue';
    const collectionTitle = formatAlternativesHeading(entry.proprietaryName);
    const outcome = onSaveBundleToCollection(collectionTitle, color, replacements);
    setBundleFeedback((prev) => ({ ...prev, [entry.id]: outcome }));
    window.setTimeout(() => {
      setBundleFeedback((prev) => {
        const next = { ...prev };
        delete next[entry.id];
        return next;
      });
    }, 3000);
  };

  return (
    <section
      id="alternatives"
      aria-labelledby="oss-alternatives-heading"
      className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0E121B]"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tracking-wide">
              Replace Paid Software
            </p>
            <h2
              id="oss-alternatives-heading"
              className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100 text-balance"
            >
              Open-Source Alternatives
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              A curated directory of actively maintained open-source replacements for popular commercial software. Quick-add individual picks to any collection or save an entire replacement bundle in one click.
            </p>
          </div>

          {/* Live Directory Filter Input */}
          <div className="relative w-full lg:w-80 shrink-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Notion, Photoshop, Figma..."
              aria-label="Search open-source alternatives directory"
              className="w-full pl-10 pr-9 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:bg-white dark:focus:bg-[#121620] focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear alternatives search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Interactive Domain Filter Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter open-source alternatives by software category"
            className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg max-w-full overflow-x-auto"
          >
            {GROUP_FILTERS.map((group) => {
              const isActive = activeGroup === group;
              return (
                <button
                  key={group}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveGroup(group)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                  }`}
                >
                  {group}
                </button>
              );
            })}
          </div>

          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            Showing {visibleAlternatives.length} of {filteredAlternatives.length} software guides
          </span>
        </div>

        {/* Directory Grid */}
        {filteredAlternatives.length === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] p-10 text-center">
            <Replace className="w-5 h-5 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="mt-2 font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              No matching paid software found
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Try searching for Notion, Photoshop, Figma, Zapier, Postman, or clear your category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveGroup('All');
              }}
              className="mt-4 px-4 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium transition-colors cursor-pointer"
            >
              Reset Directory Filters
            </button>
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {visibleAlternatives.map((entry) => {
                const replacements = resolveReplacements(entry.replacementRepoIds);
                const heading = formatAlternativesHeading(entry.proprietaryName);
                const savedCount = replacements.filter((r) => savedSet.has(r.id)).length;
                const feedback = bundleFeedback[entry.id];

                return (
                  <article
                    key={entry.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB]/55 dark:bg-[#121620] p-5 flex flex-col justify-between transition-colors hover:border-slate-300 dark:hover:border-slate-700"
                  >
                    <div>
                      {/* Quiet Unboxed Kicker */}
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="truncate">{entry.proprietaryDomain}</span>
                        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                          {replacements.length}{' '}
                          {replacements.length === 1 ? 'pick' : 'picks'}
                        </span>
                      </div>

                      {/* Card Title */}
                      <h3 className="mt-1.5 font-display text-lg font-bold tracking-tight text-[#111318] dark:text-slate-100">
                        {heading}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {entry.summary}
                      </p>

                      {/* Hairline Replacement Rows */}
                      <div className="mt-4 divide-y divide-slate-200/75 dark:divide-slate-800/80 border-t border-slate-200/75 dark:border-slate-800/80">
                        {replacements.map((rep) => {
                          const isSaved = savedSet.has(rep.id);
                          const assignedColId = savedCollectionByRepo[rep.id] ?? null;
                          const assignedColName = assignedColId
                            ? collectionNameById.get(assignedColId) ?? null
                            : null;
                          const isCompared = comparedSet.has(rep.id);
                          const health = computeRepoHealth(rep);

                          return (
                            <div
                              key={rep.id}
                              className="py-3 flex items-center justify-between gap-2.5"
                            >
                              <button
                                type="button"
                                onClick={() => onSelectApp(rep)}
                                className="min-w-0 flex-1 text-left group cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] truncate transition-colors">
                                    {rep.name}
                                  </span>
                                  <ArrowUpRight
                                    className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                    aria-hidden="true"
                                  />
                                </div>
                                <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                  {rep.language} · {rep.license} · Grade {health.grade} · ★{' '}
                                  {formatCompactNumber(rep.stars)}
                                </div>
                              </button>

                              {/* Quick-Add to Collection & Compare */}
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  data-quick-menu-trigger="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (quickActions) {
                                      quickActions.openQuickMenuFromElement(rep, e.currentTarget);
                                    } else {
                                      onToggleSave(rep);
                                    }
                                  }}
                                  title={
                                    isSaved
                                      ? assignedColName
                                        ? `Saved in "${assignedColName}" — click to change collection`
                                        : 'Saved in Library — click to add to a collection'
                                      : `Quick-add ${rep.name} to a collection`
                                  }
                                  aria-label={`Add ${rep.name} to collection`}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    isSaved
                                      ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-[#111318] dark:text-slate-200 hover:border-[#1D4ED8]/50 hover:text-[#1D4ED8] dark:hover:border-[#60A5FA]/50 dark:hover:text-[#60A5FA]'
                                  }`}
                                >
                                  {isSaved ? (
                                    <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Plus className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  )}
                                  <span className="max-w-[76px] truncate">
                                    {isSaved
                                      ? assignedColName || 'Saved'
                                      : 'Collect'}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onToggleCompare(rep)}
                                  aria-pressed={isCompared}
                                  aria-label={`Compare ${rep.name}`}
                                  title={
                                    isCompared
                                      ? 'Remove from side-by-side comparison'
                                      : 'Compare repository'
                                  }
                                  className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                                    isCompared
                                      ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:text-[#60A5FA]'
                                      : 'border-transparent text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Bundle Quick-Add Footer */}
                    <div className="mt-4 pt-3.5 border-t border-slate-200/75 dark:border-slate-800/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        Replaces {entry.proprietaryName}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleSaveGroupBundle(entry, replacements)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          feedback
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                            : savedCount === replacements.length && replacements.length > 0
                              ? 'border border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                        }`}
                      >
                        {feedback ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {feedback.addedCount > 0
                                ? `Added ${feedback.addedCount} to Collection`
                                : 'Already Saved'}
                            </span>
                          </>
                        ) : (
                          <>
                            <FolderPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {savedCount === replacements.length && replacements.length > 0
                                ? 'All in Library'
                                : 'Add All to Collection'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Expand / Collapse Remaining Alternatives */}
            {!isFiltering && filteredAlternatives.length > INITIAL_VISIBLE_COUNT && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-semibold text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                >
                  {showAll ? (
                    <>
                      <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Show Fewer Alternatives</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Browse All {filteredAlternatives.length} Paid-Software Alternatives
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
