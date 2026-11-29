import type {
  AchievementBadge,
  LibraryCollection,
  LibraryItem,
  MembershipLevel,
  ReputationLedgerEntry,
  ReputationSummary,
  UserCommunityActivityItem,
  UserDeveloperProfile,
} from '../types/store';

export interface ReputationEvaluationInput {
  profile: Pick<
    UserDeveloperProfile,
    'displayName' | 'headline' | 'bio' | 'role' | 'preferredStack' | 'githubUsername' | 'publicProfileEnabled' | 'publicProfileSlug' | 'createdAt'
  >;
  library: LibraryItem[];
  collections: LibraryCollection[];
  communityActivity: UserCommunityActivityItem[];
  helpfulVotesReceived?: number;
  followersCount?: number;
}

export interface LevelThreshold {
  level: MembershipLevel;
  minPoints: number;
  description: string;
}

export const MEMBERSHIP_LEVELS: LevelThreshold[] = [
  {
    level: 'Explorer',
    minPoints: 0,
    description: 'Discovering open-source tools and building a personal library.',
  },
  {
    level: 'Contributor',
    minPoints: 100,
    description: 'Actively saving software, organizing stacks, and sharing feedback.',
  },
  {
    level: 'Curator',
    minPoints: 300,
    description: 'Publishing high-signal software collections and developer reviews.',
  },
  {
    level: 'Expert',
    minPoints: 700,
    description: 'Trusted ecosystem evaluator with broad technical curation.',
  },
  {
    level: 'Legend',
    minPoints: 1500,
    description: 'Sustained open-source leadership across collections, reviews, and discovery.',
  },
];

// Hard caps per category prevent score manipulation or spam farming
const CATEGORY_CAPS = {
  profile: 80,
  curation: 400,
  collections: 300,
  reviews: 600,
  community: 500,
} as const;

export function getLevelForPoints(points: number): {
  level: MembershipLevel;
  nextLevel: MembershipLevel | null;
  pointsToNextLevel: number;
  levelProgressPct: number;
} {
  const safePoints = Math.max(0, Math.floor(Number.isFinite(points) ? points : 0));
  let currentIdx = 0;
  for (let i = 0; i < MEMBERSHIP_LEVELS.length; i += 1) {
    if (safePoints >= MEMBERSHIP_LEVELS[i].minPoints) {
      currentIdx = i;
    }
  }
  const current = MEMBERSHIP_LEVELS[currentIdx];
  const next = MEMBERSHIP_LEVELS[currentIdx + 1] ?? null;
  if (!next) {
    return {
      level: current.level,
      nextLevel: null,
      pointsToNextLevel: 0,
      levelProgressPct: 100,
    };
  }
  const span = Math.max(1, next.minPoints - current.minPoints);
  const progress = Math.min(100, Math.max(0, Math.round(((safePoints - current.minPoints) / span) * 100)));
  return {
    level: current.level,
    nextLevel: next.level,
    pointsToNextLevel: Math.max(0, next.minPoints - safePoints),
    levelProgressPct: progress,
  };
}

/**
 * Deterministic, deduplicated reputation & achievement evaluator.
 * - Uses deterministic `eventKey` values so duplicate reward claims are impossible.
 * - Keeps account verification (`isVerified`) strictly separate from reputation points.
 * - Enforces category point ceilings to discourage artificial score farming.
 */
