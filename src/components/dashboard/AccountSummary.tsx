import { useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  Cloud,
  Copy,
  Globe,
  Lock,
  Pencil,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ReputationSummary, UserDeveloperProfile } from '../../types/store';
import { buildPublicProfileAbsoluteUrl, isPlainLeftClick } from '../../lib/profileRoutes';
import { CoverBanner, getLevelAccentClass, MemberAvatar } from '../ProfileCard';

interface AccountSummaryProps {
  user: User;
  githubUsername: string | null;
  userProfile: UserDeveloperProfile;
  reputation: ReputationSummary;
  syncStatus: 'local' | 'syncing' | 'synced' | 'unverified' | 'error';
  followersCount: number;
  followingCount: number;
  onNavigate: (path: string) => void;
  onPreviewPublicProfile: (slug: string) => void;
  onOpenProfileEditor: () => void;
  onOpenFollowList?: (tab: 'followers' | 'following') => void;
}

export default function AccountSummary({
  user,
  githubUsername,
  userProfile,
  reputation,
  syncStatus,
  followersCount,
  followingCount,
  onNavigate,
  onPreviewPublicProfile,
  onOpenProfileEditor,
  onOpenFollowList,
}: AccountSummaryProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const displayName = userProfile.displayName || user.displayName || 'Developer';
  const activeGh = userProfile.githubUsername || githubUsername;
  const publicSlug = userProfile.publicProfileEnabled ? userProfile.publicProfileSlug : null;
  const isPrivateAccount = userProfile.privacy?.accountPrivacy === 'private';

  const handleCopyPublicUrl = async () => {
    if (!publicSlug) return;
    try {
      await navigator.clipboard.writeText(buildPublicProfileAbsoluteUrl(publicSlug));
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const syncLabel =
    syncStatus === 'synced'
      ? 'Cloud synced'
      : syncStatus === 'syncing'
        ? 'Syncing…'
        : syncStatus === 'unverified'
          ? 'Verification required'
          : syncStatus === 'error'
            ? 'Sync error'
            : 'Local session';

  return (
    <section
      aria-label="Account identity summary"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden"
    >
      {/* Compact refined cover strip */}
      <CoverBanner coverUrl={userProfile.coverUrl} heightClass="h-14 sm:h-16" />

      <div className="px-4 sm:px-5 pb-4 sm:pb-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 -mt-7 sm:-mt-8">
          {/* Identity */}
          <div className="flex items-end gap-3.5 min-w-0">
            <div className="rounded-xl ring-4 ring-white dark:ring-[#121620] shrink-0">
              <MemberAvatar
                name={displayName}
                src={userProfile.photoUrl}
                size="lg"
              />
            </div>

            <div className="min-w-0 pt-7 sm:pt-8">
              <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
                <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white truncate">
                  {displayName}
                </h2>
                {userProfile.isVerified && (
                  <span
                    title={userProfile.verificationLabel || 'Verified Member'}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400"
                  >
                    <BadgeCheck className="h-4 w-4 shrink-0" />
                    <span className="hidden sm:inline">
                      {userProfile.verificationLabel || 'Verified'}
                    </span>
                  </span>
                )}
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${getLevelAccentClass(reputation.level)}`}
                >
                  {reputation.level}
                </span>
              </div>

              {/* Single-line clean metadata strip (no decorative pills) */}
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                {userProfile.role && (
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {userProfile.role}
                  </span>
                )}
                {userProfile.role && <span aria-hidden="true">·</span>}
                {publicSlug ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono">
                    {isPrivateAccount ? (
                      <Lock className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <Globe className="h-3 w-3 shrink-0" />
                    )}
                    /@{publicSlug}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Lock className="h-3 w-3 shrink-0" />
                    Unpublished profile
                  </span>
                )}
                {activeGh && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      gh/{activeGh}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  {onOpenFollowList ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenFollowList('followers')}
                        className="hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer transition-colors"
                      >
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">
                          {followersCount}
                        </strong>{' '}
                        {followersCount === 1 ? 'follower' : 'followers'}
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onOpenFollowList('following')}
                        className="hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer transition-colors"
                      >
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">
                          {followingCount}
                        </strong>{' '}
                        following
                      </button>
                    </>
                  ) : (
                    <>
                      {followersCount} {followersCount === 1 ? 'follower' : 'followers'} ·{' '}
                      {followingCount} following
                    </>
                  )}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <Cloud className="h-3 w-3 shrink-0" />
                  {syncLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex items-center flex-wrap gap-2 shrink-0">
            {publicSlug ? (
              <>
                <button
                  type="button"
                  onClick={() => onPreviewPublicProfile(publicSlug)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#181E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span>Public Profile</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPublicUrl()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#181E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Copy URL</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <a
                href="/dashboard/profile"
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigate('/dashboard/profile');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#181E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Publish Showcase</span>
              </a>
            )}
            <button
              type="button"
              onClick={onOpenProfileEditor}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Profile</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
