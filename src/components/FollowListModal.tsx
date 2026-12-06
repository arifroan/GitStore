import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Lock, Search, UserMinus, Users, X } from 'lucide-react';
import type { AccountPrivacyMode, FollowRequestRecord, MemberFollowRecord } from '../types/store';
import { fetchProfileFollowList } from '../lib/firebase';
import { FollowActionButton } from './FollowActionButton';

export interface FollowListModalProps {
  isOpen: boolean;
  initialTab: 'followers' | 'following';
  targetUid: string;
  targetUsername: string;
  targetDisplayName: string;
  targetAccountPrivacy?: AccountPrivacyMode;
  followersCount?: number;
  followingCount?: number;
  currentUserUid?: string | null;
  myFollowingList: MemberFollowRecord[];
  myFollowersList: MemberFollowRecord[];
  myOutgoingRequests: FollowRequestRecord[];
  busyUid?: string | null;
  onClose: () => void;
  onOpenMemberProfile: (username: string) => void;
  onToggleFollow: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void> | void;
  onCancelFollowRequest?: (targetUid: string) => Promise<void> | void;
  onRemoveFollower?: (follower: MemberFollowRecord) => Promise<void> | void;
}

export const FollowListModal: React.FC<FollowListModalProps> = ({
  isOpen,
  initialTab,
  targetUid,
  targetUsername,
  targetDisplayName,
  targetAccountPrivacy = 'public',
  followersCount,
  followingCount,
  currentUserUid,
  myFollowingList,
  myFollowersList,
  myOutgoingRequests,
  busyUid = null,
  onClose,
  onOpenMemberProfile,
  onToggleFollow,
  onCancelFollowRequest,
  onRemoveFollower,
}) => {
  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remoteFollowers, setRemoteFollowers] = useState<MemberFollowRecord[]>([]);
  const [remoteFollowing, setRemoteFollowing] = useState<MemberFollowRecord[]>([]);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  const isOwner = Boolean(currentUserUid && currentUserUid === targetUid);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setQueryText('');
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !targetUid) return;
    // Owner already has real-time live subscriptions for both followers & following
    if (isOwner) {
      setRemoteFollowers(myFollowersList);
      setRemoteFollowing(myFollowingList);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      fetchProfileFollowList(targetUid, 'followers', {
        isOwner: false,
        targetAccountPrivacy,
      }),
      fetchProfileFollowList(targetUid, 'following', {
        isOwner: false,
        targetAccountPrivacy,
      }),
    ])
      .then(([flwrs, flwing]) => {
        if (!cancelled) {
          setRemoteFollowers(flwrs);
          setRemoteFollowing(flwing);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable to load follow connections right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, targetUid, isOwner, targetAccountPrivacy, myFollowersList, myFollowingList]);

  const myFollowingUids = useMemo(
    () => new Set(myFollowingList.map((f) => f.targetUid)),
    [myFollowingList]
  );
  const myFollowerUids = useMemo(
    () => new Set(myFollowersList.map((f) => f.followerUid)),
    [myFollowersList]
  );
  const myOutgoingUids = useMemo(
    () => new Set(myOutgoingRequests.map((r) => r.targetUid)),
    [myOutgoingRequests]
  );

  const displayedFollowers = isOwner ? myFollowersList : remoteFollowers;
  const displayedFollowing = isOwner ? myFollowingList : remoteFollowing;

  const resolvedFollowersCount = isOwner
    ? myFollowersList.length
    : Math.max(followersCount ?? 0, remoteFollowers.length);
  const resolvedFollowingCount = isOwner
    ? myFollowingList.length
    : Math.max(followingCount ?? 0, remoteFollowing.length);

  const activeItems = activeTab === 'followers' ? displayedFollowers : displayedFollowing;

  const filteredItems = useMemo(() => {
    const q = queryText.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return activeItems;
    return activeItems.filter((item) => {
      const name =
        activeTab === 'followers'
          ? (item.followerDisplayName || item.followerUsername || '').toLowerCase()
          : (item.targetDisplayName || item.targetUsername || '').toLowerCase();
      const handle =
        activeTab === 'followers'
          ? (item.followerUsername || '').toLowerCase()
          : (item.targetUsername || '').toLowerCase();
      return name.includes(q) || handle.includes(q);
    });
  }, [activeItems, activeTab, queryText]);

  if (!isOpen) return null;

  const handleRemove = async (record: MemberFollowRecord) => {
    if (!onRemoveFollower) return;
    setRemovingUid(record.followerUid);
    try {
      await onRemoveFollower(record);
    } finally {
      setRemovingUid(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${targetDisplayName} followers and following`}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#111520] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {targetDisplayName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
              @{targetUsername}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1018]">
          <button
            type="button"
            onClick={() => setActiveTab('followers')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'followers'
                ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-white bg-white dark:bg-[#111520]'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Followers</span>
            <span className="tabular-nums text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {resolvedFollowersCount.toLocaleString()}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('following')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'following'
                ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-white bg-white dark:bg-[#111520]'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Following</span>
            <span className="tabular-nums text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {resolvedFollowingCount.toLocaleString()}
            </span>
          </button>
        </div>

        {/* Search input */}
        <div className="p-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={`Filter ${activeTab} by name or @username...`}
              className="w-full h-9 pl-8 pr-8 rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* List body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Loading {activeTab}...</span>
            </div>
          ) : error ? (
            <div className="py-10 px-5 text-center text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : !isOwner && activeTab === 'followers' && targetAccountPrivacy === 'private' ? (
            <div className="py-12 px-6 text-center">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 mx-auto mb-3 flex items-center justify-center text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Private followers list
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Only @{targetUsername} can inspect their full followers directory.
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 mx-auto mb-3 flex items-center justify-center text-slate-400">
                <Users className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {queryText
                  ? `No ${activeTab} match "${queryText}"`
                  : activeTab === 'followers'
                    ? 'No followers yet'
                    : 'Not following anyone yet'}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const personUid =
                activeTab === 'followers' ? item.followerUid : item.targetUid;
              const personUsername =
                activeTab === 'followers' ? item.followerUsername : item.targetUsername;
              const personDisplayName =
                activeTab === 'followers'
                  ? item.followerDisplayName ||
                    (item.followerUsername ? `@${item.followerUsername}` : 'GitiHub Member')
                  : item.targetDisplayName || `@${item.targetUsername}`;
              const personAvatar =
                activeTab === 'followers' ? item.followerAvatarUrl : item.targetAvatarUrl;
              const personPrivacy: AccountPrivacyMode =
                activeTab === 'following' ? item.targetAccountPrivacy ?? 'public' : 'public';

              const isMe = Boolean(currentUserUid && currentUserUid === personUid);
              const iFollow = myFollowingUids.has(personUid);
              const followsMe = myFollowerUids.has(personUid);
              const isReq = myOutgoingUids.has(personUid);
              const initials = personDisplayName.slice(0, 2).toUpperCase();

              return (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <button
                    type="button"
                    disabled={!personUsername}
                    onClick={() => {
                      if (personUsername) {
                        onClose();
                        onOpenMemberProfile(personUsername);
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 text-left group disabled:cursor-default"
                  >
                    {personAvatar ? (
                      <img
                        src={personAvatar}
                        alt={personDisplayName}
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {personDisplayName}
                        </span>
                        {followsMe && !isMe && (
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded shrink-0">
                            Follows you
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {personUsername ? `@${personUsername}` : 'GitiHub member'}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isMe && personUsername && (
                      <FollowActionButton
                        size="xs"
                        isFollowing={iFollow}
                        isRequested={isReq}
                        followsYou={followsMe}
                        targetAccountPrivacy={personPrivacy}
                        busy={busyUid === personUid}
                        onFollowToggle={(e) => {
                          e.stopPropagation();
                          void onToggleFollow({
                            targetUid: personUid,
                            targetUsername: personUsername,
                            targetDisplayName: personDisplayName,
                            targetAvatarUrl: personAvatar,
                            targetAccountPrivacy: personPrivacy,
                          });
                        }}
                        onCancelRequest={
                          onCancelFollowRequest
                            ? (e) => {
                                e.stopPropagation();
                                void onCancelFollowRequest(personUid);
                              }
                            : undefined
                        }
                      />
                    )}
                    {isOwner && activeTab === 'followers' && onRemoveFollower && (
                      <button
                        type="button"
                        disabled={removingUid === item.followerUid}
                        onClick={() => void handleRemove(item)}
                        title="Remove follower"
                        className="h-7 px-2 rounded-md text-[11px] font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700/80 hover:border-red-200 dark:hover:border-red-500/30 transition-colors inline-flex items-center gap-1"
                      >
                        {removingUid === item.followerUid ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <>
                            <UserMinus className="w-3 h-3" />
                            <span>Remove</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
