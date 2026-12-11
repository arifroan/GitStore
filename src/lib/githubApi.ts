import { CATEGORY_COVERS } from '../data/curatedApps';
import type {
  AiRepoAskMessage,
  AiRepoAskResponse,
  AiRepoBriefResponse,
  GitHubContentEntry,
  GitHubContributorsSummary,
  GitHubFilePreview,
  GitHubLatestCommit,
  GitHubLicenseDetails,
  GitHubOrgReposResponse,
  GitHubRelease,
  GitHubReleaseAsset,
  GitHubRepoAnalyticsResponse,
  GitHubRepoDependenciesResponse,
  GitHubRepoResponse,
  GitHubRepoTreeResponse,
  GitHubSimilarReposResponse,
  GitHubStarGrowthResponse,
  GitHubStarHistoryResponse,
  GitHubTrendingResponse,
  GitHubUserProfileDetail,
  GitHubUserSearchItem,
  GitHubUserStarredResponse,
  LatestReleaseSummary,
  LibraryItem,
  RepoVisitRecord,
  SearchFilterOptions,
  SimilarRepoItem,
  StarSparklineSeries,
  StoreApp,
  StoreCategory,
  TrendingFeedItem,
  TrendingFeedResponse,
  TrendingRepoItem,
  TrendingSince,
} from '../types/store';

export interface ParsedRepoRef {
  owner: string;
  repo: string;
}

const SLUG_PART = /^[A-Za-z0-9_.-]{1,100}$/;

/**
 * Parses a GitHub URL or "owner/repo" string into a validated owner/repo pair.
 */
