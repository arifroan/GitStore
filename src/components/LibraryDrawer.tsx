import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  FolderPlus,
  LogOut,
  Maximize2,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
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
  ConnectedOrganization,
  GitHubStarsSyncConfig,
  LibraryCollection,
  LibraryItem,
  StarsSyncOutcome,
} from '../types/store';
import type { ProfileTabId } from './ProfileView';
import {
  buildBatchCloneScript,
  formatCompactNumber,
  formatRelativeDate,
  getSourceZipUrl,
} from '../lib/githubApi';
import {
  buildExportFileBaseName,
  buildLibraryJsonExport,
  buildLibraryMarkdownExport,
  getExportFileSlug,
  triggerFileDownload,
} from '../lib/libraryExport';
import type { ActiveShareRoute } from '../lib/libraryShare';
import ShareLibraryModal from './ShareLibraryModal';
import SpringCounterBadge from './SpringCounterBadge';

export interface OrgSyncOutcome {
  org: ConnectedOrganization;
  collectionName: string;
  addedCount: number;
  updatedCount: number;
  truncated: boolean;
}

interface LibraryDrawerProps {
  open: boolean;
  items: LibraryItem[];
  collections: LibraryCollection[];
  connectedOrganizations: ConnectedOrganization[];
  starsSyncConfig: GitHubStarsSyncConfig;
  starsSyncing: boolean;
  starsSyncError: string | null;
  user: User | null;
  githubUsername: string | null;
  syncStatus: 'local' | 'syncing' | 'synced' | 'unverified' | 'error';
  syncError: string | null;
  verificationSent: boolean;
  authLoading: boolean;
  onClose: () => void;
  onOpenFullLibrary: () => void;
  onOpenProfile: (tab?: ProfileTabId) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onSendVerification: () => void;
  onRefreshAuth: () => void;
  onRemove: (fullName: string) => void;
  onClearAll: () => void;
  onInspect: (owner: string, repo: string) => void;
  onCreateCollection: (name: string, color: CollectionColor, description?: string) => void;
  onUpdateCollection: (
    id: string,
    name: string,
    color: CollectionColor,
    description?: string
  ) => void;
  onDeleteCollection: (id: string) => void;
  onUpdateItemCuration: (
    fullName: string,
    patch: { collectionId?: string | null; note?: string; tags?: string[]; pinned?: boolean }
  ) => void;
  onSyncGitHubStars: (usernameOverride?: string) => Promise<StarsSyncOutcome>;
  onPreviewSharedRoute: (route: ActiveShareRoute, url: string) => void;
}

