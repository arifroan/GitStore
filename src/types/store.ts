export type StoreCategory =
  | 'All Apps'
  | 'Developer Tools'
  | 'Desktop Apps'
  | 'AI & Local ML'
  | 'Creative & Media'
  | 'CLI & Systems'
  | 'Self-Hosted'
  | 'Web & UI Frameworks'
  | 'Databases & Backend'
  | 'Security & Privacy'
  | 'DevOps & Cloud'
  | 'Mobile & Cross-Platform'
  | 'Game Dev & 3D Graphics'
  | 'Data Science & Engineering'
  | 'Automation & AI Agents';

export type PlatformId = 'all' | 'macos' | 'windows' | 'linux' | 'android' | 'web';

export type SortOption = 'featured' | 'stars' | 'updated' | 'name';

export interface StoreApp {
  id: string;
  owner: string;
  repo: string;
  name: string;
  tagline: string;
  description: string;
  category: Exclude<StoreCategory, 'All Apps'>;
  platforms: Exclude<PlatformId, 'all'>[];
  language: string;
  license: string;
  licenseKey?: string | null;
  licenseName?: string;
  stars: number;
  forks?: number;
  openIssues?: number;
  weeklyCommits?: number;
  latestVersion: string;
  updatedAt: string;
  createdAt?: string;
  archived?: boolean;
  defaultBranch: string;
  homepage?: string;
  installHint?: {
    label: string;
    command: string;
  };
  coverImage: string;
  featured?: boolean;
  avatarUrl?: string;
}

export interface GitHubRepoResponse {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  watchers_count: number;
  subscribers_count?: number;
  language: string | null;
  topics?: string[];
  default_branch: string;
  pushed_at: string;
  updated_at: string;
  created_at: string;
  size: number;
  archived?: boolean;
  license: {
    key: string;
    name: string;
    spdx_id: string | null;
  } | null;
  owner: {
    login: string;
    avatar_url: string;
    html_url: string;
    type: string;
  };
}

export interface GitHubReleaseAsset {
  id: number;
  name: string;
  label: string | null;
  content_type: string;
  size: number;
  download_count: number;
  browser_download_url: string;
  updated_at: string;
}

export interface GitHubRelease {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  tarball_url: string | null;
  zipball_url: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string;
  assets: GitHubReleaseAsset[];
}

export interface GitHubContentEntry {
  name: string;
  path: string;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  size: number;
  html_url: string;
  download_url: string | null;
}

export interface GitHubFilePreview {
  name: string;
  path: string;
  size: number;
  truncated?: boolean;
  binary?: boolean;
  content: string;
  html_url: string;
  download_url: string | null;
}

export interface GitHubLatestCommit {
  sha: string;
  shortSha: string;
  message: string;
  fullMessage: string;
  timestamp: string | null;
  authorName: string;
  authorLogin: string | null;
  authorAvatarUrl: string | null;
  htmlUrl: string;
}

export interface GitHubLicenseDetails {
  fileName: string;
  path: string;
  htmlUrl: string;
  key: string;
  name: string;
  spdxId: string | null;
  content: string;
  truncated: boolean;
}

export interface GitHubTopContributor {
  login: string;
  avatarUrl: string;
  htmlUrl: string;
  contributions: number;
}

export interface GitHubContributorsSummary {
  count: number | null;
  isApproximate?: boolean;
  htmlUrl: string;
  topContributors?: GitHubTopContributor[];
}

export interface StarGrowthPoint {
  date: string;
  label: string;
  stars: number;
  cumulative: number;
}

export interface GitHubStarGrowthResponse {
  owner: string;
  repo: string;
  totalStars: number;
  totalAdded: number;
  windowDays: number;
  observedDays: number;
  observedHours: number;
  granularity: 'daily' | 'hourly';
  source: 'stargazers' | 'events';
  isPartialWindow: boolean;
  peakBucket: {
    label: string;
    stars: number;
  } | null;
  points: StarGrowthPoint[];
}

export interface StarHistoryPoint {
  date: string;
  timestamp: number;
  label: string;
  stars: number;
  delta: number;
  isLiveTotal?: boolean;
}