export function parseRepoInput(input: string): ParsedRepoRef | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Try URL format first (https://github.com/owner/repo or github.com/owner/repo)
  const normalizedUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.toLowerCase().startsWith('github.com/')
      ? `https://${trimmed}`
      : null;

  if (normalizedUrl) {
    try {
      const parsed = new URL(normalizedUrl);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const owner = parts[0];
        const repo = parts[1].replace(/\.git$/i, '');
        if (SLUG_PART.test(owner) && SLUG_PART.test(repo) && !owner.includes('..') && !repo.includes('..')) {
          return { owner, repo };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  // Try "owner/repo" slug format
  const slugParts = trimmed.replace(/^\/+|\/+$/g, '').split('/');
  if (slugParts.length === 2) {
    const owner = slugParts[0];
    const repo = slugParts[1].replace(/\.git$/i, '');
    if (SLUG_PART.test(owner) && SLUG_PART.test(repo) && !owner.includes('..') && !repo.includes('..')) {
      return { owner, repo };
    }
  }

  return null;
}

const ORG_LOGIN_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

/**
 * Parses a GitHub organization URL (https://github.com/vercel), "@vercel", or "vercel"
 * into a validated organization login handle.
 */
export function parseGitHubOrgInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const normalizedUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.toLowerCase().startsWith('github.com/')
      ? `https://${trimmed}`
      : null;

  if (normalizedUrl) {
    try {
      const parsed = new URL(normalizedUrl);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      const candidate = parts[0] === 'orgs' ? parts[1] : parts[0];
      if (candidate && ORG_LOGIN_PATTERN.test(candidate)) {
        return candidate;
      }
      return null;
    } catch {
      return null;
    }
  }

  const candidate = trimmed.replace(/^@+/, '').replace(/^\/+|\/+$/g, '');
  return ORG_LOGIN_PATTERN.test(candidate) ? candidate : null;
}

/**
 * Parses a GitHub username ("torvalds", "@torvalds", "https://github.com/torvalds",
 * or "https://github.com/torvalds?tab=stars") into a validated GitHub login handle.
 */
export function parseGitHubUsernameInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const normalizedUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.toLowerCase().startsWith('github.com/')
      ? `https://${trimmed}`
      : null;

  if (normalizedUrl) {
    try {
      const parsed = new URL(normalizedUrl);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      const candidate = parts[0];
      if (candidate && ORG_LOGIN_PATTERN.test(candidate)) {
        return candidate;
      }
      return null;
    } catch {
      return null;
    }
  }

  const candidate = trimmed.replace(/^@+/, '').replace(/^\/+|\/+$/g, '');
  return ORG_LOGIN_PATTERN.test(candidate) ? candidate : null;
}

/**
 * Validates that a URL uses an allowed http/https protocol before rendering in href or src.
 */
export function toSafeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatCompactNumber(num: number): string {
  if (!Number.isFinite(num)) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}k`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString('en-US');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const diffMs = Math.max(0, Date.now() - date.getTime());
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  const diffYears = Math.floor(diffMonths / 12);
  return `${diffYears}y ago`;
}

export function formatFullDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).format(date);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export type AssetPlatform = 'macOS' | 'Windows' | 'Linux' | 'Android' | 'Source & Other';

export function detectAssetPlatform(filename: string): AssetPlatform {
  const lower = filename.toLowerCase();
  if (
    lower.endsWith('.dmg') ||
    lower.endsWith('.pkg') ||
    lower.includes('darwin') ||
    lower.includes('macos') ||
    lower.includes('osx') ||
    lower.includes('apple-darwin')
  ) {
    return 'macOS';
  }
  if (
    lower.endsWith('.exe') ||
    lower.endsWith('.msi') ||
    lower.endsWith('.msix') ||
    lower.includes('win64') ||
    lower.includes('win32') ||
    lower.includes('windows') ||
    lower.includes('pc-windows')
  ) {
    return 'Windows';
  }
  if (
    lower.endsWith('.appimage') ||
    lower.endsWith('.deb') ||
    lower.endsWith('.rpm') ||
    lower.endsWith('.flatpak') ||
    lower.endsWith('.snap') ||
    lower.includes('linux') ||
    lower.includes('ubuntu')
  ) {
    return 'Linux';
  }
  if (lower.endsWith('.apk') || lower.endsWith('.aab') || lower.includes('android')) {
    return 'Android';
  }
  return 'Source & Other';
}

export function groupAssetsByPlatform(assets: GitHubReleaseAsset[]): Record<AssetPlatform, GitHubReleaseAsset[]> {
  const groups: Record<AssetPlatform, GitHubReleaseAsset[]> = {
    macOS: [],
    Windows: [],
    Linux: [],
    Android: [],
    'Source & Other': [],
  };

  for (const asset of assets) {
    const lower = asset.name.toLowerCase();
    // Keep checksums/signatures in Source & Other
    if (lower.endsWith('.sha256') || lower.endsWith('.sig') || lower.endsWith('.asc') || lower.endsWith('.blockmap')) {
      groups['Source & Other'].push(asset);
      continue;
    }
    const platform = detectAssetPlatform(asset.name);
    groups[platform].push(asset);
  }
  return groups;
}

export function inferCategoryFromRepo(repo: GitHubRepoResponse): Exclude<StoreCategory, 'All Apps'> {
  const haystack = [
    repo.name,
    repo.description ?? '',
    ...(repo.topics ?? []),
    repo.language ?? '',
  ]
    .join(' ')
    .toLowerCase();

  if (/\b(agent|agentic|workflow|automation|n8n|langgraph|crewai|autogen|mcp|zapier|orchestration)\b/.test(haystack)) {
    return 'Automation & AI Agents';
  }
  if (/\b(llm|ai|ml|diffusion|whisper|ollama|neural|transformer|inference|pytorch|rag|mlx)\b/.test(haystack)) {
    return 'AI & Local ML';
  }
  if (/\b(flutter|react-native|expo|capacitor|ionic|kotlin-multiplatform|ios|android|mobile|cross-platform|nativescript)\b/.test(haystack)) {
    return 'Mobile & Cross-Platform';
  }
  if (/\b(game-engine|gamedev|godot|bevy|threejs|three\.js|webgl|webgpu|babylon|raylib|pixijs|phaser|shader|3d-engine|unity)\b/.test(haystack)) {
    return 'Game Dev & 3D Graphics';
  }
  if (/\b(dataframe|polars|pandas|airflow|dagster|dbt|spark|superset|metabase|jupyter|marimo|arrow|iceberg|bi|analytics|data-engineering|scikit)\b/.test(haystack)) {
    return 'Data Science & Engineering';
  }
  if (/\b(security|privacy|password|vpn|wireguard|encrypt|encryption|auth|oauth|sso|vault|firewall|adblock|scanner|cve)\b/.test(haystack)) {
    return 'Security & Privacy';
  }
  if (/\b(kubernetes|k8s|docker|podman|terraform|opentofu|devops|proxy|caddy|traefik|prometheus|grafana|gitops|helm|ansible|cloud-native|observability)\b/.test(haystack)) {
    return 'DevOps & Cloud';
  }
  if (/\b(database|sql|postgres|sqlite|nosql|orm|redis|valkey|search-engine|vector-database|clickhouse|duckdb|baas|backend|graphql)\b/.test(haystack)) {
    return 'Databases & Backend';
  }
  if (/\b(react|nextjs|next\.js|vue|svelte|astro|vite|tailwind|css|ui-library|component-library|frontend|web-framework|bundler|deno|bun)\b/.test(haystack)) {
    return 'Web & UI Frameworks';
  }
  if (/\b(video|audio|music|photo|blender|media|obs|ffmpeg|canvas|design|daw|svg|vector)\b/.test(haystack)) {
    return 'Creative & Media';
  }
  if (/\b(self-hosted|homelab|home-automation|nextcloud|jellyfin|immich|rss|nas|media-server|sync)\b/.test(haystack)) {
    return 'Self-Hosted';
  }
  if (/\b(cli|terminal|shell|rust|zig|system|tui|command-line|package-manager|grep|fuzzy)\b/.test(haystack)) {
    return 'CLI & Systems';
  }
  if (/\b(desktop|electron|tauri|macos|windows|browser|notes|knowledge-base|whiteboard|torrent|file-manager)\b/.test(haystack)) {
    return 'Desktop Apps';
  }
  return 'Developer Tools';
}

export const FILTERABLE_GITHUB_LICENSE_KEYS = new Set([
  'mit',
  'apache-2.0',
  'gpl-3.0',
  'gpl-2.0',
  'bsd-3-clause',
  'bsd-2-clause',
  'mpl-2.0',
  'lgpl-3.0',
  'lgpl-2.1',
  'agpl-3.0',
  'isc',
  'unlicense',
  'cc0-1.0',
  'epl-2.0',
  'bsl-1.0',
  'zlib',
]);

const LICENSE_DISPLAY_LABELS: Record<string, string> = {
  mit: 'MIT',
  'apache-2.0': 'Apache 2.0',
  'gpl-3.0': 'GPL 3.0',
  'gpl-2.0': 'GPL 2.0',
  'agpl-3.0': 'AGPL 3.0',
  'lgpl-3.0': 'LGPL 3.0',
  'lgpl-2.1': 'LGPL 2.1',
  'bsd-3-clause': 'BSD 3-Clause',
  'bsd-2-clause': 'BSD 2-Clause',
  'mpl-2.0': 'MPL 2.0',
  isc: 'ISC',
  unlicense: 'Unlicense',
  'cc0-1.0': 'CC0 1.0',
  'epl-2.0': 'EPL 2.0',
  'bsl-1.0': 'BSL 1.0',
  zlib: 'Zlib',
};

export function formatGitHubLicense(
  license: GitHubRepoResponse['license']
): { label: string; key: string | null; fullName: string } {
  if (!license) {
    return {
      label: 'No License',
      key: null,
      fullName: 'No license detected on GitHub',
    };
  }

  const rawKey = (license.key || '').trim().toLowerCase();
  const rawSpdx = (license.spdx_id || '').trim();
  const rawName = (license.name || '').trim();

  if (rawSpdx === 'NOASSERTION' || rawKey === 'other') {
    return {
      label: 'Custom License',
      key: null,
      fullName: rawName && rawName.toLowerCase() !== 'other' ? rawName : 'Custom or non-standard license',
    };
  }

  const normalizedKey = rawKey || rawSpdx.toLowerCase();
  const label =
    LICENSE_DISPLAY_LABELS[normalizedKey] ||
    (rawSpdx ? rawSpdx.replace(/-/g, ' ') : rawName || 'Custom License');

  return {
    label,
    key: FILTERABLE_GITHUB_LICENSE_KEYS.has(normalizedKey) ? normalizedKey : null,
    fullName: rawName || label,
  };
}

export function mapGitHubRepoToStoreApp(repo: GitHubRepoResponse): StoreApp {
  const category = inferCategoryFromRepo(repo);
  const parsedLicense = formatGitHubLicense(repo.license);
  return {
    id: repo.full_name,
    owner: repo.owner.login,
    repo: repo.name,
    name: repo.name,
    tagline: repo.description || 'Open-source repository on GitHub',
    description: repo.description || 'Explore documentation, source files, and downloadable releases directly from GitHub.',
    category,
    platforms: ['macos', 'windows', 'linux'],
    language: repo.language || 'Multi-language',
    license: parsedLicense.label,
    licenseKey: parsedLicense.key,
    licenseName: parsedLicense.fullName,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    latestVersion: repo.default_branch,
    updatedAt: repo.pushed_at || repo.updated_at,
    createdAt: repo.created_at,
    archived: Boolean(repo.archived),
    defaultBranch: repo.default_branch || 'main',
    homepage: repo.homepage || undefined,
    coverImage: CATEGORY_COVERS[category],
    avatarUrl: repo.owner.avatar_url,
  };
}

export function getSourceZipUrl(owner: string, repo: string, branch = 'main'): string {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/archive/refs/heads/${encodeURIComponent(branch)}.zip`;
}

