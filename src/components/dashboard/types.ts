import type { User } from 'firebase/auth';
import type {
  AccountPrivacyMode,
  CollectionColor,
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
import type { DashboardSectionId } from '../../lib/profileRoutes';
import type { ActiveShareRoute } from '../../lib/libraryShare';
import type { OrgSyncOutcome } from '../LibraryDrawer';

export interface DashboardWorkspaceProps {
  activeSection: DashboardSectionId;
  user: User | null;
  githubUsername: string | null;
  userProfile: UserDeveloperProfile;
  syncStatus: 'local' | 'syncing' | 'synced' | 'unverified' | 'error';
  syncError: string | null;
  verificationSent: boolean;
  authLoading: boolean;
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
  onRemoveFollower?: (follower: MemberFollowRecord) => Promise<void>;
  onNavigate: (path: string) => void;
  onGoStorefront: () => void;
  onOpenLibraryWorkspace: () => void;
  onOpenProfileEditor: () => void;
  onOpenPrivacyCentre: () => void;
  onOpenMemberDirectory: () => void;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onDeleteNotification: (notificationId: string) => Promise<void>;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onSendVerification: () => void;
  onRefreshAuth: () => void;
  onSaveProfile: (patch: {
    displayName: string;
    githubUsername: string | null;
    role: string;
    location: string;
    websiteUrl: string;
    bio: string;
    preferredStack: string[];
  }) => Promise<void>;
  onPublishPublicProfile: (slug: string) => Promise<string>;
  onUnpublishPublicProfile: () => Promise<void>;
  onPreviewPublicProfile: (slug: string) => void;
  onPreviewSharedRoute: (route: ActiveShareRoute, url: string) => void;
  onOpenSharedRepoShareId: (shareId: string, shareUrl: string) => void;
  onInspectRepo: (owner: string, repo: string) => void;
  onRemoveLibraryItem?: (fullName: string) => void;
  onUpdateItemCuration?: (
    fullName: string,
    patch: {
      collectionId?: string | null;
      note?: string;
      tags?: string[];
      pinned?: boolean;
      wishlisted?: boolean;
    }
  ) => void;
  onCreateCollection?: (
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => void;
  onUpdateCollection?: (
    id: string,
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => void;
  onDeleteCollection?: (id: string) => void;
  onRemoveUpvote: (owner: string, repo: string) => Promise<void>;
  onDeleteReview: (owner: string, repo: string) => Promise<void>;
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
}

export interface DashboardSectionMeta {
  id: DashboardSectionId;
  label: string;
  shortLabel: string;
  path: string;
  title: string;
  description: string;
  group: 'workspace' | 'community' | 'integrations';
}

export const DASHBOARD_SECTIONS: DashboardSectionMeta[] = [
  {
    id: 'overview',
    label: 'Overview',
    shortLabel: 'Overview',
    path: '/dashboard',
    title: 'Developer Dashboard',
    description: 'Account summary, curation telemetry, recent activity, and sync status.',
    group: 'workspace',
  },
  {
    id: 'profile',
    label: 'Profile & Showcase',
    shortLabel: 'Profile',
    path: '/dashboard/profile',
    title: 'Profile & Public Showcase',
    description: 'Edit developer identity, preferred stack, and your public /@username URL.',
    group: 'workspace',
  },
  {
    id: 'apps',
    label: 'Saved Software',
    shortLabel: 'Apps',
    path: '/dashboard/apps',
    title: 'Saved Software',
    description: 'Filter, pin, wishlist, and inspect repositories saved to your library.',
    group: 'workspace',
  },
  {
    id: 'collections',
    label: 'Collections',
    shortLabel: 'Collections',
    path: '/dashboard/collections',
    title: 'Collections',
    description: 'Organize saved repositories into curated groups and publish shareable lists.',
    group: 'workspace',
  },
  {
    id: 'reviews',
    label: 'Reviews',
    shortLabel: 'Reviews',
    path: '/dashboard/reviews',
    title: 'Community Reviews',
    description: 'Manage your published software reviews, ratings, and production use-cases.',
    group: 'community',
  },
  {
    id: 'reputation',
    label: 'Reputation & Badges',
    shortLabel: 'Reputation',
    path: '/dashboard/reputation',
    title: 'Reputation & Achievements',
    description: 'Track membership tier progression, unlocked badges, and contribution ledger.',
    group: 'community',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    shortLabel: 'Inbox',
    path: '/dashboard/notifications',
    title: 'Notification Centre',
    description: 'Follow alerts, helpful review votes, and unlocked achievement updates.',
    group: 'community',
  },
  {
    id: 'activity',
    label: 'Activity & Shares',
    shortLabel: 'Activity',
    path: '/dashboard/activity',
    title: 'Activity & Published Links',
    description: 'Review your community log and manage active cloud-hosted share links.',
    group: 'integrations',
  },
  {
    id: 'connections',
    label: 'GitHub Connections',
    shortLabel: 'GitHub',
    path: '/dashboard/connections',
    title: 'GitHub Connections & Sync',
    description: 'Synchronize starred repositories and connected GitHub organizations.',
    group: 'integrations',
  },
];

export function getDashboardSectionMeta(section: DashboardSectionId): DashboardSectionMeta {
  return DASHBOARD_SECTIONS.find((s) => s.id === section) ?? DASHBOARD_SECTIONS[0];
}

export const COLLECTION_COLOR_STYLES: Record<
  CollectionColor,
  { label: string; dot: string; border: string }
> = {
  blue: {
    label: 'Blue',
    dot: 'bg-blue-600 dark:bg-blue-400',
    border: 'border-blue-200 dark:border-blue-800/70',
  },
  emerald: {
    label: 'Emerald',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    border: 'border-emerald-200 dark:border-emerald-800/70',
  },
  amber: {
    label: 'Amber',
    dot: 'bg-amber-500 dark:bg-amber-400',
    border: 'border-amber-200 dark:border-amber-800/70',
  },
  violet: {
    label: 'Violet',
    dot: 'bg-violet-600 dark:bg-violet-400',
    border: 'border-violet-200 dark:border-violet-800/70',
  },
  rose: {
    label: 'Rose',
    dot: 'bg-rose-600 dark:bg-rose-400',
    border: 'border-rose-200 dark:border-rose-800/70',
  },
  slate: {
    label: 'Slate',
    dot: 'bg-slate-600 dark:bg-slate-400',
    border: 'border-slate-300 dark:border-slate-700',
  },
};

export function splitRepoFullName(fullName: string): { owner: string; repo: string } | null {
  const parts = fullName.split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { owner: parts[0], repo: parts[1] };
}
