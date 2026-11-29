import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BadgeCheck,
  Bell,
  Building2,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Link2,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Shield,
  Sliders,
  Star,
  ThumbsUp,
  Trash2,
  Unlink,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ConnectedOrganization,
  GitHubStarsSyncConfig,
  LibraryCollection,
  LibraryItem,
  PublishedShareSummary,
  ReputationSummary,
  StarsSyncOutcome,
  UserCommunityActivityItem,
  UserDeveloperProfile,
  UserNotification,
} from '../types/store';
import type { OrgSyncOutcome } from './LibraryDrawer';
import {
  checkPublicProfileSlugAvailable,
  fetchUserPublishedShares,
  revokeSharedLibrary,
  revokeSharedRepo,
} from '../lib/firebase';
import {
  isValidCuratorSlug,
  parseRepoShareRouteFromSearch,
  parseShareRouteFromSearch,
  sanitizeCuratorSlugInput,
  type ActiveShareRoute,
} from '../lib/libraryShare';
import { buildPublicProfileAbsoluteUrl } from '../lib/profileRoutes';
import { MEMBERSHIP_LEVELS } from '../lib/reputation';
import { CoverBanner, getLevelAccentClass, MemberAvatar } from './ProfileCard';
import { formatRelativeDate, toSafeExternalUrl } from '../lib/githubApi';

export type ProfileTabId = 'profile' | 'reputation' | 'notifications' | 'activity' | 'sync';

interface ProfileViewProps {
  initialTab?: ProfileTabId;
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

const SUGGESTED_STACK = [
  'TypeScript',
  'Rust',
  'Python',
  'Go',
  'React',
  'Next.js',
  'Docker',
  'PostgreSQL',
];

export default function ProfileView({
  initialTab = 'profile',
  user,
  githubUsername,
  userProfile,
  syncStatus,
  syncError,
  verificationSent,
  authLoading,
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
  onGoStorefront,
  onOpenLibraryWorkspace,
  onOpenProfileEditor,
  onOpenPrivacyCentre,
  onOpenMemberDirectory,
  onMarkNotificationRead,
  onDeleteNotification,
  onOpenAuth,
  onSignOut,
  onSendVerification,
  onRefreshAuth,
  onSaveProfile,
  onPublishPublicProfile,
  onUnpublishPublicProfile,
  onPreviewPublicProfile,
  onPreviewSharedRoute,
  onOpenSharedRepoShareId,
  onInspectRepo,
  onRemoveUpvote,
  onDeleteReview,
  onConnectOrganization,
  onSyncOrganization,
  onDisconnectOrganization,
  onEnableAutoImportStars,
  onDisableAutoImportStars,
  onSyncGitHubStars,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileTabId>(initialTab);
  const canCloudWrite = Boolean(user && user.emailVerified);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Tab 1: Editable Developer Profile form state
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [role, setRole] = useState(userProfile.role);
  const [ghInput, setGhInput] = useState(userProfile.githubUsername ?? githubUsername ?? '');
  const [location, setLocation] = useState(userProfile.location);
  const [websiteUrl, setWebsiteUrl] = useState(userProfile.websiteUrl);
  const [bio, setBio] = useState(userProfile.bio);
  const [preferredStack, setPreferredStack] = useState<string[]>(userProfile.preferredStack);
  const [stackDraft, setStackDraft] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedNotice, setProfileSavedNotice] = useState<string | null>(null);

  // Sync form inputs when cloud profile hydrates
  useEffect(() => {
    setDisplayName(userProfile.displayName);
    setRole(userProfile.role);
    setGhInput(userProfile.githubUsername ?? githubUsername ?? '');
    setLocation(userProfile.location);
    setWebsiteUrl(userProfile.websiteUrl);
    setBio(userProfile.bio);
    setPreferredStack(userProfile.preferredStack);
  }, [userProfile, githubUsername]);

  // Tab 1: Public Curator Showcase state
  const suggestedSlug = useMemo(() => {
    if (userProfile.publicProfileSlug) return userProfile.publicProfileSlug;
    const base = userProfile.githubUsername || githubUsername || userProfile.displayName || '';
    const sanitized = sanitizeCuratorSlugInput(base);
    return sanitized.length >= 3 ? sanitized : '';
  }, [userProfile.publicProfileSlug, userProfile.githubUsername, userProfile.displayName, githubUsername]);

  const [slugInput, setSlugInput] = useState(suggestedSlug);
  const [slugCheckState, setSlugCheckState] = useState<
    'idle' | 'checking' | 'available' | 'owned' | 'taken' | 'invalid'
  >('idle');
  const [publishingPublic, setPublishingPublic] = useState(false);
  const [unpublishingPublic, setUnpublishingPublic] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicNotice, setPublicNotice] = useState<string | null>(null);
  const [copiedProfileUrl, setCopiedProfileUrl] = useState(false);

  useEffect(() => {
    if (userProfile.publicProfileSlug) {
      setSlugInput(userProfile.publicProfileSlug);
    } else if (!slugInput && suggestedSlug) {
      setSlugInput(suggestedSlug);
    }
  }, [userProfile.publicProfileSlug, suggestedSlug]);