export function getSourceTarUrl(owner: string, repo: string, branch = 'main'): string {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/archive/refs/heads/${encodeURIComponent(branch)}.tar.gz`;
}

export function buildBatchCloneScript(items: LibraryItem[]): string {
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    '# GitiStore/GitiHub Batch Repository Installer',
    `# Generated on ${new Date().toISOString().slice(0, 10)} (${items.length} repositories)`,
    '',
    'mkdir -p gitistore-downloads',
    'cd gitistore-downloads',
    '',
  ];

  for (const item of items) {
    const safeOwner = item.owner.replace(/[^A-Za-z0-9_.-]/g, '');
    const safeRepo = item.repo.replace(/[^A-Za-z0-9_.-]/g, '');
    const safeSlug = `${safeOwner}/${safeRepo}`;
    lines.push(`echo "Cloning ${safeSlug}..."`);
    lines.push(`if [ ! -d "${safeRepo}" ]; then`);
    lines.push(`  git clone --depth 1 "https://github.com/${safeSlug}.git"`);
    lines.push('else');
    lines.push(`  echo "  Already exists: ${safeRepo}"`);
    lines.push('fi');
    lines.push('');
  }

  lines.push('echo "All repositories downloaded into ./gitistore-downloads"');
  return lines.join('\n');
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data as { error?: string; message?: string })?.error ||
      (data as { message?: string })?.message ||
      `GitHub API returned status ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

export async function searchGitHubRepos(
  query: string,
  sort: 'stars' | 'updated' | 'best-match' = 'stars',
  page = 1,
  filters?: Partial<SearchFilterOptions>
): Promise<{ total_count: number; items: GitHubRepoResponse[] }> {
  const params = new URLSearchParams({
    sort,
    page: String(page),
    per_page: '12',
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }
  if (filters?.language) {
    params.set('language', filters.language);
  }
  if (filters?.license) {
    params.set('license', filters.license);
  }
  if (filters?.minStars && filters.minStars > 0) {
    params.set('min_stars', String(filters.minStars));
  }
  const res = await fetch(`/api/github/search?${params.toString()}`);
  return handleApiResponse<{ total_count: number; items: GitHubRepoResponse[] }>(res);
}

const suggestClientCache = new Map<string, StoreApp[]>();

export async function fetchSearchSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<StoreApp[]> {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return [];

  const cached = suggestClientCache.get(normalized);
  if (cached) return cached;

  const params = new URLSearchParams({
    q: query.trim(),
    sort: 'stars',
    page: '1',
    per_page: '5',
  });
  const res = await fetch(`/api/github/search?${params.toString()}`, { signal });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { items?: GitHubRepoResponse[] };
  const mapped = (data.items || []).slice(0, 5).map(mapGitHubRepoToStoreApp);

  if (suggestClientCache.size >= 80) {
    const oldest = suggestClientCache.keys().next().value;
    if (oldest) suggestClientCache.delete(oldest);
  }
  suggestClientCache.set(normalized, mapped);
  return mapped;
}

const githubUserSearchCache = new Map<string, GitHubUserSearchItem[]>();

export async function searchGitHubUsers(
  query: string,
  signal?: AbortSignal,
  perPage = 6
): Promise<GitHubUserSearchItem[]> {
  const cleaned = query.trim().replace(/^@+/, '');
  const normalized = cleaned.toLowerCase();
  if (normalized.length < 2) return [];

  const cacheKey = `${normalized}::${perPage}`;
  const cached = githubUserSearchCache.get(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    q: cleaned,
    per_page: String(perPage),
  });
  const res = await fetch(`/api/github/search/users?${params.toString()}`, { signal });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { items?: GitHubUserSearchItem[] };
  const items = Array.isArray(data.items) ? data.items : [];

  if (githubUserSearchCache.size >= 80) {
    const oldest = githubUserSearchCache.keys().next().value;
    if (oldest) githubUserSearchCache.delete(oldest);
  }
  githubUserSearchCache.set(cacheKey, items);
  return items;
}

const githubUserProfileCache = new Map<string, GitHubUserProfileDetail>();

export async function fetchGitHubUserProfile(
  login: string,
  signal?: AbortSignal
): Promise<GitHubUserProfileDetail> {
  const cleaned = login.trim().replace(/^@+/, '');
  const key = cleaned.toLowerCase();
  const cached = githubUserProfileCache.get(key);
  if (cached) return cached;

  const res = await fetch(`/api/github/user/${encodeURIComponent(cleaned)}/profile`, { signal });
  const data = await handleApiResponse<GitHubUserProfileDetail>(res);
  if (githubUserProfileCache.size >= 40) {
    const oldest = githubUserProfileCache.keys().next().value;
    if (oldest) githubUserProfileCache.delete(oldest);
  }
  githubUserProfileCache.set(key, data);
  return data;
}

export type RankingType = 'starred' | 'popular';

const rankingsClientCache: Partial<Record<RankingType, StoreApp[]>> = {};

export async function fetchGitHubRankings(type: RankingType): Promise<StoreApp[]> {
  const cached = rankingsClientCache[type];
  if (cached && cached.length > 0) {
    return cached;
  }
  const res = await fetch(`/api/github/rankings?type=${encodeURIComponent(type)}`);
  const data = await handleApiResponse<{ items?: GitHubRepoResponse[] }>(res);
  const mapped = (data.items || []).slice(0, 100).map(mapGitHubRepoToStoreApp);
  if (mapped.length > 0) {
    rankingsClientCache[type] = mapped;
  }
  return mapped;
}

const trendingClientCache = new Map<
  string,
  { fetchedAtMs: number; payload: GitHubTrendingResponse }
>();
const TRENDING_CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;

export function mapTrendingItemToStoreApp(item: TrendingRepoItem): StoreApp {
  return {
    id: item.fullName,
    owner: item.owner,
    repo: item.repo,
    name: item.repo,
    tagline: item.description || 'Daily trending open-source repository on GitHub.',
    description:
      item.description ||
      'Explore documentation, releases, and source files directly from GitHub.',
    category: 'Developer Tools',
    platforms: ['macos', 'windows', 'linux'],
    language: item.language || 'Multi-language',
    license: item.license || 'Open Source',
    stars: item.stars,
    forks: item.forks,
    openIssues: item.openIssues,
    latestVersion: item.defaultBranch || 'main',
    updatedAt: item.updatedAt,
    defaultBranch: item.defaultBranch || 'main',
    coverImage: CATEGORY_COVERS['Developer Tools'],
    avatarUrl: item.avatarUrl,
  };
}

export async function fetchGitHubTrending(
  since: TrendingSince = 'daily',
  language = '',
  force = false
): Promise<GitHubTrendingResponse> {
  const normalizedLang = language.trim().toLowerCase();
  const cacheKey = `${since}::${normalizedLang || 'all'}`;

  if (!force) {
    const cached = trendingClientCache.get(cacheKey);
    if (
      cached &&
      cached.payload.items.length > 0 &&
      Date.now() - cached.fetchedAtMs < TRENDING_CLIENT_CACHE_TTL_MS
    ) {
      return cached.payload;
    }
  }

  const params = new URLSearchParams({ since });
  if (normalizedLang) {
    params.set('language', normalizedLang);
  }
  if (force) {
    params.set('refresh', '1');
  }

  const res = await fetch(`/api/github/trending?${params.toString()}`);
  const data = await handleApiResponse<GitHubTrendingResponse>(res);
  if (data.items && data.items.length > 0) {
    trendingClientCache.set(cacheKey, {
      fetchedAtMs: Date.now(),
      payload: data,
    });
  }
  return data;
}

const trendingCategoryFeedClientCache = new Map<
  string,
  { fetchedAtMs: number; payload: TrendingFeedResponse }
>();
const FEED_CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;

export function mapTrendingFeedItemToStoreApp(item: TrendingFeedItem): StoreApp {
  return {
    id: item.fullName,
    owner: item.owner,
    repo: item.repo,
    name: item.repo,
    tagline: item.description || `Trending in ${item.primaryCategoryName} on GitHub.`,
    description:
      item.description ||
      'Explore documentation, releases, and source files directly from GitHub.',
    category: item.primaryCategoryName,
    platforms: ['macos', 'windows', 'linux'],
    language: item.language || 'Multi-language',
    license: item.license || 'Open Source',
    stars: item.stars,
    forks: item.forks,
    openIssues: item.openIssues,
    latestVersion: item.defaultBranch || 'main',
    updatedAt: item.updatedAt,
    createdAt: item.createdAt,
    defaultBranch: item.defaultBranch || 'main',
    coverImage:
      CATEGORY_COVERS[item.primaryCategoryName] || CATEGORY_COVERS['Developer Tools'],
    avatarUrl: item.avatarUrl,
  };
}

export async function fetchTrendingCategoryFeed(
  categorySlugs: string[],
  since: TrendingSince = 'daily',
  force = false
): Promise<TrendingFeedResponse> {
  const normalizedSlugs = Array.from(
    new Set(categorySlugs.map((s) => s.trim().toLowerCase()).filter(Boolean))
  ).sort();
  if (normalizedSlugs.length === 0) {
    return {
      since,
      fetchedAt: new Date().toISOString(),
      categories: [],
      items: [],
      totalCount: 0,
    };
  }

  const cacheKey = `${since}::${normalizedSlugs.join(',')}`;
  if (!force) {
    const cached = trendingCategoryFeedClientCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAtMs < FEED_CLIENT_CACHE_TTL_MS) {
      return cached.payload;
    }
  }

  const params = new URLSearchParams({
    categories: normalizedSlugs.join(','),
    since,
  });
  if (force) {
    params.set('refresh', '1');
  }

  const res = await fetch(`/api/github/trending/feed?${params.toString()}`);
  const data = await handleApiResponse<TrendingFeedResponse>(res);
  trendingCategoryFeedClientCache.set(cacheKey, {
    fetchedAtMs: Date.now(),
    payload: data,
  });
  return data;
}

export function buildTrendingRssUrl(
  categorySlugs: string[],
  since: TrendingSince = 'daily'
): string {
  const params = new URLSearchParams({ since });
  const normalized = Array.from(
    new Set(categorySlugs.map((s) => s.trim().toLowerCase()).filter(Boolean))
  );
  if (normalized.length > 0) {
    params.set('categories', normalized.join(','));
  }
  const path = `/api/github/trending/rss?${params.toString()}`;
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export async function fetchGitHubRepo(owner: string, repo: string): Promise<GitHubRepoResponse> {
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );
  return handleApiResponse<GitHubRepoResponse>(res);
}

export async function fetchGitHubOrgRepos(
  org: string,
  options: {
    includeForks?: boolean;
    includeArchived?: boolean;
    refresh?: boolean;
    limit?: number;
  } = {}
): Promise<GitHubOrgReposResponse> {
  const params = new URLSearchParams();
  if (options.includeForks) params.set('includeForks', '1');
  if (options.includeArchived) params.set('includeArchived', '1');
  if (options.refresh) params.set('refresh', '1');
  if (options.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  const res = await fetch(
    `/api/github/org/${encodeURIComponent(org)}/repos${qs ? `?${qs}` : ''}`
  );
  return handleApiResponse<GitHubOrgReposResponse>(res);
}

export async function fetchGitHubUserStarredRepos(
  username: string,
  options: {
    refresh?: boolean;
    limit?: number;
  } = {}
): Promise<GitHubUserStarredResponse> {
  const params = new URLSearchParams();
  if (options.refresh) params.set('refresh', '1');
  if (options.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  const res = await fetch(
    `/api/github/user/${encodeURIComponent(username)}/starred${qs ? `?${qs}` : ''}`
  );
  return handleApiResponse<GitHubUserStarredResponse>(res);
}

export async function fetchGitHubReleases(
  owner: string,
  repo: string,
  options?: { force?: boolean }
): Promise<GitHubRelease[]> {
  const qs = options?.force ? '?refresh=1' : '';
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases${qs}`
  );
  return handleApiResponse<GitHubRelease[]>(res);
}

