import type {
  BlockedUserRecord,
  LibraryCollection,
  LibraryItem,
  ProfilePrivacySettings,
  ProfileSocialLinks,
  PublicActivitySummary,
  PublicCollectionSummary,
  PublicCuratorProfileData,
  PublicCuratorShowcaseRepo,
  PublicReviewSummary,
  ReputationSummary,
  UserCommunityActivityItem,
  UserDeveloperProfile,
  UserNotification,
} from '../types/store';

/**
 * Controlled visibility defaults:
 * - Public profile is OFF until the member opts in.
 * - Sensitive details (location, activity history, follower lists, directory listing)
 *   and individual collections default to PRIVATE until explicitly enabled.
 */
export const DEFAULT_PRIVACY_SETTINGS: ProfilePrivacySettings = {
  publicProfile: false,
  accountPrivacy: 'public',
  showDisplayName: true,
  showAvatar: true,
  showBio: true,
  showLocation: false,
  showExternalLinks: true,
  showSavedApps: true,
  showCollections: true,
  collectionVisibility: {},
  showReviews: true,
  showActivityHistory: false,
  showAchievements: true,
  showFollowLists: true,
  showStatistics: true,
  directoryListed: false,
};

export function normalizePrivacySettings(
  raw?: Partial<ProfilePrivacySettings> | null,
  fallbackPublicEnabled?: boolean
): ProfilePrivacySettings {
  const src = raw && typeof raw === 'object' ? raw : {};
  const colVis: Record<string, boolean> = {};
  if (src.collectionVisibility && typeof src.collectionVisibility === 'object') {
    for (const [k, v] of Object.entries(src.collectionVisibility)) {
      if (typeof k === 'string' && k.length > 0 && k.length <= 64 && typeof v === 'boolean') {
        colVis[k] = v;
      }
    }
  }
  return {
    publicProfile:
      typeof src.publicProfile === 'boolean'
        ? src.publicProfile
        : Boolean(fallbackPublicEnabled),
    accountPrivacy: src.accountPrivacy === 'private' ? 'private' : 'public',
    showDisplayName: typeof src.showDisplayName === 'boolean' ? src.showDisplayName : true,
    showAvatar: typeof src.showAvatar === 'boolean' ? src.showAvatar : true,
    showBio: typeof src.showBio === 'boolean' ? src.showBio : true,
    showLocation: typeof src.showLocation === 'boolean' ? src.showLocation : false,
    showExternalLinks: typeof src.showExternalLinks === 'boolean' ? src.showExternalLinks : true,
    showSavedApps: typeof src.showSavedApps === 'boolean' ? src.showSavedApps : true,
    showCollections: typeof src.showCollections === 'boolean' ? src.showCollections : true,
    collectionVisibility: colVis,
    showReviews: typeof src.showReviews === 'boolean' ? src.showReviews : true,
    showActivityHistory:
      typeof src.showActivityHistory === 'boolean' ? src.showActivityHistory : false,
    showAchievements: typeof src.showAchievements === 'boolean' ? src.showAchievements : true,
    showFollowLists: typeof src.showFollowLists === 'boolean' ? src.showFollowLists : true,
    showStatistics: typeof src.showStatistics === 'boolean' ? src.showStatistics : true,
    directoryListed: typeof src.directoryListed === 'boolean' ? src.directoryListed : false,
  };
}

export function isCollectionEffectivelyPublic(
  collection: LibraryCollection,
  privacy: ProfilePrivacySettings
): boolean {
  if (!privacy.publicProfile || !privacy.showCollections) return false;
  if (collection.id in privacy.collectionVisibility) {
    return Boolean(privacy.collectionVisibility[collection.id]);
  }
  return Boolean(collection.isPublic);
}

export function sanitizeExternalLinks(links?: ProfileSocialLinks | null): ProfileSocialLinks | undefined {
  if (!links || typeof links !== 'object') return undefined;
  const result: ProfileSocialLinks = {};
  const isSafeHttps = (val?: string) => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 240 || /\s/.test(trimmed)) return undefined;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return undefined;
      return parsed.toString();
    } catch {
      return undefined;
    }
  };
  const gh = isSafeHttps(links.github);
  const x = isSafeHttps(links.x);
  const li = isSafeHttps(links.linkedin);
  const mastodon = isSafeHttps(links.mastodon);
  const customUrl = isSafeHttps(links.customUrl);
  if (gh) result.github = gh;
  if (x) result.x = x;
  if (li) result.linkedin = li;
  if (mastodon) result.mastodon = mastodon;
  if (customUrl) result.customUrl = customUrl;
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Projects a strictly privacy-filtered PublicCuratorProfileData object.
 * Any disabled field is stripped completely so private information never enters
 * public Firestore documents, API responses, or public UI state.
 */
