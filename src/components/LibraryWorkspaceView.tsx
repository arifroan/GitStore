import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  FolderInput,
  FolderPlus,
  Globe,
  Heart,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Share2,
  StickyNote,
  Tag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  CollectionColor,
  LibraryCollection,
  LibraryItem,
  RepoVisitRecord,
  StoreApp,
} from '../types/store';
import {
  buildBatchCloneScript,
  formatCompactNumber,
  getSourceZipUrl,
  toSafeExternalUrl,
} from '../lib/githubApi';
import {
  buildExportFileBaseName,
  buildLibraryJsonExport,
  buildLibraryMarkdownExport,
  getExportFileSlug,
  triggerFileDownload,
} from '../lib/libraryExport';
import type { ActiveShareRoute } from '../lib/libraryShare';
import { computeRepoHealth } from '../lib/repoHealth';
import LibraryInsightsPanel from './LibraryInsightsPanel';
import ShareLibraryModal from './ShareLibraryModal';
import SpringCounterBadge from './SpringCounterBadge';

interface LibraryWorkspaceViewProps {
  items: LibraryItem[];
  collections: LibraryCollection[];
  curatedApps: StoreApp[];
  repoVisits?: Record<string, RepoVisitRecord>;
  user: User | null;
  githubUsername: string | null;
  onGoStorefront: () => void;
  onOpenProfile: () => void;
  onInspect: (owner: string, repo: string) => void;
  onRemove: (fullName: string) => void;
  onCreateCollection: (
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => void;
  onUpdateCollection: (
    id: string,
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => void;
  onDeleteCollection: (id: string) => void;
  onUpdateItemCuration: (
    fullName: string,
    patch: {
      collectionId?: string | null;
      note?: string;
      tags?: string[];
      pinned?: boolean;
      wishlisted?: boolean;
    }
  ) => void;
  onBulkMoveToCollection: (fullNames: string[], collectionId: string | null) => void;
  onBulkAddTag: (fullNames: string[], tag: string) => void;
  onBulkTogglePin: (fullNames: string[], pinned: boolean) => void;
  onBulkRemove: (fullNames: string[]) => void;
  onPreviewSharedRoute: (route: ActiveShareRoute, url: string) => void;
}

type SortKey = 'pinned-recent' | 'stars' | 'name' | 'language';

type PendingBulkAction =
  | { type: 'delete'; slugs: string[] }
  | { type: 'move'; slugs: string[]; collectionId: string | null; collectionName: string }
  | { type: 'tag'; slugs: string[]; tag: string };

const COLLECTION_COLORS: { id: CollectionColor; label: string; dotClass: string }[] = [
  { id: 'blue', label: 'Blue', dotClass: 'bg-blue-600 dark:bg-blue-400' },
  { id: 'emerald', label: 'Emerald', dotClass: 'bg-emerald-600 dark:bg-emerald-400' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-amber-500 dark:bg-amber-400' },
  { id: 'violet', label: 'Violet', dotClass: 'bg-violet-600 dark:bg-violet-400' },
  { id: 'rose', label: 'Rose', dotClass: 'bg-rose-600 dark:bg-rose-400' },
  { id: 'slate', label: 'Slate', dotClass: 'bg-slate-500 dark:bg-slate-400' },
];

function getColorDot(color: CollectionColor): string {
  return (
    COLLECTION_COLORS.find((c) => c.id === color)?.dotClass ??
    'bg-blue-600 dark:bg-blue-400'
  );
}

export default function LibraryWorkspaceView({
  items,
  collections,
  curatedApps,
  repoVisits = {},
  user,
  githubUsername,
  onGoStorefront,
  onOpenProfile,
  onInspect,
  onRemove,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onUpdateItemCuration,
  onBulkMoveToCollection,
  onBulkAddTag,
  onBulkTogglePin,
  onBulkRemove,
  onPreviewSharedRoute,
}: LibraryWorkspaceViewProps) {
  const [mode, setMode] = useState<'repos' | 'insights'>('repos');
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [notesOnly, setNotesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('pinned-recent');
  const filterInputRef = useRef<HTMLInputElement | null>(null);

  // Quick-focus the library filter input when pressing "/" outside of text fields
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      filterInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Multi-select bulk state
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(() => new Set());
  const [bulkMoveTarget, setBulkMoveTarget] = useState<string>('');
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const [bulkTagDraft, setBulkTagDraft] = useState('');
  const [pendingBulkAction, setPendingBulkAction] = useState<PendingBulkAction | null>(null);
  const bulkCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  // Create / edit collection forms
  const [creatingCol, setCreatingCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColColor, setNewColColor] = useState<CollectionColor>('blue');
  const [newColDesc, setNewColDesc] = useState('');
  const [newColPublic, setNewColPublic] = useState(false);

  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editColName, setEditColName] = useState('');
  const [editColColor, setEditColColor] = useState<CollectionColor>('blue');
  const [editColDesc, setEditColDesc] = useState('');
  const [editColPublic, setEditColPublic] = useState(false);
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);

  // Per-item note & tag editors
  const [editingNoteSlug, setEditingNoteSlug] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [addingTagSlug, setAddingTagSlug] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  // Export, share, toast feedback
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const flashToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2200);
  };

  const curatedLookup = useMemo(() => {
    const map = new Map<string, StoreApp>();
    for (const app of curatedApps) {
      map.set(`${app.owner}/${app.repo}`.toLowerCase(), app);
    }
    return map;
  }, [curatedApps]);