export async function fetchGitHubReadme(
  owner: string,
  repo: string,
  options?: { force?: boolean }
): Promise<{ name: string; path: string; html_url: string; markdown: string }> {
  const qs = options?.force ? '?refresh=1' : '';
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme${qs}`
  );
  return handleApiResponse<{ name: string; path: string; html_url: string; markdown: string }>(res);
}

export async function fetchGitHubLanguages(
  owner: string,
  repo: string
): Promise<Record<string, number>> {
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`
  );
  return handleApiResponse<Record<string, number>>(res);
}

const dependenciesClientCache = new Map<string, GitHubRepoDependenciesResponse>();

export async function fetchGitHubRepoDependencies(
  owner: string,
  repo: string,
  options?: { branch?: string; force?: boolean }
): Promise<GitHubRepoDependenciesResponse> {
  const branch = options?.branch?.trim() || 'HEAD';
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}`;

  if (!options?.force) {
    const cached = dependenciesClientCache.get(cacheKey);
    if (cached) return cached;
  }

  const params = new URLSearchParams();
  if (branch && branch !== 'HEAD') params.set('branch', branch);
  if (options?.force) params.set('refresh', '1');
  const qs = params.toString();

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/dependencies${qs ? `?${qs}` : ''}`
  );
  const data = await handleApiResponse<GitHubRepoDependenciesResponse>(res);

  if (dependenciesClientCache.size >= 40) {
    const oldest = dependenciesClientCache.keys().next().value;
    if (oldest) dependenciesClientCache.delete(oldest);
  }
  dependenciesClientCache.set(cacheKey, data);
  return data;
}

