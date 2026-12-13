import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Bookmark,
  Building2,
  Compass,
  FolderKanban,
  GitBranch,
  Globe,
  Layers,
  Lock,
  Pencil,
  RefreshCw,
  Star,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AccountPrivacyMode,
  ConnectedOrganization,
  FollowRequestRecord,
  GitHubStarsSyncConfig,
  LibraryCollection,
  LibraryItem,
  MemberFollowRecord,
  ReputationSummary,
  StarsSyncOutcome,
  UserCommunityActivityItem,
  UserDeveloperProfile,
  UserNotification,
} from '../../types/store';
import { formatCompactNumber, formatRelativeDate } from '../../lib/githubApi';
import { isPlainLeftClick } from '../../lib/profileRoutes';
import { FollowRequestsPanel } from '../FollowRequestsPanel';
import SpringCounterBadge from '../SpringCounterBadge';
import { WhoToFollowCard } from '../WhoToFollowCard';
import AccountSummary from './AccountSummary';
import DashboardStatistics from './DashboardStatistics';
import RecentActivity from './RecentActivity';
import RecentNotifications from './RecentNotifications';
import { COLLECTION_COLOR_STYLES } from './types';

interface DashboardOverviewProps {
  user: User;
  githubUsername: string | null;
  userProfile: UserDeveloperProfile;
  syncStatus: 'local' | 'syncing' | 'synced' | 'unverified' | 'error';
  items: LibraryItem[];
  collections: LibraryCollection[];
  connectedOrganizations: ConnectedOrganization[];
  starsSyncConfig: GitHubStarsSyncConfig;
  starsSyncing: boolean;
  starsSyncError: string | null;
  communityActivity: UserCommunityActivityItem[];
  reputation: ReputationSummary;
  notifications: UserNotification[];
  followersCount: number;
  followingCount: number;
  myFollowingList?: MemberFollowRecord[];
  myFollowersList?: MemberFollowRecord[];
  incomingFollowRequests?: FollowRequestRecord[];
  outgoingFollowRequests?: FollowRequestRecord[];
  followBusyUid?: string | null;
  onToggleFollowMember?: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void>;
  onCancelFollowRequest?: (targetUid: string) => Promise<void>;
  onApproveFollowRequest?: (request: FollowRequestRecord) => Promise<void>;
  onDeclineFollowRequest?: (requesterUid: string) => Promise<void>;
  onOpenFollowList?: (tab: 'followers' | 'following') => void;
  onOpenMemberDirectory?: () => void;
  onNavigate: (path: string) => void;
  onGoStorefront: () => void;
  onOpenLibraryWorkspace: () => void;
  onOpenProfileEditor: () => void;
  onPreviewPublicProfile: (slug: string) => void;
  onInspectRepo: (owner: string, repo: string) => void;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onSyncGitHubStars: (usernameOverride?: string) => Promise<StarsSyncOutcome>;
}

