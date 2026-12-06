import {
  ArrowUpRight,
  Award,
  BadgeCheck,
  Bookmark,
  FolderOpen,
  Lock,
  MessageSquare,
  Star,
  Users,
} from 'lucide-react';
import type {
  AccountPrivacyMode,
  MemberCardProfile,
  MembershipLevel,
  PublicCuratorProfileData,
} from '../types/store';
import { COVER_PRESETS } from '../lib/profileRoutes';
import { formatCompactNumber } from '../lib/githubApi';
import { FollowActionButton } from './FollowActionButton';

export function CoverBanner({
  coverUrl,
  heightClass = 'h-24',
  className = '',
}: {
  coverUrl?: string | null;
  heightClass?: string;
  className?: string;
}) {
  const preset = coverUrl?.startsWith('preset:')
    ? COVER_PRESETS.find((p) => p.id === coverUrl) ?? COVER_PRESETS[0]
    : null;

  if (coverUrl && !coverUrl.startsWith('preset:')) {
    return (
      <div
        className={`relative w-full overflow-hidden bg-slate-900 ${heightClass} ${className}`}
      >
        <img
          src={coverUrl}
          alt=""
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden ${heightClass} ${
        preset ? preset.className : COVER_PRESETS[0].className
      } ${className}`}
      aria-hidden="true"
    />
  );
}

export function MemberAvatar({
  src,
  name,
  size = 'md',
  className = '',
}: {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const sizeClass =
    size === 'xs'
      ? 'w-7 h-7 text-[11px]'
      : size === 'sm'
        ? 'w-9 h-9 text-xs'
        : size === 'lg'
          ? 'w-14 h-14 text-lg'
          : size === 'xl'
            ? 'w-20 h-20 text-2xl'
            : 'w-11 h-11 text-sm';

  const initials = (name || 'U')
    .replace(/^@/, '')
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${sizeClass} rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-lg border border-slate-200 dark:border-slate-700 bg-[#111318] dark:bg-slate-800 text-white font-display font-bold flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {initials || 'U'}
    </div>
  );
}

export function getLevelAccentClass(level: MembershipLevel): string {
  switch (level) {
    case 'Legend':
      return 'text-amber-700 dark:text-amber-400 border-amber-300/80 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30';
    case 'Expert':
      return 'text-violet-700 dark:text-violet-400 border-violet-300/80 dark:border-violet-500/40 bg-violet-50/70 dark:bg-violet-950/30';
    case 'Curator':
      return 'text-[#1D4ED8] dark:text-[#60A5FA] border-[#1D4ED8]/30 dark:border-[#60A5FA]/35 bg-blue-50/70 dark:bg-blue-950/30';
    case 'Contributor':
      return 'text-emerald-700 dark:text-emerald-400 border-emerald-300/80 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30';
    default:
      return 'text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900';
  }
}

export function toMemberCardProfile(profile: PublicCuratorProfileData): MemberCardProfile {
  return {
    username: profile.slug,
    ownerUid: profile.ownerUid,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    coverUrl: profile.coverUrl,
    headline: profile.headline,
    bio: profile.bio,
    role: profile.role,
    isVerified: profile.isVerified,
    verificationLabel: profile.verificationLabel,
    membershipLevel: profile.membershipLevel,
    reputationPoints: profile.reputationPoints,
    reviewsCount: profile.reviewsCount,
    savedReposCount: profile.savedReposCount,
    collectionsCount: profile.collectionsCount,
    followersCount: profile.followersCount,
    followingCount: profile.followingCount,
    accountPrivacy: profile.accountPrivacy,
    showStatistics: profile.showStatistics,
    achievements: profile.achievements
      .filter((a) => a.earned)
      .slice(0, 3)
      .map((a) => ({ id: a.id, title: a.title, tier: a.tier })),
    featuredRepos: profile.showcase.slice(0, 3).map((s) => ({
      fullName: s.fullName,
      owner: s.owner,
      repo: s.repo,
      name: s.name,
      language: s.language,
      stars: s.stars,
    })),
  };
}

interface ProfileCardProps {
  profile: MemberCardProfile;
  variant: 'compact' | 'detailed' | 'featured';
  onOpenProfile?: (username: string) => void;
  onInspectRepo?: (owner: string, repo: string) => void;
  isFollowing?: boolean;
  isRequested?: boolean;
  followsYou?: boolean;
  accountPrivacy?: AccountPrivacyMode;
  canFollow?: boolean;
  followBusy?: boolean;
  onToggleFollow?: () => void;
  onCancelRequest?: () => void;
}

export default function ProfileCard({
  profile,
  variant,
  onOpenProfile,
  onInspectRepo,
  isFollowing = false,
  isRequested = false,
  followsYou = false,
  accountPrivacy,
  canFollow = false,
  followBusy = false,
  onToggleFollow,
  onCancelRequest,
}: ProfileCardProps) {
  const effectivePrivacy: AccountPrivacyMode =
    accountPrivacy ?? profile.accountPrivacy ?? 'public';
  const handleNavigate = () => {
    if (profile.username && onOpenProfile) {
      onOpenProfile(profile.username);
    }
  };

  const showStats = profile.showStatistics !== false;

  // Variant A: Compact Member Card
  if (variant === 'compact') {
    return (
      <div className="inline-flex items-center gap-2.5 min-w-0 max-w-full">
        <button
          type="button"
          onClick={handleNavigate}
          disabled={!profile.username || !onOpenProfile}
          className="inline-flex items-center gap-2.5 min-w-0 text-left group disabled:cursor-default cursor-pointer"
        >
          <MemberAvatar src={profile.avatarUrl} name={profile.displayName} size="xs" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                {profile.displayName}
              </span>
              {profile.isVerified && (
                <BadgeCheck
                  className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                  aria-label={profile.verificationLabel || 'Verified account'}
                />
              )}
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border leading-none shrink-0 ${getLevelAccentClass(
                  profile.membershipLevel
                )}`}
              >
                {profile.membershipLevel}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {profile.username && <span className="truncate">@{profile.username}</span>}
              {showStats && typeof profile.reviewsCount === 'number' && (
                <>
                  {profile.username && <span aria-hidden="true">·</span>}
                  <span>
                    {profile.reviewsCount} {profile.reviewsCount === 1 ? 'review' : 'reviews'}
                  </span>
                </>
              )}
            </div>
          </div>
        </button>
      </div>
    );
  }

  // Variant B: Detailed Member Card
  if (variant === 'detailed') {
    return (
      <article className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col transition-colors hover:border-slate-300 dark:hover:border-slate-700">
        <CoverBanner coverUrl={profile.coverUrl} heightClass="h-20" />
        <div className="px-5 pb-5 flex-1 flex flex-col">
          <div className="flex items-end justify-between gap-3 -mt-6 mb-3">
            <button
              type="button"
              onClick={handleNavigate}
              className="rounded-lg ring-2 ring-white dark:ring-[#121620] cursor-pointer"
            >
              <MemberAvatar src={profile.avatarUrl} name={profile.displayName} size="lg" />
            </button>

            <div className="flex items-center gap-2 pt-7">
              {canFollow && onToggleFollow && (
                <FollowActionButton
                  size="xs"
                  isFollowing={isFollowing}
                  isRequested={isRequested}
                  followsYou={followsYou}
                  targetAccountPrivacy={effectivePrivacy}
                  busy={followBusy}
                  onFollowToggle={(e) => {
                    e.stopPropagation();
                    onToggleFollow();
                  }}
                  onCancelRequest={
                    onCancelRequest
                      ? (e) => {
                          e.stopPropagation();
                          onCancelRequest();
                        }
                      : undefined
                  }
                />
              )}
              {onOpenProfile && profile.username && (
                <button
                  type="button"
                  onClick={handleNavigate}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                >
                  <span>Profile</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleNavigate}
              className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate cursor-pointer text-left"
            >
              {profile.displayName}
            </button>
            {profile.isVerified && (
              <BadgeCheck
                className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                aria-label={profile.verificationLabel || 'Verified account'}
              />
            )}
            {effectivePrivacy === 'private' && (
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Private account" />
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span>@{profile.username}</span>
            {followsYou && (
              <span className="font-sans text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 leading-none">
                Follows you
              </span>
            )}
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded border leading-none ${getLevelAccentClass(
                profile.membershipLevel
              )}`}
            >
              {profile.membershipLevel}
            </span>
            {typeof profile.followersCount === 'number' && (
              <span className="tabular-nums">
                {formatCompactNumber(profile.followersCount)} followers
              </span>
            )}
          </div>

          {profile.headline && (
            <p className="mt-2.5 text-xs font-medium text-[#111318] dark:text-slate-200 line-clamp-1">
              {profile.headline}
            </p>
          )}
          {profile.bio && (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
              {profile.bio}
            </p>
          )}

          {showStats && (
            <div className="mt-auto pt-4">
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs tabular-nums">
                <div>
                  <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Saved
                  </span>
                  <span className="font-semibold text-[#111318] dark:text-slate-100">
                    {profile.savedReposCount ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Reviews
                  </span>
                  <span className="font-semibold text-[#111318] dark:text-slate-100">
                    {profile.reviewsCount ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Collections
                  </span>
                  <span className="font-semibold text-[#111318] dark:text-slate-100">
                    {profile.collectionsCount ?? '—'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </article>
    );
  }

  // Variant C: Featured Member Card
  return (
    <article className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors hover:border-slate-300 dark:hover:border-slate-700">
      <CoverBanner coverUrl={profile.coverUrl} heightClass="h-24" />
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 -mt-12 mb-4">
          <div className="flex items-end gap-3.5">
            <button
              type="button"
              onClick={handleNavigate}
              className="rounded-lg ring-4 ring-white dark:ring-[#121620] cursor-pointer"
            >
              <MemberAvatar src={profile.avatarUrl} name={profile.displayName} size="lg" />
            </button>
            <div className="pt-7 min-w-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleNavigate}
                  className="font-display text-lg font-bold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate cursor-pointer"
                >
                  {profile.displayName}
                </button>
                {profile.isVerified && (
                  <BadgeCheck
                    className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                    aria-label={profile.verificationLabel || 'Verified account'}
                  />
                )}
                {effectivePrivacy === 'private' && (
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Private account" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                <span>@{profile.username}</span>
                {followsYou && (
                  <span className="font-sans text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 leading-none">
                    Follows you
                  </span>
                )}
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded border leading-none ${getLevelAccentClass(
                    profile.membershipLevel
                  )}`}
                >
                  {profile.membershipLevel}
                </span>
                {showStats && typeof profile.reputationPoints === 'number' && (
                  <span className="tabular-nums">{profile.reputationPoints} reputation</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-6 sm:pt-7">
            {canFollow && onToggleFollow && (
              <FollowActionButton
                size="sm"
                isFollowing={isFollowing}
                isRequested={isRequested}
                followsYou={followsYou}
                targetAccountPrivacy={effectivePrivacy}
                busy={followBusy}
                onFollowToggle={(e) => {
                  e.stopPropagation();
                  onToggleFollow();
                }}
                onCancelRequest={
                  onCancelRequest
                    ? (e) => {
                        e.stopPropagation();
                        onCancelRequest();
                      }
                    : undefined
                }
              />
            )}
            {onOpenProfile && profile.username && (
              <button
                type="button"
                onClick={handleNavigate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] transition-colors cursor-pointer"
              >
                <span>View Profile</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {(profile.headline || profile.bio) && (
          <div className="mb-4">
            {profile.headline && (
              <p className="text-sm font-medium text-[#111318] dark:text-slate-200">
                {profile.headline}
              </p>
            )}
            {profile.bio && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                {profile.bio}
              </p>
            )}
          </div>
        )}

        {/* Stats row */}
        {showStats && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono text-slate-600 dark:text-slate-400 pb-4 border-b border-slate-100 dark:border-slate-800/80 tabular-nums">
            {typeof profile.followersCount === 'number' && (
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <strong className="text-[#111318] dark:text-slate-100">
                  {formatCompactNumber(profile.followersCount)}
                </strong>{' '}
                followers
              </span>
            )}
            {typeof profile.savedReposCount === 'number' && (
              <span className="inline-flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-slate-400" />
                <strong className="text-[#111318] dark:text-slate-100">{profile.savedReposCount}</strong> saved
              </span>
            )}
            {typeof profile.collectionsCount === 'number' && (
              <span className="inline-flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-slate-400" />
                <strong className="text-[#111318] dark:text-slate-100">{profile.collectionsCount}</strong> collections
              </span>
            )}
            {typeof profile.reviewsCount === 'number' && (
              <span className="inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                <strong className="text-[#111318] dark:text-slate-100">{profile.reviewsCount}</strong> reviews
              </span>
            )}
          </div>
        )}

        {/* Achievements */}
        {profile.achievements && profile.achievements.length > 0 && (
          <div className="mt-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Earned Achievements
            </div>
            <div className="flex flex-wrap gap-2">
              {profile.achievements.slice(0, 3).map((ach) => (
                <span
                  key={ach.id}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-medium text-[#111318] dark:text-slate-200"
                >
                  <Award className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <span>{ach.title}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Featured Software */}
        {profile.featuredRepos && profile.featuredRepos.length > 0 && (
          <div className="mt-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Featured Software
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {profile.featuredRepos.slice(0, 3).map((repo) => (
                <button
                  key={repo.fullName}
                  type="button"
                  onClick={() => onInspectRepo?.(repo.owner, repo.repo)}
                  className="text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] bg-[#F8F9FB] dark:bg-[#0E121B] transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                    {repo.name}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="truncate">{repo.language}</span>
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <Star className="w-3 h-3" />
                      {formatCompactNumber(repo.stars)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