const analyticsClientCache = new Map<string, GitHubRepoAnalyticsResponse>();

export async function fetchGitHubRepoAnalytics(
  owner: string,
  repo: string,
  options?: { force?: boolean }
): Promise<GitHubRepoAnalyticsResponse> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  if (!options?.force) {
    const cached = analyticsClientCache.get(cacheKey);
    if (cached) return cached;
  }

  const qs = options?.force ? '?refresh=1' : '';
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/analytics${qs}`
  );
  const data = await handleApiResponse<GitHubRepoAnalyticsResponse>(res);

  if (analyticsClientCache.size >= 40) {
    const oldest = analyticsClientCache.keys().next().value;
    if (oldest) analyticsClientCache.delete(oldest);
  }
  analyticsClientCache.set(cacheKey, data);
  return data;
}

const similarReposClientCache = new Map<string, GitHubSimilarReposResponse>();

export async function fetchGitHubSimilarRepos(
  owner: string,
  repo: string,
  options?: { topic?: string | null; limit?: number; force?: boolean }
): Promise<GitHubSimilarReposResponse> {
  const topic = options?.topic?.trim().toLowerCase() || '';
  const limit = options?.limit ?? 6;
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}:${topic || 'all'}:${limit}`;

  if (!options?.force) {
    const cached = similarReposClientCache.get(cacheKey);
    if (cached) return cached;
  }

  const params = new URLSearchParams();
  if (topic) params.set('topic', topic);
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/similar${qs ? `?${qs}` : ''}`
  );
  const data = await handleApiResponse<GitHubSimilarReposResponse>(res);

  if (similarReposClientCache.size >= 40) {
    const oldest = similarReposClientCache.keys().next().value;
    if (oldest) similarReposClientCache.delete(oldest);
  }
  similarReposClientCache.set(cacheKey, data);
  return data;
}

export function mapSimilarRepoToStoreApp(item: SimilarRepoItem): StoreApp {
  const category = inferCategoryFromRepo({
    id: item.id,
    name: item.repo,
    full_name: item.fullName,
    description: item.description,
    html_url: item.htmlUrl,
    homepage: item.homepage ?? null,
    stargazers_count: item.stars,
    forks_count: item.forks,
    open_issues_count: item.openIssues,
    watchers_count: item.stars,
    language: item.language,
    topics: item.topics,
    default_branch: item.defaultBranch,
    pushed_at: item.updatedAt,
    updated_at: item.updatedAt,
    created_at: item.createdAt || item.updatedAt,
    size: 0,
    license: item.licenseKey
      ? { key: item.licenseKey, name: item.licenseName || item.license, spdx_id: item.license }
      : null,
    owner: {
      login: item.owner,
      avatar_url: item.avatarUrl || '',
      html_url: `https://github.com/${encodeURIComponent(item.owner)}`,
      type: 'User',
    },
  });

  return {
    id: item.fullName,
    owner: item.owner,
    repo: item.repo,
    name: item.repo,
    tagline: item.description,
    description: item.description,
    category,
    platforms: ['macos', 'windows', 'linux'],
    language: item.language || 'Multi-language',
    license: item.license || 'Open Source',
    licenseKey: item.licenseKey ?? null,
    licenseName: item.licenseName,
    stars: item.stars,
    forks: item.forks,
    openIssues: item.openIssues,
    latestVersion: item.defaultBranch || 'main',
    updatedAt: item.updatedAt,
    createdAt: item.createdAt,
    defaultBranch: item.defaultBranch || 'main',
    homepage: item.homepage,
    coverImage: CATEGORY_COVERS[category],
    avatarUrl: item.avatarUrl,
  };
}