export interface GitHubStarHistoryResponse {
  owner: string;
  repo: string;
  createdAt: string;
  totalStars: number;
  sampledPages: number;
  cappedAt40k: boolean;
  source?: 'ossinsight' | 'github-stargazers';
  avgStarsPerMonth: number;
  peakInterval: {
    fromLabel: string;
    toLabel: string;
    delta: number;
  } | null;
  points: StarHistoryPoint[];
}

export interface StarSparklinePoint {
  date: string;
  label: string;
  stars: number;
  cumulative: number;
}

export interface StarSparklineSeries {
  fullName: string;
  totalAdded30d: number;
  peakDay: {
    label: string;
    stars: number;
  } | null;
  source: 'ossinsight' | 'github';
  points: StarSparklinePoint[];
}

export type CollectionColor = 'blue' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate';

export type MembershipLevel = 'Explorer' | 'Contributor' | 'Curator' | 'Expert' | 'Legend';

export interface ProfileSocialLinks {
  github?: string;
  x?: string;
  linkedin?: string;
  mastodon?: string;
  customUrl?: string;
}

export type AccountPrivacyMode = 'public' | 'private';

export interface ProfilePrivacySettings {
  publicProfile: boolean;
  accountPrivacy?: AccountPrivacyMode;
  showDisplayName: boolean;
  showAvatar: boolean;
  showBio: boolean;
  showLocation: boolean;
  showExternalLinks: boolean;
  showSavedApps: boolean;
  showCollections: boolean;
  collectionVisibility: Record<string, boolean>;
  showReviews: boolean;
  showActivityHistory: boolean;
  showAchievements: boolean;
  showFollowLists: boolean;
  showStatistics: boolean;
  directoryListed: boolean;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  category: 'curation' | 'reviews' | 'community' | 'identity';
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  earned: boolean;
  earnedAt?: string;
  points: number;
  progressCurrent?: number;
  progressTarget?: number;
}

export interface ReputationLedgerEntry {
  eventKey: string;
  category: 'profile' | 'curation' | 'collections' | 'reviews' | 'community';
  label: string;
  points: number;
  occurredAt: string;
}

export interface ReputationSummary {
  totalPoints: number;
  level: MembershipLevel;
  nextLevel: MembershipLevel | null;
  pointsToNextLevel: number;
  levelProgressPct: number;
  breakdown: {
    profile: number;
    curation: number;
    collections: number;
    reviews: number;
    community: number;
  };
  achievements: AchievementBadge[];
  earnedAchievements: AchievementBadge[];
  ledger: ReputationLedgerEntry[];
}

