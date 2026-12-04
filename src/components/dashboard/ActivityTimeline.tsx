import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  MessageSquare,
  RefreshCw,
  Share2,
  Star,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PublishedShareSummary, UserCommunityActivityItem } from '../../types/store';
import {
  fetchUserPublishedShares,
  revokeSharedLibrary,
  revokeSharedRepo,
} from '../../lib/firebase';
import {
  parseRepoShareRouteFromSearch,
  parseShareRouteFromSearch,
  type ActiveShareRoute,
} from '../../lib/libraryShare';
import { formatRelativeDate } from '../../lib/githubApi';
import { splitRepoFullName } from './types';

interface ActivityTimelineProps {
  user: User;
  canCloudWrite: boolean;
  communityActivity: UserCommunityActivityItem[];
  onPreviewSharedRoute: (route: ActiveShareRoute, url: string) => void;
  onOpenSharedRepoShareId: (shareId: string, shareUrl: string) => void;
  onInspectRepo: (owner: string, repo: string) => void;
  onRemoveUpvote: (owner: string, repo: string) => Promise<void>;
  onDeleteReview: (owner: string, repo: string) => Promise<void>;
}

export default function ActivityTimeline({
  user,
  canCloudWrite,
  communityActivity,
  onPreviewSharedRoute,
  onOpenSharedRepoShareId,
  onInspectRepo,
  onRemoveUpvote,
  onDeleteReview,
}: ActivityTimelineProps) {
  // Published Share Links Manager
  const [shares, setShares] = useState<PublishedShareSummary[]>([]);
  const [sharesLoading, setSharesLoading] = useState(false);
  const [sharesError, setSharesError] = useState<string | null>(null);
  const [sharesFilter, setSharesFilter] = useState<'all' | 'library' | 'repo'>('all');
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [confirmRevokeKey, setConfirmRevokeKey] = useState<string | null>(null);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);

  // Community Activity Log
  const [activityFilter, setActivityFilter] = useState<'all' | 'review' | 'upvote'>('all');
  const [confirmDeleteActivityKey, setConfirmDeleteActivityKey] = useState<string | null>(null);
  const [busyActivityKey, setBusyActivityKey] = useState<string | null>(null);
  const [activityNotice, setActivityNotice] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    if (!canCloudWrite) {
      setShares([]);
      return;
    }
    setSharesLoading(true);
    setSharesError(null);
    try {
      const result = await fetchUserPublishedShares(user);
      setShares(result);
    } catch (err) {
      setSharesError(err instanceof Error ? err.message : 'Unable to load published share links.');
    } finally {
      setSharesLoading(false);
    }
  }, [canCloudWrite, user]);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

  const filteredShares = useMemo(() => {
    if (sharesFilter === 'all') return shares;
    return shares.filter((s) => s.kind === sharesFilter);
  }, [shares, sharesFilter]);

  const filteredActivity = useMemo(() => {
    if (activityFilter === 'all') return communityActivity;
    return communityActivity.filter((a) => a.kind === activityFilter);
  }, [communityActivity, activityFilter]);

  const handleCopyShareUrl = async (share: PublishedShareSummary) => {
    try {
      await navigator.clipboard.writeText(share.url);
      setCopiedShareId(`${share.kind}:${share.id}`);
      window.setTimeout(() => setCopiedShareId(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handlePreviewShare = (share: PublishedShareSummary) => {
    try {
      const parsedUrl = new URL(share.url);
      if (share.kind === 'repo') {
        const parsed = parseRepoShareRouteFromSearch(parsedUrl.search);
        const repoId = parsed?.kind === 'cloud' ? parsed.shareId : share.id;
        onOpenSharedRepoShareId(repoId, share.url);
        return;
      }
      const route = parseShareRouteFromSearch(parsedUrl.search);
      if (route) {
        onPreviewSharedRoute(route, share.url);
      }
    } catch {
      if (share.kind === 'repo') {
        onOpenSharedRepoShareId(share.id, share.url);
      }
    }
  };

  const handleRevokeShare = async (share: PublishedShareSummary) => {
    const key = `${share.kind}:${share.id}`;
    setRevokingKey(key);
    setSharesError(null);
    try {
      if (share.kind === 'library') {
        await revokeSharedLibrary(user, share.id);
      } else {
        await revokeSharedRepo(user, share.id);
      }
      setShares((prev) => prev.filter((s) => !(s.kind === share.kind && s.id === share.id)));
      setConfirmRevokeKey(null);
    } catch (err) {
      setSharesError(err instanceof Error ? err.message : 'Unable to revoke share link.');
    } finally {
      setRevokingKey(null);
    }
  };

  const handleDeleteActivity = async (item: UserCommunityActivityItem) => {
    const parsed = splitRepoFullName(item.fullName);
    if (!parsed) return;
    setBusyActivityKey(item.activityKey);
    setActivityNotice(null);
    try {
      if (item.kind === 'review') {
        await onDeleteReview(parsed.owner, parsed.repo);
        setActivityNotice(`Deleted review for ${item.fullName}.`);
      } else {
        await onRemoveUpvote(parsed.owner, parsed.repo);
        setActivityNotice(`Removed upvote for ${item.fullName}.`);
      }
      setConfirmDeleteActivityKey(null);
    } finally {
      setBusyActivityKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Published Share Links Manager */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Share2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Published Cloud Share Links
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Preview, copy, or revoke permanent shared library and repository finding URLs.
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: `All (${shares.length})` },
                  {
                    id: 'library',
                    label: `Libraries (${shares.filter((s) => s.kind === 'library').length})`,
                  },
                  {
                    id: 'repo',
                    label: `Repos (${shares.filter((s) => s.kind === 'repo').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSharesFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    sharesFilter === tab.id
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={sharesLoading || !canCloudWrite}
              onClick={() => void loadShares()}
              aria-label="Refresh published shares"
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sharesLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {!canCloudWrite ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Verify your email address to publish and manage cloud-hosted share links.
          </div>
        ) : sharesError ? (
          <div className="p-5 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{sharesError}</span>
            <button
              type="button"
              onClick={() => void loadShares()}
              className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 font-semibold cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        ) : sharesLoading ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Loading published share links…
          </div>
        ) : filteredShares.length === 0 ? (
          <div className="p-6 text-center">
            <Link2 className="h-7 w-7 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              No active cloud share links
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Share a collection or copy a shareable repository link to manage it here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredShares.map((share) => {
              const key = `${share.kind}:${share.id}`;
              const isRevoking = revokingKey === key;
              return (
                <li
                  key={key}
                  className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                        {share.kind === 'library' ? 'Collection' : 'Repo Link'}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {share.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {share.subtitle} · Created {formatRelativeDate(share.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePreviewShare(share)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyShareUrl(share)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {copiedShareId === key ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {confirmRevokeKey === key ? (
                      <>
                        <button
                          type="button"
                          disabled={isRevoking}
                          onClick={() => void handleRevokeShare(share)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {isRevoking ? 'Revoking…' : 'Confirm Revoke'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeKey(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeKey(key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Community Activity Timeline */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Community Activity Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              All repository upvotes and community reviews authored under your account.
            </p>
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: `All (${communityActivity.length})` },
                {
                  id: 'review',
                  label: `Reviews (${communityActivity.filter((a) => a.kind === 'review').length})`,
                },
                {
                  id: 'upvote',
                  label: `Upvotes (${communityActivity.filter((a) => a.kind === 'upvote').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivityFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activityFilter === tab.id
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activityNotice && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {activityNotice}
          </div>
        )}

        {filteredActivity.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No community activity entries found for this filter.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredActivity.map((entry) => {
              const parsed = splitRepoFullName(entry.fullName);
              const isBusy = busyActivityKey === entry.activityKey;
              return (
                <li
                  key={entry.activityKey}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="mt-0.5 shrink-0">
                      {entry.kind === 'review' ? (
                        <MessageSquare className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <ThumbsUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        {parsed ? (
                          <button
                            type="button"
                            onClick={() => onInspectRepo(parsed.owner, parsed.repo)}
                            className="text-sm font-semibold font-mono text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
                          >
                            {entry.fullName}
                          </button>
                        ) : (
                          <span className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
                            {entry.fullName}
                          </span>
                        )}
                        {entry.kind === 'review' &&
                          typeof entry.rating === 'number' &&
                          entry.rating > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                              <Star className="h-3 w-3 fill-current" />
                              {entry.rating}/5
                            </span>
                          )}
                      </div>
                      {entry.kind === 'review' && entry.body ? (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {entry.body}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Upvoted repository
                        </p>
                      )}
                      <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                        {formatRelativeDate(entry.updatedAt || entry.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {confirmDeleteActivityKey === entry.activityKey ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteActivity(entry)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy
                            ? 'Removing…'
                            : entry.kind === 'review'
                              ? 'Delete Review'
                              : 'Remove Upvote'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteActivityKey(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteActivityKey(entry.activityKey)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{entry.kind === 'review' ? 'Delete' : 'Remove'}</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
