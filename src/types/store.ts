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
  | 'DevOps & Cloud';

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

export interface GitHubContributorsSummary {
  count: number | null;
  isApproximate?: boolean;
  htmlUrl: string;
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

export interface LibraryCollection {
  id: string;
  name: string;
  color: CollectionColor;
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
  savedAt: string;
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
  icon: 'bot' | 'terminal' | 'server' | 'cpu' | 'layers' | 'container';
  query: string;
  filters?: Partial<SearchFilterOptions>;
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


