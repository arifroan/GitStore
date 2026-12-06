import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  BadgeCheck,
  Bookmark,
  Briefcase,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Flag,
  FolderOpen,
  Globe,
  Link2,
  Lock,
  MapPin,
  MessageSquare,
  ShieldAlert,
  Star,
  ThumbsUp,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AccountPrivacyMode,
  FollowRequestRecord,
  MemberFollowRecord,
  ModerationReportInput,
  PublicCuratorProfileData,
  PublicCuratorShowcaseRepo,
  StoreApp,
} from '../types/store';
import {
  fetchProfileFollowList,
  fetchPublicCuratorProfile,
} from '../lib/firebase';
import { buildPublicProfileAbsoluteUrl } from '../lib/profileRoutes';
import { formatCompactNumber, formatRelativeDate } from '../lib/githubApi';
import {
  getLevelAccentClass,
  MemberAvatar,
} from './ProfileCard';
import { FollowActionButton } from './FollowActionButton';
import { FollowListModal } from './FollowListModal';
import { WhoToFollowCard } from './WhoToFollowCard';

type PublicSectionId = 'overview' | 'collections' | 'reviews' | 'activity' | 'achievements';

interface PublicCuratorProfileViewProps {
  slug: string;
  currentUser?: User | null;
  savedFullNames: Set<string>;
  isFollowing?: boolean;
  isBlocked?: boolean;
  followingUids?: Set<string>;
  followerUids?: Set<string>;
  outgoingRequestUids?: Set<string>;
  myFollowingList?: MemberFollowRecord[];
  myFollowersList?: MemberFollowRecord[];
  myOutgoingRequests?: FollowRequestRecord[];
  preferredStack?: string[];
  blockedUids?: Set<string>;
  onBackToStore: () => void;
  onOpenMembers?: () => void;
  onOpenProfile?: (username: string) => void;
  onInspectRepo: (owner: string, repo: string) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleFollow?: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void>;
  onCancelFollowRequest?: (targetUid: string) => Promise<void>;
  onRemoveFollower?: (follower: MemberFollowRecord) => Promise<void>;
  onBlockMember?: (profile: PublicCuratorProfileData) => Promise<void>;
  onReportMember?: (input: ModerationReportInput) => Promise<void>;
  onEditOwnProfile?: () => void;
}

function toStoreApp(repo: PublicCuratorShowcaseRepo): StoreApp {
  const validCategories: ReadonlySet<StoreApp['category']> = new Set([
    'Developer Tools',
    'Desktop Apps',
    'AI & Local ML',
    'Creative & Media',
    'CLI & Systems',
    'Self-Hosted',
    'Web & UI Frameworks',
    'Databases & Backend',
    'Security & Privacy',
    'DevOps & Cloud',
    'Mobile & Cross-Platform',
    'Game Dev & 3D Graphics',
    'Data Science & Engineering',
    'Automation & AI Agents',
  ]);
  const category: StoreApp['category'] = validCategories.has(repo.category as StoreApp['category'])
    ? (repo.category as StoreApp['category'])
    : 'Developer Tools';

  return {
    id: repo.fullName.toLowerCase(),
    owner: repo.owner,
    repo: repo.repo,
    name: repo.name,
    tagline: repo.description || `Open-source repository ${repo.fullName}`,
    description: repo.description || `Open-source repository ${repo.fullName}`,
    category,
    platforms: ['macos', 'windows', 'linux'],
    language: repo.language || 'Multi-language',
    license: 'Open Source',
    stars: repo.stars,
    forks: 0,
    latestVersion: repo.defaultBranch || 'main',
    updatedAt: new Date().toISOString(),
    defaultBranch: repo.defaultBranch || 'main',
    coverImage: '',
  };
}

const EMPTY_UID_SET = new Set<string>();