  const activeCollection = useMemo(
    () => collections.find((c) => c.id === selectedFilter) ?? null,
    [collections, selectedFilter]
  );

  const counts = useMemo(() => {
    const byCol = new Map<string, number>();
    let uncategorized = 0;
    let pinned = 0;
    let wishlisted = 0;
    const validIds = new Set(collections.map((c) => c.id));
    for (const item of items) {
      if (item.pinned) pinned += 1;
      if (item.wishlisted) wishlisted += 1;
      if (item.collectionId && validIds.has(item.collectionId)) {
        byCol.set(item.collectionId, (byCol.get(item.collectionId) ?? 0) + 1);
      } else {
        uncategorized += 1;
      }
    }
    return { byCol, uncategorized, pinned, wishlisted };
  }, [items, collections]);

  const filterOptions = useMemo(() => {
    const langs = new Set<string>();
    const cats = new Set<string>();
    const tags = new Set<string>();
    for (const item of items) {
      if (item.language) langs.add(item.language);
      if (item.category) cats.add(item.category);
      for (const t of item.tags ?? []) {
        if (t.trim()) tags.add(t.trim());
      }
    }
    return {
      languages: Array.from(langs).sort((a, b) => a.localeCompare(b)),
      categories: Array.from(cats).sort((a, b) => a.localeCompare(b)),
      tags: Array.from(tags).sort((a, b) => a.localeCompare(b)),
    };
  }, [items]);

  const scopedItems = useMemo(() => {
    const validIds = new Set(collections.map((c) => c.id));
    return items.filter((item) => {
      if (selectedFilter === 'pinned') {
        return Boolean(item.pinned);
      }
      if (selectedFilter === 'wishlist') {
        return Boolean(item.wishlisted);
      }
      if (selectedFilter === 'uncategorized') {
        return !(item.collectionId && validIds.has(item.collectionId));
      }
      if (selectedFilter !== 'all') {
        return item.collectionId === selectedFilter;
      }
      return true;
    });
  }, [items, collections, selectedFilter]);