const COLLECTION_COLORS: {
  id: CollectionColor;
  label: string;
  dotClass: string;
}[] = [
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

export default function LibraryDrawer({
  open,
  items,
  collections,
  connectedOrganizations,
  starsSyncConfig,
  starsSyncing,
  starsSyncError,
  user,
  githubUsername,
  syncStatus,
  syncError,
  verificationSent,
  authLoading,
  onClose,
  onOpenFullLibrary,
  onOpenProfile,
  onOpenAuth,
  onSignOut,
  onSendVerification,
  onRefreshAuth,
  onRemove,
  onClearAll,
  onInspect,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onUpdateItemCuration,
  onSyncGitHubStars,
  onPreviewSharedRoute,
}: LibraryDrawerProps) {
  const [copiedScript, setCopiedScript] = useState(false);
  const [exportedFormat, setExportedFormat] = useState<'json' | 'md' | 'copy-md' | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [drawerQuery, setDrawerQuery] = useState('');

  // Create collection inline form
  const [creatingCol, setCreatingCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColColor, setNewColColor] = useState<CollectionColor>('blue');

  // Rename / Delete active collection inline controls
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editColName, setEditColName] = useState('');
  const [editColColor, setEditColColor] = useState<CollectionColor>('blue');
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);

  // Per-item Note & Tag editor state
  const [editingNoteSlug, setEditingNoteSlug] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savedNoteSlug, setSavedNoteSlug] = useState<string | null>(null);
  const [addingTagSlug, setAddingTagSlug] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  const activeCollection = useMemo(
    () => collections.find((c) => c.id === selectedFilter) ?? null,
    [collections, selectedFilter]
  );

  const collectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let uncategorized = 0;
    const validIds = new Set(collections.map((c) => c.id));
    for (const item of items) {
      if (item.collectionId && validIds.has(item.collectionId)) {
        counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
      } else {
        uncategorized += 1;
      }
    }
    return { counts, uncategorized };
  }, [items, collections]);

  const filteredItems = useMemo(() => {
    const validIds = new Set(collections.map((c) => c.id));
    const q = drawerQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (selectedFilter === 'uncategorized') {
          if (item.collectionId && validIds.has(item.collectionId)) return false;
        } else if (selectedFilter !== 'all') {
          if (item.collectionId !== selectedFilter) return false;
        }

        if (!q) return true;
        const hay = [
          item.name,
          item.fullName,
          item.language,
          item.note ?? '',
          ...(item.tags ?? []),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinDiff !== 0) return pinDiff;
        return Date.parse(b.savedAt) - Date.parse(a.savedAt);
      });
  }, [items, collections, selectedFilter, drawerQuery]);

  if (!open) return null;

  const exportTargetItems = filteredItems.length > 0 ? filteredItems : items;
  const isFullLibraryExport =
    selectedFilter === 'all' &&
    drawerQuery.trim() === '' &&
    exportTargetItems.length === items.length;

  const exportScopeLabel = (() => {
    const trimmedQuery = drawerQuery.trim();
    if (activeCollection) {
      return trimmedQuery
        ? `${activeCollection.name} (filtered: "${trimmedQuery}")`
        : activeCollection.name;
    }
    if (selectedFilter === 'uncategorized') {
      return trimmedQuery
        ? `Uncategorized (filtered: "${trimmedQuery}")`
        : 'Uncategorized';
    }
    return trimmedQuery
      ? `Filtered: "${trimmedQuery}"`
      : 'All Saved Repositories';
  })();

  const flashExportFeedback = (kind: 'json' | 'md' | 'copy-md') => {
    setExportedFormat(kind);
    window.setTimeout(() => {
      setExportedFormat((curr) => (curr === kind ? null : curr));
    }, 1800);
  };

  const handleCopyBatchCommands = async () => {
    const script = buildBatchCloneScript(exportTargetItems);
    try {
      await navigator.clipboard.writeText(script);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadBatchScript = () => {
    const script = buildBatchCloneScript(exportTargetItems);
    const fileSlug = getExportFileSlug(activeCollection, selectedFilter);
    triggerFileDownload(
      script,
      `${fileSlug}-install.sh`,
      'text/x-shellscript;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    const jsonContent = buildLibraryJsonExport({
      items: exportTargetItems,
      collections,
      scopeLabel: exportScopeLabel,
      githubUsername,
      includeAllCollections: isFullLibraryExport,
    });
    const baseName = buildExportFileBaseName(activeCollection, selectedFilter);
    triggerFileDownload(
      jsonContent,
      `${baseName}.json`,
      'application/json;charset=utf-8'
    );
    flashExportFeedback('json');
  };

  const handleExportMarkdown = () => {
    const markdownContent = buildLibraryMarkdownExport({
      items: exportTargetItems,
      collections,
      scopeLabel: exportScopeLabel,
      githubUsername,
    });
    const baseName = buildExportFileBaseName(activeCollection, selectedFilter);
    triggerFileDownload(
      markdownContent,
      `${baseName}.md`,
      'text/markdown;charset=utf-8'
    );
    flashExportFeedback('md');
  };

  const handleCopyMarkdown = async () => {
    const markdownContent = buildLibraryMarkdownExport({
      items: exportTargetItems,
      collections,
      scopeLabel: exportScopeLabel,
      githubUsername,
    });
    try {
      await navigator.clipboard.writeText(markdownContent);
      flashExportFeedback('copy-md');
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    onCreateCollection(trimmed.slice(0, 40), newColColor);
    setNewColName('');
    setNewColColor('blue');
    setCreatingCol(false);
  };

  const handleSaveRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingColId) return;
    const trimmed = editColName.trim();
    if (!trimmed) return;
    onUpdateCollection(
      editingColId,
      trimmed.slice(0, 40),
      editColColor,
      activeCollection?.description
    );
    setEditingColId(null);
  };

  const handleStartEditNote = (item: LibraryItem) => {
    setEditingNoteSlug(item.fullName);
    setNoteDraft(item.note ?? '');
  };

  const handleSaveNote = (item: LibraryItem) => {
    onUpdateItemCuration(item.fullName, { note: noteDraft.trim().slice(0, 500) });
    setEditingNoteSlug(null);
    setSavedNoteSlug(item.fullName);
    setTimeout(() => {
      setSavedNoteSlug((curr) => (curr === item.fullName ? null : curr));
    }, 1800);
  };

  const handleAddTag = (item: LibraryItem) => {
    const clean = tagDraft.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!clean) {
      setAddingTagSlug(null);
      return;
    }
    const existing = item.tags ?? [];
    if (
      existing.length < 5 &&
      !existing.some((t) => t.toLowerCase() === clean.toLowerCase())
    ) {
      onUpdateItemCuration(item.fullName, { tags: [...existing, clean] });
    }
    setTagDraft('');
    setAddingTagSlug(null);
  };

  const handleRemoveTag = (item: LibraryItem, tagToRemove: string) => {
    const next = (item.tags ?? []).filter((t) => t !== tagToRemove);
    onUpdateItemCuration(item.fullName, { tags: next });
  };

  const activeSyncSummary = (() => {
    const parts: string[] = [];
    if (starsSyncConfig.enabled && starsSyncConfig.username) {
      parts.push(`Stars (@${starsSyncConfig.username})`);
    }
    if (connectedOrganizations.length > 0) {
      parts.push(
        `${connectedOrganizations.length} ${connectedOrganizations.length === 1 ? 'org' : 'orgs'}`
      );
    }
    return parts.length > 0 ? parts.join(' · ') : 'Stars & Orgs sync available';
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#121620] h-full border-l border-slate-200 dark:border-slate-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="library-drawer-title"
              className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100 truncate"
            >
              {githubUsername ? `@${githubUsername}'s Library` : 'Quick Library'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5">
              <span className="inline-flex items-center gap-1">
                <SpringCounterBadge count={items.length} hideWhenZero={false} className="font-mono" />
                <span>{items.length === 1 ? 'repository' : 'repositories'}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <SpringCounterBadge count={collections.length} hideWhenZero={false} className="font-mono" />
                <span>{collections.length === 1 ? 'collection' : 'collections'}</span>
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullLibrary();
              }}
              title="Open full-page Library Workspace with bulk actions & charts"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              <span>Full Library</span>
            </button>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                aria-label={`Share ${exportScopeLabel}`}
                title={`Share ${exportScopeLabel}`}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors shrink-0 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close library"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Account & Cross-Device Cloud Sync Bar */}
        <div className="px-6 py-3 bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800">
          {user ? (
            <div>
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenProfile('profile');
                  }}
                  className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={
                        githubUsername
                          ? `@${githubUsername}`
                          : user.displayName || 'Account avatar'
                      }
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                      {user.displayName ||
                        (githubUsername ? `@${githubUsername}` : user.email) ||
                        'Signed-in account'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {syncStatus === 'synced'
                        ? 'Cloud synced · Open Profile'
                        : syncStatus === 'syncing'
                          ? 'Syncing with cloud...'
                          : syncStatus === 'unverified'
                            ? 'Verify email to enable cloud sync'
                            : 'Cloud sync error'}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenProfile('profile');
                    }}
                    className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                  >
                    Profile
                  </button>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onSignOut}
                    aria-label="Sign out"
                    title="Sign out"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {syncStatus === 'unverified' && (
                <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    disabled={authLoading || verificationSent}
                    onClick={onSendVerification}
                    className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 disabled:opacity-60 cursor-pointer"
                  >
                    {verificationSent ? 'Verification email sent' : 'Send verification email'}
                  </button>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onRefreshAuth}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh status</span>
                  </button>
                </div>
              )}

              {syncError && (
                <p
                  role="alert"
                  className="mt-2 text-xs text-red-600 dark:text-red-400 leading-relaxed"
                >
                  {syncError}
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#111318] dark:text-slate-100">
                  <Cloud className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                  <span>Cross-device sync</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Sign in to sync collections, notes, and your curator profile.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}
        </div>

        {/* Compact GitHub Sync Status Strip (full controls centralized in Profile -> GitHub Sync) */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0">
              GitHub Sync
            </span>
            <span className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {starsSyncing
                ? 'Syncing stars...'
                : starsSyncError
                  ? 'Sync attention needed'
                  : activeSyncSummary}
              {starsSyncConfig.enabled && starsSyncConfig.lastSyncedAt && !starsSyncing
                ? ` · ${formatRelativeDate(starsSyncConfig.lastSyncedAt)}`
                : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {starsSyncConfig.enabled && starsSyncConfig.username && (
              <button
                type="button"
                disabled={starsSyncing}
                onClick={() => void onSyncGitHubStars(starsSyncConfig.username!)}
                aria-label="Sync GitHub stars now"
                title="Refresh GitHub starred repositories"
                className="p-1 rounded text-slate-500 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${starsSyncing ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile('sync');
              }}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              <span>Manage</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Collections Filter Bar + New Collection Creator */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#121620]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Collections
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatingCol((prev) => !prev);
                setEditingColId(null);
                setConfirmDeleteColId(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{creatingCol ? 'Cancel' : 'New Collection'}</span>
            </button>
          </div>

          {creatingCol && (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. Backend Picks, Try Weekend..."
                  autoFocus
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newColName.trim()}
                  className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Create
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                    Color:
                  </span>
                  {COLLECTION_COLORS.map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      onClick={() => setNewColColor(swatch.id)}
                      aria-label={`Select ${swatch.label} color`}
                      className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                        newColColor === swatch.id
                          ? 'ring-2 ring-offset-2 ring-offset-[#F8F9FB] dark:ring-offset-[#0E121B] ring-[#1D4ED8] dark:ring-[#60A5FA] scale-105'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${swatch.dotClass}`} />
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {newColName.trim().length}/40
                </span>
              </div>
            </form>
          )}

          {/* Horizontal scrollable collection tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedFilter('all');
                setEditingColId(null);
                setConfirmDeleteColId(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                selectedFilter === 'all'
                  ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              <span>All Saved</span>
              <SpringCounterBadge
                count={items.length}
                hideWhenZero={false}
                className="font-mono text-[11px] opacity-80"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedFilter('uncategorized');
                setEditingColId(null);
                setConfirmDeleteColId(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                selectedFilter === 'uncategorized'
                  ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              <span>Uncategorized</span>
              <SpringCounterBadge
                count={collectionCounts.uncategorized}
                hideWhenZero={false}
                className="font-mono text-[11px] opacity-80"
              />
            </button>

            {collections.map((col) => {
              const count = collectionCounts.counts.get(col.id) ?? 0;
              const isActive = selectedFilter === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setSelectedFilter(col.id);
                    setEditingColId(null);
                    setConfirmDeleteColId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isActive
                      ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#111318] dark:hover:text-slate-100'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${getColorDot(col.color)}`} />
                  <span className="max-w-[140px] truncate">{col.name}</span>
                  <SpringCounterBadge
                    count={count}
                    hideWhenZero={false}
                    className="font-mono text-[11px] opacity-80"
                  />
                </button>
              );
            })}
          </div>

          {/* Active Collection Manage Bar */}
          {activeCollection && (
            <div className="pt-1 space-y-1">
              {editingColId === activeCollection.id ? (
                <form
                  onSubmit={handleSaveRename}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editColName}
                      onChange={(e) => setEditColName(e.target.value)}
                      maxLength={40}
                      autoFocus
                      className="flex-1 px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!editColName.trim()}
                      className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#1D4ED8] text-white disabled:opacity-40 cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingColId(null)}
                      className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {COLLECTION_COLORS.map((swatch) => (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => setEditColColor(swatch.id)}
                        aria-label={`Change color to ${swatch.label}`}
                        className={`w-4 h-4 rounded-full flex items-center justify-center cursor-pointer ${
                          editColColor === swatch.id
                            ? 'ring-2 ring-offset-1 ring-[#1D4ED8] dark:ring-[#60A5FA]'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${swatch.dotClass}`} />
                      </button>
                    ))}
                  </div>
                </form>
              ) : confirmDeleteColId === activeCollection.id ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-3 py-2 text-xs">
                  <span className="text-red-700 dark:text-red-300">
                    Delete “{activeCollection.name}”? Repos stay saved.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCollection(activeCollection.id);
                        setConfirmDeleteColId(null);
                        setSelectedFilter('all');
                      }}
                      className="font-semibold text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteColId(null)}
                      className="text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      Viewing:{' '}
                      <strong className="font-medium text-[#111318] dark:text-slate-200">
                        {activeCollection.name}
                      </strong>
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingColId(activeCollection.id);
                          setEditColName(activeCollection.name);
                          setEditColColor(activeCollection.color);
                          setConfirmDeleteColId(null);
                        }}
                        className="inline-flex items-center gap-1 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteColId(activeCollection.id)}
                        className="inline-flex items-center gap-1 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                  {activeCollection.description && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                      {activeCollection.description}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Library filter search */}
          {items.length > 0 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={drawerQuery}
                onChange={(e) => setDrawerQuery(e.target.value)}
                placeholder="Filter library by name, tag, or note..."
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
              {drawerQuery && (
                <button
                  type="button"
                  onClick={() => setDrawerQuery('')}
                  aria-label="Clear library search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Saved list */}
        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                Your library is empty
              </p>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                Save any repository from the catalog, trending feed, or live search—then organize it into custom collections with personal notes.
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-14 text-center">
              <p className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                No repositories in this view
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                {drawerQuery
                  ? 'No saved repositories matched your search term.'
                  : 'Assign any saved repository to this collection using the dropdown on its card.'}
              </p>
              {(selectedFilter !== 'all' || drawerQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFilter('all');
                    setDrawerQuery('');
                  }}
                  className="mt-4 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] cursor-pointer"
                >
                  Show All Saved
                </button>
              )}
            </div>
          ) : (
            filteredItems.map((item) => {
              const isEditingNote = editingNoteSlug === item.fullName;
              const isAddingTag = addingTagSlug === item.fullName;
              const itemTags = item.tags ?? [];
              const currentColId =
                item.collectionId &&
                collections.some((c) => c.id === item.collectionId)
                  ? item.collectionId
                  : '';

              return (
                <div key={item.fullName} className="py-4 first:pt-1 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          onInspect(item.owner, item.repo);
                          onClose();
                        }}
                        className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate block text-left cursor-pointer"
                      >
                        {item.name}
                      </button>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.fullName}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateItemCuration(item.fullName, { pinned: !item.pinned })
                        }
                        aria-label={item.pinned ? `Unpin ${item.name}` : `Pin ${item.name}`}
                        title={item.pinned ? 'Unpin repository' : 'Pin repository to top'}
                        className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                          item.pinned
                            ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-[#1D4ED8]/10 dark:bg-[#3B82F6]/15'
                            : 'text-slate-400 dark:text-slate-500 hover:text-[#111318] dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item.pinned ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(item.fullName)}
                        aria-label={`Remove ${item.name}`}
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Metadata + Collection Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 tabular-nums">
                      {item.pinned && (
                        <>
                          <span className="font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                            Pinned
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{item.language}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatCompactNumber(item.stars)} stars</span>
                    </div>

                    <select
                      aria-label={`Assign ${item.name} to a collection`}
                      value={currentColId}
                      onChange={(e) =>
                        onUpdateItemCuration(item.fullName, {
                          collectionId: e.target.value || null,
                        })
                      }
                      className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none max-w-[160px] cursor-pointer"
                    >
                      <option value="">Uncategorized</option>
                      {collections.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Personal Tags (max 5) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {itemTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] font-mono text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(item, tag)}
                          aria-label={`Remove tag ${tag}`}
                          className="text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}

                    {itemTags.length < 5 && (
                      isAddingTag ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleAddTag(item);
                          }}
                          className="inline-flex items-center gap-1"
                        >
                          <input
                            type="text"
                            value={tagDraft}
                            onChange={(e) => setTagDraft(e.target.value)}
                            maxLength={24}
                            placeholder="tag name"
                            autoFocus
                            onBlur={() => handleAddTag(item)}
                            className="w-24 px-2 py-0.5 font-mono text-[11px] rounded border border-[#1D4ED8] dark:border-[#60A5FA] bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingTagSlug(item.fullName);
                            setTagDraft('');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                        >
                          <Tag className="w-3 h-3" />
                          <span>Add tag</span>
                        </button>
                      )
                    )}
                  </div>

                  {/* Personal Note Preview / Inline Editor */}
                  {isEditingNote ? (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-2.5 space-y-2">
                      <textarea
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        maxLength={500}
                        rows={3}
                        autoFocus
                        placeholder="Why did you save this repo? Record setup caveats, benchmarks, or team ideas..."
                        className="w-full text-xs leading-relaxed bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 rounded-md border border-slate-200 dark:border-slate-700 p-2 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none resize-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {noteDraft.trim().length}/500
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingNoteSlug(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveNote(item)}
                            className="px-3 py-1 text-xs font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white cursor-pointer"
                          >
                            Save Note
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : item.note ? (
                    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-2">
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                        {item.note}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEditNote(item)}
                          className="text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                        >
                          Edit note
                        </button>
                        {savedNoteSlug === item.fullName && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                            <Check className="w-3 h-3" />
                            <span>Saved</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Action Links */}
                  <div className="pt-0.5 flex flex-wrap items-center gap-3 text-xs font-medium">
                    <a
                      href={getSourceZipUrl(item.owner, item.repo, item.defaultBranch)}
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download ZIP</span>
                    </a>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEditNote(item)}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      {item.note ? (
                        <StickyNote className="w-3.5 h-3.5" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>{item.note ? 'Note' : 'Add Note'}</span>
                    </button>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <a
                      href={`https://github.com/${encodeURIComponent(item.owner)}/${encodeURIComponent(item.repo)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      <span>GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer batch & export actions */}
        {items.length > 0 && (
          <div className="p-5 border-t border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] space-y-2.5">
            <button
              type="button"
              onClick={handleDownloadBatchScript}
              className="w-full py-2.5 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>
                Download Batch Script ({exportTargetItems.length}{' '}
                {exportTargetItems.length === 1 ? 'repo' : 'repos'})
              </span>
            </button>

            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label="Export library"
            >
              <button
                type="button"
                onClick={handleExportJson}
                title={`Download ${exportTargetItems.length} ${exportTargetItems.length === 1 ? 'repository' : 'repositories'} as a JSON backup`}
                className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                {exportedFormat === 'json' ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <FileJson className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                )}
                <span>{exportedFormat === 'json' ? 'Saved JSON' : 'Export JSON'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                title={`Download ${exportTargetItems.length} ${exportTargetItems.length === 1 ? 'repository' : 'repositories'} as a Markdown list`}
                className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                {exportedFormat === 'md' ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <FileText className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                )}
                <span>{exportedFormat === 'md' ? 'Saved .md' : 'Export .md'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyMarkdown}
                title={`Copy ${exportTargetItems.length} ${exportTargetItems.length === 1 ? 'repository' : 'repositories'} as Markdown`}
                className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                {exportedFormat === 'copy-md' ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                )}
                <span>{exportedFormat === 'copy-md' ? 'Copied .md' : 'Copy .md'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleCopyBatchCommands}
                className="flex-1 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedScript ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                )}
                <span>{copiedScript ? 'Copied Script' : 'Copy Shell Script'}</span>
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="py-2 px-3 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                Clear All
              </button>
            </div>
          </div>
        )}
      </div>

      <ShareLibraryModal
        open={shareModalOpen}
        items={exportTargetItems}
        activeCollection={activeCollection}
        scopeLabel={exportScopeLabel}
        user={user}
        githubUsername={githubUsername}
        onClose={() => setShareModalOpen(false)}
        onPreviewSharedRoute={(route, url) => {
          setShareModalOpen(false);
          onClose();
          onPreviewSharedRoute(route, url);
        }}
      />
    </div>
  );
}