export default function PublicCuratorProfileView({
  slug,
  currentUser = null,
  savedFullNames,
  isFollowing = false,
  isBlocked = false,
  followingUids,
  followerUids = EMPTY_UID_SET,
  outgoingRequestUids = EMPTY_UID_SET,
  myFollowingList = [],
  myFollowersList = [],
  myOutgoingRequests = [],
  preferredStack = [],
  blockedUids,
  onBackToStore,
  onOpenMembers,
  onOpenProfile,
  onInspectRepo,
  onToggleSave,
  onToggleFollow,
  onCancelFollowRequest,
  onRemoveFollower,
  onBlockMember,
  onReportMember,
  onEditOwnProfile,
}: PublicCuratorProfileViewProps) {
  const [profile, setProfile] = useState<PublicCuratorProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [activeSection, setActiveSection] = useState<PublicSectionId>('overview');
  const [followBusyUid, setFollowBusyUid] = useState<string | null>(null);

  // Follow List Modal state
  const [followModalTab, setFollowModalTab] = useState<'followers' | 'following' | null>(null);

  // Mutual connections ("Followed by @maya and 2 others")
  const [mutualFollowers, setMutualFollowers] = useState<MemberFollowRecord[]>([]);

  // Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ModerationReportInput['reason']>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const viewerUid = currentUser?.uid ?? null;
  const profileOwnerUid = profile?.ownerUid ?? null;
  const viewerFollowsLoadedProfile = Boolean(
    profileOwnerUid && (followingUids ? followingUids.has(profileOwnerUid) : isFollowing)
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPublicCuratorProfile(slug, viewerUid)
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load this public profile.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, viewerUid, viewerFollowsLoadedProfile]);

  const isOwnProfile = Boolean(currentUser && profile && currentUser.uid === profile.ownerUid);
  const effectiveFollowing = Boolean(
    profile && (followingUids ? followingUids.has(profile.ownerUid) : isFollowing)
  );
  const effectiveRequested = Boolean(profile && outgoingRequestUids.has(profile.ownerUid));
  const followsYou = Boolean(profile && !isOwnProfile && followerUids.has(profile.ownerUid));
  const effectiveBlocked = Boolean(
    profile && (blockedUids ? blockedUids.has(profile.ownerUid) : isBlocked)
  );

  // Compute mutual connections for non-private profiles when signed in
  useEffect(() => {
    if (
      !profile ||
      isOwnProfile ||
      !viewerUid ||
      myFollowingList.length === 0 ||
      profile.accountPrivacy === 'private'
    ) {
      setMutualFollowers([]);
      return;
    }

    let cancelled = false;
    const myFollowingSet = new Set(myFollowingList.map((f) => f.targetUid));
    fetchProfileFollowList(profile.ownerUid, 'followers', {
      isOwner: false,
      targetAccountPrivacy: profile.accountPrivacy ?? 'public',
    })
      .then((list) => {
        if (cancelled) return;
        const mutuals = list.filter((f) => myFollowingSet.has(f.followerUid));
        setMutualFollowers(mutuals);
      })
      .catch(() => {
        if (!cancelled) setMutualFollowers([]);
      });

    return () => {
      cancelled = true;
    };
  }, [profile, isOwnProfile, viewerUid, myFollowingList]);

  // Dynamically determine which of the 5 sections have public content
  const availableSections = useMemo<
    Array<{ id: PublicSectionId; label: string; count?: number }>
  >(() => {
    if (!profile || profile.privateContentLocked) return [];
    const list: Array<{ id: PublicSectionId; label: string; count?: number }> = [];

    const hasOverview = Boolean(
      profile.bio ||
        profile.headline ||
        profile.preferredStack.length > 0 ||
        profile.showcase.length > 0 ||
        profile.websiteUrl ||
        profile.githubUsername ||
        profile.socialLinks
    );
    if (hasOverview) {
      list.push({ id: 'overview', label: 'Overview' });
    }
    if (profile.publicCollections.length > 0) {
      list.push({
        id: 'collections',
        label: 'Collections',
        count: profile.publicCollections.length,
      });
    }
    if (profile.publicReviews.length > 0) {
      list.push({
        id: 'reviews',
        label: 'Reviews',
        count: profile.publicReviews.length,
      });
    }
    if (profile.publicActivity.length > 0) {
      list.push({
        id: 'activity',
        label: 'Activity',
        count: profile.publicActivity.length,
      });
    }
    if (profile.achievements.length > 0) {
      list.push({
        id: 'achievements',
        label: 'Achievements',
        count: profile.achievements.length,
      });
    }
    return list;
  }, [profile]);

  useEffect(() => {
    if (availableSections.length === 0) return;
    if (!availableSections.some((s) => s.id === activeSection)) {
      setActiveSection(availableSections[0].id);
    }
  }, [availableSections, activeSection]);

  const handleCopyProfileUrl = async () => {
    const url = buildPublicProfileAbsoluteUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleToggleFollowTarget = async (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => {
    if (!onToggleFollow) return;
    setFollowBusyUid(target.targetUid);
    const wasFollowingTarget = followingUids ? followingUids.has(target.targetUid) : false;
    try {
      await onToggleFollow(target);
      // Optimistically adjust live follower counter on the currently viewed public profile
      if (profile && target.targetUid === profile.ownerUid && profile.accountPrivacy !== 'private') {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                followersCount: Math.max(
                  0,
                  (prev.followersCount ?? 0) + (wasFollowingTarget ? -1 : 1)
                ),
              }
            : prev
        );
      }
    } finally {
      setFollowBusyUid(null);
    }
  };

  const handleCancelRequestTarget = async (targetUid: string) => {
    if (!onCancelFollowRequest) return;
    setFollowBusyUid(targetUid);
    try {
      await onCancelFollowRequest(targetUid);
    } finally {
      setFollowBusyUid(null);
    }
  };

  const liveFollowersCount = isOwnProfile
    ? myFollowersList.length
    : (profile?.followersCount ?? 0);
  const liveFollowingCount = isOwnProfile
    ? myFollowingList.length
    : (profile?.followingCount ?? 0);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !onReportMember) return;
    setReportSubmitting(true);
    setReportFeedback(null);
    try {
      await onReportMember({
        targetType: 'profile',
        targetId: profile.slug,
        targetOwnerUid: profile.ownerUid,
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportFeedback('Report submitted for moderation review.');
      setReportDetails('');
      window.setTimeout(() => {
        setReportOpen(false);
        setReportFeedback(null);
      }, 1400);
    } catch (err) {
      setReportFeedback(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const memberSinceLabel = useMemo(() => {
    if (!profile?.memberSince) return null;
    const d = new Date(profile.memberSince);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }, [profile?.memberSince]);

  const externalLinks = useMemo(() => {
    if (!profile) return [];
    const items: Array<{ label: string; url: string }> = [];
    if (profile.websiteUrl) {
      items.push({
        label: profile.websiteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''),
        url: profile.websiteUrl,
      });
    }
    if (profile.githubUsername) {
      items.push({
        label: `github.com/${profile.githubUsername}`,
        url: `https://github.com/${encodeURIComponent(profile.githubUsername)}`,
      });
    }
    if (profile.socialLinks?.x) {
      items.push({ label: 'X / Twitter', url: profile.socialLinks.x });
    }
    if (profile.socialLinks?.linkedin) {
      items.push({ label: 'LinkedIn', url: profile.socialLinks.linkedin });
    }
    if (profile.socialLinks?.mastodon) {
      items.push({ label: 'Mastodon', url: profile.socialLinks.mastodon });
    }
    if (profile.socialLinks?.customUrl) {
      items.push({ label: 'External Link', url: profile.socialLinks.customUrl });
    }
    return items;
  }, [profile]);

  if (loading) {
    return (
      <section className="max-w-[1080px] mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-pulse">
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="space-y-2.5 flex-1">
                <div className="h-6 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-800/70 rounded" />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (error || !profile) {
    return (
      <section className="max-w-[760px] mx-auto px-6 py-16 text-center">
        <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8">
          <h1 className="font-display text-xl font-bold text-[#111318] dark:text-slate-100">
            Profile unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {error ||
              `No public member profile exists at @${slug}. The member may have set their profile to private.`}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBackToStore}
              className="px-4 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer"
            >
              Back to GitiHub Storefront
            </button>
            {onOpenMembers && (
              <button
                type="button"
                onClick={onOpenMembers}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Browse Members
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1080px] mx-auto px-4 sm:px-6 py-8">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Storefront</span>
          </button>
          {onOpenMembers && (
            <>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <button
                type="button"
                onClick={onOpenMembers}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Members</span>
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleCopyProfileUrl()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 cursor-pointer"
        >
          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedUrl ? 'Copied /@' + profile.slug : 'Copy Profile URL'}</span>
        </button>
      </div>

      {/* Hero Identity Card */}
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="shrink-0">
                <MemberAvatar src={profile.avatarUrl} name={profile.displayName} size="xl" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100 truncate">
                    {profile.displayName}
                  </h1>
                  {profile.isVerified && (
                    <span
                      title={profile.verificationLabel || 'Verified GitiHub Account'}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]"
                    >
                      <BadgeCheck className="w-4 h-4 shrink-0" />
                    </span>
                  )}
                  {profile.accountPrivacy === 'private' && (
                    <span
                      title="Private GitiHub account"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                    </span>
                  )}
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded border leading-none ${getLevelAccentClass(
                      profile.membershipLevel
                    )}`}
                  >
                    {profile.membershipLevel}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400">
                  <span>@{profile.slug}</span>
                  {followsYou && (
                    <span className="font-sans text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 leading-none">
                      Follows you
                    </span>
                  )}
                  {memberSinceLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Joined {memberSinceLabel}
                      </span>
                    </>
                  )}
                  {profile.showStatistics !== false && typeof profile.reputationPoints === 'number' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{profile.reputationPoints} reputation</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {isOwnProfile ? (
                onEditOwnProfile && (
                  <button
                    type="button"
                    onClick={onEditOwnProfile}
                    className="px-3.5 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    Edit Profile
                  </button>
                )
              ) : (
                <>
                  {onToggleFollow && (
                    <FollowActionButton
                      size="md"
                      isFollowing={effectiveFollowing}
                      isRequested={effectiveRequested}
                      followsYou={followsYou}
                      targetAccountPrivacy={profile.accountPrivacy}
                      busy={followBusyUid === profile.ownerUid}
                      onFollowToggle={() =>
                        void handleToggleFollowTarget({
                          targetUid: profile.ownerUid,
                          targetUsername: profile.slug,
                          targetDisplayName: profile.displayName,
                          targetAvatarUrl: profile.avatarUrl,
                          targetAccountPrivacy: profile.accountPrivacy,
                        })
                      }
                      onCancelRequest={() => void handleCancelRequestTarget(profile.ownerUid)}
                    />
                  )}

                  {currentUser && onBlockMember && !effectiveBlocked && (
                    <button
                      type="button"
                      onClick={() => void onBlockMember(profile)}
                      title="Block member"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
                    >
                      <UserX className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {currentUser && onReportMember && (
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      title="Report profile"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-600 hover:border-amber-300 transition-colors cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {profile.headline && (
            <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
              {profile.headline}
            </p>
          )}

          {profile.bio && (
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
              {profile.bio}
            </p>
          )}

          {/* Metadata Strip (Role, Location, External Links) */}
          {(profile.role || profile.location || externalLinks.length > 0) && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
              {profile.role && (
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                  <span>{profile.role}</span>
                </span>
              )}
              {profile.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{profile.location}</span>
                </span>
              )}
              {externalLinks.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                >
                  {link.label.includes('github.com') ? (
                    <Globe className="w-3.5 h-3.5" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>{link.label}</span>
                  <ExternalLink className="w-3 h-3 opacity-70" />
                </a>
              ))}
            </div>
          )}

          {/* Skills / Stack */}
          {profile.preferredStack.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {profile.preferredStack.map((skill) => (
                <span
                  key={skill}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[11px] font-mono text-slate-700 dark:text-slate-300"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          {/* Live Clickable Social Counts + Portfolio Statistics Bar */}
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <button
              type="button"
              onClick={() => setFollowModalTab('followers')}
              className="hover:text-[#111318] dark:hover:text-white transition-colors cursor-pointer"
            >
              <strong className="text-[#111318] dark:text-slate-100">
                {liveFollowersCount.toLocaleString()}
              </strong>{' '}
              {liveFollowersCount === 1 ? 'follower' : 'followers'}
            </button>
            <button
              type="button"
              onClick={() => setFollowModalTab('following')}
              className="hover:text-[#111318] dark:hover:text-white transition-colors cursor-pointer"
            >
              <strong className="text-[#111318] dark:text-slate-100">
                {liveFollowingCount.toLocaleString()}
              </strong>{' '}
              following
            </button>

            {profile.showStatistics !== false && !profile.privateContentLocked && (
              <>
                {typeof profile.savedReposCount === 'number' && (
                  <span>
                    <strong className="text-[#111318] dark:text-slate-100">{profile.savedReposCount}</strong> saved apps
                  </span>
                )}
                {typeof profile.collectionsCount === 'number' && (
                  <span>
                    <strong className="text-[#111318] dark:text-slate-100">{profile.collectionsCount}</strong> public collections
                  </span>
                )}
                {typeof profile.reviewsCount === 'number' && (
                  <span>
                    <strong className="text-[#111318] dark:text-slate-100">{profile.reviewsCount}</strong> reviews
                  </span>
                )}
                {typeof profile.upvotesCount === 'number' && (
                  <span>
                    <strong className="text-[#111318] dark:text-slate-100">{profile.upvotesCount}</strong> upvotes
                  </span>
                )}
              </>
            )}
          </div>

          {/* Mutual Connections ("Followed by @maya and 2 others") */}
          {mutualFollowers.length > 0 && (
            <button
              type="button"
              onClick={() => setFollowModalTab('followers')}
              className="mt-3 inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              <span className="flex -space-x-1.5">
                {mutualFollowers.slice(0, 3).map((mf) =>
                  mf.followerAvatarUrl ? (
                    <img
                      key={mf.id}
                      src={mf.followerAvatarUrl}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover ring-2 ring-white dark:ring-[#121620]"
                    />
                  ) : (
                    <span
                      key={mf.id}
                      className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 ring-2 ring-white dark:ring-[#121620] text-[9px] font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center"
                    >
                      {(mf.followerDisplayName || mf.followerUsername || 'U')
                        .slice(0, 1)
                        .toUpperCase()}
                    </span>
                  )
                )}
              </span>
              <span>
                Followed by{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                  {mutualFollowers[0].followerUsername
                    ? `@${mutualFollowers[0].followerUsername}`
                    : mutualFollowers[0].followerDisplayName}
                </strong>
                {mutualFollowers.length === 2 && (
                  <>
                    {' '}and{' '}
                    <strong className="font-semibold text-slate-700 dark:text-slate-200">
                      {mutualFollowers[1].followerUsername
                        ? `@${mutualFollowers[1].followerUsername}`
                        : mutualFollowers[1].followerDisplayName}
                    </strong>
                  </>
                )}
                {mutualFollowers.length > 2 && (
                  <>
                    {' '}and{' '}
                    <strong className="font-semibold text-slate-700 dark:text-slate-200">
                      {mutualFollowers.length - 1} others you follow
                    </strong>
                  </>
                )}
              </span>
            </button>
          )}
        </div>

        {/* Dynamic 5-Section Tab Bar — hides sections with no available public content */}
        {availableSections.length > 0 && (
          <nav
            aria-label="Profile sections"
            className="px-5 sm:px-7 border-t border-slate-200 dark:border-slate-800 flex items-center gap-6 overflow-x-auto"
          >
            {availableSections.map((sec) => {
              const active = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'border-[#1D4ED8] dark:border-[#60A5FA] text-[#111318] dark:text-slate-100'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                  }`}
                >
                  <span>{sec.label}</span>
                  {typeof sec.count === 'number' && (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {sec.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Section Content */}
      <div className="mt-6">
        {profile.privateContentLocked ? (
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 mx-auto mb-4 flex items-center justify-center text-slate-500 dark:text-slate-400">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="font-display text-base font-bold text-[#111318] dark:text-slate-100">
              This account is private
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Follow <span className="font-mono text-slate-700 dark:text-slate-300">@{profile.slug}</span> to see their curated open-source showcase, collections, reviews, and activity once your request is approved.
            </p>
            {onToggleFollow && !isOwnProfile && (
              <div className="mt-5 flex justify-center">
                <FollowActionButton
                  size="md"
                  isFollowing={effectiveFollowing}
                  isRequested={effectiveRequested}
                  followsYou={followsYou}
                  targetAccountPrivacy={profile.accountPrivacy}
                  busy={followBusyUid === profile.ownerUid}
                  onFollowToggle={() =>
                    void handleToggleFollowTarget({
                      targetUid: profile.ownerUid,
                      targetUsername: profile.slug,
                      targetDisplayName: profile.displayName,
                      targetAvatarUrl: profile.avatarUrl,
                      targetAccountPrivacy: profile.accountPrivacy,
                    })
                  }
                  onCancelRequest={() => void handleCancelRequestTarget(profile.ownerUid)}
                />
              </div>
            )}
          </div>
        ) : availableSections.length === 0 ? (
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            This member keeps their software portfolio and activity private.
          </div>
        ) : activeSection === 'overview' ? (
          <div className="space-y-6">
            {profile.showcase.length > 0 && (
              <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                    <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                      Featured & Curated Software
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {profile.showcase.length} {profile.showcase.length === 1 ? 'app' : 'apps'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {profile.showcase.map((repo) => {
                    const isSaved = savedFullNames.has(repo.fullName.toLowerCase());
                    return (
                      <article
                        key={repo.fullName}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectRepo(repo.owner, repo.repo)}
                              className="text-left group cursor-pointer min-w-0"
                            >
                              <div className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                                {repo.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {repo.fullName}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleSave(toStoreApp(repo))}
                              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium shrink-0 cursor-pointer transition-colors ${
                                isSaved
                                  ? 'border-[#1D4ED8]/40 bg-blue-50 dark:bg-blue-950/30 text-[#1D4ED8] dark:text-[#60A5FA]'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300'
                              }`}
                            >
                              {isSaved ? 'Saved' : 'Save'}
                            </button>
                          </div>

                          {repo.description && (
                            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {repo.description}
                            </p>
                          )}

                          {repo.note && (
                            <p className="mt-2 pl-2.5 border-l-2 border-[#1D4ED8]/40 text-xs text-slate-700 dark:text-slate-300 italic">
                              &ldquo;{repo.note}&rdquo;
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>{repo.language}</span>
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3 h-3" />
                            {formatCompactNumber(repo.stars)}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Highlights for Collections / Achievements inside Overview */}
            {profile.publicCollections.length > 0 && (
              <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                    <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                      Public Software Collections
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('collections')}
                    className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    View all ({profile.publicCollections.length})
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {profile.publicCollections.slice(0, 2).map((col) => (
                    <div
                      key={col.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                          {col.name}
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {col.itemCount} apps
                        </span>
                      </div>
                      {col.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {col.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : activeSection === 'collections' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.publicCollections.map((col) => (
              <article
                key={col.id}
                className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                      {col.name}
                    </h3>
                    {col.description && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {col.description}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                    {col.itemCount} {col.itemCount === 1 ? 'repo' : 'repos'}
                  </span>
                </div>

                {col.repos.length > 0 && (
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {col.repos.map((r) => (
                      <button
                        key={r.fullName}
                        type="button"
                        onClick={() => onInspectRepo(r.owner, r.repo)}
                        className="w-full py-2 flex items-center justify-between gap-2 text-left hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-medium text-[#111318] dark:text-slate-200 block truncate">
                            {r.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 truncate block">
                            {r.fullName}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                          ★ {formatCompactNumber(r.stars)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : activeSection === 'reviews' ? (
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {profile.publicReviews.map((rev) => {
              const [owner, repo] = rev.fullName.split('/');
              return (
                <article key={rev.repoKey} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => owner && repo && onInspectRepo(owner, repo)}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                      <span className="font-mono">{rev.fullName}</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= rev.rating
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-200 dark:text-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-mono text-slate-400">
                        {formatRelativeDate(rev.updatedAt)}
                      </span>
                    </div>
                  </div>
                  {rev.useCase && (
                    <div className="mt-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                      Use case: {rev.useCase}
                    </div>
                  )}
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {rev.body}
                  </p>
                </article>
              );
            })}
          </div>
        ) : activeSection === 'activity' ? (
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {profile.publicActivity.map((act) => {
              const parts = act.targetFullName?.split('/') ?? [];
              return (
                <div
                  key={act.activityKey}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {act.kind === 'review' ? (
                      <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                    ) : act.kind === 'upvote' ? (
                      <ThumbsUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    {parts.length === 2 ? (
                      <button
                        type="button"
                        onClick={() => onInspectRepo(parts[0], parts[1])}
                        className="text-slate-700 dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate cursor-pointer text-left"
                      >
                        {act.label}
                      </button>
                    ) : (
                      <span className="text-slate-700 dark:text-slate-200 truncate">{act.label}</span>
                    )}
                  </div>
                  <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                    {formatRelativeDate(act.occurredAt)}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {profile.achievements.map((ach) => (
              <div
                key={ach.id}
                className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#111318] dark:text-slate-100">
                      {ach.title}
                    </span>
                    <span className="text-[10px] font-mono uppercase text-slate-400">
                      {ach.tier}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {ach.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Who to follow suggestions */}
      {!isOwnProfile && onToggleFollow && onOpenProfile && (
        <div className="mt-8">
          <WhoToFollowCard
            currentUserUid={viewerUid}
            preferredStack={preferredStack}
            myFollowingList={myFollowingList}
            myFollowersList={myFollowersList}
            myOutgoingRequests={myOutgoingRequests}
            busyUid={followBusyUid}
            excludeUids={[profile.ownerUid]}
            maxItems={4}
            title="More GitiHub curators to follow"
            onOpenMemberProfile={onOpenProfile}
            onOpenDirectory={onOpenMembers}
            onToggleFollow={handleToggleFollowTarget}
            onCancelFollowRequest={handleCancelRequestTarget}
          />
        </div>
      )}

      {/* Live Followers / Following Modal */}
      {followModalTab && (
        <FollowListModal
          isOpen={Boolean(followModalTab)}
          initialTab={followModalTab}
          targetUid={profile.ownerUid}
          targetUsername={profile.slug}
          targetDisplayName={profile.displayName}
          targetAccountPrivacy={profile.accountPrivacy}
          followersCount={liveFollowersCount}
          followingCount={liveFollowingCount}
          currentUserUid={viewerUid}
          myFollowingList={myFollowingList}
          myFollowersList={myFollowersList}
          myOutgoingRequests={myOutgoingRequests}
          busyUid={followBusyUid}
          onClose={() => setFollowModalTab(null)}
          onOpenMemberProfile={(username) => {
            setFollowModalTab(null);
            onOpenProfile?.(username);
          }}
          onToggleFollow={handleToggleFollowTarget}
          onCancelFollowRequest={handleCancelRequestTarget}
          onRemoveFollower={isOwnProfile ? onRemoveFollower : undefined}
        />
      )}

      {/* Report Member Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSubmitReport(e)}
            className="w-full max-w-md bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                  Report @{profile.slug}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason
                </label>
                <select
                  value={reportReason}
                  onChange={(e) =>
                    setReportReason(e.target.value as ModerationReportInput['reason'])
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100"
                >
                  <option value="spam">Spam or automated promotion</option>
                  <option value="impersonation">Impersonation</option>
                  <option value="misleading">Misleading software claims</option>
                  <option value="harassment">Harassment or abusive conduct</option>
                  <option value="other">Other policy violation</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Details (min 10 characters)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  required
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Provide factual context to help moderators review this report..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100"
                />
              </div>
              {reportFeedback && (
                <p className="text-xs text-[#1D4ED8] dark:text-[#60A5FA]">{reportFeedback}</p>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-[#F8F9FB] dark:bg-[#0E121B]">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reportSubmitting || reportDetails.trim().length < 10}
                className="px-3.5 py-1.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {reportSubmitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