  const filteredItems = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = scopedItems.filter((item) => {
      if (languageFilter && item.language !== languageFilter) return false;
      if (categoryFilter && item.category !== categoryFilter) return false;
      if (tagFilter && !(item.tags ?? []).includes(tagFilter)) return false;
      if (notesOnly && !(item.note && item.note.trim().length > 0)) return false;

      if (tokens.length > 0) {
        const lowerName = `${item.name} ${item.fullName}`.toLowerCase();
        const lowerTags = (item.tags ?? []).map((t) => t.toLowerCase());
        const lowerNote = (item.note ?? '').toLowerCase();
        const lowerAll = [
          lowerName,
          lowerNote,
          lowerTags.join(' '),
          item.description,
          item.language,
          item.category,
        ]
          .join(' ')
          .toLowerCase();

        for (const rawToken of tokens) {
          if (rawToken.startsWith('#') && rawToken.length > 1) {
            const tagNeedle = rawToken.slice(1);
            if (!lowerTags.some((t) => t.includes(tagNeedle))) return false;
          } else if (rawToken.startsWith('tag:') && rawToken.length > 4) {
            const tagNeedle = rawToken.slice(4);
            if (!lowerTags.some((t) => t.includes(tagNeedle))) return false;
          } else if (rawToken.startsWith('note:') && rawToken.length > 5) {
            const noteNeedle = rawToken.slice(5);
            if (!lowerNote.includes(noteNeedle)) return false;
          } else if (!lowerAll.includes(rawToken)) {
            return false;
          }
        }
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'stars') {
        return b.stars - a.stars || a.name.localeCompare(b.name);
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'language') {
        return a.language.localeCompare(b.language) || b.stars - a.stars;
      }
      // pinned-recent
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return Date.parse(b.savedAt) - Date.parse(a.savedAt);
    });
    return sorted;
  }, [
    scopedItems,
    query,
    languageFilter,
    categoryFilter,
    tagFilter,
    notesOnly,
    sortBy,
  ]);

  const activeFiltersCount =
    (query.trim() ? 1 : 0) +
    (languageFilter ? 1 : 0) +
    (categoryFilter ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (notesOnly ? 1 : 0);

  const scopeLabel = activeCollection
    ? activeCollection.name
    : selectedFilter === 'pinned'
      ? 'Pinned Repositories'
      : selectedFilter === 'wishlist'
        ? 'Software Wishlist'
        : selectedFilter === 'uncategorized'
          ? 'Uncategorized'
          : 'All Saved Repositories';

  const visibleSlugs = useMemo(() => filteredItems.map((i) => i.fullName), [filteredItems]);
  const selectedInView = useMemo(
    () => visibleSlugs.filter((slug) => selectedSlugs.has(slug)),
    [visibleSlugs, selectedSlugs]
  );
  const allVisibleSelected =
    visibleSlugs.length > 0 && selectedInView.length === visibleSlugs.length;

  const toggleSelectItem = (fullName: string) => {
    setSelectedSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(fullName)) next.delete(fullName);
      else next.add(fullName);
      return next;
    });
    setPendingBulkAction(null);
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedSlugs(new Set());
    } else {
      setSelectedSlugs(new Set(visibleSlugs));
    }
    setPendingBulkAction(null);
  };

  const clearSelection = () => {
    setSelectedSlugs(new Set());
    setBulkTagOpen(false);
    setBulkTagDraft('');
    setPendingBulkAction(null);
  };

  const handleBulkMove = (targetId: string) => {
    if (selectedInView.length === 0) return;
    const colId = targetId === '__uncategorized__' ? null : targetId;
    const colName =
      colId === null
        ? 'Uncategorized'
        : collections.find((c) => c.id === colId)?.name ?? 'collection';
    setBulkMoveTarget('');
    setPendingBulkAction({
      type: 'move',
      slugs: [...selectedInView],
      collectionId: colId,
      collectionName: colName,
    });
  };

  const handleBulkTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = bulkTagDraft.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!clean || selectedInView.length === 0) return;
    setPendingBulkAction({
      type: 'tag',
      slugs: [...selectedInView],
      tag: clean,
    });
  };

  const handleRequestBulkDelete = () => {
    if (selectedInView.length === 0) return;
    setPendingBulkAction({
      type: 'delete',
      slugs: [...selectedInView],
    });
  };

  const handleConfirmPendingBulkAction = () => {
    if (!pendingBulkAction) return;
    const count = pendingBulkAction.slugs.length;
    const noun = count === 1 ? 'repository' : 'repositories';

    if (pendingBulkAction.type === 'delete') {
      onBulkRemove(pendingBulkAction.slugs);
      flashToast(`Removed ${count} ${noun}`);
    } else if (pendingBulkAction.type === 'move') {
      onBulkMoveToCollection(pendingBulkAction.slugs, pendingBulkAction.collectionId);
      flashToast(`Moved ${count} ${noun} to ${pendingBulkAction.collectionName}`);
    } else if (pendingBulkAction.type === 'tag') {
      onBulkAddTag(pendingBulkAction.slugs, pendingBulkAction.tag);
      flashToast(`Tagged ${count} ${noun} with "${pendingBulkAction.tag}"`);
    }

    setPendingBulkAction(null);
    clearSelection();
  };

  // Close bulk confirmation dialog on Escape and focus Cancel button on open for safety
  useEffect(() => {
    if (!pendingBulkAction) return;
    bulkCancelBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPendingBulkAction(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingBulkAction]);

  // Derived context summary for the active bulk confirmation dialog
  const pendingBulkSummary = useMemo(() => {
    if (!pendingBulkAction) return null;
    const slugSet = new Set(pendingBulkAction.slugs);
    const affectedItems = items.filter((item) => slugSet.has(item.fullName));
    const count = pendingBulkAction.slugs.length;
    const noun = count === 1 ? 'repository' : 'repositories';

    if (pendingBulkAction.type === 'delete') {
      const notesCount = affectedItems.filter((i) => Boolean(i.note?.trim())).length;
      const taggedCount = affectedItems.filter((i) => (i.tags?.length ?? 0) > 0).length;
      return {
        isDestructive: true,
        title: `Remove ${count} ${noun} from Library?`,
        description:
          'This removes the selected repositories along with their saved notes, tags, pin state, and collection assignments from your library.',
        detailNote:
          notesCount > 0 || taggedCount > 0
            ? `Includes ${notesCount} ${notesCount === 1 ? 'entry' : 'entries'} with notes and ${taggedCount} with tags.`
            : null,
        confirmLabel: `Remove ${count} ${noun}`,
      };
    }

    if (pendingBulkAction.type === 'move') {
      const reassignedCount = affectedItems.filter(
        (i) => (i.collectionId ?? null) !== pendingBulkAction.collectionId
      ).length;
      const targetLabel =
        pendingBulkAction.collectionId === null
          ? 'Uncategorized'
          : `"${pendingBulkAction.collectionName}"`;
      return {
        isDestructive: false,
        title: `Move ${count} ${noun} to ${targetLabel}?`,
        description:
          pendingBulkAction.collectionId === null
            ? 'Selected repositories will be unassigned from their current collections and moved to Uncategorized.'
            : `Selected repositories will be reassigned to the ${targetLabel} collection, replacing their current collection assignment.`,
        detailNote:
          reassignedCount < count
            ? `${count - reassignedCount} of ${count} already in ${targetLabel}.`
            : null,
        confirmLabel: `Move ${count} ${noun}`,
      };
    }

    const lowerTag = pendingBulkAction.tag.toLowerCase();
    const alreadyTaggedCount = affectedItems.filter((i) =>
      (i.tags ?? []).some((t) => t.toLowerCase() === lowerTag)
    ).length;
    const atLimitCount = affectedItems.filter(
      (i) =>
        (i.tags?.length ?? 0) >= 5 &&
        !(i.tags ?? []).some((t) => t.toLowerCase() === lowerTag)
    ).length;
    const notes: string[] = [];
    if (alreadyTaggedCount > 0) notes.push(`${alreadyTaggedCount} already have this tag`);
    if (atLimitCount > 0) notes.push(`${atLimitCount} already at the 5-tag limit`);

    return {
      isDestructive: false,
      title: `Add tag "${pendingBulkAction.tag}" to ${count} ${noun}?`,
      description: `This will append the tag "${pendingBulkAction.tag}" to every selected repository with available tag slots.`,
      detailNote: notes.length > 0 ? `${notes.join(' · ')}.` : null,
      confirmLabel: `Add Tag to ${count} ${noun}`,
    };
  }, [pendingBulkAction, items]);

  const handleBulkCopyClone = async () => {
    const selectedItems = filteredItems.filter((i) => selectedSlugs.has(i.fullName));
    if (selectedItems.length === 0) return;
    try {
      await navigator.clipboard.writeText(buildBatchCloneScript(selectedItems));
      flashToast(`Copied clone script for ${selectedItems.length} repositories`);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    onCreateCollection(
      trimmed.slice(0, 40),
      newColColor,
      newColDesc.trim().slice(0, 280),
      newColPublic
    );
    setNewColName('');
    setNewColDesc('');
    setNewColColor('blue');
    setNewColPublic(false);
    setCreatingCol(false);
    flashToast(`Created collection "${trimmed.slice(0, 40)}"`);
  };

  const handleSaveCollectionEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingColId) return;
    const trimmed = editColName.trim();
    if (!trimmed) return;
    onUpdateCollection(
      editingColId,
      trimmed.slice(0, 40),
      editColColor,
      editColDesc.trim().slice(0, 280),
      editColPublic
    );
    setEditingColId(null);
    flashToast('Collection updated');
  };

  const handleExportAllJson = () => {
    if (items.length === 0) return;
    setExportMenuOpen(false);
    const baseName = buildExportFileBaseName(null, 'all');
    const content = buildLibraryJsonExport({
      items,
      collections,
      scopeLabel: 'All Saved Repositories',
      githubUsername,
      includeAllCollections: true,
      repoVisits,
    });
    triggerFileDownload(content, `${baseName}.json`, 'application/json;charset=utf-8');
    flashToast(
      `Exported ${items.length} saved ${items.length === 1 ? 'item' : 'items'} as JSON`
    );
  };

  const handleExport = (kind: 'json' | 'md' | 'copy-md' | 'script') => {
    const target = filteredItems.length > 0 ? filteredItems : items;
    const baseName = buildExportFileBaseName(activeCollection, selectedFilter);
    setExportMenuOpen(false);
    if (kind === 'json') {
      const content = buildLibraryJsonExport({
        items: target,
        collections,
        scopeLabel,
        githubUsername,
        includeAllCollections: selectedFilter === 'all' && activeFiltersCount === 0,
        repoVisits,
      });
      triggerFileDownload(content, `${baseName}.json`, 'application/json;charset=utf-8');
      flashToast('Exported library JSON');
    } else if (kind === 'md') {
      const content = buildLibraryMarkdownExport({
        items: target,
        collections,
        scopeLabel,
        githubUsername,
      });
      triggerFileDownload(content, `${baseName}.md`, 'text/markdown;charset=utf-8');
      flashToast('Exported Markdown list');
    } else if (kind === 'copy-md') {
      const content = buildLibraryMarkdownExport({
        items: target,
        collections,
        scopeLabel,
        githubUsername,
      });
      void navigator.clipboard.writeText(content).then(() => {
        flashToast('Copied Markdown to clipboard');
      });
    } else if (kind === 'script') {
      const script = buildBatchCloneScript(target);
      const slug = getExportFileSlug(activeCollection, selectedFilter);
      triggerFileDownload(script, `${slug}-install.sh`, 'text/x-shellscript;charset=utf-8');
      flashToast('Downloaded batch install script');
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Workspace Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={onGoStorefront}
              className="inline-flex items-center gap-1 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Storefront</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-[#111318] dark:text-slate-100 font-medium">Library Workspace</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
            {githubUsername ? `@${githubUsername}'s Library` : 'Repository Library'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="inline-flex items-center gap-1">
              <SpringCounterBadge count={items.length} hideWhenZero={false} />
              <span>saved</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <SpringCounterBadge count={counts.pinned} hideWhenZero={false} />
              <span>pinned</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <SpringCounterBadge count={counts.wishlisted} hideWhenZero={false} />
              <span>wishlist</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <SpringCounterBadge count={collections.length} hideWhenZero={false} />
              <span>{collections.length === 1 ? 'collection' : 'collections'}</span>
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Mode Switcher: Repositories | Insights */}
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#ECEFF4] dark:bg-[#191F2C]">
            <button
              type="button"
              onClick={() => setMode('repos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'repos'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              Repositories
            </button>
            <button
              type="button"
              onClick={() => setMode('insights')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'insights'
                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Insights</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenProfile}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Profile & Sync</span>
          </button>

          {items.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportAllJson}
                title="Export all saved library items as JSON with tags, collections, and visit timestamps"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                <span>Export JSON</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
                {exportMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] shadow-lg py-1 z-20">
                    <button
                      type="button"
                      onClick={() => handleExport('json')}
                      className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5 text-slate-400" />
                      <span>Download JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('md')}
                      className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-400" />
                      <span>Download Markdown</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('copy-md')}
                      className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Copy Markdown</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('script')}
                      className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      <span>Batch Clone (.sh)</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          role="status"
          className="mt-4 px-4 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{toast}</span>
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-700/70 dark:text-emerald-400/70 hover:text-emerald-900 dark:hover:text-emerald-200 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2-Pane Workspace */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar (260px on desktop => col-span-3) */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">
                Collections
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCreatingCol((prev) => !prev);
                  setEditingColId(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{creatingCol ? 'Cancel' : 'New'}</span>
              </button>
            </div>

            {creatingCol && (
              <form
                onSubmit={handleCreateSubmit}
                className="mb-3 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-2"
              >
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  maxLength={40}
                  placeholder="Collection name"
                  autoFocus
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                />
                <textarea
                  value={newColDesc}
                  onChange={(e) => setNewColDesc(e.target.value)}
                  maxLength={280}
                  rows={2}
                  placeholder="Optional collection note..."
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none resize-none"
                />
                <label className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <span className="inline-flex items-center gap-1.5">
                    {newColPublic ? (
                      <Globe className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Lock className="w-3 h-3 text-slate-400" />
                    )}
                    <span>{newColPublic ? 'Public on profile' : 'Private collection'}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={newColPublic}
                    onChange={(e) => setNewColPublic(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8]"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {COLLECTION_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setNewColColor(c.id)}
                        title={c.label}
                        aria-label={`Select ${c.label} color`}
                        className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer ${
                          newColColor === c.id
                            ? 'ring-2 ring-offset-1 ring-[#1D4ED8] dark:ring-[#60A5FA] dark:ring-offset-[#121620]'
                            : ''
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${c.dotClass}`} />
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!newColName.trim()}
                    className="px-2.5 py-1 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            <nav aria-label="Library collections" className="space-y-1">
              {[
                { id: 'all', label: 'All Saved', count: items.length },
                { id: 'pinned', label: 'Pinned', count: counts.pinned },
                { id: 'wishlist', label: 'Wishlist', count: counts.wishlisted },
                { id: 'uncategorized', label: 'Uncategorized', count: counts.uncategorized },
              ].map((entry) => {
                const active = selectedFilter === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setSelectedFilter(entry.id);
                      setEditingColId(null);
                      setConfirmDeleteColId(null);
                      clearSelection();
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA] font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 font-medium'
                    }`}
                  >
                    <span className="truncate">{entry.label}</span>
                    <SpringCounterBadge
                      count={entry.count}
                      hideWhenZero={false}
                      className="font-mono text-[11px] opacity-80 tabular-nums shrink-0"
                    />
                  </button>
                );
              })}

              {collections.length > 0 && (
                <div className="pt-2 mt-2 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1">
                  {collections.map((col) => {
                    const active = selectedFilter === col.id;
                    const colCount = counts.byCol.get(col.id) ?? 0;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => {
                          setSelectedFilter(col.id);
                          setEditingColId(null);
                          setConfirmDeleteColId(null);
                          clearSelection();
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA] font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${getColorDot(col.color)}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{col.name}</span>
                          {col.isPublic ? (
                            <Globe
                              className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-label="Public collection"
                            />
                          ) : (
                            <Lock
                              className="w-3 h-3 text-slate-400 shrink-0"
                              aria-label="Private collection"
                            />
                          )}
                        </span>
                        <SpringCounterBadge
                          count={colCount}
                          hideWhenZero={false}
                          className="font-mono text-[11px] opacity-80 tabular-nums shrink-0"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </nav>
          </div>
        </aside>

        {/* Main Viewport */}
        <section className="lg:col-span-9 space-y-4 min-w-0">
          {/* Active Collection Header + Inline Collection Note */}
          {activeCollection && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-5 py-4">
              {editingColId === activeCollection.id ? (
                <form onSubmit={handleSaveCollectionEdit} className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      type="text"
                      value={editColName}
                      onChange={(e) => setEditColName(e.target.value)}
                      maxLength={40}
                      autoFocus
                      className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      {COLLECTION_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setEditColColor(c.id)}
                          aria-label={`Color ${c.label}`}
                          className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer ${
                            editColColor === c.id
                              ? 'ring-2 ring-offset-1 ring-[#1D4ED8] dark:ring-[#60A5FA] dark:ring-offset-[#121620]'
                              : ''
                          }`}
                        >
                          <span className={`w-3 h-3 rounded-full ${c.dotClass}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    value={editColDesc}
                    onChange={(e) => setEditColDesc(e.target.value)}
                    maxLength={280}
                    rows={2}
                    placeholder="Add a collection note explaining what belongs here..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none resize-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editColPublic}
                        onChange={(e) => setEditColPublic(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8]"
                      />
                      <span>Show on public profile</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {editColDesc.length}/280
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingColId(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!editColName.trim()}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium disabled:opacity-45 cursor-pointer"
                      >
                        Save Collection
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${getColorDot(activeCollection.color)}`}
                        aria-hidden="true"
                      />
                      <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 truncate">
                        {activeCollection.name}
                      </h2>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        · {counts.byCol.get(activeCollection.id) ?? 0} repos
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                          activeCollection.isPublic
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {activeCollection.isPublic ? (
                          <Globe className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        <span>{activeCollection.isPublic ? 'Public' : 'Private'}</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {activeCollection.description?.trim() ||
                        'No collection note yet. Add a short note to document this stack or workflow.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCollection(
                          activeCollection.id,
                          activeCollection.name,
                          activeCollection.color,
                          activeCollection.description,
                          !activeCollection.isPublic
                        );
                        flashToast(
                          !activeCollection.isPublic
                            ? `"${activeCollection.name}" marked public`
                            : `"${activeCollection.name}" marked private`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                    >
                      {activeCollection.isPublic ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Globe className="w-3 h-3" />
                      )}
                      <span>{activeCollection.isPublic ? 'Make Private' : 'Make Public'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingColId(activeCollection.id);
                        setEditColName(activeCollection.name);
                        setEditColColor(activeCollection.color);
                        setEditColDesc(activeCollection.description ?? '');
                        setEditColPublic(Boolean(activeCollection.isPublic));
                        setConfirmDeleteColId(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit & Note</span>
                    </button>

                    {confirmDeleteColId === activeCollection.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCollection(activeCollection.id);
                            setSelectedFilter('all');
                            setConfirmDeleteColId(null);
                            flashToast(`Deleted "${activeCollection.name}"`);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteColId(null)}
                          className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteColId(activeCollection.id)}
                        aria-label={`Delete ${activeCollection.name}`}
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick Filter Input & Multi-Filter Controls */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-3.5 space-y-2.5">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={filterInputRef}
                id="library-workspace-filter"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    e.preventDefault();
                    setQuery('');
                  }
                }}
                aria-label="Filter saved repositories by name, tags, or notes"
                placeholder={
                  activeCollection
                    ? `Filter "${activeCollection.name}" by name, #tags, or notes...`
                    : 'Filter saved repositories by name, #tags, or notes...'
                }
                className="w-full pl-9 pr-24 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {query.trim() ? (
                  <>
                    <span
                      className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
                      aria-live="polite"
                    >
                      {filteredItems.length}/{scopedItems.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        filterInputRef.current?.focus();
                      }}
                      aria-label="Clear filter"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <kbd
                    className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 rounded"
                    title="Press / to filter"
                  >
                    /
                  </kbd>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">

            <select
              aria-label="Filter by language"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
            >
              <option value="">All languages</option>
              {filterOptions.languages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer max-w-[165px]"
            >
              <option value="">All categories</option>
              {filterOptions.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {filterOptions.tags.length > 0 && (
              <select
                aria-label="Filter by tag"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer max-w-[140px]"
              >
                <option value="">All tags</option>
                {filterOptions.tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setNotesOnly((prev) => !prev)}
              aria-pressed={notesOnly}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                notesOnly
                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              Has notes
            </button>

            <select
              aria-label="Sort repositories"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
            >
              <option value="pinned-recent">Sort: Pinned & Recent</option>
              <option value="stars">Sort: Most Stars</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="language">Sort: Language</option>
            </select>

            {mode === 'repos' && (
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setLayout('list')}
                  aria-label="List layout"
                  aria-pressed={layout === 'list'}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    layout === 'list'
                      ? 'bg-white dark:bg-[#1E2636] text-[#111318] dark:text-slate-100 shadow-2xs'
                      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('grid')}
                  aria-label="Grid layout"
                  aria-pressed={layout === 'grid'}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    layout === 'grid'
                      ? 'bg-white dark:bg-[#1E2636] text-[#111318] dark:text-slate-100 shadow-2xs'
                      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setLanguageFilter('');
                  setCategoryFilter('');
                  setTagFilter('');
                  setNotesOnly(false);
                }}
                className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer ml-auto"
              >
                Reset filters
              </button>
            )}
            </div>
          </div>

          {mode === 'insights' ? (
            <LibraryInsightsPanel
              items={filteredItems}
              collections={collections}
              curatedApps={curatedApps}
              scopeLabel={scopeLabel}
              onInspectRepo={onInspect}
              onFilterLanguage={(lang) => {
                setLanguageFilter(lang);
                setMode('repos');
              }}
              onFilterCategory={(cat) => {
                setCategoryFilter(cat);
                setMode('repos');
              }}
            />
          ) : (
            <>
              {/* Selection Header & Contextual Bulk Action Bar */}
              {filteredItems.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                    />
                    <span className="font-mono tabular-nums">
                      {selectedInView.length > 0
                        ? `${selectedInView.length} of ${filteredItems.length} selected`
                        : `${filteredItems.length} ${filteredItems.length === 1 ? 'repository' : 'repositories'}`}
                    </span>
                  </label>

                  {selectedInView.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Bulk move selected repositories to collection"
                        value={bulkMoveTarget}
                        onChange={(e) => {
                          if (e.target.value) handleBulkMove(e.target.value);
                        }}
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <option value="">Move to...</option>
                        <option value="__uncategorized__">Uncategorized</option>
                        {collections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      {bulkTagOpen ? (
                        <form onSubmit={handleBulkTagSubmit} className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            value={bulkTagDraft}
                            onChange={(e) => setBulkTagDraft(e.target.value)}
                            maxLength={24}
                            placeholder="Tag name"
                            autoFocus
                            className="w-28 px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!bulkTagDraft.trim()}
                            className="px-2 py-1 rounded-md bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-45 cursor-pointer"
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkTagOpen(false)}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setBulkTagOpen(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                        >
                          <Tag className="w-3 h-3" />
                          <span>Add Tag</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onBulkTogglePin(selectedInView, true);
                          flashToast(`Pinned ${selectedInView.length} repositories`);
                          clearSelection();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                      >
                        <Pin className="w-3 h-3" />
                        <span>Pin</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onBulkTogglePin(selectedInView, false);
                          flashToast(`Unpinned ${selectedInView.length} repositories`);
                          clearSelection();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                      >
                        <PinOff className="w-3 h-3" />
                        <span>Unpin</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleBulkCopyClone()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Clone Script</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRequestBulkDelete}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#121620] text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>

                      <button
                        type="button"
                        onClick={clearSelection}
                        className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 whitespace-nowrap cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Empty States */}
              {items.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-12 text-center">
                  <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                    Your repository library is empty
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Save repositories from the storefront or import your GitHub stars from Profile & Sync to organize them here.
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={onGoStorefront}
                      className="px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      Explore Storefront
                    </button>
                    <button
                      type="button"
                      onClick={onOpenProfile}
                      className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                    >
                      Import GitHub Stars
                    </button>
                  </div>
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
                  <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                    No matching repositories
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Try clearing one of your active filters or switching collections.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFilter('all');
                      setQuery('');
                      setLanguageFilter('');
                      setCategoryFilter('');
                      setTagFilter('');
                      setNotesOnly(false);
                    }}
                    className="mt-4 px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 cursor-pointer"
                  >
                    Show All Saved
                  </button>
                </div>
              ) : (
                <div
                  className={
                    layout === 'grid'
                      ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
                      : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-200/80 dark:divide-slate-800/80'
                  }
                >
                  {filteredItems.map((item) => {
                    const isChecked = selectedSlugs.has(item.fullName);
                    const matchedApp = curatedLookup.get(item.fullName.toLowerCase());
                    const health = matchedApp ? computeRepoHealth(matchedApp) : null;
                    const safeGithubUrl = toSafeExternalUrl(`https://github.com/${item.fullName}`);
                    const zipUrl = getSourceZipUrl(item.owner, item.repo, item.defaultBranch);

                    return (
                      <article
                        key={item.fullName}
                        className={
                          layout === 'grid'
                            ? `rounded-xl border ${
                                isChecked
                                  ? 'border-[#1D4ED8] dark:border-[#60A5FA]'
                                  : 'border-slate-200 dark:border-slate-800'
                              } bg-white dark:bg-[#121620] p-4 flex flex-col justify-between gap-3`
                            : `px-5 py-4 transition-colors ${
                                isChecked
                                  ? 'bg-[#1D4ED8]/[0.04] dark:bg-[#60A5FA]/[0.06]'
                                  : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/20'
                              }`
                        }
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectItem(item.fullName)}
                            aria-label={`Select ${item.name}`}
                            className="mt-1 rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8] shrink-0 cursor-pointer"
                          />

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onInspect(item.owner, item.repo)}
                                  className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors text-left truncate block cursor-pointer"
                                >
                                  {item.name}
                                </button>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="font-mono truncate">{item.fullName}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.language}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.category}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    ★ {formatCompactNumber(item.stars)}
                                  </span>
                                  {health && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span
                                        className={`font-mono ${
                                          health.tone === 'emerald'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : health.tone === 'blue'
                                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                                              : health.tone === 'amber'
                                                ? 'text-amber-700 dark:text-amber-400'
                                                : 'text-red-600 dark:text-red-400'
                                        }`}
                                      >
                                        Grade {health.grade}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextWishlisted = !item.wishlisted;
                                    onUpdateItemCuration(item.fullName, {
                                      wishlisted: nextWishlisted,
                                    });
                                  }}
                                  aria-label={
                                    item.wishlisted
                                      ? `Remove ${item.name} from wishlist`
                                      : `Add ${item.name} to wishlist`
                                  }
                                  title={
                                    item.wishlisted
                                      ? 'In software wishlist (click to remove)'
                                      : 'Add to software wishlist'
                                  }
                                  className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                    item.wishlisted
                                      ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30'
                                      : 'text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Heart
                                    className={`w-3.5 h-3.5 ${item.wishlisted ? 'fill-current' : ''}`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextPinned = !item.pinned;
                                    onUpdateItemCuration(item.fullName, { pinned: nextPinned });
                                  }}
                                  aria-label={item.pinned ? `Unpin ${item.name}` : `Pin ${item.name}`}
                                  title={item.pinned ? 'Pinned (click to unpin)' : 'Pin repository'}
                                  className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                    item.pinned
                                      ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15'
                                      : 'text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Pin className="w-3.5 h-3.5" />
                                </button>
                                <a
                                  href={zipUrl}
                                  title="Download source ZIP"
                                  aria-label={`Download ${item.name} ZIP`}
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                                {safeGithubUrl && (
                                  <a
                                    href={safeGithubUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open on GitHub"
                                    aria-label={`Open ${item.name} on GitHub`}
                                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemove(item.fullName)}
                                  title="Remove from library"
                                  aria-label={`Remove ${item.name}`}
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {item.description && (
                              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                {item.description}
                              </p>
                            )}

                            {/* Curation Controls: Collection select + tags + personal note */}
                            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                              <select
                                aria-label={`Collection for ${item.name}`}
                                value={item.collectionId ?? ''}
                                onChange={(e) =>
                                  onUpdateItemCuration(item.fullName, {
                                    collectionId: e.target.value || null,
                                  })
                                }
                                className="px-2 py-1 text-[11px] rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] focus:outline-none cursor-pointer"
                              >
                                <option value="">Uncategorized</option>
                                {collections.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>

                              {/* Tags */}
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                {(item.tags ?? []).map((t) => (
                                  <span
                                    key={t}
                                    className="inline-flex items-center gap-1 font-mono text-slate-600 dark:text-slate-300"
                                  >
                                    <span>#{t}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateItemCuration(item.fullName, {
                                          tags: (item.tags ?? []).filter((x) => x !== t),
                                        })
                                      }
                                      aria-label={`Remove tag ${t}`}
                                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  </span>
                                ))}

                                {addingTagSlug === item.fullName ? (
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      const clean = tagDraft.trim().replace(/\s+/g, ' ').slice(0, 24);
                                      if (clean) {
                                        const existing = item.tags ?? [];
                                        if (
                                          existing.length < 5 &&
                                          !existing.some(
                                            (x) => x.toLowerCase() === clean.toLowerCase()
                                          )
                                        ) {
                                          onUpdateItemCuration(item.fullName, {
                                            tags: [...existing, clean],
                                          });
                                        }
                                      }
                                      setTagDraft('');
                                      setAddingTagSlug(null);
                                    }}
                                    className="inline-flex items-center gap-1"
                                  >
                                    <input
                                      type="text"
                                      value={tagDraft}
                                      onChange={(e) => setTagDraft(e.target.value)}
                                      maxLength={24}
                                      placeholder="tag"
                                      autoFocus
                                      onBlur={() => {
                                        if (!tagDraft.trim()) setAddingTagSlug(null);
                                      }}
                                      className="w-20 px-1.5 py-0.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8]"
                                    />
                                  </form>
                                ) : (
                                  (item.tags ?? []).length < 5 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAddingTagSlug(item.fullName);
                                        setTagDraft('');
                                      }}
                                      className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Tag</span>
                                    </button>
                                  )
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteSlug(item.fullName);
                                  setNoteDraft(item.note ?? '');
                                }}
                                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] whitespace-nowrap cursor-pointer"
                              >
                                <StickyNote className="w-3 h-3" />
                                <span>{item.note?.trim() ? 'Edit note' : 'Add note'}</span>
                              </button>
                            </div>

                            {/* Personal Note Display / Inline Editor */}
                            {editingNoteSlug === item.fullName ? (
                              <div className="mt-2.5 space-y-1.5">
                                <textarea
                                  value={noteDraft}
                                  onChange={(e) => setNoteDraft(e.target.value)}
                                  maxLength={500}
                                  rows={2}
                                  autoFocus
                                  placeholder="Why did you save this repository?"
                                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none resize-none"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingNoteSlug(null)}
                                    className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onUpdateItemCuration(item.fullName, {
                                        note: noteDraft.trim().slice(0, 500),
                                      });
                                      setEditingNoteSlug(null);
                                    }}
                                    className="px-2.5 py-1 rounded-md bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer"
                                  >
                                    Save Note
                                  </button>
                                </div>
                              </div>
                            ) : (
                              item.note?.trim() && (
                                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 bg-[#F8F9FB] dark:bg-[#0E121B] rounded-md px-2.5 py-1.5 leading-relaxed">
                                  {item.note}
                                </p>
                              )
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Share Library Modal */}
      <ShareLibraryModal
        open={shareModalOpen}
        items={filteredItems.length > 0 ? filteredItems : items}
        activeCollection={activeCollection}
        scopeLabel={scopeLabel}
        user={user}
        githubUsername={githubUsername}
        onClose={() => setShareModalOpen(false)}
        onPreviewSharedRoute={(route, url) => {
          setShareModalOpen(false);
          onPreviewSharedRoute(route, url);
        }}
      />

      {/* Bulk Operation Confirmation Dialog */}
      {pendingBulkAction && pendingBulkSummary && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role={pendingBulkSummary.isDestructive ? 'alertdialog' : 'dialog'}
          aria-modal="true"
          aria-labelledby="bulk-confirm-title"
          aria-describedby="bulk-confirm-desc"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingBulkAction(null);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    pendingBulkSummary.isDestructive
                      ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                      : 'border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#161C29] text-[#1D4ED8] dark:text-[#60A5FA]'
                  }`}
                >
                  {pendingBulkAction.type === 'delete' ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : pendingBulkAction.type === 'move' ? (
                    <FolderInput className="w-4 h-4" />
                  ) : (
                    <Tag className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2
                    id="bulk-confirm-title"
                    className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 leading-snug"
                  >
                    {pendingBulkSummary.title}
                  </h2>
                  <p
                    id="bulk-confirm-desc"
                    className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                  >
                    {pendingBulkSummary.description}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingBulkAction(null)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  <span>Affected repositories</span>
                  <span className="font-mono tabular-nums">
                    {pendingBulkAction.slugs.length} selected
                  </span>
                </div>
                <ul className="max-h-40 overflow-y-auto rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {pendingBulkAction.slugs.slice(0, 6).map((slug) => (
                    <li
                      key={slug}
                      className="px-3 py-1.5 font-mono text-xs text-[#111318] dark:text-slate-200 truncate"
                    >
                      {slug}
                    </li>
                  ))}
                  {pendingBulkAction.slugs.length > 6 && (
                    <li className="px-3 py-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      + {pendingBulkAction.slugs.length - 6} more{' '}
                      {pendingBulkAction.slugs.length - 6 === 1 ? 'repository' : 'repositories'}
                    </li>
                  )}
                </ul>
              </div>

              {pendingBulkSummary.detailNote && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {pendingBulkSummary.detailNote}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-end gap-2">
              <button
                ref={bulkCancelBtnRef}
                type="button"
                onClick={() => setPendingBulkAction(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPendingBulkAction}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  pendingBulkSummary.isDestructive
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white'
                }`}
              >
                {pendingBulkAction.type === 'delete' ? (
                  <Trash2 className="w-3.5 h-3.5" />
                ) : pendingBulkAction.type === 'move' ? (
                  <FolderInput className="w-3.5 h-3.5" />
                ) : (
                  <Tag className="w-3.5 h-3.5" />
                )}
                <span>{pendingBulkSummary.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