  // Tab 2: Published Shares Manager & Community Activity state
  const [shares, setShares] = useState<PublishedShareSummary[]>([]);
  const [sharesLoading, setSharesLoading] = useState(false);
  const [sharesError, setSharesError] = useState<string | null>(null);
  const [sharesFilter, setSharesFilter] = useState<'all' | 'library' | 'repo'>('all');
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [confirmRevokeKey, setConfirmRevokeKey] = useState<string | null>(null);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);

  const [activityFilter, setActivityFilter] = useState<'all' | 'review' | 'upvote'>('all');
  const [confirmDeleteActivityKey, setConfirmDeleteActivityKey] = useState<string | null>(null);
  const [busyActivityKey, setBusyActivityKey] = useState<string | null>(null);
  const [activityNotice, setActivityNotice] = useState<string | null>(null);

  // Tab 3: GitHub Sync (Stars + Organizations) state
  const [starsFormOpen, setStarsFormOpen] = useState(false);
  const [starsUsernameInput, setStarsUsernameInput] = useState('');
  const [starsLocalError, setStarsLocalError] = useState<string | null>(null);
  const [starsNotice, setStarsNotice] = useState<string | null>(null);

  const [orgInput, setOrgInput] = useState('');
  const [orgTargetColId, setOrgTargetColId] = useState<string>('auto');
  const [orgIncludeForks, setOrgIncludeForks] = useState(false);
  const [orgIncludeArchived, setOrgIncludeArchived] = useState(false);
  const [orgSubmitting, setOrgSubmitting] = useState(false);
  const [syncingOrgId, setSyncingOrgId] = useState<string | null>(null);
  const [confirmDisconnectOrgId, setConfirmDisconnectOrgId] = useState<string | null>(null);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [orgNotice, setOrgNotice] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    if (!user || !user.emailVerified) {
      setShares([]);
      return;
    }
    setSharesLoading(true);
    setSharesError(null);
    try {
      const list = await fetchUserPublishedShares(user);
      setShares(list);
    } catch (err) {
      setSharesError(
        err instanceof Error ? err.message : 'Unable to load published share links right now.'
      );
    } finally {
      setSharesLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'activity' && canCloudWrite) {
      void loadShares();
    }
  }, [activeTab, canCloudWrite, loadShares]);

  const pinnedCount = useMemo(() => items.filter((item) => item.pinned).length, [items]);
  const wishlistedCount = useMemo(() => items.filter((item) => item.wishlisted).length, [items]);
  const publicCollectionsCount = useMemo(
    () => collections.filter((c) => Boolean(c.isPublic)).length,
    [collections]
  );
  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );
  const reviewsCount = useMemo(
    () => communityActivity.filter((a) => a.kind === 'review').length,
    [communityActivity]
  );
  const upvotesCount = useMemo(
    () => communityActivity.filter((a) => a.kind === 'upvote').length,
    [communityActivity]
  );

  const showcasePreviewItems = useMemo(() => {
    return [...items]
      .sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinDiff !== 0) return pinDiff;
        return b.stars - a.stars;
      })
      .slice(0, 12);
  }, [items]);

  const filteredShares = useMemo(() => {
    if (sharesFilter === 'all') return shares;
    return shares.filter((s) => s.kind === sharesFilter);
  }, [shares, sharesFilter]);

  const filteredActivity = useMemo(() => {
    if (activityFilter === 'all') return communityActivity;
    return communityActivity.filter((a) => a.kind === activityFilter);
  }, [communityActivity, activityFilter]);

  const myStarsCollection = useMemo(() => {
    if (starsSyncConfig.collectionId) {
      const byId = collections.find((c) => c.id === starsSyncConfig.collectionId);
      if (byId) return byId;
    }
    return collections.find((c) => c.name.trim().toLowerCase() === 'my stars') ?? null;
  }, [collections, starsSyncConfig.collectionId]);

  const myStarsCount = useMemo(() => {
    if (!myStarsCollection) return 0;
    return items.filter((i) => i.collectionId === myStarsCollection.id).length;
  }, [items, myStarsCollection]);

  const activeStarsUsername = starsSyncConfig.username || githubUsername || userProfile.githubUsername || null;
  const visibleStarsError = starsLocalError || starsSyncError;

  // Profile Form Handlers
  const handleAddStackItem = (raw: string) => {
    const clean = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!clean || preferredStack.length >= 8) return;
    if (preferredStack.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setStackDraft('');
      return;
    }
    setPreferredStack((prev) => [...prev, clean]);
    setStackDraft('');
  };

  const handleRemoveStackItem = (tech: string) => {
    setPreferredStack((prev) => prev.filter((t) => t !== tech));
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCloudWrite || profileSaving) return;
    setProfileSaving(true);
    setProfileError(null);
    setProfileSavedNotice(null);

    try {
      await onSaveProfile({
        displayName: displayName.trim() || user?.displayName || 'Developer',
        githubUsername: ghInput.trim() ? ghInput.trim().replace(/^@+/, '') : null,
        role: role.trim(),
        location: location.trim(),
        websiteUrl: websiteUrl.trim(),
        bio: bio.trim(),
        preferredStack,
      });
      setProfileSavedNotice('Profile saved and synced to your account.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile changes.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCheckSlugAvailability = async () => {
    if (!user) return;
    const clean = sanitizeCuratorSlugInput(slugInput);
    setSlugInput(clean);
    if (!isValidCuratorSlug(clean)) {
      setSlugCheckState('invalid');
      return;
    }
    setSlugCheckState('checking');
    setPublicError(null);
    try {
      const res = await checkPublicProfileSlugAvailable(clean, user.uid);
      if (res.ownedByMe) {
        setSlugCheckState('owned');
      } else if (res.available) {
        setSlugCheckState('available');
      } else {
        setSlugCheckState('taken');
      }
    } catch {
      setSlugCheckState('idle');
      setPublicError('Could not verify handle availability right now.');
    }
  };

  const handlePublishPublicShowcase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCloudWrite || publishingPublic) return;
    const clean = sanitizeCuratorSlugInput(slugInput);
    setSlugInput(clean);
    if (!isValidCuratorSlug(clean)) {
      setSlugCheckState('invalid');
      setPublicError('Handle must be 3–32 lowercase letters, numbers, or hyphens.');
      return;
    }

    setPublishingPublic(true);
    setPublicError(null);
    setPublicNotice(null);
    try {
      const publishedSlug = await onPublishPublicProfile(clean);
      setSlugInput(publishedSlug);
      setSlugCheckState('owned');
      setConfirmUnpublish(false);
      setPublicNotice(
        `Public curator showcase published at ?curator=${publishedSlug} with ${showcasePreviewItems.length} featured ${showcasePreviewItems.length === 1 ? 'repository' : 'repositories'}.`
      );
    } catch (err) {
      setPublicError(
        err instanceof Error ? err.message : 'Unable to publish public curator profile.'
      );
    } finally {
      setPublishingPublic(false);
    }
  };

  const handleUnpublishPublicShowcase = async () => {
    if (!canCloudWrite || unpublishingPublic) return;
    setUnpublishingPublic(true);
    setPublicError(null);
    setPublicNotice(null);
    try {
      await onUnpublishPublicProfile();
      setConfirmUnpublish(false);
      setSlugCheckState('idle');
      setPublicNotice('Public curator profile unpublished and removed.');
    } catch (err) {
      setPublicError(
        err instanceof Error ? err.message : 'Unable to unpublish public curator profile.'
      );
    } finally {
      setUnpublishingPublic(false);
    }
  };

  const handleCopyPublicProfileUrl = async () => {
    const slug = userProfile.publicProfileSlug;
    if (!slug) return;
    try {
      await navigator.clipboard.writeText(buildPublicProfileAbsoluteUrl(slug));
      setCopiedProfileUrl(true);
      window.setTimeout(() => setCopiedProfileUrl(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  // Shares Manager Handlers
  const handleCopyShareLink = async (share: PublishedShareSummary) => {
    try {
      await navigator.clipboard.writeText(share.url);
      setCopiedShareId(`${share.kind}:${share.id}`);
      window.setTimeout(() => {
        setCopiedShareId((curr) => (curr === `${share.kind}:${share.id}` ? null : curr));
      }, 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handlePreviewShare = (share: PublishedShareSummary) => {
    try {
      const parsed = new URL(share.url);
      if (share.kind === 'library') {
        const route = parseShareRouteFromSearch(parsed.search);
        if (route) {
          onPreviewSharedRoute(route, share.url);
        }
      } else {
        const route = parseRepoShareRouteFromSearch(parsed.search);
        if (route && route.kind === 'cloud') {
          onOpenSharedRepoShareId(route.shareId, share.url);
        }
      }
    } catch {
      // Malformed URL
    }
  };

  const handleRevokeShare = async (share: PublishedShareSummary) => {
    if (!user) return;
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
      setSharesError(
        err instanceof Error ? err.message : 'Failed to revoke this share link right now.'
      );
    } finally {
      setRevokingKey(null);
    }
  };

  // Community Activity Handlers
  const handleRemoveActivityItem = async (item: UserCommunityActivityItem) => {
    const [owner, repo] = item.fullName.split('/');
    if (!owner || !repo) return;
    setBusyActivityKey(item.activityKey);
    setActivityNotice(null);
    try {
      if (item.kind === 'upvote') {
        await onRemoveUpvote(owner, repo);
        setActivityNotice(`Removed upvote on ${item.fullName}.`);
      } else {
        await onDeleteReview(owner, repo);
        setActivityNotice(`Deleted your review on ${item.fullName}.`);
      }
      setConfirmDeleteActivityKey(null);
    } catch (err) {
      setActivityNotice(
        err instanceof Error ? err.message : 'Could not update community activity right now.'
      );
    } finally {
      setBusyActivityKey(null);
    }
  };

  // GitHub Sync Handlers
  const formatStarsOutcomeMessage = (outcome: StarsSyncOutcome): string => {
    if (outcome.totalFetched === 0) {
      return `Enabled auto-import for @${outcome.username}. No public starred repositories found yet.`;
    }
    const parts: string[] = [];
    if (outcome.addedCount > 0) parts.push(`+${outcome.addedCount} imported`);
    if (outcome.updatedCount > 0) parts.push(`${outcome.updatedCount} refreshed`);
    const summary = parts.length > 0 ? parts.join(', ') : 'up to date';
    return `Synced @${outcome.username}'s stars into "${outcome.collectionName}" (${summary}${outcome.truncated ? ', latest 100 stars' : ''}).`;
  };

  const handleToggleAutoImportStars = async () => {
    if (starsSyncing) return;
    setStarsLocalError(null);
    setStarsNotice(null);

    if (starsSyncConfig.enabled) {
      onDisableAutoImportStars();
      setStarsFormOpen(false);
      setStarsNotice('Auto-import paused. Your "My Stars" collection remains saved.');
      return;
    }

    if (activeStarsUsername) {
      try {
        const outcome = await onEnableAutoImportStars(activeStarsUsername);
        setStarsFormOpen(false);
        setStarsNotice(formatStarsOutcomeMessage(outcome));
      } catch (err) {
        setStarsLocalError(
          err instanceof Error
            ? err.message
            : 'Unable to enable GitHub Stars auto-import right now.'
        );
      }
      return;
    }

    setStarsUsernameInput('');
    setStarsFormOpen(true);
  };

  const handleStarsFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!starsUsernameInput.trim() || starsSyncing) return;
    setStarsLocalError(null);
    setStarsNotice(null);
    try {
      const outcome = await onEnableAutoImportStars(starsUsernameInput);
      setStarsFormOpen(false);
      setStarsUsernameInput('');
      setStarsNotice(formatStarsOutcomeMessage(outcome));
    } catch (err) {
      setStarsLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to import starred repositories for this username.'
      );
    }
  };

  const handleManualStarsSync = async () => {
    if (starsSyncing || !activeStarsUsername) return;
    setStarsLocalError(null);
    setStarsNotice(null);
    try {
      const outcome = await onSyncGitHubStars(activeStarsUsername);
      setStarsNotice(formatStarsOutcomeMessage(outcome));
    } catch (err) {
      setStarsLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh GitHub starred repositories right now.'
      );
    }
  };

  const handleConnectOrgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgInput.trim() || orgSubmitting) return;
    setOrgSubmitting(true);
    setOrgError(null);
    setOrgNotice(null);
    try {
      const outcome = await onConnectOrganization({
        orgInput,
        targetCollectionId: orgTargetColId,
        includeForks: orgIncludeForks,
        includeArchived: orgIncludeArchived,
      });
      setOrgInput('');
      const totalProcessed = outcome.addedCount + outcome.updatedCount;
      const summaryParts: string[] = [];
      if (outcome.addedCount > 0) summaryParts.push(`+${outcome.addedCount} imported`);
      if (outcome.updatedCount > 0) summaryParts.push(`${outcome.updatedCount} refreshed`);
      setOrgNotice(
        totalProcessed === 0
          ? `Connected @${outcome.org.login} (no public repos matched current filters).`
          : `Connected @${outcome.org.login} into "${outcome.collectionName}" (${summaryParts.join(', ')}${outcome.truncated ? ', top 100 by stars' : ''}).`
      );
    } catch (err) {
      setOrgError(
        err instanceof Error
          ? err.message
          : 'Unable to connect this GitHub organization right now.'
      );
    } finally {
      setOrgSubmitting(false);
    }
  };

  const handleSyncOrgClick = async (org: ConnectedOrganization) => {
    if (syncingOrgId) return;
    setSyncingOrgId(org.id);
    setOrgError(null);
    setOrgNotice(null);
    try {
      const outcome = await onSyncOrganization(org);
      const summaryParts: string[] = [];
      if (outcome.addedCount > 0) summaryParts.push(`+${outcome.addedCount} new`);
      if (outcome.updatedCount > 0) summaryParts.push(`${outcome.updatedCount} updated`);
      setOrgNotice(
        summaryParts.length > 0
          ? `Synced @${outcome.org.login}: ${summaryParts.join(', ')} in "${outcome.collectionName}".`
          : `@${outcome.org.login} is already up to date.`
      );
    } catch (err) {
      setOrgError(
        err instanceof Error ? err.message : `Unable to sync @${org.login} right now.`
      );
    } finally {
      setSyncingOrgId(null);
    }
  };

  const safeWebsiteHref = toSafeExternalUrl(userProfile.websiteUrl);
  const displayAvatar = toSafeExternalUrl(userProfile.photoUrl ?? user?.photoURL ?? undefined);
  const headerName =
    userProfile.displayName ||
    user?.displayName ||
    (githubUsername ? `@${githubUsername}` : 'Local Workspace');

  return (
    <div className="max-w-[1160px] mx-auto px-6 py-8 space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onGoStorefront}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Storefront</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMemberDirectory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Members</span>
          </button>
          <button
            type="button"
            onClick={onOpenProfileEditor}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Profile Editor</span>
          </button>
          <button
            type="button"
            onClick={onOpenPrivacyCentre}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Privacy Centre</span>
          </button>
          <button
            type="button"
            onClick={onOpenLibraryWorkspace}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Library</span>
          </button>
          {user ? (
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Sign in to sync</span>
            </button>
          )}
        </div>
      </div>

      {/* Private Account Dashboard Identity Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden">
        <CoverBanner coverUrl={userProfile.coverUrl} heightClass="h-24 sm:h-28" />
        <div className="p-6 -mt-8 relative">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div className="flex items-end gap-4 min-w-0">
              <div className="rounded-xl p-1 bg-white dark:bg-[#121620] border border-slate-200 dark:border-slate-800 shrink-0">
                <MemberAvatar
                  src={userProfile.photoUrl ?? displayAvatar}
                  name={headerName}
                  size="lg"
                />
              </div>

              <div className="min-w-0 pb-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100 truncate">
                    {headerName}
                  </h1>
                  {userProfile.isVerified && (
                    <span
                      title={userProfile.verificationLabel || 'Verified account'}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[11px] font-medium text-[#1D4ED8] dark:border-[#60A5FA]/35 dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]"
                    >
                      <BadgeCheck className="w-3 h-3" />
                      <span>{userProfile.verificationLabel || 'Verified'}</span>
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-mono font-medium ${getLevelAccentClass(reputation.level)}`}
                  >
                    {reputation.level} · {reputation.totalPoints} pts
                  </span>
                  {!userProfile.publicProfileEnabled && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[11px] text-slate-600 dark:text-slate-400">
                      <Lock className="w-3 h-3" />
                      <span>Private Profile</span>
                    </span>
                  )}
                </div>

                {(userProfile.headline || userProfile.role) && (
                  <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">
                    {userProfile.headline || userProfile.role}
                  </p>
                )}

                {userProfile.bio && (
                  <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                    {userProfile.bio}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {userProfile.publicProfileSlug && (
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      /u/{userProfile.publicProfileSlug}
                    </span>
                  )}
                  {(userProfile.githubUsername || githubUsername) && (
                    <a
                      href={`https://github.com/${encodeURIComponent(userProfile.githubUsername || githubUsername || '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2"
                    >
                      <span>@{userProfile.githubUsername || githubUsername}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {userProfile.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{userProfile.location}</span>
                    </span>
                  )}
                  {safeWebsiteHref && (
                    <a
                      href={safeWebsiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>{safeWebsiteHref.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                    </a>
                  )}
                  <span className="font-mono text-[11px] tabular-nums">
                    {followersCount} followers · {followingCount} following
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {user
                      ? syncStatus === 'synced'
                        ? 'Cloud synced'
                        : syncStatus === 'syncing'
                          ? 'Syncing...'
                          : syncStatus === 'unverified'
                            ? 'Email verification required'
                            : 'Cloud sync warning'
                      : 'Local browser session'}
                  </span>
                </div>
              </div>
            </div>

            {userProfile.publicProfileEnabled && userProfile.publicProfileSlug && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onPreviewPublicProfile(userProfile.publicProfileSlug!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>View Public Profile</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPublicProfileUrl()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedProfileUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy /u/ Link</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Unverified Email Notice */}
          {user && syncStatus === 'unverified' && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <p className="text-amber-700 dark:text-amber-400">
                Verify your email address to unlock cloud profile editing, public showcase publishing, and cross-device sync.
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={authLoading || verificationSent}
                  onClick={onSendVerification}
                  className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {verificationSent ? 'Verification email sent' : 'Send verification email'}
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={onRefreshAuth}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>
          )}

          {syncError && (
            <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
              {syncError}
            </p>
          )}

          {/* Software Portfolio & Reputation KPI Summary Strip */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-5 gap-5">
            <button
              type="button"
              onClick={onOpenLibraryWorkspace}
              className="text-left group cursor-pointer"
            >
              <div className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors tabular-nums">
                {items.length}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Saved · {pinnedCount} pinned
              </div>
            </button>
            <button
              type="button"
              onClick={onOpenLibraryWorkspace}
              className="text-left group cursor-pointer"
            >
              <div className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors tabular-nums">
                {wishlistedCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Software Wishlist
              </div>
            </button>
            <div>
              <div className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                {collections.length}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {publicCollectionsCount} public · {collections.length - publicCollectionsCount} private
              </div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
                {reviewsCount + upvotesCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {reviewsCount} {reviewsCount === 1 ? 'review' : 'reviews'} · {upvotesCount}{' '}
                {upvotesCount === 1 ? 'upvote' : 'upvotes'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('reputation')}
              className="text-left group cursor-pointer"
            >
              <div className="font-mono text-xl font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors tabular-nums">
                {reputation.totalPoints}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {reputation.level} · {reputation.achievements.filter((a) => a.earned).length}/
                {reputation.achievements.length} badges
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Dashboard Tab Navigation */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="flex items-center gap-6 border-b border-slate-200 dark:border-slate-800 overflow-x-auto"
      >
        {(
          [
            { id: 'profile', label: 'Profile & Showcase' },
            {
              id: 'reputation',
              label: `Reputation & Badges (${reputation.totalPoints})`,
            },
            {
              id: 'notifications',
              label: `Notifications${unreadNotificationsCount > 0 ? ` (${unreadNotificationsCount})` : ''}`,
            },
            { id: 'activity', label: 'Shares & Activity' },
            {
              id: 'sync',
              label: `GitHub Sync${connectedOrganizations.length + (starsSyncConfig.enabled ? 1 : 0) > 0 ? ` (${connectedOrganizations.length + (starsSyncConfig.enabled ? 1 : 0)})` : ''}`,
            },
          ] as const
        ).map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                isSelected
                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] text-[#111318] dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB: REPUTATION & ACHIEVEMENTS */}
      {activeTab === 'reputation' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Level Progress & Category Breakdown */}
            <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-mono font-semibold ${getLevelAccentClass(reputation.level)}`}
                  >
                    {reputation.level}
                  </span>
                  <h2 className="mt-2 font-display text-2xl font-bold text-[#111318] dark:text-slate-100 tabular-nums">
                    {reputation.totalPoints} Reputation Points
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {reputation.nextLevel
                      ? `${reputation.pointsToNextLevel} points to reach ${reputation.nextLevel}`
                      : 'Highest membership tier unlocked.'}
                  </p>
                </div>
                <Award className="w-6 h-6 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
              </div>

              <div>
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#1D4ED8] dark:bg-[#60A5FA] transition-all"
                    style={{ width: `${reputation.levelProgressPct}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {MEMBERSHIP_LEVELS.map((tier) => (
                    <span
                      key={tier.level}
                      className={
                        tier.level === reputation.level
                          ? 'text-[#111318] dark:text-slate-100 font-semibold'
                          : ''
                      }
                    >
                      {tier.level}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5 text-xs">
                <div className="font-medium text-[#111318] dark:text-slate-100">
                  Capped Category Breakdown
                </div>
                {(
                  [
                    { label: 'Profile Identity', value: reputation.breakdown.profile, cap: 80 },
                    { label: 'Software Curation', value: reputation.breakdown.curation, cap: 400 },
                    { label: 'Collections', value: reputation.breakdown.collections, cap: 300 },
                    { label: 'Community Reviews', value: reputation.breakdown.reviews, cap: 600 },
                    { label: 'Community Impact', value: reputation.breakdown.community, cap: 500 },
                  ] as const
                ).map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-600 dark:text-slate-300">
                        {row.label}
                      </span>
                      <span className="text-slate-700 dark:text-slate-200">
                        {row.value}/{row.cap}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-slate-700 dark:bg-slate-300"
                        style={{ width: `${Math.min(100, Math.round((row.value / row.cap) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-3 border-t border-slate-100 dark:border-slate-800/80">
                Reputation is deterministically computed from deduplicated contributions with hard category caps. Account verification is managed separately and never grants reputation points.
              </p>
            </section>

            {/* Earned & Locked Achievements */}
            <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
              <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                    Earned & Upcoming Achievements
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Unlock badges by curating software, publishing collections, and writing helpful reviews.
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {reputation.achievements.filter((a) => a.earned).length}/
                  {reputation.achievements.length}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {reputation.achievements.map((badge) => (
                  <div
                    key={badge.id}
                    className={`rounded-lg border p-3.5 ${
                      badge.earned
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111318] dark:text-slate-100">
                        {badge.title}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                          badge.earned
                            ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {badge.earned ? badge.tier : 'Locked'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {badge.description}
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {badge.progressCurrent != null && badge.progressTarget != null
                        ? `${Math.min(badge.progressCurrent, badge.progressTarget)}/${badge.progressTarget} · +${badge.points} pts`
                        : `+${badge.points} pts`}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Verifiable Reputation Ledger */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
            <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  Contribution & Reputation Ledger
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Every point entry is keyed uniquely to prevent duplicate claims.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {reputation.ledger.length} entries
              </span>
            </div>

            {reputation.ledger.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Save repositories, build collections, or publish reviews to begin building your contribution ledger.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[380px] overflow-y-auto">
                {reputation.ledger.slice(0, 60).map((entry) => (
                  <div
                    key={entry.eventKey}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#111318] dark:text-slate-100 truncate">
                        {entry.label}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {entry.category} · {entry.eventKey}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                      +{entry.points}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: NOTIFICATIONS INBOX */}
      {activeTab === 'notifications' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  Notifications
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  New followers, helpful review votes, and account activity alerts.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {unreadNotificationsCount} unread
            </span>
          </div>

          {!user ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Sign in to receive follower and review notifications.
            </p>
          ) : notifications.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              You are all caught up — no notifications yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {notifications.map((notif) => (
                <div
                  key={notif.id}
                  className={`py-3.5 flex items-start justify-between gap-3 ${
                    notif.read ? 'opacity-75' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {!notif.read && (
                        <span
                          className="w-2 h-2 rounded-full bg-[#1D4ED8] dark:bg-[#60A5FA] shrink-0"
                          aria-label="Unread"
                        />
                      )}
                      <span className="text-xs font-semibold text-[#111318] dark:text-slate-100">
                        {notif.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatRelativeDate(notif.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {notif.message}
                    </p>
                    {notif.actorUsername && (
                      <button
                        type="button"
                        onClick={() => onPreviewPublicProfile(notif.actorUsername!)}
                        className="font-mono text-[11px] text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                      >
                        View @{notif.actorUsername}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!notif.read && (
                      <button
                        type="button"
                        onClick={() => void onMarkNotificationRead(notif.id)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteNotification(notif.id)}
                      aria-label="Delete notification"
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 1: PROFILE & PUBLIC CURATOR SHOWCASE */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Developer Identity Form */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
            <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                Developer Profile
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Customize your display name, role, preferred stack, and public bio.
              </p>
            </div>

            {!user ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                  Sign in to customize your developer profile
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                  Your saved repositories and GitHub Sync work locally right now. Sign in with GitHub or Google to edit your developer profile and publish a public curator page.
                </p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="mt-2 px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  Sign in with GitHub or Google
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleProfileSubmit(e)} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Display Name
                    </span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      required
                      disabled={!canCloudWrite || profileSaving}
                      placeholder="Alex Rivera"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Role / Title
                    </span>
                    <input
                      type="text"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      maxLength={80}
                      disabled={!canCloudWrite || profileSaving}
                      placeholder="Staff Systems Engineer"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      GitHub Handle
                    </span>
                    <input
                      type="text"
                      value={ghInput}
                      onChange={(e) => setGhInput(e.target.value)}
                      maxLength={39}
                      disabled={!canCloudWrite || profileSaving}
                      placeholder="octocat"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Location
                    </span>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      maxLength={80}
                      disabled={!canCloudWrite || profileSaving}
                      placeholder="Berlin / Remote"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Website / Portfolio (HTTPS)
                  </span>
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    maxLength={200}
                    disabled={!canCloudWrite || profileSaving}
                    placeholder="https://example.dev"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Bio</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {bio.trim().length}/280
                    </span>
                  </div>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={280}
                    rows={3}
                    disabled={!canCloudWrite || profileSaving}
                    placeholder="What kinds of open-source tools do you evaluate, maintain, or curate?"
                    className="w-full px-3 py-2 text-sm leading-relaxed rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none resize-none disabled:opacity-60"
                  />
                </label>

                {/* Preferred Stack Editor (max 8) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Preferred Stack
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {preferredStack.length}/8
                    </span>
                  </div>

                  {preferredStack.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {preferredStack.map((tech) => (
                        <span
                          key={tech}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] font-mono text-xs text-slate-700 dark:text-slate-200"
                        >
                          <span>{tech}</span>
                          <button
                            type="button"
                            disabled={!canCloudWrite || profileSaving}
                            onClick={() => handleRemoveStackItem(tech)}
                            aria-label={`Remove ${tech}`}
                            className="text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {preferredStack.length < 8 && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={stackDraft}
                        onChange={(e) => setStackDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddStackItem(stackDraft);
                          }
                        }}
                        maxLength={24}
                        disabled={!canCloudWrite || profileSaving}
                        placeholder="Add language or framework (e.g. Rust, Vite)"
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
                      />
                      <button
                        type="button"
                        disabled={!stackDraft.trim() || !canCloudWrite || profileSaving}
                        onClick={() => handleAddStackItem(stackDraft)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  )}

                  {preferredStack.length < 8 && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Quick add:</span>
                      {SUGGESTED_STACK.filter(
                        (s) => !preferredStack.some((p) => p.toLowerCase() === s.toLowerCase())
                      )
                        .slice(0, 6)
                        .map((tech) => (
                          <button
                            key={tech}
                            type="button"
                            disabled={!canCloudWrite || profileSaving}
                            onClick={() => handleAddStackItem(tech)}
                            className="font-mono hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
                          >
                            +{tech}
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                {profileError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {profileError}
                  </p>
                )}
                {profileSavedNotice && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{profileSavedNotice}</span>
                  </p>
                )}

                <div className="pt-2 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={!canCloudWrite || profileSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {profileSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>{profileSaving ? 'Saving...' : 'Save Profile'}</span>
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Right 5 cols: Public Shareable Curator Showcase */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-4">
            <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  Public Curator Showcase
                </h2>
                <span
                  className={`font-mono text-[11px] font-medium ${
                    userProfile.publicProfileEnabled
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {userProfile.publicProfileEnabled ? 'Published' : 'Private'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Publish a clean, shareable page featuring your bio, stack, and up to 12 pinned or top-starred repositories. Your email is never exposed.
              </p>
            </div>

            {!user ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Sign in with a verified account to claim a custom curator handle like{' '}
                <code className="font-mono text-slate-700 dark:text-slate-300">?curator=your-handle</code>.
              </p>
            ) : (
              <form onSubmit={(e) => void handlePublishPublicShowcase(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="curator-slug-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Public Curator Handle
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] px-2.5 focus-within:border-[#1D4ED8] dark:focus-within:border-[#60A5FA]">
                      <span className="font-mono text-xs text-slate-400 select-none shrink-0">
                        ?curator=
                      </span>
                      <input
                        id="curator-slug-input"
                        type="text"
                        value={slugInput}
                        onChange={(e) => {
                          setSlugInput(sanitizeCuratorSlugInput(e.target.value));
                          setSlugCheckState('idle');
                          setPublicError(null);
                        }}
                        maxLength={32}
                        disabled={!canCloudWrite || publishingPublic}
                        placeholder="your-handle"
                        className="flex-1 min-w-0 py-1.5 pl-1 bg-transparent font-mono text-xs text-[#111318] dark:text-slate-100 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!slugInput.trim() || !canCloudWrite || slugCheckState === 'checking'}
                      onClick={() => void handleCheckSlugAvailability()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {slugCheckState === 'checking' ? 'Checking...' : 'Check'}
                    </button>
                  </div>

                  {slugCheckState === 'available' && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Handle @{slugInput} is available.
                    </p>
                  )}
                  {slugCheckState === 'owned' && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      You already own @{slugInput}.
                    </p>
                  )}
                  {slugCheckState === 'taken' && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">
                      @{slugInput} is already claimed by another curator.
                    </p>
                  )}
                  {slugCheckState === 'invalid' && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">
                      Use 3–32 lowercase letters, numbers, or hyphens.
                    </p>
                  )}
                </div>

                {/* Featured Showcase Preview List */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Showcase Selection
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {showcasePreviewItems.length} of 12 max
                    </span>
                  </div>
                  {showcasePreviewItems.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Save or pin repositories in your Library to feature them on your public page.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-44 overflow-y-auto">
                      {showcasePreviewItems.map((repo) => (
                        <li
                          key={repo.fullName}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-mono text-slate-700 dark:text-slate-300 truncate">
                            {repo.fullName}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
                            {repo.pinned ? 'Pinned' : repo.language}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {publicError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {publicError}
                  </p>
                )}
                {publicNotice && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
                    {publicNotice}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={!canCloudWrite || publishingPublic || !isValidCuratorSlug(slugInput)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    {publishingPublic && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {publishingPublic
                        ? 'Publishing...'
                        : userProfile.publicProfileEnabled
                          ? 'Update Public Showcase'
                          : 'Publish Public Showcase'}
                    </span>
                  </button>

                  {userProfile.publicProfileEnabled && userProfile.publicProfileSlug && (
                    confirmUnpublish ? (
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          disabled={unpublishingPublic}
                          onClick={() => void handleUnpublishPublicShowcase()}
                          className="px-2.5 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white font-medium whitespace-nowrap cursor-pointer"
                        >
                          {unpublishingPublic ? 'Removing...' : 'Confirm Unpublish'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUnpublish(false)}
                          className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmUnpublish(true)}
                        className="text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Unpublish
                      </button>
                    )
                  )}
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: SHARED LINKS MANAGER & COMMUNITY ACTIVITY LOG */}
      {activeTab === 'activity' && (
        <div className="space-y-6">
          {/* Shared Links Manager */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  Shared Links Manager
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  View, copy, preview, or permanently revoke your published shared collections and repository links.
                </p>
              </div>
              {canCloudWrite && (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#ECEFF4] dark:bg-[#191F2C] text-xs">
                    {(
                      [
                        { id: 'all', label: `All (${shares.length})` },
                        {
                          id: 'library',
                          label: `Collections (${shares.filter((s) => s.kind === 'library').length})`,
                        },
                        {
                          id: 'repo',
                          label: `Repos (${shares.filter((s) => s.kind === 'repo').length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSharesFilter(f.id)}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                          sharesFilter === f.id
                            ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={sharesLoading}
                    onClick={() => void loadShares()}
                    aria-label="Refresh published share links"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${sharesLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              )}
            </div>

            {!canCloudWrite ? (
              <div className="py-10 text-center space-y-2.5">
                <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                  Sign in with a verified account to manage cloud share links
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Short cloud URLs published via Share Library or Share Repository are tracked here so you can copy or revoke them anytime.
                </p>
                {!user && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="mt-2 px-4 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer"
                  >
                    Sign in
                  </button>
                )}
              </div>
            ) : sharesLoading ? (
              <div className="py-8 space-y-3 animate-pulse">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70"
                  />
                ))}
              </div>
            ) : sharesError ? (
              <p role="alert" className="py-6 text-xs text-red-600 dark:text-red-400">
                {sharesError}
              </p>
            ) : filteredShares.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Share2 className="w-5 h-5 mx-auto text-slate-400" />
                <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                  No published share links yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Use “Share Library” from your Library Workspace or “Share” on any repository page to generate a persistent link.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredShares.map((share) => {
                  const key = `${share.kind}:${share.id}`;
                  const isConfirming = confirmRevokeKey === key;
                  const isRevoking = revokingKey === key;
                  const isCopied = copiedShareId === key;

                  return (
                    <div
                      key={key}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm">
                          <Link2 className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                          <span className="font-medium text-[#111318] dark:text-slate-100 truncate">
                            {share.title}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {share.kind === 'library' ? 'Collection' : 'Repository'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                          <span className="truncate">{share.subtitle}</span>
                          <span aria-hidden="true">·</span>
                          <span>Created {formatRelativeDate(share.createdAt)}</span>
                        </div>
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-2 shrink-0 text-xs">
                          <span className="text-red-600 dark:text-red-400">Revoke link?</span>
                          <button
                            type="button"
                            disabled={isRevoking}
                            onClick={() => void handleRevokeShare(share)}
                            className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-medium whitespace-nowrap cursor-pointer"
                          >
                            {isRevoking ? 'Revoking...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeKey(null)}
                            className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyShareLink(share)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy URL</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePreviewShare(share)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 whitespace-nowrap cursor-pointer"
                          >
                            <span>Preview</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeKey(key)}
                            aria-label={`Revoke link for ${share.title}`}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Community Activity Log */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  Community Activity Log
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Your authored repository reviews and community upvotes in real time.
                </p>
              </div>
              {canCloudWrite && (
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#ECEFF4] dark:bg-[#191F2C] text-xs">
                  {(
                    [
                      { id: 'all', label: `All (${communityActivity.length})` },
                      { id: 'review', label: `Reviews (${reviewsCount})` },
                      { id: 'upvote', label: `Upvotes (${upvotesCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setActivityFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                        activityFilter === f.id
                          ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {activityNotice && (
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>{activityNotice}</span>
                <button
                  type="button"
                  onClick={() => setActivityNotice(null)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!canCloudWrite ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                  Sign in to track your reviews and upvotes
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Every repository you upvote or review automatically appears in your activity feed.
                </p>
              </div>
            ) : filteredActivity.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <MessageSquare className="w-5 h-5 mx-auto text-slate-400" />
                <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                  No community activity yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Open any repository detail page to upvote standout open-source projects or write a quick engineering review.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredActivity.map((act) => {
                  const [owner, repo] = act.fullName.split('/');
                  const isConfirming = confirmDeleteActivityKey === act.activityKey;
                  const isBusy = busyActivityKey === act.activityKey;

                  return (
                    <div key={act.activityKey} className="py-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 text-sm">
                          {act.kind === 'review' ? (
                            <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                          ) : (
                            <ThumbsUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                          <button
                            type="button"
                            onClick={() => owner && repo && onInspectRepo(owner, repo)}
                            className="font-mono font-medium text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 truncate cursor-pointer"
                          >
                            {act.fullName}
                          </button>
                          {act.kind === 'review' && typeof act.rating === 'number' && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-xs text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                              <Star className="w-3 h-3 fill-current" />
                              <span>{act.rating}/5</span>
                            </span>
                          )}
                          {act.useCase && (
                            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              · {act.useCase}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 text-xs">
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatRelativeDate(act.updatedAt)}
                          </span>
                          {act.kind === 'upvote' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRemoveActivityItem(act)}
                              className="text-slate-500 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap cursor-pointer"
                            >
                              {isBusy ? 'Removing...' : 'Undo upvote'}
                            </button>
                          ) : isConfirming ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRemoveActivityItem(act)}
                                className="px-2 py-0.5 rounded bg-red-600 text-white font-medium cursor-pointer"
                              >
                                {isBusy ? 'Deleting...' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteActivityKey(null)}
                                className="text-slate-500 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteActivityKey(act.activityKey)}
                              className="text-slate-500 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>

                      {act.kind === 'review' && act.body && (
                        <p className="pl-5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {act.body}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: CENTRALIZED GITHUB SYNC SETTINGS (STARS + ORGANIZATIONS) */}
      {activeTab === 'sync' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* GitHub Stars Auto-Import */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                  GitHub Stars Auto-Import
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Automatically keep your public GitHub starred repositories synced into the “My Stars” collection.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={starsSyncConfig.enabled}
                aria-label="Toggle GitHub Stars auto-import"
                disabled={starsSyncing}
                onClick={() => void handleToggleAutoImportStars()}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                  starsSyncConfig.enabled
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] dark:border-[#2563EB] dark:bg-[#2563EB]'
                    : 'border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                    starsSyncConfig.enabled ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {starsFormOpen ? (
              <form
                onSubmit={(e) => void handleStarsFormSubmit(e)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-3.5 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={starsUsernameInput}
                    onChange={(e) => {
                      setStarsUsernameInput(e.target.value);
                      if (starsLocalError) setStarsLocalError(null);
                    }}
                    placeholder="GitHub username or URL (e.g. torvalds)"
                    autoFocus
                    disabled={starsSyncing}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!starsUsernameInput.trim() || starsSyncing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {starsSyncing && <RefreshCw className="w-3 h-3 animate-spin" />}
                    <span>{starsSyncing ? 'Importing...' : 'Enable'}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Imports up to 100 latest public stars.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setStarsFormOpen(false);
                      setStarsLocalError(null);
                    }}
                    className="font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : starsSyncConfig.enabled && starsSyncConfig.username ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                      <Star className="w-4 h-4 fill-current" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#111318] dark:text-slate-100 truncate">
                        @{starsSyncConfig.username}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {myStarsCount} in “{myStarsCollection?.name ?? 'My Stars'}” ·{' '}
                        {starsSyncing
                          ? 'Syncing...'
                          : starsSyncConfig.lastSyncedAt
                            ? `Synced ${formatRelativeDate(starsSyncConfig.lastSyncedAt)}`
                            : 'Auto-sync active'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={starsSyncing}
                    onClick={() => void handleManualStarsSync()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${starsSyncing ? 'animate-spin' : ''}`} />
                    <span>{starsSyncing ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={starsSyncing}
                    onClick={() => {
                      setStarsUsernameInput(starsSyncConfig.username ?? '');
                      setStarsLocalError(null);
                      setStarsFormOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-slate-100 whitespace-nowrap cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Change Account</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {activeStarsUsername
                    ? `Ready to sync public stars from @${activeStarsUsername}.`
                    : 'Connect any public GitHub username to import stars.'}
                </span>
                {!activeStarsUsername && (
                  <button
                    type="button"
                    onClick={() => {
                      setStarsUsernameInput('');
                      setStarsFormOpen(true);
                    }}
                    className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Connect
                  </button>
                )}
              </div>
            )}

            {visibleStarsError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {visibleStarsError}
              </p>
            )}
            {starsNotice && (
              <div className="flex items-start justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                <span>{starsNotice}</span>
                <button
                  type="button"
                  onClick={() => setStarsNotice(null)}
                  className="text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Connected GitHub Organizations */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-4">
            <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                Connected GitHub Organizations
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Connect any public GitHub organization to import and keep its repositories grouped inside a collection.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleConnectOrgSubmit(e)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  value={orgInput}
                  onChange={(e) => {
                    setOrgInput(e.target.value);
                    if (orgError) setOrgError(null);
                  }}
                  placeholder="Org handle or URL (e.g. vercel, supabase, astral-sh)"
                  disabled={orgSubmitting}
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!orgInput.trim() || orgSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {orgSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{orgSubmitting ? 'Importing...' : 'Connect Org'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="text-slate-500 dark:text-slate-400">Import into:</span>
                  <select
                    value={orgTargetColId}
                    onChange={(e) => setOrgTargetColId(e.target.value)}
                    disabled={orgSubmitting}
                    className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 cursor-pointer"
                  >
                    <option value="auto">Auto-create org collection</option>
                    {collections.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-4 text-slate-600 dark:text-slate-400">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={orgIncludeForks}
                      onChange={(e) => setOrgIncludeForks(e.target.checked)}
                      disabled={orgSubmitting}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8]"
                    />
                    <span>Include forks</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={orgIncludeArchived}
                      onChange={(e) => setOrgIncludeArchived(e.target.checked)}
                      disabled={orgSubmitting}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8]"
                    />
                    <span>Include archived</span>
                  </label>
                </div>
              </div>
            </form>

            {orgError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {orgError}
              </p>
            )}
            {orgNotice && (
              <div className="flex items-start justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                <span>{orgNotice}</span>
                <button
                  type="button"
                  onClick={() => setOrgNotice(null)}
                  className="text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {connectedOrganizations.length === 0 ? (
              <p className="py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                No GitHub organizations connected yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {connectedOrganizations.map((org) => {
                  const linkedCol = collections.find((c) => c.id === org.collectionId);
                  const trackedCount = items.filter(
                    (i) => i.owner.toLowerCase() === org.login.toLowerCase()
                  ).length;
                  const safeAvatarUrl = toSafeExternalUrl(org.avatarUrl);
                  const isSyncing = syncingOrgId === org.id;
                  const confirming = confirmDisconnectOrgId === org.id;

                  return (
                    <div
                      key={org.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {safeAvatarUrl ? (
                          <img
                            src={safeAvatarUrl}
                            alt={org.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-center text-slate-400 shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm">
                            <span className="font-medium text-[#111318] dark:text-slate-100 truncate">
                              {org.name}
                            </span>
                            <span className="font-mono text-xs text-slate-400 truncate">
                              @{org.login}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                            {trackedCount} tracked
                            {linkedCol ? ` · ${linkedCol.name}` : ''} · Synced{' '}
                            {formatRelativeDate(org.lastSyncedAt)}
                          </div>
                        </div>
                      </div>

                      {confirming ? (
                        <div className="flex items-center gap-1.5 shrink-0 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onDisconnectOrganization(org.id);
                              setConfirmDisconnectOrgId(null);
                            }}
                            className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-medium whitespace-nowrap cursor-pointer"
                          >
                            Disconnect
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDisconnectOrgId(null)}
                            className="px-1.5 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(syncingOrgId)}
                            onClick={() => void handleSyncOrgClick(org)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                            <span>{isSyncing ? 'Syncing' : 'Sync'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDisconnectOrgId(org.id)}
                            aria-label={`Disconnect @${org.login}`}
                            title="Disconnect organization (saved repositories remain in library)"
                            className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
