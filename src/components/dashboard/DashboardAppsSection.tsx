import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Heart,
  Layers,
  Pin,
  PinOff,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type { LibraryCollection, LibraryItem } from '../../types/store';
import { formatCompactNumber, formatRelativeDate } from '../../lib/githubApi';
import { COLLECTION_COLOR_STYLES } from './types';
import SpringCounterBadge from '../SpringCounterBadge';

interface DashboardAppsSectionProps {
  items: LibraryItem[];
  collections: LibraryCollection[];
  onInspectRepo: (owner: string, repo: string) => void;
  onGoStorefront: () => void;
  onOpenLibraryWorkspace: () => void;
  onRemoveLibraryItem?: (fullName: string) => void;
  onUpdateItemCuration?: (
    fullName: string,
    patch: {
      collectionId?: string | null;
      note?: string;
      tags?: string[];
      pinned?: boolean;
      wishlisted?: boolean;
    }
  ) => void;
}

type StatusFilter = 'all' | 'pinned' | 'wishlisted' | 'uncategorized';
type SortMode = 'recent' | 'stars' | 'name';

export default function DashboardAppsSection({
  items,
  collections,
  onInspectRepo,
  onGoStorefront,
  onOpenLibraryWorkspace,
  onRemoveLibraryItem,
  onUpdateItemCuration,
}: DashboardAppsSectionProps) {
  const [query, setQuery] = useState('');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const collectionMap = useMemo(() => {
    const map = new Map<string, LibraryCollection>();
    for (const col of collections) map.set(col.id, col);
    return map;
  }, [collections]);

  const languages = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.language) set.add(item.language);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => {
        if (collectionFilter !== 'all' && item.collectionId !== collectionFilter) return false;
        if (languageFilter !== 'all' && item.language !== languageFilter) return false;
        if (statusFilter === 'pinned' && !item.pinned) return false;
        if (statusFilter === 'wishlisted' && !item.wishlisted) return false;
        if (statusFilter === 'uncategorized' && item.collectionId) return false;
        if (!q) return true;
        return (
          item.fullName.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.language && item.language.toLowerCase().includes(q)) ||
          (item.note && item.note.toLowerCase().includes(q)) ||
          (item.tags && item.tags.some((t) => t.toLowerCase().includes(q)))
        );
      })
      .sort((a, b) => {
        if (sortMode === 'stars') return (b.stars ?? 0) - (a.stars ?? 0);
        if (sortMode === 'name') return a.fullName.localeCompare(b.fullName);
        return new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime();
      });
  }, [items, query, collectionFilter, languageFilter, statusFilter, sortMode]);

  const pinnedCount = items.filter((i) => i.pinned).length;
  const wishlistedCount = items.filter((i) => i.wishlisted).length;

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Saved</span>
          <p className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            <SpringCounterBadge count={items.length} hideWhenZero={false} />
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Pinned</span>
          <p className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            <SpringCounterBadge count={pinnedCount} hideWhenZero={false} />
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Wishlisted</span>
          <p className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            <SpringCounterBadge count={wishlistedCount} hideWhenZero={false} />
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-3.5 flex flex-col justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Batch Tools</span>
          <button
            type="button"
            onClick={onOpenLibraryWorkspace}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Open Full Library</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Filter & Search Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-5 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter saved repositories, notes, or tags…"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          <select
            aria-label="Filter by collection"
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            <option value="all">All Collections</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by language"
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            <option value="all">All Languages</option>
            {languages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort saved repositories"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            <option value="recent">Recently Saved</option>
            <option value="stars">Most Stars</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>

        <div className="flex items-center flex-wrap justify-between gap-2 pt-1">
          <div className="flex items-center flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pinned', label: `Pinned (${pinnedCount})` },
                { id: 'wishlisted', label: `Wishlisted (${wishlistedCount})` },
                { id: 'uncategorized', label: 'Uncategorized' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
            Showing {filteredItems.length} of {items.length}
          </span>
        </div>
      </div>

      {/* Saved Items List */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
          <Bookmark className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="mt-3 text-sm font-display font-semibold text-slate-900 dark:text-white">
            No saved software yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Bookmark any repository from the GitiHub catalog or sync your GitHub Stars to curate your personal software stack.
          </p>
          <button
            type="button"
            onClick={onGoStorefront}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Explore Software Catalog
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No repositories match your filters
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCollectionFilter('all');
              setLanguageFilter('all');
              setStatusFilter('all');
            }}
            className="mt-3 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-100 dark:divide-slate-800/80">
          {filteredItems.map((item) => {
            const assignedCol = item.collectionId ? collectionMap.get(item.collectionId) : null;
            const colStyle = assignedCol
              ? COLLECTION_COLOR_STYLES[assignedCol.color] ?? COLLECTION_COLOR_STYLES.blue
              : null;

            return (
              <div
                key={item.fullName}
                className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
                    <button
                      type="button"
                      onClick={() => onInspectRepo(item.owner, item.repo)}
                      className="text-left text-sm font-semibold font-mono text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 truncate cursor-pointer"
                    >
                      {item.fullName}
                    </button>
                    {item.pinned && (
                      <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                        Pinned
                      </span>
                    )}
                    {item.wishlisted && (
                      <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        Wishlist
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {item.description || 'No repository description available.'}
                  </p>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.language && <span className="font-mono">{item.language}</span>}
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Star className="h-3 w-3 text-amber-500" />
                      {formatCompactNumber(item.stars)}
                    </span>
                    {assignedCol && colStyle && (
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                        <span className={`h-2 w-2 rounded-full ${colStyle.dot}`} />
                        {assignedCol.name}
                      </span>
                    )}
                    <span className="font-mono tabular-nums text-slate-400">
                      Saved {formatRelativeDate(item.savedAt)}
                    </span>
                  </div>
                </div>

                {/* Row Actions */}
                <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                  {onUpdateItemCuration && collections.length > 0 && (
                    <select
                      aria-label={`Assign collection for ${item.fullName}`}
                      value={item.collectionId ?? ''}
                      onChange={(e) =>
                        onUpdateItemCuration(item.fullName, {
                          collectionId: e.target.value || null,
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 max-w-[140px]"
                    >
                      <option value="">No collection</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {onUpdateItemCuration && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateItemCuration(item.fullName, { pinned: !item.pinned })
                        }
                        title={item.pinned ? 'Unpin' : 'Pin'}
                        aria-label={item.pinned ? `Unpin ${item.fullName}` : `Pin ${item.fullName}`}
                        className={`inline-flex items-center justify-center h-8 w-8 rounded-lg border transition-colors cursor-pointer ${
                          item.pinned
                            ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item.pinned ? (
                          <PinOff className="h-3.5 w-3.5" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateItemCuration(item.fullName, { wishlisted: !item.wishlisted })
                        }
                        title={item.wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                        aria-label={
                          item.wishlisted
                            ? `Remove ${item.fullName} from wishlist`
                            : `Add ${item.fullName} to wishlist`
                        }
                        className={`inline-flex items-center justify-center h-8 w-8 rounded-lg border transition-colors cursor-pointer ${
                          item.wishlisted
                            ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${item.wishlisted ? 'fill-current' : ''}`} />
                      </button>
                    </>
                  )}

                  {onRemoveLibraryItem &&
                    (confirmRemove === item.fullName ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveLibraryItem(item.fullName);
                            setConfirmRemove(null);
                          }}
                          className="px-2 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemove(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(item.fullName)}
                        title="Remove from saved software"
                        aria-label={`Remove ${item.fullName}`}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