export function projectPublicProfile(params: {
  slug: string;
  ownerUid: string;
  profile: UserDeveloperProfile;
  privacy: ProfilePrivacySettings;
  library: LibraryItem[];
  collections: LibraryCollection[];
  communityActivity: UserCommunityActivityItem[];
  reputation: ReputationSummary;
  followersCount?: number;
  followingCount?: number;
}): PublicCuratorProfileData {
  const {
    slug,
    ownerUid,
    profile,
    privacy,
    library,
    collections,
    communityActivity,
    reputation,
    followersCount = 0,
    followingCount = 0,
  } = params;

  const cleanSlug = slug.trim().toLowerCase();
  const displayName = privacy.showDisplayName
    ? (profile.displayName || profile.githubUsername || `@${cleanSlug}`).trim().slice(0, 80)
    : `@${cleanSlug}`;

  const safeLinks = privacy.showExternalLinks
    ? sanitizeExternalLinks(profile.socialLinks)
    : undefined;

  // Featured / Saved showcase items (only if showSavedApps is enabled)
  let showcase: PublicCuratorShowcaseRepo[] = [];
  if (privacy.showSavedApps) {
    const featuredIds = new Set(
      (profile.featuredRepoIds ?? []).map((id) => id.trim().toLowerCase())
    );
    const ordered = [...library].sort((a, b) => {
      const aFeat = featuredIds.has(a.fullName.toLowerCase()) ? 1 : 0;
      const bFeat = featuredIds.has(b.fullName.toLowerCase()) ? 1 : 0;
      if (aFeat !== bFeat) return bFeat - aFeat;
      const aPin = a.pinned ? 1 : 0;
      const bPin = b.pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return b.stars - a.stars;
    });
    showcase = ordered.slice(0, 12).map((item) => ({
      fullName: item.fullName,
      owner: item.owner,
      repo: item.repo,
      name: item.name,
      description: item.description,
      category: item.category,
      language: item.language,
      stars: item.stars,
      defaultBranch: item.defaultBranch,
      pinned: Boolean(item.pinned || featuredIds.has(item.fullName.toLowerCase())),
      note: item.note,
      tags: item.tags,
    }));
  }

  // Public collections (respecting BOTH global showCollections AND individual per-collection visibility)
  const featuredColIds = new Set(profile.featuredCollectionIds ?? []);
  const publicCollections: PublicCollectionSummary[] = [];
  if (privacy.showCollections) {
    for (const col of collections) {
      if (!isCollectionEffectivelyPublic(col, privacy)) continue;
      const colItems = library
        .filter((item) => item.collectionId === col.id)
        .sort((a, b) => b.stars - a.stars);
      publicCollections.push({
        id: col.id,
        name: col.name,
        color: col.color,
        description: col.description,
        itemCount: colItems.length,
        featured: featuredColIds.has(col.id),
        repos: colItems.slice(0, 6).map((item) => ({
          fullName: item.fullName,
          owner: item.owner,
          repo: item.repo,
          name: item.name,
          language: item.language,
          stars: item.stars,
        })),
        updatedAt: col.updatedAt,
      });
    }
    publicCollections.sort(
      (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || b.itemCount - a.itemCount
    );
  }

  // Public reviews (only if showReviews is enabled)
  const publicReviews: PublicReviewSummary[] = privacy.showReviews
    ? communityActivity
        .filter((act) => act.kind === 'review' && Boolean(act.body))
        .slice(0, 20)
        .map((act) => ({
          repoKey: act.repoKey,
          fullName: act.fullName,
          rating: act.rating ?? 5,
          useCase: act.useCase,
          body: act.body ?? '',
          updatedAt: act.updatedAt,
        }))
    : [];

  // Public activity history (only if showActivityHistory is enabled)
  const publicActivity: PublicActivitySummary[] = privacy.showActivityHistory
    ? communityActivity.slice(0, 25).map((act) => ({
        activityKey: act.activityKey,
        kind: act.kind,
        label:
          act.kind === 'review'
            ? `Reviewed ${act.fullName} (${act.rating ?? 5}/5)`
            : `Upvoted ${act.fullName}`,
        targetFullName: act.fullName,
        occurredAt: act.updatedAt,
      }))
    : [];

  // Public achievements (only if showAchievements is enabled)
  const achievements = privacy.showAchievements ? reputation.earnedAchievements : [];

  const reviewsCount = communityActivity.filter((a) => a.kind === 'review').length;
  const upvotesCount = communityActivity.filter((a) => a.kind === 'upvote').length;

  return {
    slug: cleanSlug,
    ownerUid,
    displayName,
    githubUsername:
      privacy.showExternalLinks && profile.githubUsername ? profile.githubUsername : undefined,
    avatarUrl: privacy.showAvatar && profile.photoUrl ? profile.photoUrl : undefined,
    coverUrl: privacy.showAvatar && profile.coverUrl ? profile.coverUrl : undefined,
    headline: privacy.showBio && profile.headline ? profile.headline.trim().slice(0, 120) : undefined,
    bio: privacy.showBio && profile.bio ? profile.bio.trim().slice(0, 280) : undefined,
    role: privacy.showBio && profile.role ? profile.role.trim().slice(0, 60) : undefined,
    location:
      privacy.showLocation && profile.location ? profile.location.trim().slice(0, 60) : undefined,
    websiteUrl:
      privacy.showExternalLinks && profile.websiteUrl ? profile.websiteUrl.trim() : undefined,
    socialLinks: safeLinks,
    preferredStack: privacy.showBio ? profile.preferredStack.slice(0, 8) : [],
    memberSince: profile.createdAt || undefined,
    isVerified: Boolean(profile.isVerified),
    verificationLabel:
      profile.isVerified && profile.verificationLabel ? profile.verificationLabel : undefined,
    membershipLevel: reputation.level,
    reputationPoints: privacy.showStatistics ? reputation.totalPoints : undefined,
    savedReposCount: privacy.showStatistics && privacy.showSavedApps ? library.length : undefined,
    collectionsCount:
      privacy.showStatistics && privacy.showCollections ? publicCollections.length : undefined,
    reviewsCount: privacy.showStatistics && privacy.showReviews ? reviewsCount : undefined,
    upvotesCount: privacy.showStatistics ? upvotesCount : undefined,
    followersCount,
    followingCount,
    directoryListed: Boolean(privacy.publicProfile && privacy.directoryListed),
    isDiscoverable: Boolean(privacy.publicProfile),
    accountPrivacy: privacy.accountPrivacy === 'private' ? 'private' : 'public',
    showStatistics: privacy.showStatistics,
    showFollowLists: privacy.showFollowLists,
    updatedAt: new Date().toISOString(),
    showcase,
    publicCollections,
    publicReviews,
    publicActivity,
    achievements,
  };
}

/**
 * Builds a complete, portable JSON export of the user's private & public GitiHub account data.
 */
export function buildAccountDataExport(params: {
  uid: string;
  email: string | null;
  profile: UserDeveloperProfile;
  privacy: ProfilePrivacySettings;
  library: LibraryItem[];
  collections: LibraryCollection[];
  communityActivity: UserCommunityActivityItem[];
  reputation: ReputationSummary;
  notifications: UserNotification[];
  blockedUsers: BlockedUserRecord[];
}): string {
  const payload = {
    schemaVersion: 'gitihub-account-export/v1',
    exportedAt: new Date().toISOString(),
    account: {
      uid: params.uid,
      email: params.email,
      createdAt: params.profile.createdAt ?? null,
    },
    profile: params.profile,
    privacy: params.privacy,
    reputation: {
      totalPoints: params.reputation.totalPoints,
      membershipLevel: params.reputation.level,
      breakdown: params.reputation.breakdown,
      earnedAchievements: params.reputation.earnedAchievements,
      ledger: params.reputation.ledger,
    },
    softwarePortfolio: {
      savedCount: params.library.length,
      wishlistCount: params.library.filter((i) => i.wishlisted).length,
      collections: params.collections,
      library: params.library,
    },
    communityActivity: params.communityActivity,
    notifications: params.notifications,
    blockedUsers: params.blockedUsers,
  };
  return JSON.stringify(payload, null, 2);
}
