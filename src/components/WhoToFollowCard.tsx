import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Lock, Sparkles, X } from 'lucide-react';
import type {
  AccountPrivacyMode,
  FollowRequestRecord,
  MemberFollowRecord,
  PublicCuratorProfileData,
} from '../types/store';
import { fetchDirectoryMembers } from '../lib/firebase';
import { FollowActionButton } from './FollowActionButton';

export interface WhoToFollowCardProps {
  currentUserUid?: string | null;
  preferredStack?: string[];
  myFollowingList: MemberFollowRecord[];
  myFollowersList: MemberFollowRecord[];
  myOutgoingRequests: FollowRequestRecord[];
  busyUid?: string | null;
  excludeUids?: string[];
  maxItems?: number;
  title?: string;
  onOpenMemberProfile: (username: string) => void;
  onOpenDirectory?: () => void;
  onToggleFollow: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void> | void;
  onCancelFollowRequest?: (targetUid: string) => Promise<void> | void;
}

const DISMISSED_KEY = 'gitihub_dismissed_who_to_follow_v1';

export const WhoToFollowCard: React.FC<WhoToFollowCardProps> = ({
  currentUserUid,
  preferredStack = [],
  myFollowingList,
  myFollowersList,
  myOutgoingRequests,
  busyUid = null,
  excludeUids = [],
  maxItems = 5,
  title = 'Who to follow',
  onOpenMemberProfile,
  onOpenDirectory,
  onToggleFollow,
  onCancelFollowRequest,
}) => {
  const [members, setMembers] = useState<PublicCuratorProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem(DISMISSED_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let cancelled = false;
    fetchDirectoryMembers(40)
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const followingSet = useMemo(
    () => new Set(myFollowingList.map((f) => f.targetUid)),
    [myFollowingList]
  );
  const followerMap = useMemo(() => {
    const m = new Map<string, MemberFollowRecord>();
    for (const f of myFollowersList) {
      m.set(f.followerUid, f);
    }
    return m;
  }, [myFollowersList]);
  const outgoingSet = useMemo(
    () => new Set(myOutgoingRequests.map((r) => r.targetUid)),
    [myOutgoingRequests]
  );
  const excludeSet = useMemo(
    () => new Set([...excludeUids, ...dismissed]),
    [excludeUids, dismissed]
  );

  const stackSet = useMemo(
    () => new Set(preferredStack.map((s) => s.toLowerCase())),
    [preferredStack]
  );

  const suggestions = useMemo(() => {
    return members
      .filter((m) => {
        if (currentUserUid && m.ownerUid === currentUserUid) return false;
        if (followingSet.has(m.ownerUid)) return false;
        if (excludeSet.has(m.ownerUid)) return false;
        return Boolean(m.slug && m.ownerUid);
      })
      .map((member) => {
        const followsYou = followerMap.has(member.ownerUid);
        const sharedStack = member.preferredStack.filter((t) => stackSet.has(t.toLowerCase()));
        const score =
          (followsYou ? 120 : 0) +
          sharedStack.length * 30 +
          (member.isVerified ? 25 : 0) +
          Math.min(50, (member.followersCount ?? 0) * 3) +
          Math.min(40, Math.floor((member.reputationPoints ?? 0) / 30));

        let reason = member.role || member.headline || `${member.membershipLevel} on GitiHub`;
        if (followsYou) {
          reason = 'Follows you';
        } else if (sharedStack.length > 0) {
          reason = `Shared stack: ${sharedStack.slice(0, 2).join(', ')}`;
        } else if ((member.followersCount ?? 0) > 0) {
          reason = `${member.followersCount} ${member.followersCount === 1 ? 'follower' : 'followers'} on GitiHub`;
        }

        return { member, score, followsYou, reason };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, maxItems);
  }, [members, currentUserUid, followingSet, excludeSet, followerMap, stackSet, maxItems]);

  const handleDismiss = (uid: string) => {
    setDismissed((prev) => {
      const next = [...prev, uid];
      try {
        sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  if (loading || suggestions.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white tracking-tight">
            {title}
          </h3>
        </div>
        {onOpenDirectory && (
          <button
            type="button"
            onClick={onOpenDirectory}
            className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Browse all
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {suggestions.map(({ member, followsYou, reason }) => {
          const isReq = outgoingSet.has(member.ownerUid);
          const initials = member.displayName.slice(0, 2).toUpperCase();
          return (
            <div
              key={member.slug}
              className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors group"
            >
              <button
                type="button"
                onClick={() => onOpenMemberProfile(member.slug)}
                className="flex items-center gap-2.5 min-w-0 text-left flex-1"
              >
                {member.avatarUrl ? (
                  <img
                    src={member.avatarUrl}
                    alt={member.displayName}
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {member.displayName}
                    </span>
                    {member.isVerified && (
                      <BadgeCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                    {member.accountPrivacy === 'private' && (
                      <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <span className="font-mono">@{member.slug}</span>
                    <span className="mx-1 text-slate-300 dark:text-slate-600">·</span>
                    <span>{reason}</span>
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <FollowActionButton
                  size="xs"
                  isFollowing={false}
                  isRequested={isReq}
                  followsYou={followsYou}
                  targetAccountPrivacy={member.accountPrivacy}
                  busy={busyUid === member.ownerUid}
                  onFollowToggle={(e) => {
                    e.stopPropagation();
                    void onToggleFollow({
                      targetUid: member.ownerUid,
                      targetUsername: member.slug,
                      targetDisplayName: member.displayName,
                      targetAvatarUrl: member.avatarUrl,
                      targetAccountPrivacy: member.accountPrivacy,
                    });
                  }}
                  onCancelRequest={
                    onCancelFollowRequest
                      ? (e) => {
                          e.stopPropagation();
                          void onCancelFollowRequest(member.ownerUid);
                        }
                      : undefined
                  }
                />
                <button
                  type="button"
                  onClick={() => handleDismiss(member.ownerUid)}
                  aria-label={`Dismiss @${member.slug}`}
                  className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