export default function DashboardOverview({
  user,
  githubUsername,
  userProfile,
  syncStatus,
  items,
  collections,
  connectedOrganizations,
  starsSyncConfig,
  starsSyncing,
  starsSyncError,
  communityActivity,
  reputation,
  notifications,
  followersCount,
  followingCount,
  myFollowingList = [],
  myFollowersList = [],
  incomingFollowRequests = [],
  outgoingFollowRequests = [],
  followBusyUid = null,
  onToggleFollowMember,
  onCancelFollowRequest,
  onApproveFollowRequest,
  onDeclineFollowRequest,
  onOpenFollowList,
  onOpenMemberDirectory,
  onNavigate,
  onGoStorefront,
  onOpenLibraryWorkspace,
  onOpenProfileEditor,
  onPreviewPublicProfile,
  onInspectRepo,
  onMarkNotificationRead,
  onSyncGitHubStars,
}: DashboardOverviewProps) {
  const [quickSyncNotice, setQuickSyncNotice] = useState<string | null>(null);

  const recentlySaved = useMemo(() => {
    return [...items]
      .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
      .slice(0, 5);
  }, [items]);

  const collectionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.collectionId) {
        map.set(item.collectionId, (map.get(item.collectionId) ?? 0) + 1);
      }
    }
    return map;
  }, [items]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleQuickStarsSync = async () => {
    setQuickSyncNotice(null);
    try {
      const outcome = await onSyncGitHubStars();
      setQuickSyncNotice(
        outcome.addedCount > 0
          ? `Imported ${outcome.addedCount} newly starred ${outcome.addedCount === 1 ? 'repository' : 'repositories'}.`
          : `Stars up to date (${outcome.totalFetched} checked).`
      );
    } catch (err) {
      setQuickSyncNotice(err instanceof Error ? err.message : 'Failed to sync GitHub stars.');
    }
  };

  const quickActions = [
    {
      label: 'Browse Storefront',
      description: 'Discover open-source apps',
      icon: Compass,
      onClick: onGoStorefront,
    },
    {
      label: 'Full Library Workspace',
      description: 'Batch edit, export & insights',
      icon: Layers,
      onClick: onOpenLibraryWorkspace,
    },
    {
      label: 'Manage Collections',
      description: 'Organize & share stacks',
      icon: FolderKanban,
      path: '/dashboard/collections',
    },
    {
      label: 'Edit Developer Profile',
      description: 'Bio, stack & /@ showcase',
      icon: Pencil,
      path: '/dashboard/profile',
    },
    {
      label: 'GitHub Connections',
      description: 'Stars & organization sync',
      icon: GitBranch,
      path: '/dashboard/connections',
    },
    {
      label: 'Privacy Controls',
      description: 'Visibility & data export',
      icon: Lock,
      path: '/settings/privacy',
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1 & 2. Welcome Identity & Membership/Profile Status */}
      <AccountSummary
        user={user}
        githubUsername={githubUsername}
        userProfile={userProfile}
        reputation={reputation}
        syncStatus={syncStatus}
        followersCount={followersCount}
        followingCount={followingCount}
        onNavigate={onNavigate}
        onPreviewPublicProfile={onPreviewPublicProfile}
        onOpenProfileEditor={onOpenProfileEditor}
        onOpenFollowList={onOpenFollowList}
      />

      {incomingFollowRequests.length > 0 && onApproveFollowRequest && onDeclineFollowRequest && (
        <FollowRequestsPanel
          requests={incomingFollowRequests}
          onApprove={onApproveFollowRequest}
          onDecline={onDeclineFollowRequest}
          onOpenMemberProfile={onPreviewPublicProfile}
          compact
          title="Pending Follow Requests"
        />
      )}

      {/* 3, 4, 5 & 6. Saved Software, Collections, Reviews & Reputation Statistics */}
      <DashboardStatistics
        items={items}
        collections={collections}
        communityActivity={communityActivity}
        reputation={reputation}
        onNavigate={onNavigate}
      />

      {/* 11. Quick Actions */}
      <section aria-label="Quick actions">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            if (action.path) {
              return (
                <a
                  key={action.label}
                  href={action.path}
                  onClick={(e) => handleLink(e, action.path!)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-3.5 py-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col gap-1 min-h-[72px]"
                >
                  <Icon className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">
                    {action.label}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight line-clamp-1">
                    {action.description}
                  </span>
                </a>
              );
            }
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-3.5 py-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col gap-1 min-h-[72px] cursor-pointer"
              >
                <Icon className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">
                  {action.label}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight line-clamp-1">
                  {action.description}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 9 & 10. Recently Saved Software + Collection Shortcuts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Recently Saved Software */}
        <section
          aria-label="Recently saved software"
          className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex flex-col"
        >
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bookmark className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                Recently Saved Software
              </h3>
            </div>
            <a
              href="/dashboard/apps"
              onClick={(e) => handleLink(e, '/dashboard/apps')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
            >
              <span className="inline-flex items-center gap-1">
                <span>All saved</span>
                <SpringCounterBadge
                  count={items.length}
                  hideWhenZero={false}
                  format={(n) => `(${n})`}
                  className="font-mono tabular-nums"
                />
              </span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>

          {recentlySaved.length === 0 ? (
            <div className="p-6 text-center flex-1 flex flex-col items-center justify-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Your saved library is empty
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Save any GitHub repository from the catalog or sync your GitHub Stars to see them here.
              </p>
              <div className="mt-3 flex items-center flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={onGoStorefront}
                  className="px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Explore Software
                </button>
                <a
                  href="/dashboard/connections"
                  onClick={(e) => handleLink(e, '/dashboard/connections')}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Sync GitHub Stars
                </a>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {recentlySaved.map((item) => (
                <li
                  key={item.fullName}
                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onInspectRepo(item.owner, item.repo)}
                      className="text-left text-xs sm:text-[13px] font-semibold font-mono text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 truncate block max-w-full cursor-pointer"
                    >
                      {item.fullName}
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.description || 'No description provided'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500 dark:text-slate-400">
                    {item.language && (
                      <span className="hidden sm:inline text-[11px] font-mono">
                        {item.language}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      <Star className="h-3 w-3 text-amber-500" />
                      {formatCompactNumber(item.stars)}
                    </span>
                    <span className="hidden md:inline font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                      {formatRelativeDate(item.savedAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Collection Shortcuts + Reputation Progress */}
        <div className="xl:col-span-5 flex flex-col gap-5">
          {/* Collection Shortcuts */}
          <section
            aria-label="Collection shortcuts"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex flex-col"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FolderKanban className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                  Collections
                </h3>
              </div>
              <a
                href="/dashboard/collections"
                onClick={(e) => handleLink(e, '/dashboard/collections')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
              >
                <span>Manage</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>

            {collections.length === 0 ? (
              <div className="p-5 text-center">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  No collections created yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Group saved repos by project, stack, or workflow.
                </p>
                <a
                  href="/dashboard/collections"
                  onClick={(e) => handleLink(e, '/dashboard/collections')}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Create Collection
                </a>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {collections.slice(0, 4).map((col) => {
                  const colorStyle = COLLECTION_COLOR_STYLES[col.color] ?? COLLECTION_COLOR_STYLES.blue;
                  const count = collectionCounts.get(col.id) ?? 0;
                  return (
                    <li key={col.id}>
                      <a
                        href="/dashboard/collections"
                        onClick={(e) => handleLink(e, '/dashboard/collections')}
                        className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${colorStyle.dot}`} />
                          <span className="text-xs sm:text-[13px] font-medium text-slate-900 dark:text-white truncate">
                            {col.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                          {col.isPublic ? (
                            <Globe className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-label="Public" />
                          ) : (
                            <Lock className="h-3 w-3 text-slate-400" aria-label="Private" />
                          )}
                          <span className="font-mono tabular-nums">
                            {count} {count === 1 ? 'repo' : 'repos'}
                          </span>
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Compact Reputation Progress */}
          <section
            aria-label="Reputation tier progress"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="h-4 w-4 text-violet-700 dark:text-violet-400 shrink-0" />
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                  Reputation Progress
                </h3>
              </div>
              <a
                href="/dashboard/reputation"
                onClick={(e) => handleLink(e, '/dashboard/reputation')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
              >
                <span>Details</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                {reputation.level}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {reputation.nextLevel
                  ? `${reputation.pointsToNextLevel} pts to ${reputation.nextLevel}`
                  : 'Highest tier reached'}
              </span>
            </div>

            <div className="mt-2 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
                style={{ width: `${Math.min(100, Math.max(4, reputation.levelProgressPct))}%` }}
              />
            </div>

            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {reputation.totalPoints} pts total · {reputation.earnedAchievements.length} of{' '}
              {reputation.achievements.length} badges unlocked
            </p>
          </section>
        </div>
      </div>

      {/* 7 & 8. Recent Account Activity + Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <RecentActivity
          items={items}
          communityActivity={communityActivity}
          onNavigate={onNavigate}
          onInspectRepo={onInspectRepo}
        />
        <RecentNotifications
          notifications={notifications}
          onNavigate={onNavigate}
          onMarkNotificationRead={onMarkNotificationRead}
          onPreviewPublicProfile={onPreviewPublicProfile}
        />
      </div>

      {onToggleFollowMember && (
        <WhoToFollowCard
          currentUserUid={user.uid}
          preferredStack={userProfile.preferredStack}
          myFollowingList={myFollowingList}
          myFollowersList={myFollowersList}
          myOutgoingRequests={outgoingFollowRequests}
          busyUid={followBusyUid}
          maxItems={4}
          title="Who to follow on GitiHub"
          onOpenMemberProfile={onPreviewPublicProfile}
          onOpenDirectory={onOpenMemberDirectory}
          onToggleFollow={onToggleFollowMember}
          onCancelFollowRequest={onCancelFollowRequest}
        />
      )}

      {/* 12. GitHub Connection Status */}
      <section
        aria-label="GitHub connection status"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              GitHub Connection Status
            </h3>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            {starsSyncConfig.enabled && starsSyncConfig.username && (
              <button
                type="button"
                disabled={starsSyncing}
                onClick={() => void handleQuickStarsSync()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${starsSyncing ? 'animate-spin' : ''}`} />
                <span>{starsSyncing ? 'Syncing…' : 'Sync Stars Now'}</span>
              </button>
            )}
            <a
              href="/dashboard/connections"
              onClick={(e) => handleLink(e, '/dashboard/connections')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors"
            >
              <span>Manage Connections</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Stars Sync Status */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131D] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 text-amber-500" />
                GitHub Stars Auto-Import
              </span>
              <span
                className={`text-[11px] font-semibold font-mono ${
                  starsSyncConfig.enabled
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {starsSyncConfig.enabled ? 'Connected' : 'Not configured'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              {starsSyncConfig.enabled && starsSyncConfig.username ? (
                <>
                  Syncing <span className="font-mono text-slate-900 dark:text-slate-200">@{starsSyncConfig.username}</span>
                  {starsSyncConfig.lastSyncedAt
                    ? ` · Last synced ${formatRelativeDate(starsSyncConfig.lastSyncedAt)}`
                    : ' · Ready for first sync'}
                </>
              ) : (
                'Connect a GitHub username to automatically mirror starred repositories into your library.'
              )}
            </p>
            {(quickSyncNotice || starsSyncError) && (
              <p
                className={`mt-2 text-xs ${
                  starsSyncError
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {starsSyncError || quickSyncNotice}
              </p>
            )}
          </div>

          {/* Connected Organizations Status */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131D] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Connected Organizations
              </span>
              <span className="text-[11px] font-semibold font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {connectedOrganizations.length} connected
              </span>
            </div>
            {connectedOrganizations.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                No GitHub organizations linked yet. Connect any public organization to track and import its repositories.
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                {connectedOrganizations.map((o) => `@${o.login}`).join(' · ')}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