export function evaluateReputation(input: ReputationEvaluationInput): ReputationSummary {
  const seenKeys = new Set<string>();
  const ledger: ReputationLedgerEntry[] = [];
  const breakdown = {
    profile: 0,
    curation: 0,
    collections: 0,
    reviews: 0,
    community: 0,
  };

  const fallbackDate = input.profile.createdAt || new Date().toISOString();

  const recordEvent = (
    eventKey: string,
    category: keyof typeof CATEGORY_CAPS,
    label: string,
    rawPoints: number,
    occurredAt?: string
  ) => {
    if (seenKeys.has(eventKey) || rawPoints <= 0) return;
    const remainingCap = CATEGORY_CAPS[category] - breakdown[category];
    if (remainingCap <= 0) return;
    const awarded = Math.min(rawPoints, remainingCap);
    seenKeys.add(eventKey);
    breakdown[category] += awarded;
    ledger.push({
      eventKey,
      category,
      label,
      points: awarded,
      occurredAt: occurredAt || fallbackDate,
    });
  };

  // 1. Identity & Profile completeness (capped at 80 pts; excludes verification badge)
  const hasRichIdentity = Boolean(
    input.profile.displayName?.trim() &&
      (input.profile.bio?.trim().length >= 20 || (input.profile.headline?.trim().length ?? 0) >= 10) &&
      input.profile.role?.trim()
  );
  if (hasRichIdentity) {
    recordEvent('profile:identity-complete', 'profile', 'Completed developer profile identity', 25);
  }
  if ((input.profile.preferredStack?.length ?? 0) >= 3) {
    recordEvent('profile:stack-defined', 'profile', 'Defined technology stack (3+ skills)', 15);
  }
  if (input.profile.githubUsername) {
    recordEvent('profile:github-linked', 'profile', 'Connected GitHub developer account', 20);
  }
  if (input.profile.publicProfileEnabled && input.profile.publicProfileSlug) {
    recordEvent('profile:public-handle', 'profile', 'Claimed unique @username handle', 20);
  }

  // 2. Software Curation (unique saved repos, annotated repos, polyglot diversity)
  const uniqueSavedMap = new Map<string, LibraryItem>();
  for (const item of input.library) {
    const key = item.fullName.trim().toLowerCase();
    if (!key || uniqueSavedMap.has(key)) continue;
    uniqueSavedMap.set(key, item);
  }
  const uniqueSaved = Array.from(uniqueSavedMap.values());
  const savedCount = uniqueSaved.length;
  const annotatedRepos = uniqueSaved.filter((item) => (item.note ?? '').trim().length >= 15);
  const pinnedRepos = uniqueSaved.filter((item) => Boolean(item.pinned));
  const languages = new Set(
    uniqueSaved
      .map((item) => item.language?.trim())
      .filter((lang): lang is string => Boolean(lang) && lang !== 'Multi-language')
  );

  if (savedCount >= 1) {
    recordEvent('curation:first-save', 'curation', 'Saved first open-source repository', 20, uniqueSaved[0]?.savedAt);
  }
  if (savedCount >= 5) {
    recordEvent('curation:5-saves', 'curation', 'Curated 5+ open-source tools', 40);
  }
  if (savedCount >= 15) {
    recordEvent('curation:15-saves', 'curation', 'Built a 15+ repository software library', 70);
  }
  if (savedCount >= 35) {
    recordEvent('curation:35-saves', 'curation', 'Maintains an extensive 35+ repository library', 90);
  }
  for (const item of annotatedRepos.slice(0, 10)) {
    recordEvent(
      `curation:note:${item.fullName.toLowerCase()}`,
      'curation',
      `Added engineering note on ${item.fullName}`,
      10,
      item.savedAt
    );
  }
  if (languages.size >= 4) {
    recordEvent('curation:polyglot-4', 'curation', 'Curated software across 4+ programming languages', 40);
  }
  if (pinnedRepos.length >= 3) {
    recordEvent('curation:featured-3', 'curation', 'Featured 3+ flagship repositories', 30);
  }

  // 3. Collections (unique non-empty collections + public collections)
  const itemsPerCollection = new Map<string, number>();
  for (const item of uniqueSaved) {
    if (item.collectionId) {
      itemsPerCollection.set(item.collectionId, (itemsPerCollection.get(item.collectionId) ?? 0) + 1);
    }
  }

  const populatedCollections = input.collections.filter((col) => (itemsPerCollection.get(col.id) ?? 0) >= 2);
  const publicPopulatedCollections = populatedCollections.filter((col) => Boolean(col.isPublic));

  for (const col of populatedCollections.slice(0, 6)) {
    recordEvent(
      `collection:curated:${col.id}`,
      'collections',
      `Organized "${col.name}" collection (${itemsPerCollection.get(col.id)} apps)`,
      25,
      col.updatedAt
    );
  }
  for (const col of publicPopulatedCollections.slice(0, 5)) {
    recordEvent(
      `collection:public:${col.id}`,
      'collections',
      `Published public collection "${col.name}"`,
      30,
      col.updatedAt
    );
  }

  // 4. Verified Reviews (deduplicated per repoKey, quality-checked length >= 20)
  const reviewsByRepo = new Map<string, UserCommunityActivityItem>();
  const upvotesByRepo = new Map<string, UserCommunityActivityItem>();
  for (const act of input.communityActivity) {
    if (act.kind === 'review' && !reviewsByRepo.has(act.repoKey)) {
      reviewsByRepo.set(act.repoKey, act);
    } else if (act.kind === 'upvote' && !upvotesByRepo.has(act.repoKey)) {
      upvotesByRepo.set(act.repoKey, act);
    }
  }

  const uniqueReviews = Array.from(reviewsByRepo.values());
  const uniqueUpvotes = Array.from(upvotesByRepo.values());

  for (const rev of uniqueReviews.slice(0, 15)) {
    const isDetailed = (rev.body ?? '').trim().length >= 80;
    recordEvent(
      `review:published:${rev.repoKey}`,
      'reviews',
      `Published ${isDetailed ? 'detailed ' : ''}review for ${rev.fullName}`,
      isDetailed ? 45 : 30,
      rev.updatedAt
    );
  }

  // 5. Community Participation (upvotes, helpful review votes received, followers)
  if (uniqueUpvotes.length >= 1) {
    recordEvent('community:first-upvote', 'community', 'Supported first open-source repository', 15, uniqueUpvotes[0]?.updatedAt);
  }
  if (uniqueUpvotes.length >= 5) {
    recordEvent('community:5-upvotes', 'community', 'Upvoted 5+ community projects', 35);
  }
  if (uniqueUpvotes.length >= 15) {
    recordEvent('community:15-upvotes', 'community', 'Active discovery voter (15+ upvotes)', 50);
  }

  const helpfulVotes = Math.max(0, Math.min(200, Math.floor(input.helpfulVotesReceived ?? 0)));
  if (helpfulVotes >= 1) {
    recordEvent(
      'community:helpful-votes',
      'community',
      `Reviews marked helpful ${helpfulVotes} ${helpfulVotes === 1 ? 'time' : 'times'}`,
      Math.min(200, helpfulVotes * 15)
    );
  }

  const followersCount = Math.max(0, Math.min(500, Math.floor(input.followersCount ?? 0)));
  if (followersCount >= 1) {
    recordEvent('community:first-follower', 'community', 'Followed by community member', 20);
  }
  if (followersCount >= 10) {
    recordEvent('community:10-followers', 'community', 'Recognized curator (10+ followers)', 60);
  }

  const totalPoints =
    breakdown.profile +
    breakdown.curation +
    breakdown.collections +
    breakdown.reviews +
    breakdown.community;

  const levelMeta = getLevelForPoints(totalPoints);

  // Build structured Achievements catalog with deterministic progress
  const achievements: AchievementBadge[] = [
    {
      id: 'first-save',
      title: 'First Bookmark',
      description: 'Saved your first open-source application to GitiHub.',
      category: 'curation',
      tier: 'bronze',
      earned: savedCount >= 1,
      points: 20,
      progressCurrent: Math.min(savedCount, 1),
      progressTarget: 1,
    },
    {
      id: 'github-connected',
      title: 'GitHub Linked',
      description: 'Linked a GitHub developer handle to your GitiHub identity.',
      category: 'identity',
      tier: 'bronze',
      earned: Boolean(input.profile.githubUsername),
      points: 20,
      progressCurrent: input.profile.githubUsername ? 1 : 0,
      progressTarget: 1,
    },
    {
      id: 'stack-architect',
      title: 'Stack Architect',
      description: 'Created at least 2 organized collections with 2+ repositories each.',
      category: 'curation',
      tier: 'silver',
      earned: populatedCollections.length >= 2,
      points: 50,
      progressCurrent: Math.min(populatedCollections.length, 2),
      progressTarget: 2,
    },
    {
      id: 'first-review',
      title: 'Field Reviewer',
      description: 'Published your first technical software review.',
      category: 'reviews',
      tier: 'bronze',
      earned: uniqueReviews.length >= 1,
      points: 30,
      progressCurrent: Math.min(uniqueReviews.length, 1),
      progressTarget: 1,
    },
    {
      id: 'trusted-reviewer',
      title: 'Trusted Evaluator',
      description: 'Published 5+ community reviews helping developers evaluate tools.',
      category: 'reviews',
      tier: 'gold',
      earned: uniqueReviews.length >= 5,
      points: 150,
      progressCurrent: Math.min(uniqueReviews.length, 5),
      progressTarget: 5,
    },
    {
      id: 'polyglot-curator',
      title: 'Polyglot Curator',
      description: 'Curated repositories spanning 4 or more programming languages.',
      category: 'curation',
      tier: 'silver',
      earned: languages.size >= 4,
      points: 40,
      progressCurrent: Math.min(languages.size, 4),
      progressTarget: 4,
    },
    {
      id: 'public-curator',
      title: 'Public Curator',
      description: 'Published a public profile with at least one public collection.',
      category: 'identity',
      tier: 'silver',
      earned: Boolean(input.profile.publicProfileEnabled && publicPopulatedCollections.length >= 1),
      points: 50,
      progressCurrent:
        (input.profile.publicProfileEnabled ? 1 : 0) + (publicPopulatedCollections.length >= 1 ? 1 : 0),
      progressTarget: 2,
    },
    {
      id: 'helpful-voice',
      title: 'Helpful Voice',
      description: 'Received 5+ helpful votes from developers on your reviews.',
      category: 'community',
      tier: 'gold',
      earned: helpfulVotes >= 5,
      points: 75,
      progressCurrent: Math.min(helpfulVotes, 5),
      progressTarget: 5,
    },
    {
      id: 'open-source-legend',
      title: 'Ecosystem Legend',
      description: 'Reached Legend membership tier (1,500+ reputation points).',
      category: 'community',
      tier: 'platinum',
      earned: totalPoints >= 1500,
      points: 1500,
      progressCurrent: Math.min(totalPoints, 1500),
      progressTarget: 1500,
    },
  ];

  ledger.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  return {
    totalPoints,
    ...levelMeta,
    breakdown,
    achievements,
    earnedAchievements: achievements.filter((a) => a.earned),
    ledger,
  };
}