const contentsClientCache = new Map<string, GitHubContentEntry[]>();
const filePreviewClientCache = new Map<string, GitHubFilePreview>();

export async function fetchGitHubContents(
  owner: string,
  repo: string,
  dirPath = '',
  options?: { branch?: string; force?: boolean }
): Promise<GitHubContentEntry[]> {
  const normalizedPath = dirPath.trim().replace(/^\/+|\/+$/g, '');
  const branch = options?.branch?.trim() || 'HEAD';
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}:${normalizedPath}`;

  if (!options?.force) {
    const cached = contentsClientCache.get(cacheKey);
    if (cached) return cached;
  }

  const params = new URLSearchParams();
  if (normalizedPath) params.set('path', normalizedPath);
  if (branch && branch !== 'HEAD') params.set('branch', branch);
  const qs = params.toString();

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${qs ? `?${qs}` : ''}`
  );
  const data = await handleApiResponse<GitHubContentEntry[] | GitHubContentEntry>(res);
  const list = Array.isArray(data) ? data : [data];

  if (contentsClientCache.size >= 80) {
    const oldest = contentsClientCache.keys().next().value;
    if (oldest) contentsClientCache.delete(oldest);
  }
  contentsClientCache.set(cacheKey, list);
  return list;
}

export async function fetchGitHubFilePreview(
  owner: string,
  repo: string,
  filePath: string,
  options?: { branch?: string; force?: boolean }
): Promise<GitHubFilePreview> {
  const normalizedPath = filePath.trim().replace(/^\/+|\/+$/g, '');
  const branch = options?.branch?.trim() || 'HEAD';
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}:${normalizedPath}`;

  if (!options?.force) {
    const cached = filePreviewClientCache.get(cacheKey);
    if (cached) return cached;
  }

  const params = new URLSearchParams({ path: normalizedPath });
  if (branch && branch !== 'HEAD') params.set('branch', branch);

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/file?${params.toString()}`
  );
  const data = await handleApiResponse<GitHubFilePreview>(res);

  if (filePreviewClientCache.size >= 60) {
    const oldest = filePreviewClientCache.keys().next().value;
    if (oldest) filePreviewClientCache.delete(oldest);
  }
  filePreviewClientCache.set(cacheKey, data);
  return data;
}

const repoTreeClientCache = new Map<string, GitHubRepoTreeResponse>();

export async function fetchGitHubRepoTree(
  owner: string,
  repo: string,
  options?: { branch?: string; force?: boolean }
): Promise<GitHubRepoTreeResponse> {
  const branch = options?.branch?.trim() || 'HEAD';
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}`;
  if (!options?.force) {
    const cached = repoTreeClientCache.get(cacheKey);
    if (cached) return cached;
  }

  const params = new URLSearchParams();
  if (branch && branch !== 'HEAD') params.set('branch', branch);
  if (options?.force) params.set('refresh', '1');
  const qs = params.toString();

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tree${qs ? `?${qs}` : ''}`
  );
  const data = await handleApiResponse<GitHubRepoTreeResponse>(res);

  if (repoTreeClientCache.size >= 30) {
    const oldest = repoTreeClientCache.keys().next().value;
    if (oldest) repoTreeClientCache.delete(oldest);
  }
  repoTreeClientCache.set(cacheKey, data);
  return data;
}

export async function fetchGitHubLatestCommit(
  owner: string,
  repo: string
): Promise<GitHubLatestCommit | null> {
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/latest`
  );
  if (res.status === 404 || res.status === 409) {
    return null;
  }
  const data = await handleApiResponse<{ commit?: GitHubLatestCommit | null }>(res);
  return data.commit ?? null;
}

export async function fetchGitHubLicense(
  owner: string,
  repo: string
): Promise<GitHubLicenseDetails | null> {
  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/license`
  );
  if (res.status === 404) {
    return null;
  }
  return handleApiResponse<GitHubLicenseDetails>(res);
}

const contributorsClientCache = new Map<string, GitHubContributorsSummary>();

export async function fetchGitHubContributors(
  owner: string,
  repo: string
): Promise<GitHubContributorsSummary | null> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = contributorsClientCache.get(cacheKey);
  if (cached) return cached;

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contributors`
  );
  if (res.status === 404) {
    return null;
  }
  const data = await handleApiResponse<GitHubContributorsSummary>(res);
  if (contributorsClientCache.size >= 60) {
    const oldest = contributorsClientCache.keys().next().value;
    if (oldest) contributorsClientCache.delete(oldest);
  }
  contributorsClientCache.set(cacheKey, data);
  return data;
}

const starGrowthClientCache = new Map<string, GitHubStarGrowthResponse>();

export async function fetchGitHubStarGrowth(
  owner: string,
  repo: string
): Promise<GitHubStarGrowthResponse> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = starGrowthClientCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/stargazers/growth`
  );
  const data = await handleApiResponse<GitHubStarGrowthResponse>(res);
  if (starGrowthClientCache.size >= 40) {
    const oldest = starGrowthClientCache.keys().next().value;
    if (oldest) starGrowthClientCache.delete(oldest);
  }
  starGrowthClientCache.set(cacheKey, data);
  return data;
}

const starHistoryClientCache = new Map<string, GitHubStarHistoryResponse>();

export async function fetchGitHubStarHistory(
  owner: string,
  repo: string,
  force = false
): Promise<GitHubStarHistoryResponse> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  if (!force) {
    const cached = starHistoryClientCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const res = await fetch(
    `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/stargazers/history`
  );
  const data = await handleApiResponse<GitHubStarHistoryResponse>(res);
  if (starHistoryClientCache.size >= 40) {
    const oldest = starHistoryClientCache.keys().next().value;
    if (oldest) starHistoryClientCache.delete(oldest);
  }
  starHistoryClientCache.set(cacheKey, data);
  return data;
}

const starSparklineClientCache = new Map<string, StarSparklineSeries | null>();
const starSparklineInFlight = new Map<string, Promise<StarSparklineSeries | null>>();
const MAX_SPARKLINE_CACHE_ENTRIES = 300;
const SPARKLINE_BATCH_MAX = 20;
const SPARKLINE_BATCH_DELAY_MS = 60;

