import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  LayoutGrid,
  List,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AccountPrivacyMode,
  FollowRequestRecord,
  MemberFollowRecord,
  MembershipLevel,
  PublicCuratorProfileData,
} from '../types/store';
import { fetchDirectoryMembers } from '../lib/firebase';
import ProfileCard, { toMemberCardProfile } from './ProfileCard';
import { WhoToFollowCard } from './WhoToFollowCard';

interface MemberDirectoryViewProps {
  currentUser: User | null;
  followingUids: Set<string>;
  followerUids?: Set<string>;
  outgoingRequestUids?: Set<string>;
  myFollowingList?: MemberFollowRecord[];
  myFollowersList?: MemberFollowRecord[];
  myOutgoingRequests?: FollowRequestRecord[];
  preferredStack?: string[];
  blockedUids: Set<string>;
  onBackToStore: () => void;
  onOpenProfile: (username: string) => void;
  onInspectRepo: (owner: string, repo: string) => void;
  onToggleFollow: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void>;
  onCancelFollowRequest?: (targetUid: string) => Promise<void>;
  onOpenPrivacySettings: () => void;
}

const LEVEL_FILTERS: Array<'All' | MembershipLevel> = [
  'All',
  'Legend',
  'Expert',
  'Curator',
  'Contributor',
  'Explorer',
];

const EMPTY_UID_SET = new Set<string>();

export default function MemberDirectoryView({
  currentUser,
  followingUids,
  followerUids = EMPTY_UID_SET,
  outgoingRequestUids = EMPTY_UID_SET,
  myFollowingList = [],
  myFollowersList = [],
  myOutgoingRequests = [],
  preferredStack = [],
  blockedUids,
  onBackToStore,
  onOpenProfile,
  onInspectRepo,
  onToggleFollow,
  onCancelFollowRequest,
  onOpenPrivacySettings,
}: MemberDirectoryViewProps) {
  const [members, setMembers] = useState<PublicCuratorProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'All' | MembershipLevel>('All');
  const [viewMode, setViewMode] = useState<'detailed' | 'featured'>('detailed');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchDirectoryMembers(48)
      .then((list) => {
        if (cancelled) return;
        setMembers(list);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load member directory.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@+/, '');
    return members.filter((m) => {
      if (blockedUids.has(m.ownerUid)) return false;
      if (levelFilter !== 'All' && m.membershipLevel !== levelFilter) return false;
      if (!q) return true;
      const hay = [
        m.displayName,
        m.slug,
        m.headline ?? '',
        m.bio ?? '',
        m.role ?? '',
        ...m.preferredStack,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [members, blockedUids, levelFilter, search]);

  const handleFollow = async (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => {
    setBusyUid(target.targetUid);
    try {
      await onToggleFollow(target);
    } finally {
      setBusyUid(null);
    }
  };

  const handleCancelReq = async (targetUid: string) => {
    if (!onCancelFollowRequest) return;
    setBusyUid(targetUid);
    try {
      await onCancelFollowRequest(targetUid);
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </button>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
              Member Directory
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Discover and follow open-source curators, technical reviewers, and ecosystem builders on GitiHub.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenPrivacySettings}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <span>Manage Directory Listing</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, @username, role, or stack..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-0.5 text-xs">
            {LEVEL_FILTERS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  levelFilter === lvl
                    ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#0B0E14] font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('detailed')}
              aria-label="Grid cards"
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'detailed'
                  ? 'bg-slate-100 dark:bg-slate-800 text-[#111318] dark:text-slate-100'
                  : 'text-slate-400'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('featured')}
              aria-label="Featured cards"
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'featured'
                  ? 'bg-slate-100 dark:bg-slate-800 text-[#111318] dark:text-slate-100'
                  : 'text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Who to Follow Suggestions Rail */}
      {!search.trim() && levelFilter === 'All' && (
        <div className="mt-5">
          <WhoToFollowCard
            currentUserUid={currentUser?.uid ?? null}
            preferredStack={preferredStack}
            myFollowingList={myFollowingList}
            myFollowersList={myFollowersList}
            myOutgoingRequests={myOutgoingRequests}
            busyUid={busyUid}
            maxItems={4}
            title="Who to follow on GitiHub"
            onOpenMemberProfile={onOpenProfile}
            onToggleFollow={handleFollow}
            onCancelFollowRequest={handleCancelReq}
          />
        </div>
      )}

      {/* Results */}
      <div className="mt-6">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-56 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="p-6 rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-[#121620] text-sm text-rose-600 dark:text-rose-400">
            {error}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-center">
            <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
              No listed members match your current filter.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Because GitiHub uses controlled privacy by default, members appear here only after enabling their profile and directory listing in Privacy Centre.
            </p>
          </div>
        ) : viewMode === 'detailed' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((member) => (
              <ProfileCard
                key={member.slug}
                profile={toMemberCardProfile(member)}
                variant="detailed"
                onOpenProfile={onOpenProfile}
                onInspectRepo={onInspectRepo}
                canFollow={Boolean(!currentUser || currentUser.uid !== member.ownerUid)}
                isFollowing={followingUids.has(member.ownerUid)}
                isRequested={outgoingRequestUids.has(member.ownerUid)}
                followsYou={followerUids.has(member.ownerUid)}
                accountPrivacy={member.accountPrivacy}
                followBusy={busyUid === member.ownerUid}
                onToggleFollow={() =>
                  void handleFollow({
                    targetUid: member.ownerUid,
                    targetUsername: member.slug,
                    targetDisplayName: member.displayName,
                    targetAvatarUrl: member.avatarUrl,
                    targetAccountPrivacy: member.accountPrivacy,
                  })
                }
                onCancelRequest={() => void handleCancelReq(member.ownerUid)}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((member) => (
              <ProfileCard
                key={member.slug}
                profile={toMemberCardProfile(member)}
                variant="featured"
                onOpenProfile={onOpenProfile}
                onInspectRepo={onInspectRepo}
                canFollow={Boolean(!currentUser || currentUser.uid !== member.ownerUid)}
                isFollowing={followingUids.has(member.ownerUid)}
                isRequested={outgoingRequestUids.has(member.ownerUid)}
                followsYou={followerUids.has(member.ownerUid)}
                accountPrivacy={member.accountPrivacy}
                followBusy={busyUid === member.ownerUid}
                onToggleFollow={() =>
                  void handleFollow({
                    targetUid: member.ownerUid,
                    targetUsername: member.slug,
                    targetDisplayName: member.displayName,
                    targetAvatarUrl: member.avatarUrl,
                    targetAccountPrivacy: member.accountPrivacy,
                  })
                }
                onCancelRequest={() => void handleCancelReq(member.ownerUid)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