export interface LibraryCollection {
  id: string;
  name: string;
  color: CollectionColor;
  description?: string;
  isPublic?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryItem {
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  category: string;
  language: string;
  stars: number;
  defaultBranch: string;
  installCommand?: string;
  collectionId?: string | null;
  note?: string;
  tags?: string[];
  pinned?: boolean;
  wishlisted?: boolean;
  savedAt: string;
}

export interface UserDeveloperProfile {
  displayName: string;
  githubUsername: string | null;
  photoUrl: string | null;
  headline?: string;
  bio: string;
  role: string;
  location: string;
  websiteUrl: string;
  socialLinks?: ProfileSocialLinks;
  preferredStack: string[];
  featuredRepoIds?: string[];
  featuredCollectionIds?: string[];
  privacy?: ProfilePrivacySettings;
  isVerified?: boolean;
  verificationLabel?: string | null;
  publicProfileEnabled: boolean;
  publicProfileSlug: string | null;
  usernameChangedAt?: string | null;
  accountPrivacy?: AccountPrivacyMode;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface UserCommunityActivityItem {
  activityKey: string;
  kind: 'upvote' | 'review';
  repoKey: string;
  fullName: string;
  rating?: number;
  useCase?: string;
  body?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublishedShareSummary {
  id: string;
  kind: 'library' | 'repo';
  title: string;
  subtitle: string;
  url: string;
  itemCount?: number;
  activeTab?: string;
  color?: CollectionColor;
  createdAt: string;
}

export interface PublicCuratorShowcaseRepo {
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  category: string;
  language: string;
  stars: number;
  defaultBranch: string;
  pinned?: boolean;
  note?: string;
  tags?: string[];
}

export interface PublicCollectionSummary {
  id: string;
  name: string;
  color: CollectionColor;
  description?: string;
  itemCount: number;
  featured?: boolean;
  repos: Array<{
    fullName: string;
    owner: string;
    repo: string;
    name: string;
    language: string;
    stars: number;
  }>;
  updatedAt: string;
}

export interface PublicReviewSummary {
  repoKey: string;
  fullName: string;
  rating: number;
  useCase?: string;
  body: string;
  helpfulCount?: number;
  updatedAt: string;
}

export interface PublicActivitySummary {
  activityKey: string;
  kind: 'upvote' | 'review' | 'collection' | 'curation';
  label: string;
  targetFullName?: string;
  occurredAt: string;
}

export interface MemberCardProfile {
  username: string;
  ownerUid?: string;
  displayName: string;
  avatarUrl?: string;
  headline?: string;
  bio?: string;
  role?: string;
  isVerified?: boolean;
  verificationLabel?: string;
  membershipLevel: MembershipLevel;
  reputationPoints?: number;
  reviewsCount?: number;
  savedReposCount?: number;
  collectionsCount?: number;
  followersCount?: number;
  followingCount?: number;
  accountPrivacy?: AccountPrivacyMode;
  showStatistics?: boolean;
  achievements?: Array<{ id: string; title: string; tier: AchievementBadge['tier'] }>;
  featuredRepos?: Array<{
    fullName: string;
    owner: string;
    repo: string;
    name: string;
    language: string;
    stars: number;
  }>;
}

export interface PublicCuratorProfileData {
  slug: string;
  ownerUid: string;
  displayName: string;
  githubUsername?: string;
  avatarUrl?: string;
  headline?: string;
  bio?: string;
  role?: string;
  location?: string;
  websiteUrl?: string;
  socialLinks?: ProfileSocialLinks;
  preferredStack: string[];
  memberSince?: string;
  isVerified?: boolean;
  verificationLabel?: string;
  membershipLevel: MembershipLevel;
  reputationPoints?: number;
  savedReposCount?: number;
  collectionsCount?: number;
  reviewsCount?: number;
  upvotesCount?: number;
  followersCount?: number;
  followingCount?: number;
  directoryListed?: boolean;
  isDiscoverable?: boolean;
  accountPrivacy?: AccountPrivacyMode;
  privateContentLocked?: boolean;
  showStatistics?: boolean;
  showFollowLists?: boolean;
  updatedAt: string;
  showcase: PublicCuratorShowcaseRepo[];
  publicCollections: PublicCollectionSummary[];
  publicReviews: PublicReviewSummary[];
  publicActivity: PublicActivitySummary[];
  achievements: AchievementBadge[];
}

export interface MemberFollowRecord {
  id: string;
  followerUid: string;
  followerUsername?: string;
  followerDisplayName?: string;
  followerAvatarUrl?: string;
  targetUid: string;
  targetUsername: string;
  targetDisplayName: string;
  targetAvatarUrl?: string;
  targetAccountPrivacy?: AccountPrivacyMode;
  createdAt: string;
}

export interface FollowRequestRecord {
  id: string;
  requesterUid: string;
  requesterUsername?: string;
  requesterDisplayName: string;
  requesterAvatarUrl?: string;
  targetUid: string;
  targetUsername: string;
  targetDisplayName: string;
  targetAvatarUrl?: string;
  createdAt: string;
}

export interface GitHubUserSearchItem {
  id: number;
  login: string;
  avatarUrl: string;
  htmlUrl: string;
  type: 'User' | 'Organization';
}

export interface GitHubUserProfileDetail {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
  type: 'User' | 'Organization';
  bio: string;
  company: string | null;
  blog: string | null;
  location: string | null;
  twitterUsername: string | null;
  followers: number;
  following: number;
  publicRepos: number;
  publicGists: number;
  createdAt: string;
  repos: Array<{
    fullName: string;
    owner: string;
    repo: string;
    name: string;
    description: string;
    language: string;
    stars: number;
    forks: number;
    defaultBranch: string;
    updatedAt: string;
    htmlUrl: string;
    fork?: boolean;
    archived?: boolean;
  }>;
}

export interface UserNotification {
  id: string;
  recipientUid: string;
  actorUid?: string;
  actorName: string;
  actorUsername?: string;
  kind:
    | 'follow'
    | 'follow_request'
    | 'follow_approved'
    | 'helpful_review'
    | 'achievement'
    | 'system';
  title: string;
  message: string;
  targetPath?: string;
  read: boolean;
  createdAt: string;
}

export interface BlockedUserRecord {
  blockedUid: string;
  blockedUsername?: string;
  blockedDisplayName?: string;
  reason?: string;
  createdAt: string;
}

export interface ModerationReportInput {
  targetType: 'profile' | 'review' | 'collection';
  targetId: string;
  targetOwnerUid?: string;
  reason: 'spam' | 'harassment' | 'impersonation' | 'misleading' | 'other';
  details: string;
}

export interface ConnectedOrganization {
  id: string;
  login: string;
  name: string;
  avatarUrl?: string;
  description?: string;
  collectionId: string;
  publicReposCount: number;
  importedCount: number;
  includeForks: boolean;
  includeArchived: boolean;
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubOrgProfile {
  login: string;
  name: string;
  avatarUrl: string | null;
  description: string;
  htmlUrl: string;
  publicRepos: number;
}

export interface GitHubOrgRepoSummary {
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  defaultBranch: string;
  archived: boolean;
  fork: boolean;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubOrgReposResponse {
  org: GitHubOrgProfile;
  repos: GitHubOrgRepoSummary[];
  totalMatched: number;
  truncated: boolean;
  fetchedAt: string;
}

export interface GitHubStarsSyncConfig {
  enabled: boolean;
  username: string | null;
  collectionId: string | null;
  lastSyncedAt: string | null;
}

export interface GitHubUserStarredProfile {
  login: string;
  name: string;
  avatarUrl: string | null;
  htmlUrl: string;
}

export interface GitHubStarredRepoSummary {
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  defaultBranch: string;
  archived: boolean;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubUserStarredResponse {
  user: GitHubUserStarredProfile;
  repos: GitHubStarredRepoSummary[];
  totalReturned: number;
  truncated: boolean;
  fetchedAt: string;
}

export interface StarsSyncOutcome {
  username: string;
  collectionId: string;
  collectionName: string;
  addedCount: number;
  updatedCount: number;
  totalFetched: number;
  truncated: boolean;
}

export interface SearchFilterOptions {
  language: string;
  license: string;
  minStars: number;
}

export interface TopicHub {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  icon:
    | 'bot'
    | 'terminal'
    | 'server'
    | 'cpu'
    | 'layers'
    | 'container'
    | 'smartphone'
    | 'gamepad'
    | 'database'
    | 'workflow';
  query: string;
  filters?: Partial<SearchFilterOptions>;
}

export interface StarterStack {
  id: string;
  title: string;
  role: string;
  summary: string;
  color: CollectionColor;
  repoIds: string[];
  installNote: string;
}

export interface OpenSourceAlternative {
  id: string;
  proprietaryName: string;
  proprietaryDomain: string;
  summary: string;
  replacementRepoIds: string[];
}

export interface EditorialSpotlight {
  id: string;
  title: string;
  kicker: string;
  thesis: string;
  repoIds: string[];
}

export interface RepoReviewItem {
  id: string;
  repoKey: string;
  fullName: string;
  ownerUid: string;
  authorName: string;
  authorUsername?: string;
  authorAvatarUrl?: string;
  authorLevel?: MembershipLevel;
  authorVerified?: boolean;
  helpfulCount?: number;
  rating: number;
  useCase?: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiRepoRecommendation {
  fullName: string;
  name: string;
  reason: string;
  stars?: number;
  forks?: number;
  openIssues?: number;
  language?: string;
  license?: string;
  description?: string;
  defaultBranch?: string;
  updatedAt?: string;
  avatarUrl?: string;
  verified?: boolean;
}

export interface AiRepoBrief {
  summary: string;
  idealFor: string;
  maturitySignal: string;
  strengths: string[];
  tradeOffs: string[];
  quickstartHint: string;
  recommendations: AiRepoRecommendation[];
}

export interface AiRepoBriefResponse {
  owner: string;
  repo: string;
  brief: AiRepoBrief;
  cached: boolean;
  generatedAt: string;
  model?: string;
}

export interface AiRepoAskMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiRepoAskResponse {
  owner: string;
  repo: string;
  answer: string;
  followUps: string[];
  generatedAt: string;
  model?: string;
}

export type TrendingSince = 'daily' | 'weekly' | 'monthly';

export interface TrendingRepoItem {
  rank: number;
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  language: string;
  languageColor: string | null;
  stars: number;
  forks: number;
  starsToday: number | null;
  since: TrendingSince;
  htmlUrl: string;
  updatedAt: string;
  defaultBranch: string;
  license: string;
  openIssues?: number;
  avatarUrl?: string;
}

export interface GitHubTrendingResponse {
  since: TrendingSince;
  language: string | null;
  source: 'github-trending' | 'github-search';
  fetchedAt: string;
  items: TrendingRepoItem[];
}

export interface RepoVisitRecord {
  fullName: string;
  lastVisitedAt: string;
  lastSeenReleaseTag?: string | null;
  lastSeenReleasePublishedAt?: string | null;
}

export interface LatestReleaseSummary {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  prerelease: boolean;
}

export interface SimilarRepoItem {
  id: number;
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  openIssues: number;
  license: string;
  licenseKey?: string | null;
  licenseName?: string;
  defaultBranch: string;
  updatedAt: string;
  createdAt?: string;
  homepage?: string;
  htmlUrl: string;
  avatarUrl?: string;
  topics: string[];
  sharedTopics: string[];
}

export interface GitHubSimilarReposResponse {
  owner: string;
  repo: string;
  sourceTopics: string[];
  activeTopics: string[];
  selectedTopic: string | null;
  strategy: 'topics' | 'language-fallback';
  items: SimilarRepoItem[];
}

export type DependencyGroup = 'runtime' | 'dev' | 'peer' | 'optional';

export type DependencyRiskLevel = 'ok' | 'caution' | 'warning';

export interface ParsedDependencyItem {
  name: string;
  spec: string;
  group: DependencyGroup;
  ecosystem: 'npm' | 'pypi';
  registryUrl: string;
  specStatus:
    | 'exact'
    | 'semver-range'
    | 'workspace'
    | 'unpinned'
    | 'broad-range'
    | 'prerelease'
    | 'vcs-url'
    | 'legacy';
  riskLevel: DependencyRiskLevel;
  riskNote: string | null;
}

export interface StackHighlight {
  label: string;
  category: 'Framework' | 'UI' | 'Backend' | 'Data' | 'AI / ML' | 'Tooling' | 'Testing' | 'Security';
  packageName: string;
}

export interface DependencyRiskSignal {
  id: 'legacy' | 'unpinned' | 'vcs-url' | 'broad-range' | 'prerelease';
  level: 'caution' | 'warning';
  label: string;
  detail: string;
}

export interface ParsedDependencyManifest {
  fileName: 'package.json' | 'requirements.txt';
  path: string;
  ecosystem: 'npm' | 'pypi';
  htmlUrl: string;
  meta: {
    packageName?: string;
    packageVersion?: string;
    packageManager?: string;
    engines?: Record<string, string>;
    hasWorkspaces?: boolean;
    scriptsCount?: number;
    referencedFiles?: string[];
  };
  counts: {
    total: number;
    runtime: number;
    dev: number;
    peer: number;
    optional: number;
    pinned: number;
    attention: number;
  };
  truncated: boolean;
  riskSignals: DependencyRiskSignal[];
  dependencies: ParsedDependencyItem[];
}

export interface GitHubRepoDependenciesResponse {
  owner: string;
  repo: string;
  branch: string;
  manifests: ParsedDependencyManifest[];
  stackHighlights: StackHighlight[];
  fetchedAt: string;
}

export interface GitHubRepoTreeEntry {
  path: string;
  name: string;
  type: 'file' | 'dir';
  size: number;
}

export interface GitHubRepoTreeResponse {
  owner: string;
  repo: string;
  branch: string;
  truncated: boolean;
  totalCount: number;
  entries: GitHubRepoTreeEntry[];
}

export interface AnalyticsWeeklyCommitPoint {
  weekStart: string;
  label: string;
  commits: number;
}

export interface AnalyticsDailyCommitPoint {
  date: string;
  label: string;
  commits: number;
  rollingAvg: number;
}

export interface AnalyticsContributorVelocityItem {
  login: string;
  avatarUrl: string;
  htmlUrl: string;
  totalContributions: number;
  recentCommits: number;
  sharePct: number;
}

export interface AnalyticsDayBucket {
  day: string;
  commits: number;
}

export interface AnalyticsTopicItem {
  name: string;
  weight: number;
  url: string;
}

export interface GitHubRepoAnalyticsResponse {
  owner: string;
  repo: string;
  fetchedAt: string;
  activityLevel: 'High Velocity' | 'Steady Activity' | 'Occasional Updates' | 'Low Recent Activity';
  commitSource: 'stats' | 'recent-commits';
  commitsLast30d: number;
  commitsPerWeekAvg: number;
  peakWeekCommits: number;
  commitTrendPct: number | null;
  dailyCommitsLast30d: AnalyticsDailyCommitPoint[];
  weeklyCommits: AnalyticsWeeklyCommitPoint[];
  dayOfWeek: AnalyticsDayBucket[];
  recentCommitWindowCount: number;
  recentActiveContributors: number;
  commitsPerActiveContributor: number;
  topContributorSharePct: number;
  concentrationLabel: 'Balanced' | 'Core-led' | 'Single-maintainer' | 'No recent data';
  topContributors: AnalyticsContributorVelocityItem[];
  topics: AnalyticsTopicItem[];
}

export interface TrendingFeedCategoryRef {
  slug: string;
  name: Exclude<StoreCategory, 'All Apps'>;
}

export interface TrendingFeedItem {
  id: string;
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  language: string;
  languageColor: string | null;
  stars: number;
  forks: number;
  starsDelta: number | null;
  since: TrendingSince;
  htmlUrl: string;
  updatedAt: string;
  createdAt?: string;
  defaultBranch: string;
  license: string;
  openIssues?: number;
  avatarUrl?: string;
  topics: string[];
  source: 'github-trending' | 'github-search';
  primaryCategorySlug: string;
  primaryCategoryName: Exclude<StoreCategory, 'All Apps'>;
  categories: TrendingFeedCategoryRef[];
  momentumScore: number;
}

export interface TrendingFeedCategorySummary {
  slug: string;
  name: Exclude<StoreCategory, 'All Apps'>;
  count: number;
  error?: string;
}

export interface TrendingFeedResponse {
  since: TrendingSince;
  fetchedAt: string;
  categories: TrendingFeedCategorySummary[];
  items: TrendingFeedItem[];
  totalCount: number;
  rateLimited?: boolean;
}

export interface CategoryFeedSubscription {
  categorySlug: string;
  categoryName: Exclude<StoreCategory, 'All Apps'>;
  since: TrendingSince;
  lastReadAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AppSubmissionStatus = 'published';

export interface AppSubmission {
  repoKey: string;
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  tagline: string;
  description: string;
  category: Exclude<StoreCategory, 'All Apps'>;
  platforms: Exclude<PlatformId, 'all'>[];
  language: string;
  license: string;
  stars: number;
  defaultBranch: string;
  latestVersion: string;
  homepage?: string;
  installLabel?: string;
  installCommand?: string;
  avatarUrl?: string;
  submitterUid: string;
  submitterName: string;
  submitterUsername?: string;
  submitterNote?: string;
  status: AppSubmissionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AppSubmissionInput {
  owner: string;
  repo: string;
  name: string;
  tagline: string;
  description: string;
  category: Exclude<StoreCategory, 'All Apps'>;
  platforms: Exclude<PlatformId, 'all'>[];
  language: string;
  license: string;
  stars: number;
  defaultBranch: string;
  latestVersion: string;
  homepage?: string;
  installLabel?: string;
  installCommand?: string;
  avatarUrl?: string;
  submitterName: string;
  submitterUsername?: string | null;
  submitterNote?: string;
}

export interface AppSubmissionUpdateInput {
  name: string;
  tagline: string;
  category: Exclude<StoreCategory, 'All Apps'>;
  platforms: Exclude<PlatformId, 'all'>[];
  homepage?: string;
  installLabel?: string;
  installCommand?: string;
  submitterNote?: string;
}