interface PendingSparklineRequest {
  fullName: string;
  key: string;
  resolve: (value: StarSparklineSeries | null) => void;
}

let pendingSparklineQueue: PendingSparklineRequest[] = [];
let pendingSparklineTimer: ReturnType<typeof setTimeout> | null = null;

function setSparklineCacheEntry(key: string, value: StarSparklineSeries | null): void {
  if (starSparklineClientCache.size >= MAX_SPARKLINE_CACHE_ENTRIES && !starSparklineClientCache.has(key)) {
    const oldest = starSparklineClientCache.keys().next().value;
    if (oldest) starSparklineClientCache.delete(oldest);
  }
  starSparklineClientCache.set(key, value);
}

export function hasCachedStarSparkline(fullName: string): boolean {
  return starSparklineClientCache.has(fullName.toLowerCase());
}

export function getCachedStarSparkline(fullName: string): StarSparklineSeries | null | undefined {
  const key = fullName.toLowerCase();
  if (!starSparklineClientCache.has(key)) return undefined;
  return starSparklineClientCache.get(key) ?? null;
}

export function getCachedStarSparklines(
  fullNames: string[]
): Record<string, StarSparklineSeries | null> {
  const result: Record<string, StarSparklineSeries | null> = {};
  for (const name of fullNames) {
    const key = name.toLowerCase();
    if (starSparklineClientCache.has(key)) {
      result[name] = starSparklineClientCache.get(key) ?? null;
    }
  }
  return result;
}

async function fetchSparklinesBatchFromServer(
  fullNames: string[]
): Promise<Record<string, StarSparklineSeries | null>> {
  const res = await fetch('/api/github/stargazers/sparklines', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repos: fullNames.slice(0, 25) }),
  });

  const data = await handleApiResponse<{
    sparklines?: Record<string, StarSparklineSeries | null>;
  }>(res);
  const incoming = data.sparklines ?? {};
  const normalizedIncoming = new Map<string, StarSparklineSeries | null>();
  for (const [k, v] of Object.entries(incoming)) {
    normalizedIncoming.set(k.toLowerCase(), v ?? null);
  }

  const out: Record<string, StarSparklineSeries | null> = {};
  for (const name of fullNames) {
    const key = name.toLowerCase();
    const series = normalizedIncoming.get(key) ?? null;
    setSparklineCacheEntry(key, series);
    out[name] = series;
  }
  return out;
}

function flushPendingSparklineQueue(): void {
  if (pendingSparklineTimer !== null) {
    clearTimeout(pendingSparklineTimer);
    pendingSparklineTimer = null;
  }
  if (pendingSparklineQueue.length === 0) return;

  const batch = pendingSparklineQueue.splice(0, SPARKLINE_BATCH_MAX);
  if (pendingSparklineQueue.length > 0) {
    pendingSparklineTimer = setTimeout(flushPendingSparklineQueue, SPARKLINE_BATCH_DELAY_MS);
  }

  const uniqueNames: string[] = [];
  const seenKeys = new Set<string>();
  for (const item of batch) {
    if (!seenKeys.has(item.key)) {
      seenKeys.add(item.key);
      uniqueNames.push(item.fullName);
    }
  }

  void fetchSparklinesBatchFromServer(uniqueNames)
    .then((fetched) => {
      for (const item of batch) {
        const series = fetched[item.fullName] ?? starSparklineClientCache.get(item.key) ?? null;
        item.resolve(series);
      }
    })
    .catch(() => {
      for (const item of batch) {
        item.resolve(null);
      }
    })
    .finally(() => {
      for (const key of seenKeys) {
        starSparklineInFlight.delete(key);
      }
    });
}

export function requestStarSparkline(
  fullName: string
): Promise<StarSparklineSeries | null> {
  const trimmed = fullName.trim();
  if (!trimmed || !trimmed.includes('/')) {
    return Promise.resolve(null);
  }
  const key = trimmed.toLowerCase();
  if (starSparklineClientCache.has(key)) {
    return Promise.resolve(starSparklineClientCache.get(key) ?? null);
  }
  const existing = starSparklineInFlight.get(key);
  if (existing) {
    return existing;
  }

  const promise = new Promise<StarSparklineSeries | null>((resolve) => {
    pendingSparklineQueue.push({ fullName: trimmed, key, resolve });
    if (pendingSparklineQueue.length >= SPARKLINE_BATCH_MAX) {
      flushPendingSparklineQueue();
    } else if (pendingSparklineTimer === null) {
      pendingSparklineTimer = setTimeout(flushPendingSparklineQueue, SPARKLINE_BATCH_DELAY_MS);
    }
  });

  starSparklineInFlight.set(key, promise);
  return promise;
}

export async function fetchStarSparklines(
  fullNames: string[]
): Promise<Record<string, StarSparklineSeries | null>> {
  const result: Record<string, StarSparklineSeries | null> = {};
  const missing: string[] = [];
  const awaitingInFlight: Array<{ name: string; promise: Promise<StarSparklineSeries | null> }> = [];

  for (const name of fullNames) {
    const key = name.toLowerCase();
    if (starSparklineClientCache.has(key)) {
      result[name] = starSparklineClientCache.get(key) ?? null;
    } else if (starSparklineInFlight.has(key)) {
      awaitingInFlight.push({ name, promise: starSparklineInFlight.get(key)! });
    } else {
      missing.push(name);
    }
  }

  if (missing.length > 0) {
    const batchPromise = fetchSparklinesBatchFromServer(missing);
    for (const name of missing) {
      const key = name.toLowerCase();
      starSparklineInFlight.set(
        key,
        batchPromise.then((map) => map[name] ?? null).catch(() => null)
      );
    }
    try {
      const fetched = await batchPromise;
      Object.assign(result, fetched);
    } finally {
      for (const name of missing) {
        starSparklineInFlight.delete(name.toLowerCase());
      }
    }
  }

  if (awaitingInFlight.length > 0) {
    const settled = await Promise.all(
      awaitingInFlight.map(async ({ name, promise }) => ({
        name,
        series: await promise,
      }))
    );
    for (const { name, series } of settled) {
      result[name] = series;
    }
  }

  return result;
}

