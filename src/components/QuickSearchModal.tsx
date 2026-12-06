import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import type {
  AccountPrivacyMode,
  LatestReleaseSummary,
  RepoVisitRecord,
  StoreApp,
} from '../types/store';
import SearchAutocomplete from './SearchAutocomplete';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  value: string;
  onChange: (next: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectRepo: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onSelectGitiHubUser?: (username: string) => void;
  onSelectGitHubUser?: (login: string) => void;
  onClear: () => void;
  history: string[];
  onRemoveHistoryItem: (term: string) => void;
  onClearHistory: () => void;
  curatedApps: StoreApp[];
  repoVisits: Record<string, RepoVisitRecord>;
  latestReleases: Record<string, LatestReleaseSummary | null>;
  onCheckRepoReleases?: (slugs: string[]) => void;
  currentUserUid?: string | null;
  myFollowingUids?: Set<string>;
  myFollowerUids?: Set<string>;
  myOutgoingRequestUids?: Set<string>;
  followBusyUid?: string | null;
  onToggleFollowMember?: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void> | void;
  onCancelFollowRequest?: (targetUid: string) => Promise<void> | void;
  isOffline?: boolean;
}

export default function QuickSearchModal({
  open,
  onClose,
  value,
  onChange,
  onSubmitSearch,
  onSelectRepo,
  onSelectGitiHubUser,
  onSelectGitHubUser,
  onClear,
  history,
  onRemoveHistoryItem,
  onClearHistory,
  curatedApps,
  repoVisits,
  latestReleases,
  onCheckRepoReleases,
  currentUserUid = null,
  myFollowingUids,
  myFollowerUids,
  myOutgoingRequestUids,
  followBusyUid = null,
  onToggleFollowMember,
  onCancelFollowRequest,
  isOffline = false,
}: QuickSearchModalProps) {
  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const shortcutLabel = isMac ? '⌘K' : 'Ctrl K';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] sm:pt-[12vh] px-4 pb-6 bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-search-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#10141E] shadow-2xl shadow-slate-950/20 dark:shadow-black/65 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Modal Header */}
        <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="min-w-0">
            <h2
              id="quick-search-title"
              className="font-display text-sm sm:text-base font-semibold tracking-tight text-[#111318] dark:text-slate-100"
            >
              Quick Search
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Find GitiHub users (@handle), GitHub developers, curated apps, or live repositories
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Embedded Unified Search Bar & Live Autocomplete */}
        <div className="px-4 sm:px-5 pt-4 pb-2">
          <SearchAutocomplete
            value={value}
            onChange={onChange}
            onSubmitSearch={(query) => {
              onClose();
              onSubmitSearch(query);
            }}
            onSelectRepo={(owner, repo, initialApp) => {
              onClose();
              onSelectRepo(owner, repo, initialApp);
            }}
            onSelectGitiHubUser={
              onSelectGitiHubUser
                ? (username) => {
                    onClose();
                    onSelectGitiHubUser(username);
                  }
                : undefined
            }
            onSelectGitHubUser={
              onSelectGitHubUser
                ? (login) => {
                    onClose();
                    onSelectGitHubUser(login);
                  }
                : undefined
            }
            onClear={onClear}
            history={history}
            onRemoveHistoryItem={onRemoveHistoryItem}
            onClearHistory={onClearHistory}
            curatedApps={curatedApps}
            repoVisits={repoVisits}
            latestReleases={latestReleases}
            onCheckRepoReleases={onCheckRepoReleases}
            currentUserUid={currentUserUid}
            myFollowingUids={myFollowingUids}
            myFollowerUids={myFollowerUids}
            myOutgoingRequestUids={myOutgoingRequestUids}
            followBusyUid={followBusyUid}
            onToggleFollowMember={onToggleFollowMember}
            onCancelFollowRequest={onCancelFollowRequest}
            isOffline={isOffline}
            autoFocus
            defaultOpen
            embedded
            onRequestClose={onClose}
          />
        </div>

        {/* Quiet Keyboard Shortcut Legend */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>@ Users</span>
            <span aria-hidden="true">·</span>
            <span>↑↓ Navigate</span>
            <span aria-hidden="true">·</span>
            <span>↵ Select</span>
            <span aria-hidden="true">·</span>
            <span>Esc Close</span>
          </div>
          <span className="shrink-0 tabular-nums">{shortcutLabel}</span>
        </div>
      </div>
    </div>
  );
}
