import { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  FolderPlus,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Star,
  StickyNote,
  Tag,
  Trash2,
  Unlink,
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
import {
  buildBatchCloneScript,
  formatCompactNumber,
  formatRelativeDate,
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
import ShareLibraryModal from './ShareLibraryModal';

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
  onOpenAuth: () => void;
  onSignOut: () => void;
  onSendVerification: () => void;
  onRefreshAuth: () => void;
  onRemove: (fullName: string) => void;
  onClearAll: () => void;
  onInspect: (owner: string, repo: string) => void;
  onCreateCollection: (name: string, color: CollectionColor) => void;
  onUpdateCollection: (id: string, name: string, color: CollectionColor) => void;
  onDeleteCollection: (id: string) => void;
  onUpdateItemCuration: (
    fullName: string,
    patch: { collectionId?: string | null; note?: string; tags?: string[] }
  ) => void;
  onConnectOrganization: (options: {
    orgInput: string;
    targetCollectionId: string | 'auto';
    includeForks: boolean;
    includeArchived: boolean;
  }) => Promise<OrgSyncOutcome>;
  onSyncOrganization: (org: ConnectedOrganization) => Promise<OrgSyncOutcome>;
  onDisconnectOrganization: (orgId: string) => void;
  onEnableAutoImportStars: (usernameInput: string) => Promise<StarsSyncOutcome>;
  onDisableAutoImportStars: () => void;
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
  onConnectOrganization,
  onSyncOrganization,
  onDisconnectOrganization,
  onEnableAutoImportStars,
  onDisableAutoImportStars,
  onSyncGitHubStars,
  onPreviewSharedRoute,
}: LibraryDrawerProps) {
  const [copiedScript, setCopiedScript] = useState(false);
  const [exportedFormat, setExportedFormat] = useState<'json' | 'md' | 'copy-md' | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [drawerQuery, setDrawerQuery] = useState('');

  // GitHub Stars auto-import UI state
  const [starsFormOpen, setStarsFormOpen] = useState(false);
  const [starsUsernameInput, setStarsUsernameInput] = useState('');
  const [starsLocalError, setStarsLocalError] = useState<string | null>(null);
  const [starsNotice, setStarsNotice] = useState<string | null>(null);

  // GitHub Organization connection & sync state
  const [connectingOrgFormOpen, setConnectingOrgFormOpen] = useState(false);
  const [orgInput, setOrgInput] = useState('');
  const [orgTargetColId, setOrgTargetColId] = useState<string>('auto');
  const [orgIncludeForks, setOrgIncludeForks] = useState(false);
  const [orgIncludeArchived, setOrgIncludeArchived] = useState(false);
  const [orgSubmitting, setOrgSubmitting] = useState(false);
  const [syncingOrgId, setSyncingOrgId] = useState<string | null>(null);
  const [confirmDisconnectOrgId, setConfirmDisconnectOrgId] = useState<string | null>(null);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [orgNotice, setOrgNotice] = useState<string | null>(null);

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

  const myStarsCollection = useMemo(() => {
    if (starsSyncConfig.collectionId) {
      const byId = collections.find((c) => c.id === starsSyncConfig.collectionId);
      if (byId) return byId;
    }
    return (
      collections.find((c) => c.name.trim().toLowerCase() === 'my stars') ?? null
    );
  }, [collections, starsSyncConfig.collectionId]);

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
    return items.filter((item) => {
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
    onUpdateCollection(editingColId, trimmed.slice(0, 40), editColColor);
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

  const handleConnectOrgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgInput.trim() || orgSubmitting) return;
    setOrgSubmitting(true);
    setOrgError(null);
    setOrgNotice(null);

    try {
      const outcome = await onConnectOrganization({
        orgInput,
        targetCollectionId: orgTargetColId,
        includeForks: orgIncludeForks,
        includeArchived: orgIncludeArchived,
      });
      setOrgInput('');
      setConnectingOrgFormOpen(false);
      setSelectedFilter(outcome.org.collectionId);
      const totalProcessed = outcome.addedCount + outcome.updatedCount;
      const summaryParts = [];
      if (outcome.addedCount > 0) summaryParts.push(`+${outcome.addedCount} imported`);
      if (outcome.updatedCount > 0) summaryParts.push(`${outcome.updatedCount} refreshed`);
      const detail =
        totalProcessed === 0
          ? `Connected @${outcome.org.login} (no public repos matched current filters).`
          : `Connected @${outcome.org.login} into "${outcome.collectionName}" (${summaryParts.join(', ')}${outcome.truncated ? ', top 100 by stars' : ''}).`;
      setOrgNotice(detail);
    } catch (err) {
      setOrgError(
        err instanceof Error
          ? err.message
          : 'Unable to connect this GitHub organization right now.'
      );
    } finally {
      setOrgSubmitting(false);
    }
  };

  const handleSyncOrgClick = async (org: ConnectedOrganization) => {
    if (syncingOrgId) return;
    setSyncingOrgId(org.id);
    setOrgError(null);
    setOrgNotice(null);

    try {
      const outcome = await onSyncOrganization(org);
      const summaryParts = [];
      if (outcome.addedCount > 0) summaryParts.push(`+${outcome.addedCount} new`);
      if (outcome.updatedCount > 0) summaryParts.push(`${outcome.updatedCount} updated`);
      setOrgNotice(
        summaryParts.length > 0
          ? `Synced @${outcome.org.login}: ${summaryParts.join(', ')} in "${outcome.collectionName}".`
          : `@${outcome.org.login} is up to date.`
      );
    } catch (err) {
      setOrgError(
        err instanceof Error
          ? err.message
          : `Unable to sync @${org.login} right now.`
      );
    } finally {
      setSyncingOrgId(null);
    }
  };

  const myStarsCount = myStarsCollection
    ? (collectionCounts.counts.get(myStarsCollection.id) ?? 0)
    : 0;

  const activeStarsUsername = starsSyncConfig.username || githubUsername || null;
  const visibleStarsError = starsLocalError || starsSyncError;

  const formatStarsOutcomeMessage = (outcome: StarsSyncOutcome): string => {
    if (outcome.totalFetched === 0) {
      return `Enabled auto-import for @${outcome.username}. No public starred repositories found yet.`;
    }
    const parts: string[] = [];
    if (outcome.addedCount > 0) parts.push(`+${outcome.addedCount} imported`);
    if (outcome.updatedCount > 0) parts.push(`${outcome.updatedCount} refreshed`);
    const summary = parts.length > 0 ? parts.join(', ') : 'up to date';
    return `Synced @${outcome.username}'s stars into "${outcome.collectionName}" (${summary}${outcome.truncated ? ', latest 100 stars' : ''}).`;
  };

  const handleToggleAutoImportStars = async () => {
    if (starsSyncing) return;
    setStarsLocalError(null);
    setStarsNotice(null);

    if (starsSyncConfig.enabled) {
      onDisableAutoImportStars();
      setStarsFormOpen(false);
      setStarsNotice('Auto-import paused. Your "My Stars" collection remains saved.');
      return;
    }

    if (activeStarsUsername) {
      try {
        const outcome = await onEnableAutoImportStars(activeStarsUsername);
        setStarsFormOpen(false);
        setSelectedFilter(outcome.collectionId);
        setStarsNotice(formatStarsOutcomeMessage(outcome));
      } catch (err) {
        setStarsLocalError(
          err instanceof Error
            ? err.message
            : 'Unable to enable GitHub Stars auto-import right now.'
        );
      }
      return;
    }

    setStarsUsernameInput('');
    setStarsFormOpen(true);
  };

  const handleStarsFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!starsUsernameInput.trim() || starsSyncing) return;
    setStarsLocalError(null);
    setStarsNotice(null);

    try {
      const outcome = await onEnableAutoImportStars(starsUsernameInput);
      setStarsFormOpen(false);
      setStarsUsernameInput('');
      setSelectedFilter(outcome.collectionId);
      setStarsNotice(formatStarsOutcomeMessage(outcome));
    } catch (err) {
      setStarsLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to import starred repositories for this username.'
      );
    }
  };

  const handleManualStarsSync = async () => {
    if (starsSyncing || !activeStarsUsername) return;
    setStarsLocalError(null);
    setStarsNotice(null);
    try {
      const outcome = await onSyncGitHubStars(activeStarsUsername);
      setStarsNotice(formatStarsOutcomeMessage(outcome));
    } catch (err) {
      setStarsLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh GitHub starred repositories right now.'
      );
    }
  };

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
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="library-drawer-title"
              className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100 truncate"
            >
              {githubUsername ? `@${githubUsername}'s Library` : 'Download Library'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {items.length} {items.length === 1 ? 'repository' : 'repositories'} ·{' '}
              {collections.length} {collections.length === 1 ? 'collection' : 'collections'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                title={`Generate public share URL & QR code for ${exportScopeLabel}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>Share Library</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close library"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Account & Cross-Device Cloud Sync Bar */}
        <div className="px-6 py-3.5 bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800">
          {user ? (
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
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
                    <p className="text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                      {user.displayName ||
                        (githubUsername ? `@${githubUsername}` : user.email) ||
                        'Signed-in account'}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {githubUsername && (
                        <>
                          <a
                            href={`https://github.com/${encodeURIComponent(githubUsername)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 truncate"
                          >
                            @{githubUsername}
                          </a>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="truncate">
                        {syncStatus === 'synced'
                          ? 'Collections & notes synced'
                          : syncStatus === 'syncing'
                            ? 'Syncing with cloud...'
                            : syncStatus === 'unverified'
                              ? 'Verify email to enable cloud sync'
                              : 'Cloud sync error'}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              </div>

              {syncStatus === 'unverified' && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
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
                  {(() => {
                    try {
                      const parsed = JSON.parse(syncError) as { error?: string };
                      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
                        return parsed.error;
                      }
                    } catch {
                      // Not JSON; render original message
                    }
                    return syncError;
                  })()}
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
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sign in to sync your collections, tags, and personal notes.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3.5 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}
        </div>

        {/* Optional GitHub Starred Repositories Auto-Import ("My Stars") */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#121620]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                GitHub Stars
              </span>
              {starsSyncConfig.enabled && starsSyncConfig.username && (
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate">
                  · @{starsSyncConfig.username}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                Auto-import
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={starsSyncConfig.enabled}
                aria-label="Auto-import GitHub starred repositories into My Stars collection"
                disabled={starsSyncing}
                onClick={() => void handleToggleAutoImportStars()}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#121620] disabled:opacity-55 cursor-pointer ${
                  starsSyncConfig.enabled
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] dark:border-[#2563EB] dark:bg-[#2563EB]'
                    : 'border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                    starsSyncConfig.enabled ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>

          {starsFormOpen ? (
            <form
              onSubmit={(e) => void handleStarsFormSubmit(e)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-3 space-y-2"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={starsUsernameInput}
                  onChange={(e) => {
                    setStarsUsernameInput(e.target.value);
                    if (starsLocalError) setStarsLocalError(null);
                  }}
                  placeholder="GitHub username or URL (e.g. torvalds)"
                  autoFocus
                  disabled={starsSyncing}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!starsUsernameInput.trim() || starsSyncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {starsSyncing && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>{starsSyncing ? 'Importing...' : 'Enable'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Imports your latest public stars into the "My Stars" collection.</span>
                <button
                  type="button"
                  onClick={() => {
                    setStarsFormOpen(false);
                    setStarsLocalError(null);
                  }}
                  className="font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : starsSyncConfig.enabled && starsSyncConfig.username ? (
            <div className="flex items-center justify-between gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  if (myStarsCollection) {
                    setSelectedFilter(myStarsCollection.id);
                    setEditingColId(null);
                    setConfirmDeleteColId(null);
                  }
                }}
                title={
                  myStarsCollection
                    ? `Filter library by "${myStarsCollection.name}"`
                    : 'My Stars'
                }
                className="flex items-center gap-2.5 min-w-0 text-left group/stars cursor-pointer"
              >
                <div className="w-6 h-6 rounded-md border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                  <Star className="w-3.5 h-3.5 fill-current" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-medium text-[#111318] dark:text-slate-100 group-hover/stars:text-[#1D4ED8] dark:group-hover/stars:text-[#60A5FA] transition-colors truncate">
                      {myStarsCollection?.name ?? 'My Stars'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate">
                      @{starsSyncConfig.username}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                    <span>{myStarsCount} saved</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">
                      {starsSyncing
                        ? 'Syncing stars...'
                        : starsSyncConfig.lastSyncedAt
                          ? `Synced ${formatRelativeDate(starsSyncConfig.lastSyncedAt)}`
                          : 'Auto-sync active'}
                    </span>
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={starsSyncing}
                  onClick={() => void handleManualStarsSync()}
                  aria-label={`Sync starred repositories for @${starsSyncConfig.username}`}
                  title={`Refresh starred repositories from @${starsSyncConfig.username}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${starsSyncing ? 'animate-spin' : ''}`} />
                  <span>{starsSyncing ? 'Syncing' : 'Sync'}</span>
                </button>
                <button
                  type="button"
                  disabled={starsSyncing}
                  onClick={() => {
                    setStarsUsernameInput(starsSyncConfig.username ?? '');
                    setStarsLocalError(null);
                    setStarsFormOpen(true);
                  }}
                  aria-label="Change GitHub username for starred repositories"
                  title="Change GitHub username"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <p className="leading-snug min-w-0">
                {activeStarsUsername
                  ? `Automatically keep @${activeStarsUsername}'s GitHub stars organized in "My Stars".`
                  : 'Optionally auto-import your GitHub stars into a dedicated "My Stars" collection.'}
              </p>
              {!activeStarsUsername && (
                <button
                  type="button"
                  onClick={() => {
                    setStarsUsernameInput('');
                    setStarsLocalError(null);
                    setStarsFormOpen(true);
                  }}
                  className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Connect
                </button>
              )}
            </div>
          )}

          {visibleStarsError && (
            <p
              role="alert"
              className="text-xs text-red-600 dark:text-red-400 leading-relaxed"
            >
              {visibleStarsError}
            </p>
          )}

          {starsNotice && (
            <div className="flex items-start justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
              <span>{starsNotice}</span>
              <button
                type="button"
                onClick={() => setStarsNotice(null)}
                aria-label="Dismiss GitHub Stars sync message"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Connected GitHub Organizations */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#121620]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                GitHub Organizations
              </span>
              {connectedOrganizations.length > 0 && (
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                  · {connectedOrganizations.length}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setConnectingOrgFormOpen((prev) => !prev);
                setOrgError(null);
                setConfirmDisconnectOrgId(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{connectingOrgFormOpen ? 'Cancel' : 'Connect Org'}</span>
            </button>
          </div>

          {connectingOrgFormOpen && (
            <form
              onSubmit={(e) => void handleConnectOrgSubmit(e)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={orgInput}
                  onChange={(e) => {
                    setOrgInput(e.target.value);
                    if (orgError) setOrgError(null);
                  }}
                  placeholder="Org handle or URL (e.g. vercel, supabase)"
                  autoFocus
                  disabled={orgSubmitting}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!orgInput.trim() || orgSubmitting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {orgSubmitting && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>{orgSubmitting ? 'Importing...' : 'Connect'}</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 min-w-0">
                  <span className="shrink-0 text-slate-500 dark:text-slate-400">Import into:</span>
                  <select
                    aria-label="Target collection for organization repositories"
                    value={orgTargetColId}
                    onChange={(e) => setOrgTargetColId(e.target.value)}
                    disabled={orgSubmitting}
                    className="flex-1 min-w-0 max-w-[200px] px-2 py-1 text-[11px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
                  >
                    <option value="auto">Auto-create org collection</option>
                    {collections.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={orgIncludeForks}
                      onChange={(e) => setOrgIncludeForks(e.target.checked)}
                      disabled={orgSubmitting}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                    />
                    <span>Forks</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={orgIncludeArchived}
                      onChange={(e) => setOrgIncludeArchived(e.target.checked)}
                      disabled={orgSubmitting}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                    />
                    <span>Archived</span>
                  </label>
                </div>
              </div>
            </form>
          )}

          {orgError && (
            <p
              role="alert"
              className="text-xs text-red-600 dark:text-red-400 leading-relaxed"
            >
              {orgError}
            </p>
          )}

          {orgNotice && (
            <div className="flex items-start justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
              <span>{orgNotice}</span>
              <button
                type="button"
                onClick={() => setOrgNotice(null)}
                aria-label="Dismiss organization sync message"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {connectedOrganizations.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-36 overflow-y-auto">
              {connectedOrganizations.map((org) => {
                const linkedCollection = collections.find((c) => c.id === org.collectionId);
                const trackedCount = items.filter(
                  (i) => i.owner.toLowerCase() === org.login.toLowerCase()
                ).length;
                const safeAvatarUrl = toSafeExternalUrl(org.avatarUrl);
                const isSyncing = syncingOrgId === org.id;
                const confirmingDisconnect = confirmDisconnectOrgId === org.id;

                return (
                  <div
                    key={org.id}
                    className="py-2 first:pt-0.5 last:pb-0 flex items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (linkedCollection) {
                          setSelectedFilter(linkedCollection.id);
                          setEditingColId(null);
                          setConfirmDeleteColId(null);
                        }
                      }}
                      title={
                        linkedCollection
                          ? `Filter library by "${linkedCollection.name}"`
                          : `@${org.login}`
                      }
                      className="flex items-center gap-2.5 min-w-0 text-left group/org cursor-pointer"
                    >
                      {safeAvatarUrl ? (
                        <img
                          src={safeAvatarUrl}
                          alt={`${org.name} organization avatar`}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                          <Building2 className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-medium text-[#111318] dark:text-slate-100 group-hover/org:text-[#1D4ED8] dark:group-hover/org:text-[#60A5FA] transition-colors truncate">
                            {org.name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate">
                            @{org.login}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                          <span>{trackedCount} tracked</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            Synced {formatRelativeDate(org.lastSyncedAt)}
                          </span>
                        </div>
                      </div>
                    </button>

                    {confirmingDisconnect ? (
                      <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            onDisconnectOrganization(org.id);
                            setConfirmDisconnectOrgId(null);
                          }}
                          className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-medium whitespace-nowrap cursor-pointer"
                        >
                          Disconnect
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnectOrgId(null)}
                          className="px-1.5 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(syncingOrgId)}
                          onClick={() => void handleSyncOrgClick(org)}
                          aria-label={`Sync repositories for @${org.login}`}
                          title={`Re-sync repositories from @${org.login}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`}
                          />
                          <span>{isSyncing ? 'Syncing' : 'Sync'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnectOrgId(org.id)}
                          aria-label={`Disconnect @${org.login}`}
                          title={`Disconnect @${org.login} (saved repos stay in library)`}
                          className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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

          {/* Inline Create Collection Form */}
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
              <span className="font-mono text-[11px] opacity-80">{items.length}</span>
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
              <span className="font-mono text-[11px] opacity-80">
                {collectionCounts.uncategorized}
              </span>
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
                  <span className="font-mono text-[11px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Active Collection Manage Bar (Rename / Delete) */}
          {activeCollection && (
            <div className="pt-1">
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
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    Viewing collection:{' '}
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
                  <div className="flex items-start justify-between gap-3">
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
                    <button
                      type="button"
                      onClick={() => onRemove(item.fullName)}
                      aria-label={`Remove ${item.name}`}
                      className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Metadata + Collection Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 tabular-nums">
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