const AI_BRIEF_STORAGE_KEY = 'gitistore_ai_briefs_v1';
const AI_BRIEF_STORAGE_TTL_MS = 6 * 60 * 60 * 1000;
const aiBriefClientCache = new Map<string, AiRepoBriefResponse>();

function readAiBriefFromStorage(cacheKey: string): AiRepoBriefResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AI_BRIEF_STORAGE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw) as Record<
      string,
      { expiresAt: number; payload: AiRepoBriefResponse }
    >;
    const entry = store?.[cacheKey];
    if (!entry || !entry.payload || typeof entry.expiresAt !== 'number') return null;
    if (Date.now() > entry.expiresAt) return null;
    return entry.payload;
  } catch {
    return null;
  }
}

function writeAiBriefToStorage(cacheKey: string, payload: AiRepoBriefResponse): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(AI_BRIEF_STORAGE_KEY);
    const store: Record<string, { expiresAt: number; payload: AiRepoBriefResponse }> = raw
      ? (JSON.parse(raw) as Record<string, { expiresAt: number; payload: AiRepoBriefResponse }>)
      : {};
    const now = Date.now();
    for (const [k, v] of Object.entries(store)) {
      if (!v || typeof v.expiresAt !== 'number' || now > v.expiresAt) {
        delete store[k];
      }
    }
    const keys = Object.keys(store);
    if (keys.length >= 25 && !store[cacheKey]) {
      delete store[keys[0]];
    }
    store[cacheKey] = {
      expiresAt: now + AI_BRIEF_STORAGE_TTL_MS,
      payload,
    };
    localStorage.setItem(AI_BRIEF_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedAiRepoBrief(
  owner: string,
  repo: string
): AiRepoBriefResponse | null {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const mem = aiBriefClientCache.get(cacheKey);
  if (mem) return mem;
  const stored = readAiBriefFromStorage(cacheKey);
  if (stored) {
    aiBriefClientCache.set(cacheKey, stored);
    return stored;
  }
  return null;
}

export async function fetchAiRepoBrief(
  owner: string,
  repo: string,
  force = false,
  signal?: AbortSignal
): Promise<AiRepoBriefResponse> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  if (!force) {
    const cached = getCachedAiRepoBrief(owner, repo);
    if (cached) return cached;
  }

  const res = await fetch('/api/ai/repo-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ owner, repo, force }),
    signal,
  });
  const data = await handleApiResponse<AiRepoBriefResponse>(res);
  if (aiBriefClientCache.size >= 40) {
    const oldest = aiBriefClientCache.keys().next().value;
    if (oldest) aiBriefClientCache.delete(oldest);
  }
  aiBriefClientCache.set(cacheKey, data);
  writeAiBriefToStorage(cacheKey, data);
  return data;
}

export async function askAiAboutRepo(
  owner: string,
  repo: string,
  question: string,
  history: AiRepoAskMessage[] = [],
  signal?: AbortSignal
): Promise<AiRepoAskResponse> {
  const res = await fetch('/api/ai/repo-ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ owner, repo, question, history }),
    signal,
  });
  return handleApiResponse<AiRepoAskResponse>(res);
}

const LATEST_RELEASE_CLIENT_TTL_MS = 10 * 60 * 1000;
const latestReleaseClientCache = new Map<
  string,
  { release: LatestReleaseSummary | null; expiresAt: number }
>();

export function getCachedLatestRelease(fullName: string): LatestReleaseSummary | null | undefined {
  const entry = latestReleaseClientCache.get(fullName.toLowerCase());
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    latestReleaseClientCache.delete(fullName.toLowerCase());
    return undefined;
  }
  return entry.release;
}

export function primeCachedLatestRelease(
  fullName: string,
  release: LatestReleaseSummary | null
): void {
  latestReleaseClientCache.set(fullName.toLowerCase(), {
    release,
    expiresAt: Date.now() + LATEST_RELEASE_CLIENT_TTL_MS,
  });
}

export async function fetchLatestReleasesBatch(
  repos: string[],
  signal?: AbortSignal
): Promise<Record<string, LatestReleaseSummary | null>> {
  const result: Record<string, LatestReleaseSummary | null> = {};
  const toFetch: string[] = [];
  const seen = new Set<string>();

  for (const slug of repos) {
    const key = slug.trim().toLowerCase();
    if (!key || !key.includes('/') || seen.has(key)) continue;
    seen.add(key);

    const cached = getCachedLatestRelease(key);
    if (cached !== undefined) {
      result[key] = cached;
    } else {
      toFetch.push(slug.trim());
    }
    if (seen.size >= 12) break;
  }

  if (toFetch.length === 0) {
    return result;
  }

  const res = await fetch('/api/github/releases/latest-batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repos: toFetch }),
    signal,
  });

  if (!res.ok) {
    return result;
  }

  const payload = (await res.json()) as {
    releases?: Record<string, LatestReleaseSummary | null>;
  };

  if (payload?.releases && typeof payload.releases === 'object') {
    for (const [key, release] of Object.entries(payload.releases)) {
      const normalizedKey = key.toLowerCase();
      primeCachedLatestRelease(normalizedKey, release ?? null);
      result[normalizedKey] = release ?? null;
    }
  }

  return result;
}

/**
 * Determines whether a repository has published a newer release since the
 * user's last visit to its details page.
 */
export function hasNewReleaseSinceVisit(
  visit: RepoVisitRecord | undefined,
  latestRelease: LatestReleaseSummary | null | undefined
): boolean {
  if (!visit || !latestRelease) return false;
  if (!latestRelease.tagName || !latestRelease.publishedAt) return false;

  // If the user already saw this exact release tag on their last visit, it is not new.
  if (
    visit.lastSeenReleaseTag &&
    visit.lastSeenReleaseTag.toLowerCase() === latestRelease.tagName.toLowerCase()
  ) {
    return false;
  }

  const releaseMs = Date.parse(latestRelease.publishedAt);
  const visitedMs = Date.parse(visit.lastVisitedAt);
  if (!Number.isFinite(releaseMs) || !Number.isFinite(visitedMs)) {
    return false;
  }

  // Must be published strictly after the user's last visit to the details page.
  return releaseMs > visitedMs;
}

