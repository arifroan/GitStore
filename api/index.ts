import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  extractStackHighlights,
  MAX_MANIFEST_BYTES,
  parsePackageJsonManifest,
  parseRequirementsTxtManifest,
} from '../src/lib/dependencyParser.ts';
import type {
  AnalyticsContributorVelocityItem,
  AnalyticsDailyCommitPoint,
  AnalyticsDayBucket,
  AnalyticsTopicItem,
  AnalyticsWeeklyCommitPoint,
  GitHubRepoAnalyticsResponse,
  GitHubRepoDependenciesResponse,
  GitHubRepoTreeEntry,
  GitHubRepoTreeResponse,
  ParsedDependencyManifest,
} from '../src/types/store';

const GITHUB_API_ORIGIN = 'https://api.github.com';
const GITHUB_WEB_ORIGIN = 'https://github.com';
const CACHE_TTL_MS = 10 * 60 * 1000;
const TRENDING_CACHE_TTL_MS = 3 * 60 * 1000;
const AI_BRIEF_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
const MAX_FILE_PREVIEW_BYTES = 200 * 1024;
const TRENDING_LANGUAGE_REGEX = /^[A-Za-z0-9_+#.-]{1,32}$/;
const ALLOWED_TRENDING_SINCE = new Set(['daily', 'weekly', 'monthly']);
const ALLOWED_SEARCH_LICENSES = new Set([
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
const ALLOWED_MIN_STARS = new Set([100, 500, 1000, 5000, 10000, 25000, 50000]);

interface CacheEntry {
  status: number;
  data: unknown;
  linkHeader?: string | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

const OWNER_REPO_REGEX = /^[A-Za-z0-9_.-]{1,100}$/;
const ALLOWED_SEARCH_SORTS = new Set(['stars', 'updated', 'forks', 'best-match']);

function isValidSegment(value: string): boolean {
  if (!OWNER_REPO_REGEX.test(value)) return false;
  if (value === '.' || value === '..' || value.includes('..')) return false;
  return true;
}

function sanitizeRepoPath(rawPath: string): string | null {
  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  if (trimmed.length > 500) return null;
  const segments = trimmed.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || /[\x00-\x1f\x7f\\]/.test(seg)) {
      return null;
    }
  }
  return segments.map((s) => encodeURIComponent(s)).join('/');
}

function getCached(key: string): CacheEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry;
}

function setCached(
  key: string,
  status: number,
  data: unknown,
  linkHeader: string | null = null,
  ttlMs = CACHE_TTL_MS
): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, {
    status,
    data,
    linkHeader,
    expiresAt: Date.now() + ttlMs,
  });
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function fetchGitHubResponse(
  apiPath: string,
  acceptHeader = 'application/vnd.github+json'
): Promise<{ status: number; data: unknown; linkHeader: string | null }> {
  const cacheKey = acceptHeader === 'application/vnd.github+json'
    ? apiPath
    : `${acceptHeader}::${apiPath}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return {
      status: cached.status,
      data: cached.data,
      linkHeader: cached.linkHeader ?? null,
    };
  }

  const targetUrl = new URL(apiPath, GITHUB_API_ORIGIN);
  if (targetUrl.origin !== GITHUB_API_ORIGIN) {
    return { status: 400, data: { error: 'Invalid upstream request path' }, linkHeader: null };
  }

  const baseHeaders: Record<string, string> = {
    Accept: acceptHeader,
    'User-Agent': 'GitiStore-GitiHub/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = token
    ? { ...baseHeaders, Authorization: `Bearer ${token}` }
    : baseHeaders;

  try {
    const fetchWithTimeout = async (reqHeaders: Record<string, string>) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        return await fetch(targetUrl.toString(), {
          headers: reqHeaders,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let response = await fetchWithTimeout(headers);
    // If an environment token is invalid or expired, fall back to unauthenticated public access
    if (response.status === 401 && token) {
      response = await fetchWithTimeout(baseHeaders);
    }

    const linkHeader = response.headers.get('link');
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json()
      : { message: await response.text() };

    if (response.ok) {
      setCached(cacheKey, response.status, data, linkHeader);
    }

    return { status: response.status, data, linkHeader };
  } catch {
    return {
      status: 502,
      data: { error: 'Unable to reach GitHub right now. Please try again.' },
      linkHeader: null,
    };
  }
}

async function fetchGitHubJson(apiPath: string): Promise<{ status: number; data: unknown }> {
  const { status, data } = await fetchGitHubResponse(apiPath);
  return { status, data };
}

function parseLastPageFromLink(linkHeader: string | null): number | null {
  if (!linkHeader) return null;
  const match = linkHeader.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatUtcDayLabel(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  const monthIdx = Number.parseInt(m, 10) - 1;
  const dayNum = Number.parseInt(d, 10);
  if (monthIdx < 0 || monthIdx > 11 || !Number.isFinite(dayNum)) return isoDate;
  return `${SHORT_MONTHS[monthIdx]} ${dayNum}`;
}

function formatUtcHourLabel(date: Date): string {
  const month = SHORT_MONTHS[date.getUTCMonth()];
  const day = date.getUTCDate();
  const hour = String(date.getUTCHours()).padStart(2, '0');
  return `${month} ${day}, ${hour}:00`;
}

export const apiRouter = express.Router();

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

interface CachedGitHubApiStatus {
  indicator: 'none' | 'minor' | 'major' | 'critical' | 'maintenance';
  description: string;
  apiComponentStatus: string;
  updatedAt: string | null;
  statusPageUrl: string;
  fetchedAt: string;
}

let cachedGitHubStatus: { data: CachedGitHubApiStatus; expiresAt: number } | null = null;

apiRouter.get('/github/status', async (_req: Request, res: Response) => {
  const now = Date.now();
  if (cachedGitHubStatus && cachedGitHubStatus.expiresAt > now) {
    res.setHeader('Cache-Control', 'public, max-age=45');
    res.json(cachedGitHubStatus.data);
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch('https://www.githubstatus.com/api/v2/summary.json', {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GitiHub-Dashboard-Status/1.0',
      },
    });
    if (!response.ok) {
      throw new Error(`GitHub Status responded with HTTP ${response.status}`);
    }
    const json = (await response.json()) as {
      page?: { updated_at?: string; url?: string };
      status?: { indicator?: string; description?: string };
      components?: Array<{ name?: string; status?: string }>;
    };

    const rawIndicator = json.status?.indicator ?? 'none';
    const indicator: CachedGitHubApiStatus['indicator'] =
      rawIndicator === 'minor' ||
      rawIndicator === 'major' ||
      rawIndicator === 'critical' ||
      rawIndicator === 'maintenance'
        ? rawIndicator
        : 'none';

    const apiComponent = Array.isArray(json.components)
      ? json.components.find(
          (c) => typeof c.name === 'string' && c.name.toLowerCase().includes('api requests')
        )
      : undefined;

    const payload: CachedGitHubApiStatus = {
      indicator,
      description:
        typeof json.status?.description === 'string' && json.status.description.trim()
          ? json.status.description.trim()
          : 'All Systems Operational',
      apiComponentStatus:
        typeof apiComponent?.status === 'string' ? apiComponent.status : 'operational',
      updatedAt: typeof json.page?.updated_at === 'string' ? json.page.updated_at : null,
      statusPageUrl:
        typeof json.page?.url === 'string' && json.page.url.startsWith('https://')
          ? json.page.url
          : 'https://www.githubstatus.com',
      fetchedAt: new Date().toISOString(),
    };

    cachedGitHubStatus = {
      data: payload,
      expiresAt: now + 45_000,
    };
    res.setHeader('Cache-Control', 'public, max-age=45');
    res.json(payload);
  } catch (err) {
    if (cachedGitHubStatus) {
      res.setHeader('Cache-Control', 'no-store');
      res.json(cachedGitHubStatus.data);
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach GitHub Status feed.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

apiRouter.get('/github/search', async (req: Request, res: Response) => {
  const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rawLang = typeof req.query.language === 'string' ? req.query.language.trim() : '';
  const rawLicense = typeof req.query.license === 'string' ? req.query.license.trim().toLowerCase() : '';
  const rawMinStars =
    typeof req.query.min_stars === 'string' && req.query.min_stars.trim() !== ''
      ? Number.parseInt(req.query.min_stars.trim(), 10)
      : 0;

  if (rawQ.length > 200) {
    res.status(400).json({ error: 'Search query must be 200 characters or fewer.' });
    return;
  }

  if (rawLang && !TRENDING_LANGUAGE_REGEX.test(rawLang)) {
    res.status(400).json({ error: 'Invalid language filter.' });
    return;
  }

  if (rawLicense && !ALLOWED_SEARCH_LICENSES.has(rawLicense)) {
    res.status(400).json({ error: 'Invalid license filter.' });
    return;
  }

  const minStars = ALLOWED_MIN_STARS.has(rawMinStars) ? rawMinStars : 0;

  const queryParts: string[] = [];
  if (rawQ) queryParts.push(rawQ);
  if (rawLang) queryParts.push(`language:${rawLang}`);
  if (rawLicense) queryParts.push(`license:${rawLicense}`);
  if (minStars > 0) queryParts.push(`stars:>=${minStars}`);

  const composedQuery = queryParts.join(' ').trim();
  if (!composedQuery || composedQuery.length > 256) {
    res.status(400).json({ error: 'Provide a search query or at least one filter.' });
    return;
  }

  const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'stars';
  const sort = ALLOWED_SEARCH_SORTS.has(rawSort) ? rawSort : 'stars';

  const pageNum = Math.min(Math.max(Number.parseInt(String(req.query.page ?? '1'), 10) || 1, 1), 10);
  const perPageNum = Math.min(Math.max(Number.parseInt(String(req.query.per_page ?? '12'), 10) || 12, 1), 24);

  const params = new URLSearchParams({
    q: composedQuery,
    per_page: String(perPageNum),
    page: String(pageNum),
  });
  if (sort !== 'best-match') {
    params.set('sort', sort);
    params.set('order', 'desc');
  }

  const result = await fetchGitHubJson(`/search/repositories?${params.toString()}`);
  res.status(result.status).json(result.data);
});

const USER_SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

apiRouter.get('/github/search/users', async (req: Request, res: Response) => {
  const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^@+/, '') : '';
  if (!rawQ || rawQ.length < 2 || rawQ.length > 80) {
    res.status(400).json({ error: 'Provide a GitHub user search query between 2 and 80 characters.' });
    return;
  }

  const perPageNum = Math.min(Math.max(Number.parseInt(String(req.query.per_page ?? '6'), 10) || 6, 1), 10);
  const cacheKey = `gh-user-search::${rawQ.toLowerCase()}::p=${perPageNum}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(cached.status).json(cached.data);
    return;
  }

  const params = new URLSearchParams({
    q: rawQ,
    per_page: String(perPageNum),
    page: '1',
  });

  const result = await fetchGitHubJson(`/search/users?${params.toString()}`);
  if (result.status !== 200 || !result.data || typeof result.data !== 'object') {
    const message =
      result.status === 403
        ? 'GitHub API rate limit reached while searching users. Try again shortly.'
        : 'Unable to search GitHub users right now.';
    res.status(result.status).json({ error: message });
    return;
  }

  const rawData = result.data as { total_count?: unknown; items?: Array<Record<string, unknown>> };
  const rawItems = Array.isArray(rawData.items) ? rawData.items : [];
  const items = rawItems
    .filter((item) => typeof item.login === 'string' && GITHUB_ORG_LOGIN_REGEX.test(item.login))
    .slice(0, perPageNum)
    .map((item) => {
      const login = String(item.login).trim();
      const rawType = String(item.type ?? 'User');
      return {
        login,
        id: Number(item.id ?? 0),
        avatarUrl:
          typeof item.avatar_url === 'string' && item.avatar_url.startsWith('https://')
            ? item.avatar_url.slice(0, 500)
            : '',
        htmlUrl:
          typeof item.html_url === 'string' && item.html_url.startsWith('https://github.com/')
            ? item.html_url
            : `https://github.com/${encodeURIComponent(login)}`,
        type: rawType === 'Organization' ? 'Organization' : 'User',
      };
    });

  const payload = {
    totalCount: Math.max(0, Number(rawData.total_count ?? items.length)),
    items,
  };
  setCached(cacheKey, 200, payload, null, USER_SEARCH_CACHE_TTL_MS);
  res.json(payload);
});

apiRouter.get('/github/rankings', async (req: Request, res: Response) => {
  const rawType = typeof req.query.type === 'string' ? req.query.type.toLowerCase() : 'starred';
  if (rawType !== 'starred' && rawType !== 'popular') {
    res.status(400).json({ error: 'Ranking type must be "starred" or "popular".' });
    return;
  }

  const params = new URLSearchParams(
    rawType === 'starred'
      ? {
          q: 'stars:>10000',
          sort: 'stars',
          order: 'desc',
          per_page: '100',
          page: '1',
        }
      : {
          q: 'forks:>5000',
          sort: 'forks',
          order: 'desc',
          per_page: '100',
          page: '1',
        }
  );

  const result = await fetchGitHubJson(`/search/repositories?${params.toString()}`);
  res.status(result.status).json(result.data);
});

interface TrendingRepoPayloadItem {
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
  since: 'daily' | 'weekly' | 'monthly';
  htmlUrl: string;
  updatedAt: string;
  defaultBranch: string;
  license: string;
  openIssues?: number;
  avatarUrl?: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFormattedInteger(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseGitHubTrendingHtml(
  html: string,
  since: 'daily' | 'weekly' | 'monthly'
): TrendingRepoPayloadItem[] {
  const articles = html.match(/<article\b[^>]*class="[^"]*Box-row[^"]*"[^>]*>[\s\S]*?<\/article>/gi);
  if (!articles || articles.length === 0) return [];

  const items: TrendingRepoPayloadItem[] = [];
  const nowIso = new Date().toISOString();

  for (const article of articles) {
    if (items.length >= 25) break;

    const h2Match = article.match(/<h2\b[^>]*>[\s\S]*?<a\b[^>]*href="\/([^"/?#]+)\/([^"/?#]+)"[^>]*>/i);
    if (!h2Match) continue;

    const owner = decodeURIComponent(h2Match[1]).trim();
    const repo = decodeURIComponent(h2Match[2]).trim();
    if (!isValidSegment(owner) || !isValidSegment(repo)) continue;

    const descMatch = article.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    const description = descMatch ? stripHtmlTags(descMatch[1]) : '';

    const langMatch = article.match(
      /<span\b[^>]*itemprop="programmingLanguage"[^>]*>([\s\S]*?)<\/span>/i
    );
    const language = langMatch ? stripHtmlTags(langMatch[1]) : 'Multi-language';

    const colorMatch = article.match(
      /class="[^"]*repo-language-color[^"]*"[^>]*style="[^"]*background-color:\s*(#[0-9a-fA-F]{3,8})/i
    );
    const languageColor = colorMatch ? colorMatch[1] : null;

    const starsMatch = article.match(
      /<a\b[^>]*href="\/[^"]+\/stargazers"[^>]*>([\s\S]*?)<\/a>/i
    );
    const stars = parseFormattedInteger(starsMatch ? stripHtmlTags(starsMatch[1]) : '');

    const forksMatch = article.match(
      /<a\b[^>]*href="\/[^"]+\/forks"[^>]*>([\s\S]*?)<\/a>/i
    );
    const forks = parseFormattedInteger(forksMatch ? stripHtmlTags(forksMatch[1]) : '');

    const periodStarsMatch = article.match(
      /([\d,]+)\s+stars?\s+(?:today|this week|this month)/i
    );
    const starsToday = periodStarsMatch
      ? parseFormattedInteger(periodStarsMatch[1])
      : null;

    items.push({
      rank: items.length + 1,
      owner,
      repo,
      fullName: `${owner}/${repo}`,
      description,
      language: language || 'Multi-language',
      languageColor,
      stars,
      forks,
      starsToday,
      since,
      htmlUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      updatedAt: nowIso,
      defaultBranch: 'main',
      license: 'Open Source',
    });
  }

  return items;
}

apiRouter.get('/github/trending', async (req: Request, res: Response) => {
  const rawSince =
    typeof req.query.since === 'string' ? req.query.since.trim().toLowerCase() : 'daily';
  const since = (ALLOWED_TRENDING_SINCE.has(rawSince) ? rawSince : 'daily') as
    | 'daily'
    | 'weekly'
    | 'monthly';

  const rawLang = typeof req.query.language === 'string' ? req.query.language.trim() : '';
  if (rawLang && !TRENDING_LANGUAGE_REGEX.test(rawLang)) {
    res.status(400).json({ error: 'Invalid language filter.' });
    return;
  }

  const normalizedLang = rawLang.toLowerCase();
  const forceRefresh = req.query.refresh === '1';
  const cacheKey = `trending::${since}::${normalizedLang || 'all'}`;

  res.setHeader(
    'Cache-Control',
    forceRefresh ? 'no-store' : 'public, s-maxage=180, stale-while-revalidate=300'
  );

  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  // Primary source: official GitHub Trending page (https://github.com/trending)
  try {
    const pathSegment = normalizedLang ? `/${encodeURIComponent(normalizedLang)}` : '';
    const trendingUrl = new URL(
      `/trending${pathSegment}?since=${encodeURIComponent(since)}`,
      GITHUB_WEB_ORIGIN
    );

    if (trendingUrl.origin === GITHUB_WEB_ORIGIN) {
      const response = await fetch(trendingUrl.toString(), {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'GitiStore-GitiHub/1.0',
        },
      });

      if (response.ok) {
        const html = await response.text();
        const parsedItems = parseGitHubTrendingHtml(html, since);
        if (parsedItems.length > 0) {
          const payload = {
            since,
            language: rawLang || null,
            source: 'github-trending' as const,
            fetchedAt: new Date().toISOString(),
            items: parsedItems,
          };
          setCached(cacheKey, 200, payload, null, TRENDING_CACHE_TTL_MS);
          res.json(payload);
          return;
        }
      }
    }
  } catch {
    // Fall through to GitHub Search API fallback below
  }

  // Fallback source: GitHub Search API for freshly active rising repositories
  const lookbackDays = since === 'daily' ? 2 : since === 'weekly' ? 7 : 30;
  const minStars = since === 'daily' ? 50 : since === 'weekly' ? 120 : 250;
  const cutoffDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const langQualifier = rawLang ? ` language:${rawLang}` : '';
  const searchParams = new URLSearchParams({
    q: `pushed:>=${cutoffDate} stars:>=${minStars} archived:false${langQualifier}`,
    sort: 'stars',
    order: 'desc',
    per_page: '25',
    page: '1',
  });

  const fallbackRes = await fetchGitHubJson(`/search/repositories?${searchParams.toString()}`);
  if (
    fallbackRes.status !== 200 ||
    !fallbackRes.data ||
    typeof fallbackRes.data !== 'object' ||
    !Array.isArray((fallbackRes.data as { items?: unknown[] }).items)
  ) {
    res.status(fallbackRes.status).json(fallbackRes.data);
    return;
  }

  const rawItems = (fallbackRes.data as { items: Array<Record<string, unknown>> }).items;
  const mappedItems: TrendingRepoPayloadItem[] = [];

  for (const repoObj of rawItems) {
    const ownerObj = repoObj.owner as { login?: string; avatar_url?: string } | undefined;
    const owner = typeof ownerObj?.login === 'string' ? ownerObj.login : '';
    const repoName = typeof repoObj.name === 'string' ? repoObj.name : '';
    if (!isValidSegment(owner) || !isValidSegment(repoName)) continue;

    const licenseObj = repoObj.license as { spdx_id?: string | null } | null | undefined;
    const spdx =
      licenseObj?.spdx_id && licenseObj.spdx_id !== 'NOASSERTION'
        ? licenseObj.spdx_id
        : 'Open Source';

    mappedItems.push({
      rank: mappedItems.length + 1,
      owner,
      repo: repoName,
      fullName: `${owner}/${repoName}`,
      description: typeof repoObj.description === 'string' ? repoObj.description : '',
      language: typeof repoObj.language === 'string' && repoObj.language ? repoObj.language : 'Multi-language',
      languageColor: null,
      stars: Number(repoObj.stargazers_count ?? 0),
      forks: Number(repoObj.forks_count ?? 0),
      starsToday: null,
      since,
      htmlUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`,
      updatedAt:
        (typeof repoObj.pushed_at === 'string' && repoObj.pushed_at) ||
        (typeof repoObj.updated_at === 'string' && repoObj.updated_at) ||
        new Date().toISOString(),
      defaultBranch:
        typeof repoObj.default_branch === 'string' && repoObj.default_branch
          ? repoObj.default_branch
          : 'main',
      license: spdx,
      openIssues: typeof repoObj.open_issues_count === 'number' ? repoObj.open_issues_count : undefined,
      avatarUrl: typeof ownerObj?.avatar_url === 'string' ? ownerObj.avatar_url : undefined,
    });
  }

  const fallbackPayload = {
    since,
    language: rawLang || null,
    source: 'github-search' as const,
    fetchedAt: new Date().toISOString(),
    items: mappedItems,
  };
  setCached(cacheKey, 200, fallbackPayload, null, TRENDING_CACHE_TTL_MS);
  res.json(fallbackPayload);
});

interface CategoryFeedSpec {
  slug: string;
  name: string;
  searchQuery: string;
  keywords: string[];
  languages?: string[];
}

const CATEGORY_FEED_SPECS: Record<string, CategoryFeedSpec> = {
  'developer-tools': {
    slug: 'developer-tools',
    name: 'Developer Tools',
    searchQuery: '(topic:developer-tools OR topic:devtools OR topic:ide OR topic:code-editor)',
    keywords: ['editor', 'ide', 'devtools', 'debugger', 'linter', 'formatter', 'git', 'sdk', 'api-client', 'developer'],
  },
  'desktop-apps': {
    slug: 'desktop-apps',
    name: 'Desktop Apps',
    searchQuery: '(topic:desktop-app OR topic:tauri OR topic:electron OR topic:cross-platform-desktop)',
    keywords: ['desktop', 'tauri', 'electron', 'macos', 'windows', 'linux', 'gui', 'native app', 'notes'],
  },
  'ai-local-ml': {
    slug: 'ai-local-ml',
    name: 'AI & Local ML',
    searchQuery: '(topic:llm OR topic:machine-learning OR topic:local-llm OR topic:inference)',
    keywords: ['llm', 'inference', 'transformer', 'machine learning', 'deep learning', 'ollama', 'gguf', 'vllm', 'whisper', 'diffusion', 'neural', 'model', 'ai'],
  },
  'automation-ai-agents': {
    slug: 'automation-ai-agents',
    name: 'Automation & AI Agents',
    searchQuery: '(topic:ai-agents OR topic:agent OR topic:workflow-automation OR topic:mcp)',
    keywords: ['agent', 'agentic', 'mcp', 'workflow', 'automation', 'orchestration', 'copilot', 'browser-use', 'crew', 'pipeline', 'n8n'],
  },
  'web-ui-frameworks': {
    slug: 'web-ui-frameworks',
    name: 'Web & UI Frameworks',
    searchQuery: '(topic:frontend OR topic:react OR topic:ui-components OR topic:web-framework)',
    keywords: ['react', 'vue', 'svelte', 'next.js', 'nextjs', 'tailwind', 'css', 'ui', 'component', 'frontend', 'web framework', 'vite', 'astro'],
    languages: ['TypeScript', 'JavaScript', 'CSS'],
  },
  'mobile-cross-platform': {
    slug: 'mobile-cross-platform',
    name: 'Mobile & Cross-Platform',
    searchQuery: '(topic:flutter OR topic:react-native OR topic:android OR topic:ios)',
    keywords: ['flutter', 'react-native', 'expo', 'ios', 'android', 'mobile', 'swiftui', 'kotlin', 'capacitor', 'multiplatform'],
    languages: ['Dart', 'Swift', 'Kotlin'],
  },
  'data-science-engineering': {
    slug: 'data-science-engineering',
    name: 'Data Science & Engineering',
    searchQuery: '(topic:data-engineering OR topic:data-science OR topic:analytics OR topic:duckdb)',
    keywords: ['data', 'analytics', 'dataframe', 'polars', 'duckdb', 'notebook', 'etl', 'parquet', 'arrow', 'sql', 'bi', 'visualization', 'pandas'],
  },
  'databases-backend': {
    slug: 'databases-backend',
    name: 'Databases & Backend',
    searchQuery: '(topic:database OR topic:postgresql OR topic:backend OR topic:baas)',
    keywords: ['database', 'postgres', 'sqlite', 'redis', 'sql', 'nosql', 'backend', 'api', 'server', 'orm', 'graphql', 'baas', 'auth', 'vector'],
  },
  'game-dev-3d-graphics': {
    slug: 'game-dev-3d-graphics',
    name: 'Game Dev & 3D Graphics',
    searchQuery: '(topic:game-engine OR topic:gamedev OR topic:webgl OR topic:3d)',
    keywords: ['game', 'engine', '3d', 'webgl', 'webgpu', 'vulkan', 'shader', 'godot', 'bevy', 'threejs', 'blender', 'graphics', 'physics'],
  },
  'creative-media': {
    slug: 'creative-media',
    name: 'Creative & Media',
    searchQuery: '(topic:video-editor OR topic:audio OR topic:design-tool OR topic:ffmpeg)',
    keywords: ['video', 'audio', 'ffmpeg', 'streaming', 'music', 'synth', 'daw', 'image', 'photo', 'canvas', 'design', 'svg', 'whiteboard', 'media'],
  },
  'cli-systems': {
    slug: 'cli-systems',
    name: 'CLI & Systems',
    searchQuery: '(topic:cli OR topic:terminal OR topic:shell OR topic:command-line)',
    keywords: ['cli', 'terminal', 'shell', 'tui', 'command-line', 'rust', 'zig', 'systems', 'kernel', 'compiler', 'posix', 'package-manager'],
    languages: ['Rust', 'Go', 'Zig', 'C'],
  },
  'self-hosted': {
    slug: 'self-hosted',
    name: 'Self-Hosted',
    searchQuery: '(topic:self-hosted OR topic:homelab OR topic:docker-compose)',
    keywords: ['self-hosted', 'selfhosted', 'homelab', 'docker', 'owncloud', 'nextcloud', 'immich', 'jellyfin', 'wiki', 'bookmark', 'rss', 'dashboard'],
  },
  'security-privacy': {
    slug: 'security-privacy',
    name: 'Security & Privacy',
    searchQuery: '(topic:security OR topic:privacy OR topic:cryptography OR topic:cybersecurity)',
    keywords: ['security', 'privacy', 'encryption', 'cryptography', 'password', 'vault', 'vpn', 'wireguard', 'scanner', 'audit', 'pentest', 'zero-trust', 'passkey'],
  },
  'devops-cloud': {
    slug: 'devops-cloud',
    name: 'DevOps & Cloud',
    searchQuery: '(topic:devops OR topic:kubernetes OR topic:docker OR topic:observability)',
    keywords: ['kubernetes', 'k8s', 'docker', 'container', 'devops', 'terraform', 'ci/cd', 'observability', 'prometheus', 'grafana', 'cloud', 'proxy', 'deploy', 'infra'],
  },
};

const FEED_CATEGORY_SLUG_REGEX = /^[a-z0-9-]{2,48}$/;
const FEED_SLICE_CACHE_TTL_MS = 5 * 60 * 1000;

interface FeedSliceItem {
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  language: string;
  languageColor: string | null;
  stars: number;
  forks: number;
  starsDelta: number | null;
  since: 'daily' | 'weekly' | 'monthly';
  htmlUrl: string;
  updatedAt: string;
  createdAt?: string;
  defaultBranch: string;
  license: string;
  openIssues?: number;
  avatarUrl?: string;
  topics: string[];
  source: 'github-trending' | 'github-search';
}

async function getLiveTrendingSnapshot(
  since: 'daily' | 'weekly' | 'monthly',
  forceRefresh: boolean
): Promise<TrendingRepoPayloadItem[]> {
  const cacheKey = `trending-feed-live::${since}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached && Array.isArray(cached.data)) {
      return cached.data as TrendingRepoPayloadItem[];
    }
  }

  try {
    const trendingUrl = new URL(
      `/trending?since=${encodeURIComponent(since)}`,
      GITHUB_WEB_ORIGIN
    );
    if (trendingUrl.origin === GITHUB_WEB_ORIGIN) {
      const response = await fetch(trendingUrl.toString(), {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'GitiStore-GitiHub/1.0',
        },
      });
      if (response.ok) {
        const html = await response.text();
        const parsed = parseGitHubTrendingHtml(html, since);
        if (parsed.length > 0) {
          setCached(cacheKey, 200, parsed, null, FEED_SLICE_CACHE_TTL_MS);
          return parsed;
        }
      }
    }
  } catch {
    // Non-fatal: category search queries still provide real GitHub results
  }
  return [];
}

function matchesCategoryTrendingItem(
  item: TrendingRepoPayloadItem,
  spec: CategoryFeedSpec
): boolean {
  const haystack = `${item.fullName} ${item.description} ${item.language}`.toLowerCase();
  let score = 0;
  for (const kw of spec.keywords) {
    if (haystack.includes(kw)) {
      score += kw.length >= 6 ? 2 : 1;
      if (score >= 2) return true;
    }
  }
  if (score >= 1 && spec.languages && spec.languages.includes(item.language)) {
    return true;
  }
  return false;
}

async function fetchCategoryTrendingSlice(
  spec: CategoryFeedSpec,
  since: 'daily' | 'weekly' | 'monthly',
  liveTrending: TrendingRepoPayloadItem[],
  forceRefresh: boolean
): Promise<{ items: FeedSliceItem[]; rateLimited: boolean; error?: string }> {
  const cacheKey = `trending-feed-slice::${spec.slug}::${since}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      return cached.data as { items: FeedSliceItem[]; rateLimited: boolean; error?: string };
    }
  }

  const byKey = new Map<string, FeedSliceItem>();

  // 1. Pull live GitHub Trending items matching this category
  for (const liveItem of liveTrending) {
    if (!matchesCategoryTrendingItem(liveItem, spec)) continue;
    const key = liveItem.fullName.toLowerCase();
    byKey.set(key, {
      owner: liveItem.owner,
      repo: liveItem.repo,
      fullName: liveItem.fullName,
      description: liveItem.description,
      language: liveItem.language || 'Multi-language',
      languageColor: liveItem.languageColor,
      stars: liveItem.stars,
      forks: liveItem.forks,
      starsDelta: liveItem.starsToday,
      since,
      htmlUrl: liveItem.htmlUrl,
      updatedAt: liveItem.updatedAt,
      defaultBranch: liveItem.defaultBranch || 'main',
      license: liveItem.license || 'Open Source',
      openIssues: liveItem.openIssues,
      avatarUrl: liveItem.avatarUrl,
      topics: [],
      source: 'github-trending',
    });
  }

  // 2. Query real GitHub Search API for freshly active rising repositories in this category
  const pushedDays = since === 'daily' ? 3 : since === 'weekly' ? 10 : 30;
  const minStars = since === 'daily' ? 120 : since === 'weekly' ? 250 : 500;
  const cutoffDate = new Date(Date.now() - pushedDays * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const searchParams = new URLSearchParams({
    q: `${spec.searchQuery} pushed:>=${cutoffDate} stars:>=${minStars} archived:false`,
    sort: since === 'daily' ? 'updated' : 'stars',
    order: 'desc',
    per_page: '14',
    page: '1',
  });

  const searchRes = await fetchGitHubJson(`/search/repositories?${searchParams.toString()}`);
  let rateLimited = searchRes.status === 403 || searchRes.status === 429;
  let errorMsg: string | undefined;

  if (
    searchRes.status === 200 &&
    searchRes.data &&
    typeof searchRes.data === 'object' &&
    Array.isArray((searchRes.data as { items?: unknown[] }).items)
  ) {
    const rawItems = (searchRes.data as { items: Array<Record<string, unknown>> }).items;
    for (const repoObj of rawItems) {
      const ownerObj = repoObj.owner as { login?: string; avatar_url?: string } | undefined;
      const owner = typeof ownerObj?.login === 'string' ? ownerObj.login : '';
      const repoName = typeof repoObj.name === 'string' ? repoObj.name : '';
      if (!isValidSegment(owner) || !isValidSegment(repoName)) continue;

      const fullName = `${owner}/${repoName}`;
      const key = fullName.toLowerCase();
      const rawTopics = Array.isArray(repoObj.topics)
        ? (repoObj.topics as unknown[])
            .filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 32)
            .slice(0, 4)
        : [];

      const existing = byKey.get(key);
      if (existing) {
        existing.topics = rawTopics.length > 0 ? rawTopics : existing.topics;
        if (typeof ownerObj?.avatar_url === 'string' && !existing.avatarUrl) {
          existing.avatarUrl = ownerObj.avatar_url;
        }
        if (typeof repoObj.pushed_at === 'string') {
          existing.updatedAt = repoObj.pushed_at;
        }
        if (typeof repoObj.created_at === 'string') {
          existing.createdAt = repoObj.created_at;
        }
        continue;
      }

      const licenseObj = repoObj.license as { spdx_id?: string | null } | null | undefined;
      const spdx =
        licenseObj?.spdx_id && licenseObj.spdx_id !== 'NOASSERTION'
          ? licenseObj.spdx_id
          : 'Open Source';

      byKey.set(key, {
        owner,
        repo: repoName,
        fullName,
        description: typeof repoObj.description === 'string' ? repoObj.description : '',
        language:
          typeof repoObj.language === 'string' && repoObj.language
            ? repoObj.language
            : 'Multi-language',
        languageColor: null,
        stars: Number(repoObj.stargazers_count ?? 0),
        forks: Number(repoObj.forks_count ?? 0),
        starsDelta: null,
        since,
        htmlUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`,
        updatedAt:
          (typeof repoObj.pushed_at === 'string' && repoObj.pushed_at) ||
          (typeof repoObj.updated_at === 'string' && repoObj.updated_at) ||
          new Date().toISOString(),
        createdAt: typeof repoObj.created_at === 'string' ? repoObj.created_at : undefined,
        defaultBranch:
          typeof repoObj.default_branch === 'string' && repoObj.default_branch
            ? repoObj.default_branch
            : 'main',
        license: spdx,
        openIssues:
          typeof repoObj.open_issues_count === 'number' ? repoObj.open_issues_count : undefined,
        avatarUrl: typeof ownerObj?.avatar_url === 'string' ? ownerObj.avatar_url : undefined,
        topics: rawTopics,
        source: 'github-search',
      });
    }
  } else if (byKey.size === 0) {
    const apiErr = (searchRes.data as { error?: string; message?: string } | null);
    errorMsg =
      apiErr?.error ||
      apiErr?.message ||
      (rateLimited
        ? 'GitHub API rate limit reached. Try refreshing again in a minute.'
        : 'Unable to fetch this category right now.');
  }

  const sliceResult = {
    items: Array.from(byKey.values()),
    rateLimited,
    error: errorMsg,
  };

  if (sliceResult.items.length > 0) {
    setCached(cacheKey, 200, sliceResult, null, FEED_SLICE_CACHE_TTL_MS);
  }
  return sliceResult;
}

async function aggregateTrendingCategoryFeed(
  slugs: string[],
  since: 'daily' | 'weekly' | 'monthly',
  forceRefresh: boolean
) {
  const specs = slugs
    .map((slug) => CATEGORY_FEED_SPECS[slug])
    .filter((spec): spec is CategoryFeedSpec => Boolean(spec));

  const liveTrending = await getLiveTrendingSnapshot(since, forceRefresh);

  // Bounded concurrency (max 4 category fetches at a time)
  const sliceResults: Array<{
    spec: CategoryFeedSpec;
    result: { items: FeedSliceItem[]; rateLimited: boolean; error?: string };
  }> = [];

  const CONCURRENCY = 4;
  for (let i = 0; i < specs.length; i += CONCURRENCY) {
    const batch = specs.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      batch.map(async (spec) => ({
        spec,
        result: await fetchCategoryTrendingSlice(spec, since, liveTrending, forceRefresh),
      }))
    );
    sliceResults.push(...settled);
  }

  const mergedMap = new Map<
    string,
    FeedSliceItem & {
      id: string;
      primaryCategorySlug: string;
      primaryCategoryName: string;
      categories: Array<{ slug: string; name: string }>;
      momentumScore: number;
    }
  >();

  let anyRateLimited = false;
  const categorySummaries: Array<{
    slug: string;
    name: string;
    count: number;
    error?: string;
  }> = [];

  const nowMs = Date.now();

  for (const { spec, result } of sliceResults) {
    if (result.rateLimited) anyRateLimited = true;
    categorySummaries.push({
      slug: spec.slug,
      name: spec.name,
      count: result.items.length,
      error: result.error,
    });

    for (const item of result.items) {
      const key = item.fullName.toLowerCase();
      const existing = mergedMap.get(key);
      if (existing) {
        if (!existing.categories.some((c) => c.slug === spec.slug)) {
          existing.categories.push({ slug: spec.slug, name: spec.name });
        }
        if (item.starsDelta !== null && (existing.starsDelta === null || item.starsDelta > existing.starsDelta)) {
          existing.starsDelta = item.starsDelta;
          existing.source = 'github-trending';
        }
        if (item.topics.length > existing.topics.length) {
          existing.topics = item.topics;
        }
        continue;
      }

      const ageHours = Math.max(1, (nowMs - Date.parse(item.updatedAt || '')) / (1000 * 60 * 60));
      const recencyBoost = Number.isFinite(ageHours) ? Math.max(0, 120 - ageHours * 1.4) : 0;
      const trendingBoost = item.starsDelta !== null ? 500 + Math.min(2000, item.starsDelta * 4) : 0;
      const starWeight = Math.log10(Math.max(10, item.stars)) * 60;
      const momentumScore = Math.round(trendingBoost + recencyBoost + starWeight);

      mergedMap.set(key, {
        ...item,
        id: `${since}::${key}`,
        primaryCategorySlug: spec.slug,
        primaryCategoryName: spec.name,
        categories: [{ slug: spec.slug, name: spec.name }],
        momentumScore,
      });
    }
  }

  const items = Array.from(mergedMap.values()).sort((a, b) => {
    if (b.momentumScore !== a.momentumScore) return b.momentumScore - a.momentumScore;
    return b.stars - a.stars;
  });

  return {
    since,
    fetchedAt: new Date().toISOString(),
    categories: categorySummaries,
    items,
    totalCount: items.length,
    rateLimited: anyRateLimited || undefined,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseRequestedFeedCategories(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const unique = new Set<string>();
  for (const part of raw.split(',')) {
    const slug = part.trim().toLowerCase();
    if (FEED_CATEGORY_SLUG_REGEX.test(slug) && CATEGORY_FEED_SPECS[slug]) {
      unique.add(slug);
    }
    if (unique.size >= 14) break;
  }
  return Array.from(unique);
}

apiRouter.get('/github/trending/feed', async (req: Request, res: Response) => {
  const rawSince =
    typeof req.query.since === 'string' ? req.query.since.trim().toLowerCase() : 'daily';
  const since = (ALLOWED_TRENDING_SINCE.has(rawSince) ? rawSince : 'daily') as
    | 'daily'
    | 'weekly'
    | 'monthly';
  const slugs = parseRequestedFeedCategories(req.query.categories);
  if (slugs.length === 0) {
    res.status(400).json({ error: 'Select at least one valid category to load the feed.' });
    return;
  }
  const forceRefresh = req.query.refresh === '1';
  res.setHeader(
    'Cache-Control',
    forceRefresh ? 'no-store' : 'public, s-maxage=180, stale-while-revalidate=300'
  );

  const payload = await aggregateTrendingCategoryFeed(slugs, since, forceRefresh);
  res.json(payload);
});

apiRouter.get('/github/trending/rss', async (req: Request, res: Response) => {
  const rawSince =
    typeof req.query.since === 'string' ? req.query.since.trim().toLowerCase() : 'daily';
  const since = (ALLOWED_TRENDING_SINCE.has(rawSince) ? rawSince : 'daily') as
    | 'daily'
    | 'weekly'
    | 'monthly';
  const requestedSlugs = parseRequestedFeedCategories(req.query.categories);
  const slugs =
    requestedSlugs.length > 0
      ? requestedSlugs
      : ['ai-local-ml', 'developer-tools', 'cli-systems', 'web-ui-frameworks'];

  const feed = await aggregateTrendingCategoryFeed(slugs, since, false);
  const origin = `${req.protocol}://${req.get('host') || 'gitihub.app'}`;
  const categoryNames = feed.categories.map((c) => c.name).join(', ');
  const sinceLabel =
    since === 'daily' ? 'Daily' : since === 'weekly' ? 'Weekly' : 'Monthly';

  const itemsXml = feed.items
    .slice(0, 40)
    .map((item) => {
      const pubDate = new Date(item.updatedAt || feed.fetchedAt).toUTCString();
      const repoLink = `${origin}/apps/${encodeURIComponent(item.owner)}/${encodeURIComponent(item.repo)}`;
      const deltaText =
        item.starsDelta !== null
          ? ` (+${item.starsDelta.toLocaleString('en-US')} ${since === 'daily' ? 'today' : since === 'weekly' ? 'this week' : 'this month'})`
          : '';
      const summary = `${item.description || 'Trending open-source repository on GitHub.'} — ${item.stars.toLocaleString('en-US')} stars${deltaText} · ${item.language} · ${item.license}`;
      const catsXml = item.categories
        .map((c) => `      <category>${escapeXml(c.name)}</category>`)
        .join('\n');

      return [
        '    <item>',
        `      <title>${escapeXml(`${item.fullName} (${item.stars.toLocaleString('en-US')} ★)`)}</title>`,
        `      <link>${escapeXml(repoLink)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(`gitihub:${since}:${item.fullName}`)}</guid>`,
        `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
        `      <description>${escapeXml(summary)}</description>`,
        catsXml,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const rssXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    `    <title>${escapeXml(`GitiHub Trending Feed · ${sinceLabel}`)}</title>`,
    `    <link>${escapeXml(`${origin}/feed`)}</link>`,
    `    <description>${escapeXml(`Live ${sinceLabel.toLowerCase()} GitHub trending repositories for: ${categoryNames}`)}</description>`,
    `    <lastBuildDate>${escapeXml(new Date(feed.fetchedAt).toUTCString())}</lastBuildDate>`,
    itemsXml,
    '  </channel>',
    '</rss>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600');
  res.send(rssXml);
});

apiRouter.get('/github/repo/:owner/:repo', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );
  res.status(result.status).json(result.data);
});

const GITHUB_ORG_LOGIN_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const ORG_REPOS_CACHE_TTL_MS = 5 * 60 * 1000;

interface RawGitHubOrg {
  login?: unknown;
  name?: unknown;
  avatar_url?: unknown;
  description?: unknown;
  html_url?: unknown;
  public_repos?: unknown;
}

interface RawGitHubOrgRepo {
  full_name?: unknown;
  name?: unknown;
  description?: unknown;
  language?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  default_branch?: unknown;
  archived?: unknown;
  fork?: unknown;
  updated_at?: unknown;
  pushed_at?: unknown;
  html_url?: unknown;
  owner?: { login?: unknown };
}

apiRouter.get('/github/org/:org/repos', async (req: Request, res: Response) => {
  const rawOrg = String(req.params.org ?? '').trim().replace(/^@+/, '');
  if (!rawOrg || !GITHUB_ORG_LOGIN_REGEX.test(rawOrg)) {
    res.status(400).json({
      error: 'Invalid GitHub organization handle. Use letters, numbers, and hyphens only.',
    });
    return;
  }

  const includeForks = req.query.includeForks === '1' || req.query.includeForks === 'true';
  const includeArchived =
    req.query.includeArchived === '1' || req.query.includeArchived === 'true';
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const rawLimit = Number.parseInt(String(req.query.limit ?? '100'), 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 100;

  const cacheKey = `org-repos::${rawOrg.toLowerCase()}::f=${includeForks ? 1 : 0}::a=${includeArchived ? 1 : 0}::l=${limit}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  const encodedOrg = encodeURIComponent(rawOrg);
  const [orgRes, reposRes] = await Promise.all([
    fetchGitHubJson(`/orgs/${encodedOrg}`),
    fetchGitHubJson(
      `/orgs/${encodedOrg}/repos?type=public&sort=updated&direction=desc&per_page=100&page=1`
    ),
  ]);

  if (orgRes.status === 404) {
    res.status(404).json({
      error: `GitHub organization "${rawOrg}" was not found. Enter a public organization handle (for example, vercel or supabase).`,
    });
    return;
  }

  if (orgRes.status !== 200 || !orgRes.data || typeof orgRes.data !== 'object') {
    const message =
      orgRes.status === 403
        ? 'GitHub API rate limit reached while looking up this organization. Try again shortly.'
        : 'Unable to load this GitHub organization right now.';
    res.status(orgRes.status).json({ error: message });
    return;
  }

  if (reposRes.status !== 200 || !Array.isArray(reposRes.data)) {
    const message =
      reposRes.status === 403
        ? 'GitHub API rate limit reached while listing organization repositories. Try again shortly.'
        : 'Unable to fetch repositories for this GitHub organization right now.';
    res.status(reposRes.status).json({ error: message });
    return;
  }

  const orgObj = orgRes.data as RawGitHubOrg;
  const login =
    typeof orgObj.login === 'string' && orgObj.login.trim() ? orgObj.login.trim() : rawOrg;
  const displayName =
    typeof orgObj.name === 'string' && orgObj.name.trim() ? orgObj.name.trim() : login;
  const publicRepos = Math.max(0, Number(orgObj.public_repos ?? 0));

  const filtered = (reposRes.data as RawGitHubOrgRepo[])
    .filter((item) => {
      if (!item || typeof item !== 'object') return false;
      const isFork = item.fork === true;
      const isArchived = item.archived === true;
      if (!includeForks && isFork) return false;
      if (!includeArchived && isArchived) return false;
      return typeof item.name === 'string' && item.name.trim().length > 0;
    })
    .map((item) => {
      const repoName = String(item.name ?? '').trim();
      const repoOwner =
        typeof item.owner?.login === 'string' && item.owner.login.trim()
          ? item.owner.login.trim()
          : login;
      const fullName =
        typeof item.full_name === 'string' && item.full_name.includes('/')
          ? item.full_name.trim()
          : `${repoOwner}/${repoName}`;
      return {
        fullName,
        owner: repoOwner,
        repo: repoName,
        name: repoName,
        description:
          typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '',
        language:
          typeof item.language === 'string' && item.language.trim()
            ? item.language.trim().slice(0, 60)
            : 'Multi-language',
        stars: Math.max(0, Number(item.stargazers_count ?? 0)),
        forks: Math.max(0, Number(item.forks_count ?? 0)),
        defaultBranch:
          typeof item.default_branch === 'string' && item.default_branch.trim()
            ? item.default_branch.trim().slice(0, 100)
            : 'main',
        archived: item.archived === true,
        fork: item.fork === true,
        updatedAt:
          typeof item.pushed_at === 'string' && item.pushed_at
            ? item.pushed_at
            : typeof item.updated_at === 'string' && item.updated_at
              ? item.updated_at
              : new Date().toISOString(),
        htmlUrl:
          typeof item.html_url === 'string' && item.html_url.startsWith('https://github.com/')
            ? item.html_url
            : `https://github.com/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`,
      };
    })
    .sort((a, b) => b.stars - a.stars);

  const limitedRepos = filtered.slice(0, limit);
  const payload = {
    org: {
      login,
      name: displayName.slice(0, 100),
      avatarUrl:
        typeof orgObj.avatar_url === 'string' && orgObj.avatar_url.startsWith('https://')
          ? orgObj.avatar_url.slice(0, 500)
          : null,
      description:
        typeof orgObj.description === 'string' ? orgObj.description.trim().slice(0, 300) : '',
      htmlUrl:
        typeof orgObj.html_url === 'string' && orgObj.html_url.startsWith('https://github.com/')
          ? orgObj.html_url
          : `https://github.com/${encodeURIComponent(login)}`,
      publicRepos,
    },
    repos: limitedRepos,
    totalMatched: filtered.length,
    truncated: publicRepos > reposRes.data.length || filtered.length > limitedRepos.length,
    fetchedAt: new Date().toISOString(),
  };

  setCached(cacheKey, 200, payload, null, ORG_REPOS_CACHE_TTL_MS);
  res.json(payload);
});

const USER_STARS_CACHE_TTL_MS = 10 * 60 * 1000;

apiRouter.get('/github/user/:username/starred', async (req: Request, res: Response) => {
  const rawUsername = String(req.params.username ?? '').trim().replace(/^@+/, '');
  if (!rawUsername || !GITHUB_ORG_LOGIN_REGEX.test(rawUsername)) {
    res.status(400).json({
      error: 'Invalid GitHub username. Use letters, numbers, and hyphens only.',
    });
    return;
  }

  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const rawLimit = Number.parseInt(String(req.query.limit ?? '100'), 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 100;

  const cacheKey = `user-starred::${rawUsername.toLowerCase()}::l=${limit}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  const encodedUser = encodeURIComponent(rawUsername);
  const [userRes, starredRes] = await Promise.all([
    fetchGitHubJson(`/users/${encodedUser}`),
    fetchGitHubJson(
      `/users/${encodedUser}/starred?sort=created&direction=desc&per_page=100&page=1`
    ),
  ]);

  if (userRes.status === 404) {
    res.status(404).json({
      error: `GitHub user "@${rawUsername}" was not found. Double-check the username and try again.`,
    });
    return;
  }

  if (userRes.status !== 200 || !userRes.data || typeof userRes.data !== 'object') {
    const message =
      userRes.status === 403
        ? 'GitHub API rate limit reached while looking up this user. Try again shortly.'
        : 'Unable to load this GitHub user profile right now.';
    res.status(userRes.status).json({ error: message });
    return;
  }

  if (starredRes.status !== 200 || !Array.isArray(starredRes.data)) {
    const message =
      starredRes.status === 403
        ? 'GitHub API rate limit reached while loading starred repositories. Try again shortly.'
        : 'Unable to fetch starred repositories for this GitHub user right now.';
    res.status(starredRes.status).json({ error: message });
    return;
  }

  const userObj = userRes.data as RawGitHubOrg;
  const login =
    typeof userObj.login === 'string' && userObj.login.trim()
      ? userObj.login.trim()
      : rawUsername;
  const displayName =
    typeof userObj.name === 'string' && userObj.name.trim() ? userObj.name.trim() : login;

  const mapped = (starredRes.data as RawGitHubOrgRepo[])
    .filter((item) => {
      if (!item || typeof item !== 'object') return false;
      const repoName = typeof item.name === 'string' ? item.name.trim() : '';
      const repoOwner = typeof item.owner?.login === 'string' ? item.owner.login.trim() : '';
      return repoName.length > 0 && repoOwner.length > 0;
    })
    .map((item) => {
      const repoName = String(item.name ?? '').trim();
      const repoOwner = String(item.owner?.login ?? '').trim();
      const fullName =
        typeof item.full_name === 'string' && item.full_name.includes('/')
          ? item.full_name.trim()
          : `${repoOwner}/${repoName}`;
      return {
        fullName,
        owner: repoOwner,
        repo: repoName,
        name: repoName,
        description:
          typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '',
        language:
          typeof item.language === 'string' && item.language.trim()
            ? item.language.trim().slice(0, 60)
            : 'Multi-language',
        stars: Math.max(0, Number(item.stargazers_count ?? 0)),
        forks: Math.max(0, Number(item.forks_count ?? 0)),
        defaultBranch:
          typeof item.default_branch === 'string' && item.default_branch.trim()
            ? item.default_branch.trim().slice(0, 100)
            : 'main',
        archived: item.archived === true,
        updatedAt:
          typeof item.pushed_at === 'string' && item.pushed_at
            ? item.pushed_at
            : typeof item.updated_at === 'string' && item.updated_at
              ? item.updated_at
              : new Date().toISOString(),
        htmlUrl:
          typeof item.html_url === 'string' && item.html_url.startsWith('https://github.com/')
            ? item.html_url
            : `https://github.com/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`,
      };
    });

  const limitedRepos = mapped.slice(0, limit);
  const truncated = starredRes.data.length >= 100 || mapped.length > limitedRepos.length;

  const payload = {
    user: {
      login,
      name: displayName.slice(0, 100),
      avatarUrl:
        typeof userObj.avatar_url === 'string' && userObj.avatar_url.startsWith('https://')
          ? userObj.avatar_url.slice(0, 500)
          : null,
      htmlUrl:
        typeof userObj.html_url === 'string' && userObj.html_url.startsWith('https://github.com/')
          ? userObj.html_url
          : `https://github.com/${encodeURIComponent(login)}`,
    },
    repos: limitedRepos,
    totalReturned: limitedRepos.length,
    truncated,
    fetchedAt: new Date().toISOString(),
  };

  setCached(cacheKey, 200, payload, null, USER_STARS_CACHE_TTL_MS);
  res.json(payload);
});

apiRouter.get('/github/user/:username/profile', async (req: Request, res: Response) => {
  const rawUsername = String(req.params.username ?? '').trim().replace(/^@+/, '');
  if (!rawUsername || !GITHUB_ORG_LOGIN_REGEX.test(rawUsername)) {
    res.status(400).json({
      error: 'Invalid GitHub username. Use letters, numbers, and hyphens only.',
    });
    return;
  }

  const cacheKey = `gh-user-profile::${rawUsername.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(cached.status).json(cached.data);
    return;
  }

  const encodedUser = encodeURIComponent(rawUsername);
  const [userRes, reposRes] = await Promise.all([
    fetchGitHubJson(`/users/${encodedUser}`),
    fetchGitHubJson(`/users/${encodedUser}/repos?type=owner&sort=updated&direction=desc&per_page=18&page=1`),
  ]);

  if (userRes.status === 404) {
    res.status(404).json({
      error: `GitHub developer "@${rawUsername}" was not found.`,
    });
    return;
  }

  if (userRes.status !== 200 || !userRes.data || typeof userRes.data !== 'object') {
    const message =
      userRes.status === 403
        ? 'GitHub API rate limit reached while loading this developer profile. Try again shortly.'
        : 'Unable to load this GitHub profile right now.';
    res.status(userRes.status).json({ error: message });
    return;
  }

  const u = userRes.data as Record<string, unknown>;
  const login = typeof u.login === 'string' && u.login.trim() ? u.login.trim() : rawUsername;
  const rawBlog = typeof u.blog === 'string' ? u.blog.trim() : '';
  let safeBlog: string | null = null;
  if (rawBlog) {
    const candidate = /^https?:\/\//i.test(rawBlog) ? rawBlog : `https://${rawBlog}`;
    if (isSafeHttpsServerUrl(candidate)) {
      safeBlog = candidate;
    }
  }

  const rawRepos = reposRes.status === 200 && Array.isArray(reposRes.data) ? reposRes.data : [];
  const repos = (rawRepos as RawGitHubOrgRepo[])
    .filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim())
    .map((item) => {
      const repoName = String(item.name ?? '').trim();
      const repoOwner =
        typeof item.owner?.login === 'string' && item.owner.login.trim()
          ? item.owner.login.trim()
          : login;
      return {
        fullName: `${repoOwner}/${repoName}`,
        owner: repoOwner,
        repo: repoName,
        description:
          typeof item.description === 'string' ? item.description.trim().slice(0, 300) : '',
        language:
          typeof item.language === 'string' && item.language.trim()
            ? item.language.trim().slice(0, 60)
            : 'Multi-language',
        stars: Math.max(0, Number(item.stargazers_count ?? 0)),
        forks: Math.max(0, Number(item.forks_count ?? 0)),
        defaultBranch:
          typeof item.default_branch === 'string' && item.default_branch.trim()
            ? item.default_branch.trim().slice(0, 100)
            : 'main',
        updatedAt:
          typeof item.pushed_at === 'string' && item.pushed_at
            ? item.pushed_at
            : typeof item.updated_at === 'string' && item.updated_at
              ? item.updated_at
              : new Date().toISOString(),
        htmlUrl:
          typeof item.html_url === 'string' && item.html_url.startsWith('https://github.com/')
            ? item.html_url
            : `https://github.com/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`,
        fork: item.fork === true,
        archived: item.archived === true,
      };
    })
    .sort((a, b) => Number(a.fork) - Number(b.fork) || b.stars - a.stars)
    .slice(0, 12);

  const payload = {
    login,
    name: typeof u.name === 'string' && u.name.trim() ? u.name.trim().slice(0, 120) : login,
    avatarUrl:
      typeof u.avatar_url === 'string' && u.avatar_url.startsWith('https://')
        ? u.avatar_url.slice(0, 500)
        : '',
    htmlUrl:
      typeof u.html_url === 'string' && u.html_url.startsWith('https://github.com/')
        ? u.html_url
        : `https://github.com/${encodeURIComponent(login)}`,
    type: u.type === 'Organization' ? 'Organization' : 'User',
    bio: typeof u.bio === 'string' && u.bio.trim() ? u.bio.trim().slice(0, 300) : null,
    company: typeof u.company === 'string' && u.company.trim() ? u.company.trim().slice(0, 100) : null,
    location:
      typeof u.location === 'string' && u.location.trim() ? u.location.trim().slice(0, 100) : null,
    blog: safeBlog,
    twitterUsername:
      typeof u.twitter_username === 'string' && /^[A-Za-z0-9_]{1,32}$/.test(u.twitter_username.trim())
        ? u.twitter_username.trim()
        : null,
    followers: Math.max(0, Number(u.followers ?? 0)),
    following: Math.max(0, Number(u.following ?? 0)),
    publicRepos: Math.max(0, Number(u.public_repos ?? 0)),
    createdAt: typeof u.created_at === 'string' ? u.created_at : null,
    repos,
  };

  setCached(cacheKey, 200, payload, null, USER_STARS_CACHE_TTL_MS);
  res.json(payload);
});

interface FallbackReleaseAsset {
  id: number;
  name: string;
  label: string | null;
  content_type: string;
  size: number;
  download_count: number;
  browser_download_url: string;
  updated_at: string;
}

interface FallbackRelease {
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
  assets: FallbackReleaseAsset[];
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stableHashInt(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 900_000_000 + 100_000;
}

function parseHumanFileSizeToBytes(raw: string): number {
  const match = raw.match(/(\d+(?:\.\d+)?)\s*(Bytes?|B|KB|KiB|MB|MiB|GB|GiB|TB|TiB)\b/i);
  if (!match) return 0;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value < 0) return 0;
  const unit = match[2].toLowerCase();
  if (unit === 'b' || unit === 'byte' || unit === 'bytes') return Math.round(value);
  if (unit === 'kb' || unit === 'kib') return Math.round(value * 1024);
  if (unit === 'mb' || unit === 'mib') return Math.round(value * 1024 * 1024);
  if (unit === 'gb' || unit === 'gib') return Math.round(value * 1024 * 1024 * 1024);
  if (unit === 'tb' || unit === 'tib') return Math.round(value * 1024 * 1024 * 1024 * 1024);
  return 0;
}

function htmlReleaseNotesToMarkdown(rawHtml: string): string {
  if (!rawHtml) return '';
  let md = rawHtml
    .replace(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_m, code: string) => {
      const clean = decodeXmlEntities(code.replace(/<[^>]+>/g, '')).trim();
      return `\n\`\`\`\n${clean}\n\`\`\`\n`;
    })
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, code: string) => {
      const clean = decodeXmlEntities(code.replace(/<[^>]+>/g, '')).trim();
      return clean ? `\`${clean}\`` : '';
    })
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n')
    .replace(
      /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      (_m, href: string, label: string) => {
        const cleanLabel = label.replace(/<[^>]+>/g, '').trim();
        return cleanLabel ? `[${cleanLabel}](${href})` : href;
      }
    )
    .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**')
    .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|ul|ol|blockquote|section|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  md = decodeXmlEntities(md)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return md;
}

async function fetchExpandedReleaseAssets(
  owner: string,
  repo: string,
  tagName: string,
  baseReleaseId: number
): Promise<FallbackReleaseAsset[]> {
  const url = `${GITHUB_WEB_ORIGIN}/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/releases/expanded_assets/${encodeURIComponent(tagName)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'text/html',
        'User-Agent': 'GitiStore-GitiHub/1.0',
      },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const html = await response.text();
    const assets: FallbackReleaseAsset[] = [];
    const items = html.split(/<li\b[^>]*>/i).slice(1);

    for (const chunk of items) {
      const linkMatch = chunk.match(
        /<a\b[^>]*href=["'](\/[^"']+\/releases\/download\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
      );
      if (!linkMatch) continue;

      const relHref = decodeXmlEntities(linkMatch[1]);
      const fullUrl = `${GITHUB_WEB_ORIGIN}${relHref}`;
      const rawName = decodeXmlEntities(linkMatch[2].replace(/<[^>]+>/g, '')).trim();
      const fallbackName = decodeURIComponent(relHref.split('/').pop() || '');
      const name = rawName || fallbackName;
      if (!name) continue;

      // Extract human-readable size (e.g. "133 MB", "45.2 KB")
      const sizeMatch = chunk.match(
        />\s*(\d+(?:\.\d+)?\s*(?:Bytes?|KB|KiB|MB|MiB|GB|GiB|TB|TiB))\s*</i
      );
      const size = sizeMatch ? parseHumanFileSizeToBytes(sizeMatch[1]) : 0;

      const timeMatch = chunk.match(/<relative-time[^>]*datetime=["']([^"']+)["']/i);
      const updatedAt = timeMatch ? timeMatch[1] : '';

      assets.push({
        id: baseReleaseId * 100 + assets.length + 1,
        name,
        label: null,
        content_type: 'application/octet-stream',
        size,
        download_count: 0,
        browser_download_url: fullUrl,
        updated_at: updatedAt,
      });
    }

    return assets;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGitHubReleasesAtomFallback(
  owner: string,
  repo: string,
  options: { hydrateAssetsCount?: number } = {}
): Promise<FallbackRelease[] | null> {
  const hydrateAssetsCount = options.hydrateAssetsCount ?? 5;
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const atomUrl = `${GITHUB_WEB_ORIGIN}/${encodedOwner}/${encodedRepo}/releases.atom`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(atomUrl, {
      headers: {
        Accept: 'application/atom+xml, application/xml, text/xml',
        'User-Agent': 'GitiStore-GitiHub/1.0',
      },
      signal: controller.signal,
    });
    if (response.status === 404) return null;
    if (!response.ok) return null;

    const xml = await response.text();
    if (!xml.includes('<feed')) return null;

    const entries = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
    const parsed: FallbackRelease[] = [];

    for (let idx = 0; idx < entries.length; idx += 1) {
      const entry = entries[idx];
      const hrefMatch = entry.match(/<link\b[^>]*href=["']([^"']+)["']/i);
      const htmlUrl = hrefMatch ? decodeXmlEntities(hrefMatch[1]) : '';
      const tagMatch = htmlUrl.match(/\/releases\/tag\/([^/?#]+)/i);
      if (!tagMatch) continue;

      let tagName = tagMatch[1];
      try {
        tagName = decodeURIComponent(tagName);
      } catch {
        // Keep raw tag if malformed URI sequence
      }
      if (!tagName) continue;

      const titleMatch = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? decodeXmlEntities(titleMatch[1]).trim() : tagName;

      const updatedMatch = entry.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);
      const publishedAt = updatedMatch ? updatedMatch[1].trim() : '';

      const contentMatch = entry.match(/<content[^>]*>([\s\S]*?)<\/content>/i);
      const rawContent = contentMatch ? decodeXmlEntities(contentMatch[1]) : '';
      const body = rawContent ? htmlReleaseNotesToMarkdown(rawContent) : '';

      const id = stableHashInt(`${owner}/${repo}:${tagName}:${idx}`);
      const prerelease = /(?:^|[-._])(alpha|beta|rc|canary|nightly|next|pre|preview|dev|snapshot)(?:[-._\d]|$)/i.test(
        tagName
      );

      const encodedTag = encodeURIComponent(tagName);
      parsed.push({
        id,
        tag_name: tagName,
        name: title || tagName,
        body: body || null,
        html_url:
          htmlUrl || `${GITHUB_WEB_ORIGIN}/${encodedOwner}/${encodedRepo}/releases/tag/${encodedTag}`,
        tarball_url: `${GITHUB_WEB_ORIGIN}/${encodedOwner}/${encodedRepo}/archive/refs/tags/${encodedTag}.tar.gz`,
        zipball_url: `${GITHUB_WEB_ORIGIN}/${encodedOwner}/${encodedRepo}/archive/refs/tags/${encodedTag}.zip`,
        draft: false,
        prerelease,
        published_at: publishedAt,
        assets: [],
      });
    }

    if (hydrateAssetsCount > 0 && parsed.length > 0) {
      // Prioritize the latest stable spotlight release + top recent releases
      const indicesToHydrate = new Set<number>();
      const firstStableIdx = parsed.findIndex((r) => !r.prerelease);
      if (firstStableIdx >= 0) indicesToHydrate.add(firstStableIdx);
      for (let i = 0; i < Math.min(hydrateAssetsCount, parsed.length); i += 1) {
        indicesToHydrate.add(i);
      }

      await Promise.all(
        Array.from(indicesToHydrate).map(async (relIdx) => {
          const rel = parsed[relIdx];
          if (!rel) return;
          rel.assets = await fetchExpandedReleaseAssets(owner, repo, rel.tag_name, rel.id);
        })
      );
    }

    return parsed;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

apiRouter.get('/github/repo/:owner/:repo/releases', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const fallbackCacheKey = `releases-fallback:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=60`;

  if (forceRefresh) {
    cache.delete(apiPath);
    cache.delete(fallbackCacheKey);
  }

  const result = await fetchGitHubJson(apiPath);
  if (result.status === 200 && Array.isArray(result.data)) {
    res.json(result.data);
    return;
  }

  // Fallback to GitHub's public Atom feed + expanded_assets HTML when REST API is rate-limited or unavailable
  if (result.status !== 404) {
    const cachedFallback = !forceRefresh ? getCached(fallbackCacheKey) : null;
    if (cachedFallback && cachedFallback.status === 200 && Array.isArray(cachedFallback.data)) {
      res.json(cachedFallback.data);
      return;
    }

    const fallbackReleases = await fetchGitHubReleasesAtomFallback(owner, repo, {
      hydrateAssetsCount: 5,
    });
    if (fallbackReleases !== null) {
      setCached(fallbackCacheKey, 200, fallbackReleases, null, CACHE_TTL_MS);
      res.json(fallbackReleases);
      return;
    }
  }

  if (result.status === 403 || result.status === 429) {
    res.status(429).json({
      error: 'GitHub API rate limit reached while loading releases. Please retry in a moment.',
    });
    return;
  }

  res.status(result.status).json(result.data);
});

interface LatestReleaseSummaryPayload {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  prerelease: boolean;
}

function normalizeLatestRelease(raw: unknown): LatestReleaseSummaryPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const rel = raw as {
    tag_name?: unknown;
    name?: unknown;
    published_at?: unknown;
    created_at?: unknown;
    html_url?: unknown;
    draft?: unknown;
    prerelease?: unknown;
  };
  if (rel.draft === true) return null;
  const tagName = typeof rel.tag_name === 'string' ? rel.tag_name.trim() : '';
  const publishedAt =
    typeof rel.published_at === 'string' && rel.published_at.trim()
      ? rel.published_at.trim()
      : typeof rel.created_at === 'string' && rel.created_at.trim()
        ? rel.created_at.trim()
        : '';
  if (!tagName || !publishedAt) return null;
  return {
    tagName: tagName.slice(0, 80),
    name:
      typeof rel.name === 'string' && rel.name.trim()
        ? rel.name.trim().slice(0, 140)
        : tagName.slice(0, 80),
    publishedAt,
    htmlUrl: typeof rel.html_url === 'string' ? rel.html_url.trim() : '',
    prerelease: Boolean(rel.prerelease),
  };
}

apiRouter.post('/github/releases/latest-batch', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { repos?: unknown };
  if (!Array.isArray(body.repos)) {
    res.status(400).json({ error: 'Expected a "repos" array of owner/repo slugs.' });
    return;
  }

  const normalizedRepos: Array<{ key: string; owner: string; repo: string }> = [];
  const seen = new Set<string>();

  for (const entry of body.repos) {
    if (typeof entry !== 'string') continue;
    const parts = entry.trim().split('/');
    if (parts.length !== 2) continue;
    const [owner, repo] = parts;
    if (!isValidSegment(owner) || !isValidSegment(repo)) continue;
    const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    normalizedRepos.push({ key, owner, repo });
    if (normalizedRepos.length >= 12) break;
  }

  const releases: Record<string, LatestReleaseSummaryPayload | null> = {};

  await Promise.all(
    normalizedRepos.map(async ({ key, owner, repo }) => {
      const cacheKey = `latest-release:${key}`;
      const cached = getCached(cacheKey);
      if (cached && cached.status === 200) {
        releases[key] = (cached.data as LatestReleaseSummaryPayload | null) ?? null;
        return;
      }

      const encodedOwner = encodeURIComponent(owner);
      const encodedRepo = encodeURIComponent(repo);

      const latestRes = await fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}/releases/latest`);
      if (latestRes.status === 200) {
        const summary = normalizeLatestRelease(latestRes.data);
        setCached(cacheKey, 200, summary, null, CACHE_TTL_MS);
        releases[key] = summary;
        return;
      }

      if (latestRes.status === 404) {
        // Fallback for repositories that only publish prereleases
        const listRes = await fetchGitHubJson(
          `/repos/${encodedOwner}/${encodedRepo}/releases?per_page=3`
        );
        if (listRes.status === 200 && Array.isArray(listRes.data)) {
          const firstPublished = listRes.data
            .map(normalizeLatestRelease)
            .find((item): item is LatestReleaseSummaryPayload => item !== null) ?? null;
          setCached(cacheKey, 200, firstPublished, null, CACHE_TTL_MS);
          releases[key] = firstPublished;
          return;
        }
        if (listRes.status === 404) {
          setCached(cacheKey, 200, null, null, CACHE_TTL_MS);
          releases[key] = null;
          return;
        }
      }

      // Fallback to rate-limit-free Atom feed when REST API is rate-limited or unavailable
      const atomReleases = await fetchGitHubReleasesAtomFallback(owner, repo, {
        hydrateAssetsCount: 0,
      });
      if (atomReleases !== null) {
        const primary = atomReleases.find((r) => !r.prerelease) ?? atomReleases[0] ?? null;
        const summary = primary ? normalizeLatestRelease(primary) : null;
        setCached(cacheKey, 200, summary, null, CACHE_TTL_MS);
        releases[key] = summary;
        return;
      }

      releases[key] = null;
    })
  );

  res.json({ releases });
});

const MAX_README_BYTES = 1024 * 1024; // 1 MB safety cap
const RAW_README_CANDIDATES = [
  'README.md',
  'readme.md',
  'README.MD',
  'Readme.md',
  'README.markdown',
  'README',
];

async function fetchRawReadmeFallback(
  owner: string,
  repo: string
): Promise<{ name: string; path: string; html_url: string; markdown: string } | null> {
  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);

  for (const filename of RAW_README_CANDIDATES) {
    const rawUrl = `https://raw.githubusercontent.com/${safeOwner}/${safeRepo}/HEAD/${encodeURIComponent(filename)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(rawUrl, {
        headers: {
          'User-Agent': 'GitStore-App',
          Accept: 'text/plain, text/markdown;q=0.9',
        },
        signal: controller.signal,
      });
      if (!response.ok) continue;

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_README_BYTES) continue;

      const text = await response.text();
      if (!text || text.length > MAX_README_BYTES) continue;

      return {
        name: filename,
        path: filename,
        html_url: `https://github.com/${safeOwner}/${safeRepo}/blob/HEAD/${encodeURIComponent(filename)}`,
        markdown: text,
      };
    } catch {
      // Try next candidate
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}

apiRouter.get('/github/repo/:owner/:repo/readme', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const forceRefresh = req.query.refresh === '1';
  const cacheKey = `readme:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`
  );

  if (result.status === 200 && result.data && typeof result.data === 'object') {
    const payload = result.data as {
      content?: string;
      encoding?: string;
      name?: string;
      path?: string;
      html_url?: string;
    };

    let markdown = '';
    if (payload.content && payload.encoding === 'base64') {
      const cleanedB64 = payload.content.replace(/\n/g, '');
      if (Buffer.byteLength(cleanedB64, 'utf-8') <= Math.ceil((MAX_README_BYTES * 4) / 3) + 16) {
        markdown = Buffer.from(cleanedB64, 'base64').toString('utf-8');
        if (Buffer.byteLength(markdown, 'utf-8') > MAX_README_BYTES) {
          markdown = markdown.slice(0, MAX_README_BYTES);
        }
      }
    }

    if (markdown) {
      const responseBody = {
        name: payload.name ?? 'README.md',
        path: payload.path ?? 'README.md',
        html_url: payload.html_url ?? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}#readme`,
        markdown,
      };
      setCached(cacheKey, 200, responseBody, null, CACHE_TTL_MS);
      res.json(responseBody);
      return;
    }
  }

  // Fallback to raw.githubusercontent.com when REST API is rate-limited, unavailable, or returns empty
  const rawFallback = await fetchRawReadmeFallback(owner, repo);
  if (rawFallback) {
    setCached(cacheKey, 200, rawFallback, null, CACHE_TTL_MS);
    res.json(rawFallback);
    return;
  }

  if (result.status === 404) {
    const notFoundBody = { error: 'No README file was found in this repository.' };
    setCached(cacheKey, 404, notFoundBody, null, 2 * 60 * 1000);
    res.status(404).json(notFoundBody);
    return;
  }

  res.status(result.status >= 400 ? result.status : 502).json(
    result.data && typeof result.data === 'object'
      ? result.data
      : { error: 'Unable to load README documentation right now.' }
  );
});

const DEPS_CACHE_TTL_MS = 15 * 60 * 1000;
const SAFE_BRANCH_REF_REGEX = /^[A-Za-z0-9._/-]{1,100}$/;

function sanitizeBranchRef(raw: unknown): string {
  if (typeof raw !== 'string') return 'HEAD';
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !SAFE_BRANCH_REF_REGEX.test(trimmed) ||
    trimmed.includes('..') ||
    trimmed.startsWith('/') ||
    trimmed.endsWith('/')
  ) {
    return 'HEAD';
  }
  return trimmed;
}

async function fetchRawManifestCandidate(
  owner: string,
  repo: string,
  branch: string,
  fileName: 'package.json' | 'requirements.txt'
): Promise<{ status: number; text?: string; htmlUrl?: string }> {
  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
  const encodedFile = encodeURIComponent(fileName);
  const rawUrl = `https://raw.githubusercontent.com/${safeOwner}/${safeRepo}/${encodedBranch}/${encodedFile}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(rawUrl, {
      headers: {
        'User-Agent': 'GitStore-App',
        Accept: 'text/plain, application/json;q=0.9, */*;q=0.5',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { status: response.status };
    }
    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_MANIFEST_BYTES) {
        return { status: 413 };
      }
    }
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_MANIFEST_BYTES) {
      return { status: 413 };
    }
    return {
      status: 200,
      text,
      htmlUrl: `${GITHUB_WEB_ORIGIN}/${safeOwner}/${safeRepo}/blob/${encodedBranch}/${encodedFile}`,
    };
  } catch {
    return { status: 0 };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchRepoManifestText(
  owner: string,
  repo: string,
  branch: string,
  fileName: 'package.json' | 'requirements.txt'
): Promise<{ text: string; htmlUrl: string } | null> {
  const firstTry = await fetchRawManifestCandidate(owner, repo, branch, fileName);
  if (firstTry.status === 200 && typeof firstTry.text === 'string' && firstTry.htmlUrl) {
    return { text: firstTry.text, htmlUrl: firstTry.htmlUrl };
  }
  if (firstTry.status === 413) {
    return null;
  }

  // If a caller passed a stale default branch (e.g., "main" on a "master" repo), retry HEAD once.
  if (firstTry.status === 404 && branch !== 'HEAD') {
    const headTry = await fetchRawManifestCandidate(owner, repo, 'HEAD', fileName);
    if (headTry.status === 200 && typeof headTry.text === 'string' && headTry.htmlUrl) {
      return { text: headTry.text, htmlUrl: headTry.htmlUrl };
    }
    if (headTry.status === 404 || headTry.status === 413) {
      return null;
    }
  } else if (firstTry.status === 404) {
    return null;
  }

  // Fallback to GitHub Contents API only if raw.githubusercontent.com encountered a transient error
  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const encodedFile = encodeURIComponent(fileName);
  const restResult = await fetchGitHubJson(
    `/repos/${safeOwner}/${safeRepo}/contents/${encodedFile}`
  );
  if (restResult.status === 200 && restResult.data && typeof restResult.data === 'object') {
    const payload = restResult.data as {
      content?: string;
      encoding?: string;
      size?: number;
      html_url?: string;
    };
    if (
      typeof payload.size === 'number' &&
      payload.size <= MAX_MANIFEST_BYTES &&
      payload.encoding === 'base64' &&
      typeof payload.content === 'string'
    ) {
      const text = Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf8');
      if (Buffer.byteLength(text, 'utf8') <= MAX_MANIFEST_BYTES) {
        return {
          text,
          htmlUrl:
            payload.html_url ||
            `${GITHUB_WEB_ORIGIN}/${safeOwner}/${safeRepo}/blob/HEAD/${encodedFile}`,
        };
      }
    }
  }

  return null;
}

apiRouter.get('/github/repo/:owner/:repo/dependencies', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const branch = sanitizeBranchRef(req.query.branch);
  const forceRefresh = req.query.refresh === '1';
  const cacheKey = `deps:${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}`;

  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  try {
    const [pkgRaw, reqRaw] = await Promise.all([
      fetchRepoManifestText(owner, repo, branch, 'package.json'),
      fetchRepoManifestText(owner, repo, branch, 'requirements.txt'),
    ]);

    const manifests: ParsedDependencyManifest[] = [];

    if (pkgRaw) {
      const parsedPkg = parsePackageJsonManifest(pkgRaw.text, {
        path: 'package.json',
        htmlUrl: pkgRaw.htmlUrl,
      });
      if (parsedPkg) {
        manifests.push(parsedPkg);
      }
    }

    if (reqRaw) {
      const parsedReq = parseRequirementsTxtManifest(reqRaw.text, {
        path: 'requirements.txt',
        htmlUrl: reqRaw.htmlUrl,
      });
      if (parsedReq) {
        manifests.push(parsedReq);
      }
    }

    const payload: GitHubRepoDependenciesResponse = {
      owner,
      repo,
      branch,
      manifests,
      stackHighlights: extractStackHighlights(manifests),
      fetchedAt: new Date().toISOString(),
    };

    setCached(cacheKey, 200, payload, null, DEPS_CACHE_TTL_MS);
    res.json(payload);
  } catch {
    res.status(502).json({ error: 'Unable to inspect repository dependency manifests right now.' });
  }
});

apiRouter.get('/github/repo/:owner/:repo/languages', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`
  );
  res.status(result.status).json(result.data);
});

const ANALYTICS_CACHE_TTL_MS = 15 * 60 * 1000;
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatAnalyticsWeekLabel(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function getUtcWeekStartMs(timestampMs: number): number {
  const d = new Date(timestampMs);
  const utcDay = d.getUTCDay();
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return midnight - utcDay * 24 * 60 * 60 * 1000;
}

apiRouter.get('/github/repo/:owner/:repo/analytics', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const forceRefresh = req.query.refresh === '1';
  const cacheKey = `analytics:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);

  try {
    const [repoRes, commitsRes, statsRes, contributorsRes] = await Promise.all([
      fetchGitHubJson(`/repos/${safeOwner}/${safeRepo}`),
      fetchGitHubJson(`/repos/${safeOwner}/${safeRepo}/commits?per_page=100`),
      fetchGitHubJson(`/repos/${safeOwner}/${safeRepo}/stats/commit_activity`),
      fetchGitHubJson(`/repos/${safeOwner}/${safeRepo}/contributors?per_page=12`),
    ]);

    if (repoRes.status === 404 && commitsRes.status === 404) {
      res.status(404).json({ error: 'Repository not found on GitHub.' });
      return;
    }

    const anySucceeded =
      repoRes.status === 200 ||
      commitsRes.status === 200 ||
      statsRes.status === 200 ||
      contributorsRes.status === 200;

    if (!anySucceeded) {
      const rateLimited = [repoRes, commitsRes, statsRes, contributorsRes].some(
        (r) => r.status === 403 || r.status === 429
      );
      res.status(rateLimited ? 429 : 502).json({
        error: rateLimited
          ? 'GitHub API rate limit reached. Please retry in a moment.'
          : 'Unable to load repository analytics from GitHub right now.',
      });
      return;
    }

    const commitsRaw =
      commitsRes.status === 200 && Array.isArray(commitsRes.data)
        ? (commitsRes.data as Array<{
            author?: { login?: string; avatar_url?: string; html_url?: string } | null;
            commit?: {
              author?: { name?: string; date?: string } | null;
              committer?: { date?: string } | null;
            } | null;
          }>)
        : [];

    const statsRaw =
      statsRes.status === 200 && Array.isArray(statsRes.data) && statsRes.data.length > 0
        ? (statsRes.data as Array<{ week?: number; total?: number; days?: number[] }>)
        : [];

    const contributorsRaw =
      contributorsRes.status === 200 && Array.isArray(contributorsRes.data)
        ? (contributorsRes.data as Array<{
            login?: string;
            avatar_url?: string;
            html_url?: string;
            contributions?: number;
          }>)
        : [];

    const repoPayload =
      repoRes.status === 200 && repoRes.data && typeof repoRes.data === 'object'
        ? (repoRes.data as { topics?: unknown; language?: string | null })
        : null;

    // 1. Build weekly commit frequency & day-of-week distribution
    let commitSource: 'stats' | 'recent-commits' = 'recent-commits';
    let weeklyCommits: AnalyticsWeeklyCommitPoint[] = [];
    const dayCounts = [0, 0, 0, 0, 0, 0, 0];
    const nowMs = Date.now();
    const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;

    if (statsRaw.length >= 4) {
      commitSource = 'stats';
      weeklyCommits = statsRaw.slice(-52).map((entry) => {
        const weekMs = (entry.week ?? 0) * 1000;
        const iso = new Date(weekMs).toISOString().slice(0, 10);
        const days = Array.isArray(entry.days) ? entry.days : [];
        for (let dIdx = 0; dIdx < 7; dIdx += 1) {
          dayCounts[dIdx] += typeof days[dIdx] === 'number' ? days[dIdx] : 0;
        }
        return {
          weekStart: iso,
          label: formatAnalyticsWeekLabel(iso),
          commits: typeof entry.total === 'number' ? entry.total : 0,
        };
      });
    } else {
      // Synthesize 12-week cadence from the recent 100 commits
      const currentWeekStart = getUtcWeekStartMs(nowMs);
      const weekBuckets = new Map<number, number>();
      for (let i = 11; i >= 0; i -= 1) {
        weekBuckets.set(currentWeekStart - i * 7 * 24 * 60 * 60 * 1000, 0);
      }
      for (const c of commitsRaw) {
        const dateStr = c.commit?.author?.date || c.commit?.committer?.date;
        if (!dateStr) continue;
        const ts = Date.parse(dateStr);
        if (!Number.isFinite(ts)) continue;
        const dayIdx = new Date(ts).getUTCDay();
        dayCounts[dayIdx] += 1;
        const bucket = getUtcWeekStartMs(ts);
        if (weekBuckets.has(bucket)) {
          weekBuckets.set(bucket, (weekBuckets.get(bucket) ?? 0) + 1);
        }
      }
      weeklyCommits = Array.from(weekBuckets.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([ms, commits]) => {
          const iso = new Date(ms).toISOString().slice(0, 10);
          return {
            weekStart: iso,
            label: formatAnalyticsWeekLabel(iso),
            commits,
          };
        });
    }

    // Build granular 30-day daily commit timeline (merging stats/commit_activity days + recent commits)
    const DAY_MS = 24 * 60 * 60 * 1000;
    const nowUtcDate = new Date(nowMs);
    const todayUtcMs = Date.UTC(
      nowUtcDate.getUTCFullYear(),
      nowUtcDate.getUTCMonth(),
      nowUtcDate.getUTCDate()
    );
    const dailyDates: string[] = [];
    const statsDailyMap = new Map<string, number>();
    const commitsDailyMap = new Map<string, number>();

    for (let offset = 29; offset >= 0; offset -= 1) {
      const iso = new Date(todayUtcMs - offset * DAY_MS).toISOString().slice(0, 10);
      dailyDates.push(iso);
      statsDailyMap.set(iso, 0);
      commitsDailyMap.set(iso, 0);
    }

    if (statsRaw.length > 0) {
      for (const entry of statsRaw.slice(-6)) {
        if (typeof entry.week !== 'number' || !Array.isArray(entry.days)) continue;
        const weekStartMs = entry.week * 1000;
        for (let dIdx = 0; dIdx < 7; dIdx += 1) {
          const dayIso = new Date(weekStartMs + dIdx * DAY_MS).toISOString().slice(0, 10);
          if (statsDailyMap.has(dayIso)) {
            const count = typeof entry.days[dIdx] === 'number' ? Math.max(0, entry.days[dIdx]) : 0;
            statsDailyMap.set(dayIso, (statsDailyMap.get(dayIso) ?? 0) + count);
          }
        }
      }
    }

    // Recent 30-day commit count & author velocity
    let exactRecent30d = 0;
    const recentAuthorCounts = new Map<
      string,
      { login: string; avatarUrl: string; htmlUrl: string; commits: number }
    >();

    for (const c of commitsRaw) {
      const dateStr = c.commit?.author?.date || c.commit?.committer?.date;
      if (dateStr) {
        const ts = Date.parse(dateStr);
        if (Number.isFinite(ts)) {
          if (ts >= thirtyDaysAgoMs) {
            exactRecent30d += 1;
          }
          const dayIso = new Date(ts).toISOString().slice(0, 10);
          if (commitsDailyMap.has(dayIso)) {
            commitsDailyMap.set(dayIso, (commitsDailyMap.get(dayIso) ?? 0) + 1);
          }
        }
      }
      const login = c.author?.login || c.commit?.author?.name || '';
      if (!login) continue;
      const key = login.toLowerCase();
      const existing = recentAuthorCounts.get(key);
      if (existing) {
        existing.commits += 1;
      } else {
        recentAuthorCounts.set(key, {
          login,
          avatarUrl: c.author?.avatar_url || '',
          htmlUrl:
            c.author?.html_url ||
            (c.author?.login
              ? `${GITHUB_WEB_ORIGIN}/${encodeURIComponent(c.author.login)}`
              : `${GITHUB_WEB_ORIGIN}/${safeOwner}/${safeRepo}/commits`),
          commits: 1,
        });
      }
    }

    const mergedDailyCounts = dailyDates.map((iso) =>
      Math.max(statsDailyMap.get(iso) ?? 0, commitsDailyMap.get(iso) ?? 0)
    );
    const dailyCommitsLast30d: AnalyticsDailyCommitPoint[] = dailyDates.map((iso, idx) => {
      const startIdx = Math.max(0, idx - 6);
      let windowSum = 0;
      for (let j = startIdx; j <= idx; j += 1) {
        windowSum += mergedDailyCounts[j];
      }
      const rollingAvg = Math.round((windowSum / (idx - startIdx + 1)) * 10) / 10;
      return {
        date: iso,
        label: formatAnalyticsWeekLabel(iso),
        commits: mergedDailyCounts[idx],
        rollingAvg,
      };
    });

    const dailyTotal30d = mergedDailyCounts.reduce((sum, n) => sum + n, 0);

    const last4WeeksTotal = weeklyCommits
      .slice(-4)
      .reduce((sum, w) => sum + w.commits, 0);
    const prev4WeeksTotal = weeklyCommits
      .slice(-8, -4)
      .reduce((sum, w) => sum + w.commits, 0);

    const commitsLast30d =
      commitSource === 'stats'
        ? Math.max(dailyTotal30d, last4WeeksTotal, exactRecent30d)
        : Math.max(dailyTotal30d, exactRecent30d);

    const recent12Weeks = weeklyCommits.slice(-12);
    const commitsPerWeekAvg =
      recent12Weeks.length > 0
        ? Math.round(
            (recent12Weeks.reduce((sum, w) => sum + w.commits, 0) / recent12Weeks.length) * 10
          ) / 10
        : 0;
    const peakWeekCommits = recent12Weeks.reduce((max, w) => Math.max(max, w.commits), 0);

    let commitTrendPct: number | null = null;
    if (prev4WeeksTotal >= 2) {
      commitTrendPct = Math.round(((last4WeeksTotal - prev4WeeksTotal) / prev4WeeksTotal) * 100);
    } else if (prev4WeeksTotal === 0 && last4WeeksTotal > 0) {
      commitTrendPct = 100;
    }

    // 2. Contributor velocity & concentration
    const recentCommitWindowCount = commitsRaw.length;
    const recentActiveContributors = recentAuthorCounts.size;
    const commitsPerActiveContributor =
      recentActiveContributors > 0
        ? Math.round((recentCommitWindowCount / recentActiveContributors) * 10) / 10
        : 0;

    let topRecentAuthorCommits = 0;
    for (const item of recentAuthorCounts.values()) {
      if (item.commits > topRecentAuthorCommits) {
        topRecentAuthorCommits = item.commits;
      }
    }
    const topContributorSharePct =
      recentCommitWindowCount > 0
        ? Math.round((topRecentAuthorCommits / recentCommitWindowCount) * 100)
        : 0;

    const concentrationLabel: GitHubRepoAnalyticsResponse['concentrationLabel'] =
      recentCommitWindowCount === 0
        ? 'No recent data'
        : topContributorSharePct >= 75
          ? 'Single-maintainer'
          : topContributorSharePct >= 45
            ? 'Core-led'
            : 'Balanced';

    const totalTopContributions = contributorsRaw.reduce(
      (sum, c) => sum + (typeof c.contributions === 'number' ? c.contributions : 0),
      0
    );

    let topContributors: AnalyticsContributorVelocityItem[] = [];
    if (contributorsRaw.length > 0) {
      topContributors = contributorsRaw
        .filter((c) => typeof c.login === 'string' && c.login.length > 0)
        .slice(0, 8)
        .map((c) => {
          const login = c.login!;
          const recent = recentAuthorCounts.get(login.toLowerCase())?.commits ?? 0;
          const total = typeof c.contributions === 'number' ? c.contributions : 0;
          const sharePct =
            totalTopContributions > 0 ? Math.round((total / totalTopContributions) * 100) : 0;
          return {
            login,
            avatarUrl: c.avatar_url || '',
            htmlUrl: c.html_url || `${GITHUB_WEB_ORIGIN}/${encodeURIComponent(login)}`,
            totalContributions: total,
            recentCommits: recent,
            sharePct,
          };
        });
    } else if (recentAuthorCounts.size > 0) {
      topContributors = Array.from(recentAuthorCounts.values())
        .sort((a, b) => b.commits - a.commits)
        .slice(0, 8)
        .map((a) => ({
          login: a.login,
          avatarUrl: a.avatarUrl,
          htmlUrl: a.htmlUrl,
          totalContributions: a.commits,
          recentCommits: a.commits,
          sharePct:
            recentCommitWindowCount > 0
              ? Math.round((a.commits / recentCommitWindowCount) * 100)
              : 0,
        }));
    }

    // 3. Topic cloud with deterministic weights
    const rawTopics = Array.isArray(repoPayload?.topics)
      ? (repoPayload.topics as unknown[]).filter(
          (t): t is string => typeof t === 'string' && t.trim().length > 0
        )
      : [];

    const topics: AnalyticsTopicItem[] = rawTopics.slice(0, 24).map((rawTopic, idx) => {
      const clean = rawTopic.trim().toLowerCase();
      // Deterministic prominence weight (5 down to 1) based on author topic order
      const weight = idx < 2 ? 5 : idx < 5 ? 4 : idx < 10 ? 3 : idx < 16 ? 2 : 1;
      return {
        name: clean,
        weight,
        url: `${GITHUB_WEB_ORIGIN}/topics/${encodeURIComponent(clean)}`,
      };
    });

    // 4. Activity level classification (factual thresholds)
    const activityLevel: GitHubRepoAnalyticsResponse['activityLevel'] =
      commitsLast30d >= 25 || (commitsLast30d >= 12 && recentActiveContributors >= 4)
        ? 'High Velocity'
        : commitsLast30d >= 5 || commitsPerWeekAvg >= 1.5
          ? 'Steady Activity'
          : commitsLast30d >= 1 || commitsPerWeekAvg >= 0.3
            ? 'Occasional Updates'
            : 'Low Recent Activity';

    const dayOfWeek: AnalyticsDayBucket[] = DAY_LABELS.map((day, idx) => ({
      day,
      commits: dayCounts[idx],
    }));

    const payload: GitHubRepoAnalyticsResponse = {
      owner,
      repo,
      fetchedAt: new Date().toISOString(),
      activityLevel,
      commitSource,
      commitsLast30d,
      commitsPerWeekAvg,
      peakWeekCommits,
      commitTrendPct,
      dailyCommitsLast30d,
      weeklyCommits,
      dayOfWeek,
      recentCommitWindowCount,
      recentActiveContributors,
      commitsPerActiveContributor,
      topContributorSharePct,
      concentrationLabel,
      topContributors,
      topics,
    };

    const cacheTtlMs =
      commitSource === 'stats' ? ANALYTICS_CACHE_TTL_MS : 2 * 60 * 1000;
    setCached(cacheKey, 200, payload, null, cacheTtlMs);
    res.json(payload);
  } catch {
    res.status(502).json({ error: 'Unable to load repository analytics right now.' });
  }
});

const CONTRIBUTORS_CACHE_TTL_MS = 15 * 60 * 1000;

async function fetchContributorsCountFromHtml(
  owner: string,
  repo: string
): Promise<{ count: number; isApproximate: boolean } | null> {
  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(`${GITHUB_WEB_ORIGIN}/${safeOwner}/${safeRepo}`, {
      headers: {
        'User-Agent': 'GitStore-App',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const html = await response.text();
    const match = html.match(
      /href="\/[^"]+\/graphs\/contributors"[^>]*>[\s\S]*?<span[^>]*class="[^"]*Counter[^"]*"[^>]*title="([^"]+)"/i
    );
    const rawCounter = match?.[1] ?? html.match(
      /href="\/[^"]+\/graphs\/contributors"[^>]*>[\s\S]*?<span[^>]*class="[^"]*Counter[^"]*"[^>]*>([^<]+)</i
    )?.[1];
    if (!rawCounter) return null;
    const cleaned = rawCounter.replace(/,/g, '').trim();
    const hasPlus = cleaned.endsWith('+');
    const numeric = Number.parseInt(cleaned.replace(/\+$/, ''), 10);
    if (!Number.isFinite(numeric) || numeric < 0) return null;
    return { count: numeric, isApproximate: hasPlus };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

apiRouter.get('/github/repo/:owner/:repo/contributors', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const cacheKey = `contributors-v3:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(cached.status).json(cached.data);
    return;
  }

  const htmlUrl = `${GITHUB_WEB_ORIGIN}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/graphs/contributors`;
  const result = await fetchGitHubResponse(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contributors?per_page=30&anon=false`
  );

  if (result.status === 204) {
    const payload = { count: 0, isApproximate: false, htmlUrl, topContributors: [] };
    setCached(cacheKey, 200, payload, null, CONTRIBUTORS_CACHE_TTL_MS);
    res.json(payload);
    return;
  }

  if (result.status === 200 && Array.isArray(result.data)) {
    const rawItems = result.data as Array<{
      login?: unknown;
      avatar_url?: unknown;
      html_url?: unknown;
      contributions?: unknown;
      type?: unknown;
    }>;

    const mapped = rawItems
      .filter(
        (item): item is { login: string; avatar_url: string; html_url: string; contributions?: number; type?: string } =>
          typeof item?.login === 'string' &&
          item.login.length > 0 &&
          typeof item?.avatar_url === 'string' &&
          typeof item?.html_url === 'string'
      )
      .map((item) => ({
        login: item.login,
        avatarUrl: item.avatar_url,
        htmlUrl: item.html_url,
        contributions: typeof item.contributions === 'number' && Number.isFinite(item.contributions) ? item.contributions : 0,
        isBot: item.type === 'Bot' || item.login.toLowerCase().endsWith('[bot]'),
      }));

    const humanOnly = mapped.filter((c) => !c.isBot);
    const chosen = (humanOnly.length > 0 ? humanOnly : mapped).slice(0, 30).map(({ isBot: _isBot, ...rest }) => rest);

    const lastPageOf30 = parseLastPageFromLink(result.linkHeader);
    let count: number = rawItems.length;
    let isApproximate = false;

    if (lastPageOf30 && lastPageOf30 > 1) {
      const exactCountRes = await fetchGitHubResponse(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contributors?per_page=1&anon=false`
      );
      if (exactCountRes.status === 200) {
        const exactLastPage = parseLastPageFromLink(exactCountRes.linkHeader);
        if (exactLastPage) {
          count = exactLastPage;
        } else {
          count = lastPageOf30 * 30;
          isApproximate = true;
        }
      } else {
        const htmlFallback = await fetchContributorsCountFromHtml(owner, repo);
        if (htmlFallback) {
          count = htmlFallback.count;
          isApproximate = htmlFallback.isApproximate;
        } else {
          count = lastPageOf30 * 30;
          isApproximate = true;
        }
      }
    }

    const payload = { count, isApproximate, htmlUrl, topContributors: chosen };
    setCached(cacheKey, 200, payload, null, CONTRIBUTORS_CACHE_TTL_MS);
    res.json(payload);
    return;
  }

  // Fallback to GitHub repository HTML counter when REST is rate-limited or contributor list is too large
  const htmlFallback = await fetchContributorsCountFromHtml(owner, repo);
  if (htmlFallback) {
    const payload = {
      count: htmlFallback.count,
      isApproximate: htmlFallback.isApproximate,
      htmlUrl,
      topContributors: [],
    };
    setCached(cacheKey, 200, payload, null, CONTRIBUTORS_CACHE_TTL_MS);
    res.json(payload);
    return;
  }

  if (result.status === 404) {
    res.status(404).json({ error: 'Repository not found.' });
    return;
  }

  res.json({ count: null, isApproximate: false, htmlUrl, topContributors: [] });
});

const TOPIC_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,49}$/;
const SIMILAR_CACHE_TTL_MS = 15 * 60 * 1000;
const GENERIC_GITHUB_TOPICS = new Set([
  'awesome',
  'awesome-list',
  'open-source',
  'opensource',
  'github',
  'hacktoberfest',
  'library',
  'framework',
  'tool',
  'tools',
  'app',
  'application',
  'software',
  'project',
  'utility',
  'utilities',
  'cross-platform',
  'free',
  'mit',
  'apache',
  'gpl',
]);

interface RawGitHubSearchRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  topics?: string[];
  default_branch: string;
  pushed_at: string;
  updated_at: string;
  created_at: string;
  archived?: boolean;
  fork?: boolean;
  license?: {
    key?: string;
    name?: string;
    spdx_id?: string | null;
  } | null;
  owner: {
    login: string;
    avatar_url?: string;
  };
}

function formatSimilarLicenseLabel(
  license: RawGitHubSearchRepo['license']
): { label: string; key: string | null; fullName: string } {
  if (!license) {
    return { label: 'No License', key: null, fullName: 'No license detected' };
  }
  const spdx = (license.spdx_id || '').trim();
  const key = (license.key || '').trim().toLowerCase();
  const name = (license.name || '').trim();
  if (spdx === 'NOASSERTION' || key === 'other') {
    return {
      label: 'Custom License',
      key: null,
      fullName: name && name.toLowerCase() !== 'other' ? name : 'Custom License',
    };
  }
  const label = spdx ? spdx.replace(/-/g, ' ') : name || 'Custom License';
  return {
    label,
    key: key && ALLOWED_SEARCH_LICENSES.has(key) ? key : null,
    fullName: name || label,
  };
}

function rankRepoTopics(topics: string[], repoName: string, language: string | null): string[] {
  const repoLower = repoName.toLowerCase();
  const langLower = (language || '').toLowerCase();
  const seen = new Set<string>();
  const valid: string[] = [];

  for (const raw of topics) {
    const t = raw.trim().toLowerCase();
    if (!TOPIC_SLUG_REGEX.test(t) || seen.has(t)) continue;
    seen.add(t);
    valid.push(t);
  }

  return valid.sort((a, b) => {
    const score = (topic: string) => {
      let s = 0;
      if (topic === repoLower) s -= 4; // Avoid searching by the repo's own brand name first
      if (GENERIC_GITHUB_TOPICS.has(topic)) s -= 3;
      if (langLower && topic === langLower) s -= 1; // Language can be combined separately
      return s;
    };
    return score(b) - score(a);
  });
}

function extractFallbackKeywords(description: string | null, repoName: string): string[] {
  const stopWords = new Set([
    'a', 'an', 'the', 'and', 'or', 'for', 'with', 'that', 'this', 'from', 'into',
    'your', 'using', 'built', 'open', 'source', 'free', 'fast', 'simple', 'modern',
    'based', 'written', 'powered', 'tool', 'tools', 'library', 'framework', 'app',
  ]);
  const raw = `${description || ''} ${repoName.replace(/[-_]/g, ' ')}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && w.length <= 24 && !stopWords.has(w));
  return Array.from(new Set(raw)).slice(0, 3);
}

apiRouter.get('/github/repo/:owner/:repo/similar', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const rawTopic = typeof req.query.topic === 'string' ? req.query.topic.trim().toLowerCase() : '';
  if (rawTopic && !TOPIC_SLUG_REGEX.test(rawTopic)) {
    res.status(400).json({ error: 'Invalid GitHub topic tag.' });
    return;
  }

  const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? '6'), 10) || 6, 1), 9);
  const targetSlug = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cacheKey = `similar:${targetSlug}:${rawTopic || 'all'}:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(cached.status).json(cached.data);
    return;
  }

  const repoResult = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );
  if (repoResult.status !== 200 || !repoResult.data || typeof repoResult.data !== 'object') {
    res.status(repoResult.status >= 400 ? repoResult.status : 502).json(
      repoResult.data && typeof repoResult.data === 'object'
        ? repoResult.data
        : { error: 'Could not inspect repository topics.' }
    );
    return;
  }

  const sourceRepo = repoResult.data as RawGitHubSearchRepo;
  const sourceLanguage = sourceRepo.language && TRENDING_LANGUAGE_REGEX.test(sourceRepo.language)
    ? sourceRepo.language
    : null;
  const rawSourceTopics = Array.isArray(sourceRepo.topics) ? sourceRepo.topics : [];
  const rankedTopics = rankRepoTopics(rawSourceTopics, sourceRepo.name || repo, sourceLanguage);
  const sourceTopicSet = new Set(rankedTopics);

  const candidatesMap = new Map<string, RawGitHubSearchRepo>();
  const activeTopics: string[] = [];
  let strategy: 'topics' | 'language-fallback' = 'topics';
  let lastErrorStatus = 200;
  let lastErrorData: unknown = null;

  const runSearch = async (query: string, perPage: number) => {
    const params = new URLSearchParams({
      q: query,
      sort: 'stars',
      order: 'desc',
      per_page: String(perPage),
    });
    const searchRes = await fetchGitHubJson(`/search/repositories?${params.toString()}`);
    if (searchRes.status === 200 && searchRes.data && typeof searchRes.data === 'object') {
      const items = (searchRes.data as { items?: RawGitHubSearchRepo[] }).items;
      if (Array.isArray(items)) {
        for (const item of items) {
          if (!item?.full_name || item.archived || item.fork) continue;
          const lowerFull = item.full_name.toLowerCase();
          if (lowerFull === targetSlug) continue;
          if (!candidatesMap.has(lowerFull)) {
            candidatesMap.set(lowerFull, item);
          }
        }
      }
    } else {
      lastErrorStatus = searchRes.status;
      lastErrorData = searchRes.data;
    }
  };

  if (rawTopic) {
    activeTopics.push(rawTopic);
    await runSearch(`topic:${rawTopic} archived:false fork:false`, Math.min(limit + 8, 20));
  } else if (rankedTopics.length > 0) {
    const primary = rankedTopics[0];
    const secondary = rankedTopics[1];

    if (secondary) {
      activeTopics.push(primary, secondary);
      await runSearch(
        `topic:${primary} topic:${secondary} archived:false fork:false`,
        Math.min(limit + 6, 18)
      );
    }

    if (candidatesMap.size < limit) {
      if (!activeTopics.includes(primary)) activeTopics.push(primary);
      const langClause =
        sourceLanguage && sourceLanguage.toLowerCase() !== primary
          ? ` language:${sourceLanguage}`
          : '';
      await runSearch(
        `topic:${primary}${langClause} archived:false fork:false`,
        Math.min(limit + 8, 20)
      );
    }

    if (candidatesMap.size < Math.min(limit, 3) && sourceLanguage && sourceLanguage.toLowerCase() !== primary) {
      await runSearch(`topic:${primary} archived:false fork:false`, Math.min(limit + 8, 20));
    }
  } else {
    strategy = 'language-fallback';
    const keywords = extractFallbackKeywords(sourceRepo.description, sourceRepo.name || repo);
    const parts: string[] = [];
    if (keywords.length > 0) parts.push(keywords.slice(0, 2).join(' '));
    if (sourceLanguage) parts.push(`language:${sourceLanguage}`);
    parts.push('archived:false', 'fork:false', 'stars:>=100');
    await runSearch(parts.join(' '), Math.min(limit + 8, 20));
  }

  if (candidatesMap.size === 0 && lastErrorStatus >= 400) {
    res.status(lastErrorStatus).json(
      lastErrorData && typeof lastErrorData === 'object'
        ? lastErrorData
        : { error: 'GitHub search is temporarily unavailable.' }
    );
    return;
  }

  const scored = Array.from(candidatesMap.values()).map((item) => {
    const itemTopics = Array.isArray(item.topics)
      ? item.topics.map((t) => t.toLowerCase()).filter((t) => TOPIC_SLUG_REGEX.test(t))
      : [];
    const sharedTopics = rawTopic
      ? itemTopics.filter((t) => t === rawTopic || sourceTopicSet.has(t))
      : itemTopics.filter((t) => sourceTopicSet.has(t));

    // Prioritize higher shared-topic overlap, matching language, and strong community adoption
    const sameLangBonus =
      sourceLanguage && item.language && item.language.toLowerCase() === sourceLanguage.toLowerCase()
        ? 1.5
        : 0;
    const starLog = Math.log10(Math.max(10, item.stargazers_count || 10));
    const score = sharedTopics.length * 4 + sameLangBonus + starLog;
    const parsedLicense = formatSimilarLicenseLabel(item.license);

    return {
      score,
      item: {
        id: item.id,
        owner: item.owner?.login || item.full_name.split('/')[0] || '',
        repo: item.name,
        fullName: item.full_name,
        description:
          item.description?.trim() || 'Open-source repository on GitHub.',
        language: item.language || 'Multi-language',
        stars: item.stargazers_count || 0,
        forks: item.forks_count || 0,
        openIssues: item.open_issues_count || 0,
        license: parsedLicense.label,
        licenseKey: parsedLicense.key,
        licenseName: parsedLicense.fullName,
        defaultBranch: item.default_branch || 'main',
        updatedAt: item.pushed_at || item.updated_at || new Date().toISOString(),
        createdAt: item.created_at,
        homepage: item.homepage || undefined,
        htmlUrl: item.html_url,
        avatarUrl: item.owner?.avatar_url,
        topics: itemTopics.slice(0, 8),
        sharedTopics: sharedTopics.slice(0, 4),
      },
    };
  });

  scored.sort((a, b) => b.score - a.score || b.item.stars - a.item.stars);

  const responsePayload = {
    owner: sourceRepo.owner?.login || owner,
    repo: sourceRepo.name || repo,
    sourceTopics: rankedTopics.slice(0, 10),
    activeTopics,
    selectedTopic: rawTopic || null,
    strategy,
    items: scored.slice(0, limit).map((entry) => entry.item),
  };

  setCached(cacheKey, 200, responsePayload, null, SIMILAR_CACHE_TTL_MS);
  res.json(responsePayload);
});

const MAX_LICENSE_PREVIEW_BYTES = 16 * 1024;

apiRouter.get('/github/repo/:owner/:repo/commits/latest', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=1`
  );

  if (result.status !== 200 || !Array.isArray(result.data)) {
    res.status(result.status).json(result.data);
    return;
  }

  const first = result.data[0] as
    | {
        sha?: string;
        html_url?: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
          committer?: { name?: string; date?: string };
        };
        author?: { login?: string; avatar_url?: string } | null;
      }
    | undefined;

  if (!first || !first.sha) {
    res.json({ commit: null });
    return;
  }

  const fullMessage = (first.commit?.message || '').trim();
  const subjectLine = fullMessage.split('\n')[0]?.trim() || 'Commit';
  const timestamp = first.commit?.committer?.date || first.commit?.author?.date || null;

  res.json({
    commit: {
      sha: first.sha,
      shortSha: first.sha.slice(0, 7),
      message: subjectLine,
      fullMessage: fullMessage.slice(0, 500),
      timestamp,
      authorName: first.commit?.author?.name || first.author?.login || 'Unknown author',
      authorLogin: first.author?.login || null,
      authorAvatarUrl: first.author?.avatar_url || null,
      htmlUrl: first.html_url || '',
    },
  });
});

apiRouter.get('/github/repo/:owner/:repo/license', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/license`
  );

  if (result.status !== 200 || !result.data || typeof result.data !== 'object') {
    res.status(result.status).json(result.data);
    return;
  }

  const payload = result.data as {
    name?: string;
    path?: string;
    html_url?: string;
    content?: string;
    encoding?: string;
    size?: number;
    license?: {
      key?: string;
      name?: string;
      spdx_id?: string | null;
      url?: string | null;
    } | null;
  };

  let decoded = '';
  let truncated = false;
  if (payload.content && payload.encoding === 'base64') {
    const buf = Buffer.from(payload.content.replace(/\n/g, ''), 'base64');
    if (buf.length > MAX_LICENSE_PREVIEW_BYTES) {
      decoded = buf.subarray(0, MAX_LICENSE_PREVIEW_BYTES).toString('utf-8');
      truncated = true;
    } else {
      decoded = buf.toString('utf-8');
    }
  }

  res.json({
    fileName: payload.name ?? 'LICENSE',
    path: payload.path ?? 'LICENSE',
    htmlUrl: payload.html_url ?? '',
    key: payload.license?.key ?? '',
    name: payload.license?.name ?? 'Custom License',
    spdxId: payload.license?.spdx_id ?? null,
    content: decoded,
    truncated,
  });
});

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const STAR_GROWTH_WINDOW_DAYS = 30;
const MAX_STARGAZER_API_PAGES = 400;

interface RawStargazerEntry {
  starred_at?: string;
}

interface RawGitHubEvent {
  type?: string;
  created_at?: string;
}

apiRouter.get('/github/repo/:owner/:repo/stargazers/growth', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const growthCacheKey = `star-growth::${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cachedGrowth = getCached(growthCacheKey);
  if (cachedGrowth) {
    res.status(cachedGrowth.status).json(cachedGrowth.data);
    return;
  }

  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);

  const repoResult = await fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}`);
  if (repoResult.status !== 200 || !repoResult.data || typeof repoResult.data !== 'object') {
    res.status(repoResult.status).json(repoResult.data);
    return;
  }

  const totalStars = Number(
    (repoResult.data as { stargazers_count?: number }).stargazers_count ?? 0
  );

  const nowMs = Date.now();
  const nowDate = new Date(nowMs);
  const todayUtcMs = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  const windowStartMs = todayUtcMs - (STAR_GROWTH_WINDOW_DAYS - 1) * DAY_MS;

  if (totalStars <= 0) {
    const emptyPoints = Array.from({ length: STAR_GROWTH_WINDOW_DAYS }, (_, idx) => {
      const iso = new Date(windowStartMs + idx * DAY_MS).toISOString().slice(0, 10);
      return {
        date: iso,
        label: formatUtcDayLabel(iso),
        stars: 0,
        cumulative: 0,
      };
    });
    const emptyPayload = {
      owner,
      repo,
      totalStars: 0,
      totalAdded: 0,
      windowDays: STAR_GROWTH_WINDOW_DAYS,
      observedDays: STAR_GROWTH_WINDOW_DAYS,
      observedHours: STAR_GROWTH_WINDOW_DAYS * 24,
      granularity: 'daily' as const,
      source: 'stargazers' as const,
      isPartialWindow: false,
      peakBucket: null,
      points: emptyPoints,
    };
    setCached(growthCacheKey, 200, emptyPayload);
    res.json(emptyPayload);
    return;
  }

  let source: 'stargazers' | 'events' = 'stargazers';
  let starTimestamps: number[] = [];
  let isPartialWindow = false;
  let earliestBoundaryMs: number | null = null;
  let upstreamError: { status: number; data: unknown } | null = null;

  // Path 1: GitHub Activity Starring API (supports up to 40,000 stars / 400 pages)
  let usedStargazersApi = false;
  if (totalStars <= MAX_STARGAZER_API_PAGES * 100) {
    let targetPage = Math.min(MAX_STARGAZER_API_PAGES, Math.max(1, Math.ceil(totalStars / 100)));
    let firstRes = await fetchGitHubResponse(
      `/repos/${encodedOwner}/${encodedRepo}/stargazers?per_page=100&page=${targetPage}`,
      'application/vnd.github.star+json'
    );

    if (firstRes.status === 200 && Array.isArray(firstRes.data)) {
      const linkLast = parseLastPageFromLink(firstRes.linkHeader);
      if (linkLast && linkLast !== targetPage && linkLast <= MAX_STARGAZER_API_PAGES) {
        targetPage = linkLast;
        firstRes = await fetchGitHubResponse(
          `/repos/${encodedOwner}/${encodedRepo}/stargazers?per_page=100&page=${targetPage}`,
          'application/vnd.github.star+json'
        );
      } else if (firstRes.data.length === 0 && targetPage > 1) {
        targetPage -= 1;
        firstRes = await fetchGitHubResponse(
          `/repos/${encodedOwner}/${encodedRepo}/stargazers?per_page=100&page=${targetPage}`,
          'application/vnd.github.star+json'
        );
      }
    }

    if (firstRes.status === 200 && Array.isArray(firstRes.data)) {
      usedStargazersApi = true;
      source = 'stargazers';

      const pagesToProcess: RawStargazerEntry[][] = [firstRes.data as RawStargazerEntry[]];
      let currentPage = targetPage;
      let pagesFetched = 1;
      const MAX_PAGES_TO_WALK = 3;

      const getOldestTimestampOnPage = (list: RawStargazerEntry[]): number | null => {
        let oldest: number | null = null;
        for (const item of list) {
          if (!item?.starred_at) continue;
          const ms = Date.parse(item.starred_at);
          if (!Number.isNaN(ms) && (oldest === null || ms < oldest)) {
            oldest = ms;
          }
        }
        return oldest;
      };

      let oldestSeen = getOldestTimestampOnPage(pagesToProcess[0]);

      while (
        pagesFetched < MAX_PAGES_TO_WALK &&
        currentPage > 1 &&
        (oldestSeen === null || oldestSeen >= windowStartMs)
      ) {
        currentPage -= 1;
        const prevRes = await fetchGitHubResponse(
          `/repos/${encodedOwner}/${encodedRepo}/stargazers?per_page=100&page=${currentPage}`,
          'application/vnd.github.star+json'
        );
        pagesFetched += 1;
        if (prevRes.status !== 200 || !Array.isArray(prevRes.data)) {
          break;
        }
        const entries = prevRes.data as RawStargazerEntry[];
        pagesToProcess.push(entries);
        const pageOldest = getOldestTimestampOnPage(entries);
        if (pageOldest !== null && (oldestSeen === null || pageOldest < oldestSeen)) {
          oldestSeen = pageOldest;
        }
      }

      for (const pageEntries of pagesToProcess) {
        for (const entry of pageEntries) {
          if (!entry?.starred_at) continue;
          const ms = Date.parse(entry.starred_at);
          if (!Number.isNaN(ms)) {
            starTimestamps.push(ms);
          }
        }
      }

      if (currentPage > 1 && oldestSeen !== null && oldestSeen > windowStartMs) {
        isPartialWindow = true;
        earliestBoundaryMs = oldestSeen;
      }
    } else if (firstRes.status !== 422) {
      upstreamError = { status: firstRes.status, data: firstRes.data };
    }
  }

  // Path 2: GitHub Repository Activity Events API (works for >40k star repos & fallback)
  if (!usedStargazersApi) {
    source = 'events';
    starTimestamps = [];
    let oldestEventMs: number | null = null;
    let reachedEnd = false;
    let eventsSuccess = false;

    for (let page = 1; page <= 3; page += 1) {
      const evRes = await fetchGitHubResponse(
        `/repos/${encodedOwner}/${encodedRepo}/events?per_page=100&page=${page}`
      );
      if (evRes.status !== 200 || !Array.isArray(evRes.data)) {
        if (!eventsSuccess) {
          upstreamError = { status: evRes.status, data: evRes.data };
        }
        break;
      }
      eventsSuccess = true;
      const events = evRes.data as RawGitHubEvent[];

      for (const ev of events) {
        if (!ev?.created_at) continue;
        const ms = Date.parse(ev.created_at);
        if (Number.isNaN(ms)) continue;
        if (oldestEventMs === null || ms < oldestEventMs) {
          oldestEventMs = ms;
        }
        if (ev.type === 'WatchEvent') {
          starTimestamps.push(ms);
        }
      }

      if (events.length < 100 || (oldestEventMs !== null && oldestEventMs < windowStartMs)) {
        reachedEnd = true;
        break;
      }
    }

    if (!eventsSuccess && upstreamError) {
      res.status(upstreamError.status).json(upstreamError.data);
      return;
    }

    if (!reachedEnd && oldestEventMs !== null && oldestEventMs > windowStartMs) {
      isPartialWindow = true;
      earliestBoundaryMs = oldestEventMs;
    }
  }

  // Filter timestamps to the active window
  const observedStartMs =
    isPartialWindow && earliestBoundaryMs !== null
      ? Math.max(windowStartMs, earliestBoundaryMs)
      : windowStartMs;

  const validStars = starTimestamps.filter((ms) => ms >= observedStartMs && ms <= nowMs + 60_000);

  const observedHours = Math.max(1, (nowMs - observedStartMs) / HOUR_MS);
  const startDayDate = new Date(observedStartMs);
  const startDayUtcMs = Date.UTC(
    startDayDate.getUTCFullYear(),
    startDayDate.getUTCMonth(),
    startDayDate.getUTCDate()
  );
  const observedDays = Math.min(
    STAR_GROWTH_WINDOW_DAYS,
    Math.max(1, Math.floor((todayUtcMs - startDayUtcMs) / DAY_MS) + 1)
  );

  const points: { date: string; label: string; stars: number; cumulative: number }[] = [];
  let granularity: 'daily' | 'hourly' = 'daily';

  if (!isPartialWindow || observedDays >= 4) {
    granularity = 'daily';
    const bucketStart = !isPartialWindow ? windowStartMs : startDayUtcMs;
    const bucketCount = Math.floor((todayUtcMs - bucketStart) / DAY_MS) + 1;
    const countsByDay = new Map<string, number>();

    for (const ms of validStars) {
      const key = new Date(ms).toISOString().slice(0, 10);
      countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
    }

    let running = 0;
    for (let i = 0; i < bucketCount; i += 1) {
      const isoDate = new Date(bucketStart + i * DAY_MS).toISOString().slice(0, 10);
      const added = countsByDay.get(isoDate) ?? 0;
      running += added;
      points.push({
        date: isoDate,
        label: formatUtcDayLabel(isoDate),
        stars: added,
        cumulative: running,
      });
    }
  } else {
    granularity = 'hourly';
    const stepHours = observedHours <= 24 ? 1 : observedHours <= 54 ? 2 : 3;
    const stepMs = stepHours * HOUR_MS;
    const alignedStart = Math.floor(observedStartMs / stepMs) * stepMs;
    const alignedEnd = Math.floor(nowMs / stepMs) * stepMs;
    const bucketCount = Math.max(2, Math.floor((alignedEnd - alignedStart) / stepMs) + 1);
    const countsByBucket = new Array<number>(bucketCount).fill(0);

    for (const ms of validStars) {
      const idx = Math.min(
        bucketCount - 1,
        Math.max(0, Math.floor((ms - alignedStart) / stepMs))
      );
      countsByBucket[idx] += 1;
    }

    let running = 0;
    for (let i = 0; i < bucketCount; i += 1) {
      const bucketDate = new Date(alignedStart + i * stepMs);
      const added = countsByBucket[i];
      running += added;
      points.push({
        date: bucketDate.toISOString(),
        label: formatUtcHourLabel(bucketDate),
        stars: added,
        cumulative: running,
      });
    }
  }

  let peakBucket: { label: string; stars: number } | null = null;
  for (const pt of points) {
    if (!peakBucket || pt.stars > peakBucket.stars) {
      peakBucket = { label: pt.label, stars: pt.stars };
    }
  }

  const totalAdded = points.length > 0 ? points[points.length - 1].cumulative : 0;

  const payload = {
    owner,
    repo,
    totalStars,
    totalAdded,
    windowDays: STAR_GROWTH_WINDOW_DAYS,
    observedDays,
    observedHours: Math.round(observedHours * 10) / 10,
    granularity,
    source,
    isPartialWindow,
    peakBucket: peakBucket && peakBucket.stars > 0 ? peakBucket : null,
    points,
  };

  setCached(growthCacheKey, 200, payload);
  res.json(payload);
});

const STAR_HISTORY_CACHE_TTL_MS = 30 * 60 * 1000;

interface OssInsightStarRow {
  event_month?: string;
  total?: number | string;
}

function formatHistoryDateLabel(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

async function fetchOssInsightStarHistory(repoId: number): Promise<OssInsightStarRow[] | null> {
  if (!Number.isFinite(repoId) || repoId <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(
      `https://api.ossinsight.io/q/analyze-stars-history?repoId=${encodeURIComponent(String(repoId))}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GitiStore-App',
        },
        signal: controller.signal,
      }
    );
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: unknown };
    if (!Array.isArray(json.data) || json.data.length === 0) return null;
    return json.data as OssInsightStarRow[];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const SPARKLINE_CACHE_TTL_MS = 30 * 60 * 1000;
const OSSINSIGHT_REPO_ID_TTL_MS = 6 * 60 * 60 * 1000;

interface OssInsightRecentStarRow {
  idx?: number;
  current_period_day?: string;
  current_period_day_stars?: number | string;
  last_period_day?: string;
  last_period_day_stars?: number | string;
}

interface SparklinePoint {
  date: string;
  label: string;
  stars: number;
  cumulative: number;
}

interface SparklineSeriesPayload {
  fullName: string;
  totalAdded30d: number;
  peakDay: {
    label: string;
    stars: number;
  } | null;
  source: 'ossinsight' | 'github';
  points: SparklinePoint[];
}

async function fetchOssInsightRepoId(owner: string, repo: string): Promise<number | null> {
  const cacheKey = `oss-repo-id::${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return typeof cached.data === 'number' && cached.data > 0 ? cached.data : null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(
      `https://api.ossinsight.io/gh/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GitiStore-App',
        },
        signal: controller.signal,
      }
    );
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: { id?: number | string } };
    const id = Number(json?.data?.id ?? 0);
    if (Number.isFinite(id) && id > 0) {
      setCached(cacheKey, 200, id, null, OSSINSIGHT_REPO_ID_TTL_MS);
      return id;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function build30DaySeriesFromDayCounts(
  fullName: string,
  countsByDay: Map<string, number>,
  source: 'ossinsight' | 'github'
): SparklineSeriesPayload {
  const nowDate = new Date();
  const todayUtcMs = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  const windowStartMs = todayUtcMs - (STAR_GROWTH_WINDOW_DAYS - 1) * DAY_MS;

  const points: SparklinePoint[] = [];
  let running = 0;
  let peakDay: { label: string; stars: number } | null = null;

  for (let i = 0; i < STAR_GROWTH_WINDOW_DAYS; i += 1) {
    const isoDate = new Date(windowStartMs + i * DAY_MS).toISOString().slice(0, 10);
    const stars = Math.max(0, Math.round(countsByDay.get(isoDate) ?? 0));
    running += stars;
    const label = formatUtcDayLabel(isoDate);
    points.push({
      date: isoDate,
      label,
      stars,
      cumulative: running,
    });
    if (stars > 0 && (!peakDay || stars > peakDay.stars)) {
      peakDay = { label, stars };
    }
  }

  return {
    fullName,
    totalAdded30d: running,
    peakDay,
    source,
    points,
  };
}

async function fetchOssInsightRecentStars30d(
  owner: string,
  repo: string
): Promise<SparklineSeriesPayload | null> {
  const fullName = `${owner}/${repo}`;
  const repoId = await fetchOssInsightRepoId(owner, repo);
  if (!repoId) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(
      `https://api.ossinsight.io/q/analyze-recent-stars?repoId=${encodeURIComponent(String(repoId))}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GitiStore-App',
        },
        signal: controller.signal,
      }
    );
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: unknown };
    if (!Array.isArray(json.data) || json.data.length === 0) return null;

    const rows = json.data as OssInsightRecentStarRow[];
    const countsByDay = new Map<string, number>();

    for (const row of rows) {
      if (typeof row.current_period_day === 'string' && row.current_period_day.length >= 10) {
        const dayKey = row.current_period_day.slice(0, 10);
        const stars = Number(row.current_period_day_stars ?? 0);
        if (Number.isFinite(stars) && stars >= 0) {
          countsByDay.set(dayKey, stars);
        }
      }
      if (typeof row.last_period_day === 'string' && row.last_period_day.length >= 10) {
        const dayKey = row.last_period_day.slice(0, 10);
        const stars = Number(row.last_period_day_stars ?? 0);
        if (Number.isFinite(stars) && stars >= 0 && !countsByDay.has(dayKey)) {
          countsByDay.set(dayKey, stars);
        }
      }
    }

    if (countsByDay.size === 0) return null;
    return build30DaySeriesFromDayCounts(fullName, countsByDay, 'ossinsight');
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGitHubEventsSparkline30d(
  owner: string,
  repo: string
): Promise<SparklineSeriesPayload | null> {
  const fullName = `${owner}/${repo}`;
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const evRes = await fetchGitHubResponse(
    `/repos/${encodedOwner}/${encodedRepo}/events?per_page=100&page=1`
  );
  if (evRes.status !== 200 || !Array.isArray(evRes.data)) {
    return null;
  }

  const countsByDay = new Map<string, number>();
  let foundAny = false;
  for (const ev of evRes.data as RawGitHubEvent[]) {
    if (ev?.type !== 'WatchEvent' || !ev.created_at) continue;
    const ms = Date.parse(ev.created_at);
    if (Number.isNaN(ms)) continue;
    const dayKey = new Date(ms).toISOString().slice(0, 10);
    countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1);
    foundAny = true;
  }

  if (!foundAny) return null;
  return build30DaySeriesFromDayCounts(fullName, countsByDay, 'github');
}

async function resolveStarSparkline30d(
  owner: string,
  repo: string
): Promise<SparklineSeriesPayload | null> {
  const cacheKey = `star-sparkline-30d::${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return (cached.data as SparklineSeriesPayload | null) ?? null;
  }

  let series = await fetchOssInsightRecentStars30d(owner, repo);

  // If OSSInsight has not indexed a brand-new repo yet (or returned 0),
  // attempt a single lightweight GitHub events call as fallback.
  if (!series || series.totalAdded30d === 0) {
    const ghFallback = await fetchGitHubEventsSparkline30d(owner, repo);
    if (ghFallback && ghFallback.totalAdded30d > 0) {
      series = ghFallback;
    }
  }

  if (series) {
    setCached(cacheKey, 200, series, null, SPARKLINE_CACHE_TTL_MS);
  }
  return series;
}

apiRouter.post('/github/stargazers/sparklines', async (req: Request, res: Response) => {
  const rawRepos = (req.body as { repos?: unknown } | undefined)?.repos;
  if (!Array.isArray(rawRepos)) {
    res.status(400).json({ error: 'Expected "repos" array of owner/repo strings.' });
    return;
  }

  const parsedRepos: { fullName: string; owner: string; repo: string }[] = [];
  const seen = new Set<string>();

  for (const entry of rawRepos) {
    if (typeof entry !== 'string') continue;
    const parts = entry.trim().split('/');
    if (parts.length !== 2) continue;
    const [owner, repo] = parts;
    if (!isValidSegment(owner) || !isValidSegment(repo)) continue;
    const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    parsedRepos.push({ fullName: `${owner}/${repo}`, owner, repo });
    if (parsedRepos.length >= 25) break;
  }

  const sparklines: Record<string, SparklineSeriesPayload | null> = {};
  const CONCURRENCY = 5;
  let cursor = 0;

  const worker = async () => {
    while (cursor < parsedRepos.length) {
      const idx = cursor;
      cursor += 1;
      const target = parsedRepos[idx];
      try {
        sparklines[target.fullName] = await resolveStarSparkline30d(
          target.owner,
          target.repo
        );
      } catch {
        sparklines[target.fullName] = null;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, parsedRepos.length) }, () => worker())
  );

  res.json({ sparklines });
});

apiRouter.get('/github/repo/:owner/:repo/stargazers/history', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const historyCacheKey = `star-history::${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = getCached(historyCacheKey);
  if (cached) {
    res.status(cached.status).json(cached.data);
    return;
  }

  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);

  const repoResult = await fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}`);
  if (repoResult.status !== 200 || !repoResult.data || typeof repoResult.data !== 'object') {
    res.status(repoResult.status).json(repoResult.data);
    return;
  }

  const repoObj = repoResult.data as {
    id?: number;
    stargazers_count?: number;
    created_at?: string;
  };
  const repoId = Number(repoObj.id ?? 0);
  const totalStars = Math.max(0, Number(repoObj.stargazers_count ?? 0));
  const createdAtIso =
    typeof repoObj.created_at === 'string' && !Number.isNaN(Date.parse(repoObj.created_at))
      ? repoObj.created_at
      : new Date().toISOString();
  const createdMs = Date.parse(createdAtIso);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  if (totalStars === 0) {
    const emptyPayload = {
      owner,
      repo,
      createdAt: createdAtIso,
      totalStars: 0,
      sampledPages: 0,
      cappedAt40k: false,
      source: 'github-stargazers' as const,
      avgStarsPerMonth: 0,
      peakInterval: null,
      points: [
        {
          date: createdAtIso,
          timestamp: createdMs,
          label: formatHistoryDateLabel(createdAtIso),
          stars: 0,
          delta: 0,
        },
        {
          date: nowIso,
          timestamp: nowMs,
          label: formatHistoryDateLabel(nowIso),
          stars: 0,
          delta: 0,
          isLiveTotal: true,
        },
      ],
    };
    setCached(historyCacheKey, 200, emptyPayload, null, STAR_HISTORY_CACHE_TTL_MS);
    res.json(emptyPayload);
    return;
  }

  interface RawPoint {
    timestamp: number;
    date: string;
    stars: number;
    isLiveTotal?: boolean;
  }

  let rawPoints: RawPoint[] | null = null;
  let sampledPages = 0;
  let cappedAt40k = false;
  let source: 'ossinsight' | 'github-stargazers' = 'ossinsight';

  // Primary Path: Complete monthly lifetime star history via GitHub Archive / OSSInsight
  // Works for all public repos (including >40k stars) with no GitHub token requirement.
  const ossRows = await fetchOssInsightStarHistory(repoId);
  if (ossRows && ossRows.length > 0) {
    const parsedRows = ossRows
      .map((row) => {
        const rawMonth = typeof row.event_month === 'string' ? row.event_month.trim() : '';
        const iso = rawMonth.length === 10 ? `${rawMonth}T00:00:00.000Z` : rawMonth;
        const ms = Date.parse(iso);
        const total = Number(row.total ?? Number.NaN);
        return { iso, ms, total };
      })
      .filter((r) => !Number.isNaN(r.ms) && Number.isFinite(r.total) && r.total >= 0)
      .sort((a, b) => a.ms - b.ms);

    if (parsedRows.length > 0) {
      const maxOssTotal = parsedRows[parsedRows.length - 1].total;
      const scaleFactor =
        maxOssTotal > 0 && totalStars > 0 ? totalStars / maxOssTotal : 1;

      const ossPoints: RawPoint[] = [];
      if (createdMs < parsedRows[0].ms) {
        ossPoints.push({
          timestamp: createdMs,
          date: createdAtIso,
          stars: 0,
        });
      }

      for (const row of parsedRows) {
        if (row.ms > nowMs) continue;
        ossPoints.push({
          timestamp: row.ms,
          date: row.iso,
          stars: Math.min(totalStars, Math.round(row.total * scaleFactor)),
        });
      }

      rawPoints = ossPoints;
      sampledPages = parsedRows.length;
      cappedAt40k = false;
      source = 'ossinsight';
    }
  }

  // Secondary Path: Direct GitHub Stargazers API sampling (used when GITHUB_TOKEN is configured
  // or for brand-new repos not yet indexed in GitHub Archive)
  if (!rawPoints || rawPoints.length === 0) {
    source = 'github-stargazers';
    const perPage = 100;
    const maxPossiblePages = Math.max(1, Math.ceil(totalStars / perPage));
    const maxQueryablePage = Math.min(MAX_STARGAZER_API_PAGES, maxPossiblePages);
    cappedAt40k = totalStars > MAX_STARGAZER_API_PAGES * perPage;

    const TARGET_SAMPLES = 9;
    const samplePageSet = new Set<number>([1, maxQueryablePage]);
    if (maxQueryablePage > 2) {
      const steps = Math.min(TARGET_SAMPLES - 1, maxQueryablePage - 1);
      for (let i = 1; i < steps; i += 1) {
        const p = Math.round(1 + ((maxQueryablePage - 1) * i) / steps);
        if (p >= 1 && p <= maxQueryablePage) {
          samplePageSet.add(p);
        }
      }
    }
    const samplePages = Array.from(samplePageSet).sort((a, b) => a - b);

    const firstPageRes = await fetchGitHubResponse(
      `/repos/${encodedOwner}/${encodedRepo}/stargazers?per_page=${perPage}&page=1`,
      'application/vnd.github.star+json'
    );

    if (firstPageRes.status !== 200 || !Array.isArray(firstPageRes.data)) {
      const errorStatus = firstPageRes.status === 401 ? 503 : firstPageRes.status === 200 ? 502 : firstPageRes.status;
      res.status(errorStatus).json({
        error:
          firstPageRes.status === 401
            ? 'Historical star timeline is not yet indexed for this repository.'
            : (firstPageRes.data as { message?: string } | null)?.message ||
              'Unable to load stargazer history right now.',
      });
      return;
    }

    const linkLastPage = parseLastPageFromLink(firstPageRes.linkHeader);
    const refinedPages = samplePages
      .map((p) => (linkLastPage && p > linkLastPage ? linkLastPage : p))
      .filter((p, idx, arr) => p >= 1 && arr.indexOf(p) === idx)
      .sort((a, b) => a - b);

    const remainingPages = refinedPages.filter((p) => p !== 1);
    const remainingResponses = await Promise.all(
      remainingPages.map((p) =>
        fetchGitHubResponse(
          `/repos/${encodedOwner}/${encodedRepo}/stargazers?per_page=${perPage}&page=${p}`,
          'application/vnd.github.star+json'
        ).then((response) => ({ page: p, response }))
      )
    );

    const pageEntries = new Map<number, RawStargazerEntry[]>();
    pageEntries.set(1, firstPageRes.data as RawStargazerEntry[]);
    sampledPages = 1;

    for (const { page: p, response } of remainingResponses) {
      if (response.status === 200 && Array.isArray(response.data)) {
        pageEntries.set(p, response.data as RawStargazerEntry[]);
        sampledPages += 1;
      }
    }

    rawPoints = [
      {
        timestamp: createdMs,
        date: createdAtIso,
        stars: 0,
      },
    ];

    if (refinedPages.length === 1) {
      const entries = pageEntries.get(1) ?? [];
      const valid = entries
        .map((item, idx) => ({
          ms: item?.starred_at ? Date.parse(item.starred_at) : Number.NaN,
          iso: item?.starred_at ?? '',
          count: idx + 1,
        }))
        .filter((item) => !Number.isNaN(item.ms));

      const stride = Math.max(1, Math.floor(valid.length / 10));
      for (let i = 0; i < valid.length; i += stride) {
        rawPoints.push({
          timestamp: valid[i].ms,
          date: valid[i].iso,
          stars: valid[i].count,
        });
      }
      const last = valid[valid.length - 1];
      if (last && rawPoints[rawPoints.length - 1]?.stars !== last.count) {
        rawPoints.push({
          timestamp: last.ms,
          date: last.iso,
          stars: last.count,
        });
      }
    } else {
      for (const p of refinedPages) {
        const entries = pageEntries.get(p);
        if (!entries || entries.length === 0) continue;

        const firstEntry = entries.find((e) => e?.starred_at && !Number.isNaN(Date.parse(e.starred_at)));
        if (firstEntry?.starred_at) {
          const ms = Date.parse(firstEntry.starred_at);
          rawPoints.push({
            timestamp: ms,
            date: firstEntry.starred_at,
            stars: Math.min(totalStars, (p - 1) * perPage + 1),
          });
        }

        if (p === refinedPages[refinedPages.length - 1] && entries.length > 1) {
          const lastEntry = [...entries]
            .reverse()
            .find((e) => e?.starred_at && !Number.isNaN(Date.parse(e.starred_at)));
          if (lastEntry?.starred_at) {
            const ms = Date.parse(lastEntry.starred_at);
            rawPoints.push({
              timestamp: ms,
              date: lastEntry.starred_at,
              stars: Math.min(totalStars, (p - 1) * perPage + entries.length),
            });
          }
        }
      }
    }
  }

  // Always end with today's live total star count
  rawPoints.push({
    timestamp: nowMs,
    date: nowIso,
    stars: totalStars,
    isLiveTotal: true,
  });

  // Sort chronologically, enforce monotonic cumulative star count, and deduplicate identical timestamps
  rawPoints.sort((a, b) => a.timestamp - b.timestamp || a.stars - b.stars);

  const deduped: RawPoint[] = [];
  for (const pt of rawPoints) {
    if (deduped.length === 0) {
      deduped.push(pt);
      continue;
    }
    const prev = deduped[deduped.length - 1];
    if (pt.timestamp <= prev.timestamp) {
      if (pt.stars >= prev.stars) {
        deduped[deduped.length - 1] = {
          ...pt,
          timestamp: prev.timestamp,
          isLiveTotal: pt.isLiveTotal || prev.isLiveTotal,
        };
      }
      continue;
    }
    deduped.push({
      ...pt,
      stars: Math.max(prev.stars, pt.stars),
    });
  }

  const points = deduped.map((pt, idx) => ({
    date: pt.date,
    timestamp: pt.timestamp,
    label: formatHistoryDateLabel(pt.date),
    stars: pt.stars,
    delta: idx === 0 ? 0 : Math.max(0, pt.stars - deduped[idx - 1].stars),
    ...(pt.isLiveTotal ? { isLiveTotal: true } : {}),
  }));

  let peakInterval: { fromLabel: string; toLabel: string; delta: number } | null = null;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].isLiveTotal && points.length >= 3) continue;
    const d = points[i].delta;
    if (!peakInterval || d > peakInterval.delta) {
      peakInterval = {
        fromLabel: points[i - 1].label,
        toLabel: points[i].label,
        delta: d,
      };
    }
  }

  const ageMonths = Math.max(1, (nowMs - createdMs) / (30.4375 * DAY_MS));
  const avgStarsPerMonth = Math.round(totalStars / ageMonths);

  const payload = {
    owner,
    repo,
    createdAt: createdAtIso,
    totalStars,
    sampledPages,
    cappedAt40k,
    source,
    avgStarsPerMonth,
    peakInterval: peakInterval && peakInterval.delta > 0 ? peakInterval : null,
    points,
  };

  setCached(historyCacheKey, 200, payload, null, STAR_HISTORY_CACHE_TTL_MS);
  res.json(payload);
});

apiRouter.get('/github/repo/:owner/:repo/contents', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
  const safePath = sanitizeRepoPath(rawPath);
  if (safePath === null) {
    res.status(400).json({ error: 'Invalid directory path.' });
    return;
  }

  const branch = sanitizeBranchRef(req.query.branch);
  const refQuery = branch && branch !== 'HEAD' ? `?ref=${encodeURIComponent(branch)}` : '';

  const endpoint = safePath
    ? `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath}${refQuery}`
    : `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${refQuery}`;

  let result = await fetchGitHubJson(endpoint);
  // If a stale branch ref returned 404, retry default branch without ref param
  if (result.status === 404 && refQuery) {
    const fallbackEndpoint = safePath
      ? `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath}`
      : `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`;
    result = await fetchGitHubJson(fallbackEndpoint);
  }
  res.status(result.status).json(result.data);
});

const TREE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_TREE_ENTRIES = 4000;

apiRouter.get('/github/repo/:owner/:repo/tree', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const branch = sanitizeBranchRef(req.query.branch);
  const forceRefresh = req.query.refresh === '1';
  const cacheKey = `tree:${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}`;
  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).json(cached.data);
      return;
    }
  }

  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');

  let result = await fetchGitHubJson(
    `/repos/${safeOwner}/${safeRepo}/git/trees/${encodedBranch}?recursive=1`
  );
  if (result.status === 404 && branch !== 'HEAD') {
    result = await fetchGitHubJson(`/repos/${safeOwner}/${safeRepo}/git/trees/HEAD?recursive=1`);
  }

  if (result.status !== 200 || !result.data || typeof result.data !== 'object') {
    res.status(result.status >= 400 ? result.status : 502).json(
      result.data && typeof result.data === 'object'
        ? result.data
        : { error: 'Unable to load repository file index right now.' }
    );
    return;
  }

  const payload = result.data as {
    truncated?: boolean;
    tree?: Array<{ path?: string; type?: string; size?: number }>;
  };

  const rawTree = Array.isArray(payload.tree) ? payload.tree : [];
  const entries: GitHubRepoTreeEntry[] = [];
  for (const item of rawTree) {
    if (!item.path || (item.type !== 'blob' && item.type !== 'tree')) continue;
    const segments = item.path.split('/');
    entries.push({
      path: item.path,
      name: segments[segments.length - 1] || item.path,
      type: item.type === 'tree' ? 'dir' : 'file',
      size: typeof item.size === 'number' ? item.size : 0,
    });
    if (entries.length >= MAX_TREE_ENTRIES) break;
  }

  const responseBody: GitHubRepoTreeResponse = {
    owner,
    repo,
    branch,
    truncated: Boolean(payload.truncated) || rawTree.length > MAX_TREE_ENTRIES,
    totalCount: rawTree.length,
    entries,
  };

  setCached(cacheKey, 200, responseBody, null, TREE_CACHE_TTL_MS);
  res.json(responseBody);
});

async function fetchRawFilePreview(
  owner: string,
  repo: string,
  branch: string,
  safePath: string,
  rawPath: string
): Promise<{
  status: number;
  payload?: {
    name: string;
    path: string;
    size: number;
    truncated: boolean;
    binary: boolean;
    content: string;
    html_url: string;
    download_url: string;
  };
}> {
  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
  const rawUrl = `https://raw.githubusercontent.com/${safeOwner}/${safeRepo}/${encodedBranch}/${safePath}`;
  const htmlUrl = `${GITHUB_WEB_ORIGIN}/${safeOwner}/${safeRepo}/blob/${encodedBranch}/${safePath}`;
  const cleanPath = rawPath.trim().replace(/^\/+|\/+$/g, '');
  const fileName = cleanPath.split('/').pop() || cleanPath;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(rawUrl, {
      headers: {
        'User-Agent': 'GitStore-App',
        Accept: 'text/plain, */*;q=0.5',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { status: response.status };
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_FILE_PREVIEW_BYTES) {
        return {
          status: 200,
          payload: {
            name: fileName,
            path: cleanPath,
            size: declaredBytes,
            truncated: true,
            binary: false,
            content: '',
            html_url: htmlUrl,
            download_url: rawUrl,
          },
        };
      }
    }

    const arrayBuffer = await response.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    const size = buf.byteLength;

    if (size > MAX_FILE_PREVIEW_BYTES) {
      return {
        status: 200,
        payload: {
          name: fileName,
          path: cleanPath,
          size,
          truncated: true,
          binary: false,
          content: '',
          html_url: htmlUrl,
          download_url: rawUrl,
        },
      };
    }

    const isBinary = buf.subarray(0, 1024).includes(0);
    if (isBinary) {
      return {
        status: 200,
        payload: {
          name: fileName,
          path: cleanPath,
          size,
          truncated: false,
          binary: true,
          content: '',
          html_url: htmlUrl,
          download_url: rawUrl,
        },
      };
    }

    return {
      status: 200,
      payload: {
        name: fileName,
        path: cleanPath,
        size,
        truncated: false,
        binary: false,
        content: buf.toString('utf-8'),
        html_url: htmlUrl,
        download_url: rawUrl,
      },
    };
  } catch {
    return { status: 0 };
  } finally {
    clearTimeout(timeout);
  }
}

apiRouter.get('/github/repo/:owner/:repo/file', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
  const safePath = sanitizeRepoPath(rawPath);
  if (!safePath) {
    res.status(400).json({ error: 'File path is required.' });
    return;
  }

  const branch = sanitizeBranchRef(req.query.branch);
  const cacheKey = `file:${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}:${safePath}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(cached.status).json(cached.data);
    return;
  }

  // Fast path: raw.githubusercontent.com avoids GitHub REST API rate limits
  const rawTry = await fetchRawFilePreview(owner, repo, branch, safePath, rawPath);
  if (rawTry.status === 200 && rawTry.payload) {
    setCached(cacheKey, 200, rawTry.payload, null, CACHE_TTL_MS);
    res.json(rawTry.payload);
    return;
  }

  if (rawTry.status === 404 && branch !== 'HEAD') {
    const headTry = await fetchRawFilePreview(owner, repo, 'HEAD', safePath, rawPath);
    if (headTry.status === 200 && headTry.payload) {
      setCached(cacheKey, 200, headTry.payload, null, CACHE_TTL_MS);
      res.json(headTry.payload);
      return;
    }
  }

  // Fallback to GitHub Contents API
  const refQuery = branch && branch !== 'HEAD' ? `?ref=${encodeURIComponent(branch)}` : '';
  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath}${refQuery}`
  );

  if (result.status !== 200 || !result.data || typeof result.data !== 'object') {
    res.status(result.status).json(result.data);
    return;
  }

  const fileData = result.data as {
    type?: string;
    name?: string;
    path?: string;
    size?: number;
    content?: string;
    encoding?: string;
    html_url?: string;
    download_url?: string | null;
  };

  if (fileData.type !== 'file') {
    res.status(400).json({ error: 'Requested path is not a file.' });
    return;
  }

  const size = fileData.size ?? 0;
  if (size > MAX_FILE_PREVIEW_BYTES) {
    const truncatedPayload = {
      name: fileData.name ?? '',
      path: fileData.path ?? rawPath,
      size,
      truncated: true,
      binary: false,
      content: '',
      html_url: fileData.html_url ?? '',
      download_url: fileData.download_url ?? null,
    };
    setCached(cacheKey, 200, truncatedPayload, null, CACHE_TTL_MS);
    res.json(truncatedPayload);
    return;
  }

  let decoded = '';
  if (fileData.content && fileData.encoding === 'base64') {
    const buf = Buffer.from(fileData.content.replace(/\n/g, ''), 'base64');
    const isBinary = buf.subarray(0, 1024).includes(0);
    if (isBinary) {
      const binaryPayload = {
        name: fileData.name ?? '',
        path: fileData.path ?? rawPath,
        size,
        truncated: false,
        binary: true,
        content: '',
        html_url: fileData.html_url ?? '',
        download_url: fileData.download_url ?? null,
      };
      setCached(cacheKey, 200, binaryPayload, null, CACHE_TTL_MS);
      res.json(binaryPayload);
      return;
    }
    decoded = buf.toString('utf-8');
  }

  const okPayload = {
    name: fileData.name ?? '',
    path: fileData.path ?? rawPath,
    size,
    truncated: false,
    binary: false,
    content: decoded,
    html_url: fileData.html_url ?? '',
    download_url: fileData.download_url ?? null,
  };
  setCached(cacheKey, 200, okPayload, null, CACHE_TTL_MS);
  res.json(okPayload);
});

interface AiBriefRecommendation {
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

interface AiBriefPayload {
  summary: string;
  idealFor: string;
  maturitySignal: string;
  strengths: string[];
  tradeOffs: string[];
  quickstartHint: string;
  recommendations: AiBriefRecommendation[];
}

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

function cleanReadmeForPrompt(rawMarkdown: string, maxChars = 3600): string {
  return rawMarkdown
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/^\s*\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)\s*$/gm, '')
    .replace(/^\s*!\[[^\]]*badge[^\]]*\]\([^)]*\)\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .slice(0, maxChars)
    .trim();
}

async function loadRepoAiContext(owner: string, repo: string): Promise<
  | {
      ok: true;
      repoInfo: {
        full_name?: string;
        name?: string;
        description?: string | null;
        language?: string | null;
        stargazers_count?: number;
        forks_count?: number;
        open_issues_count?: number;
        pushed_at?: string;
        created_at?: string;
        archived?: boolean;
        topics?: string[];
        default_branch?: string;
        license?: { spdx_id?: string | null; name?: string | null } | null;
      };
      promptContext: string;
    }
  | { ok: false; status: number; error: string }
> {
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);

  const [repoRes, readmeRes, langsRes, releasesRes] = await Promise.all([
    fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}`),
    fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}/readme`),
    fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}/languages`),
    fetchGitHubJson(`/repos/${encodedOwner}/${encodedRepo}/releases?per_page=3`),
  ]);

  if (repoRes.status !== 200 || !repoRes.data || typeof repoRes.data !== 'object') {
    return {
      ok: false,
      status: repoRes.status === 404 ? 404 : 502,
      error: 'Unable to fetch repository metadata from GitHub for analysis.',
    };
  }

  const repoInfo = repoRes.data as {
    full_name?: string;
    name?: string;
    description?: string | null;
    language?: string | null;
    stargazers_count?: number;
    forks_count?: number;
    open_issues_count?: number;
    pushed_at?: string;
    created_at?: string;
    archived?: boolean;
    topics?: string[];
    default_branch?: string;
    license?: { spdx_id?: string | null; name?: string | null } | null;
  };

  let readmeExcerpt = '';
  if (readmeRes.status === 200 && readmeRes.data && typeof readmeRes.data === 'object') {
    const readmeObj = readmeRes.data as { content?: string; encoding?: string };
    if (readmeObj.content && readmeObj.encoding === 'base64') {
      const decoded = Buffer.from(readmeObj.content.replace(/\n/g, ''), 'base64').toString('utf-8');
      readmeExcerpt = cleanReadmeForPrompt(decoded);
    }
  }

  let topLanguages: string[] = [];
  if (langsRes.status === 200 && langsRes.data && typeof langsRes.data === 'object') {
    const entries = Object.entries(langsRes.data as Record<string, number>).sort((a, b) => b[1] - a[1]);
    const totalBytes = entries.reduce((sum, [, val]) => sum + val, 0);
    topLanguages = entries.slice(0, 5).map(([lang, bytes]) => {
      if (totalBytes <= 0) return lang;
      const pct = Math.round((bytes / totalBytes) * 100);
      return pct > 0 ? `${lang} (${pct}%)` : lang;
    });
  }

  let latestReleaseLine = 'No published GitHub releases';
  if (releasesRes.status === 200 && Array.isArray(releasesRes.data) && releasesRes.data.length > 0) {
    const published = (
      releasesRes.data as Array<{
        tag_name?: string;
        name?: string | null;
        published_at?: string | null;
        draft?: boolean;
        prerelease?: boolean;
        body?: string | null;
      }>
    ).filter((r) => !r.draft);
    const primary = published.find((r) => !r.prerelease) ?? published[0];
    if (primary?.tag_name) {
      const releaseDate = primary.published_at ? primary.published_at.slice(0, 10) : 'Unknown date';
      const notesSnippet = (primary.body || '').replace(/\s+/g, ' ').trim().slice(0, 320);
      latestReleaseLine = `${primary.tag_name} (${releaseDate})${notesSnippet ? ` — ${notesSnippet}` : ''}`;
    }
  }

  const promptContext = [
    `Repository: ${repoInfo.full_name || `${owner}/${repo}`}`,
    `Description: ${repoInfo.description || 'None provided'}`,
    `Primary Language: ${repoInfo.language || 'Unknown'}`,
    `Language Breakdown: ${topLanguages.length > 0 ? topLanguages.join(', ') : 'Unknown'}`,
    `License: ${repoInfo.license?.spdx_id && repoInfo.license.spdx_id !== 'NOASSERTION' ? repoInfo.license.spdx_id : repoInfo.license?.name || 'Unspecified'}`,
    `Stars: ${repoInfo.stargazers_count ?? 0} | Forks: ${repoInfo.forks_count ?? 0} | Open Issues: ${repoInfo.open_issues_count ?? 0}`,
    `Created: ${repoInfo.created_at || 'Unknown'} | Last Push: ${repoInfo.pushed_at || 'Unknown'} | Archived: ${Boolean(repoInfo.archived)}`,
    `Latest Release: ${latestReleaseLine}`,
    `Topics: ${Array.isArray(repoInfo.topics) && repoInfo.topics.length > 0 ? repoInfo.topics.join(', ') : 'None'}`,
    '',
    'README Excerpt:',
    readmeExcerpt || '(No README available)',
  ].join('\n');

  return { ok: true, repoInfo, promptContext };
}

async function generateWithResilientGemini(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<{ text: string; modelUsed: string }> {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // Primary: gemini-4-hydrogen (ThinkingLevel.LOW) with a 14s window; if upstream queues
  // stall, fail over rapidly to gemini-3.1-flash-lite (ThinkingLevel.MINIMAL), then retry.
  const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel; timeoutMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 14000 },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 14000 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 18000 },
  ];

  let lastErr: unknown = null;

  for (let i = 0; i < attempts.length; i += 1) {
    const plan = attempts[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), plan.timeoutMs);

    try {
      const response = await ai.models.generateContent({
        model: plan.model,
        contents: params.contents,
        config: {
          abortSignal: controller.signal,
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: {
            thinkingLevel: plan.thinkingLevel,
          },
          responseSchema: params.responseSchema,
        },
      });
      clearTimeout(timer);
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('EMPTY_RESPONSE');
      }
      return { text: rawText, modelUsed: plan.model };
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const errStatus =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 0;
      const errMsg = err instanceof Error ? err.message : String(err);

      // Fail fast on non-recoverable auth/quota/bad-request errors
      if (
        errStatus === 400 ||
        errStatus === 401 ||
        errStatus === 403 ||
        errStatus === 429 ||
        /API_KEY_INVALID|PERMISSION_DENIED|RESOURCE_EXHAUSTED/i.test(errMsg)
      ) {
        throw err;
      }

      if (i < attempts.length - 1) {
        await sleep(500 * Math.pow(2, i));
      }
    }
  }

  throw lastErr ?? new Error('AI service returned no response.');
}

function formatLicenseLabel(license: { key?: string; spdx_id?: string | null; name?: string | null } | null | undefined): string {
  if (!license) return 'No License';
  if (license.spdx_id && license.spdx_id !== 'NOASSERTION') return license.spdx_id;
  if (license.name && license.name.toLowerCase() !== 'other') return license.name;
  return 'Custom License';
}

function sendGeminiErrorResponse(res: Response, err: unknown, routeTag: string): void {
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const rawMsg = err instanceof Error ? err.message : String(err);
  console.error(`[${routeTag}] Gemini API error:`, { status, message: rawMsg.slice(0, 300) });

  if (status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
    res.status(status === 403 ? 403 : 400).json({
      error:
        'Gemini API key is invalid or unauthorized. Please verify your API key in Settings > Secrets.',
    });
    return;
  }

  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
    res.status(429).json({
      error:
        'AI summary rate limit reached right now. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
    });
    return;
  }

  if (status === 404 || /NOT_FOUND/i.test(rawMsg)) {
    res.status(502).json({
      error:
        'The configured AI summary model is currently unavailable. Please try again shortly.',
    });
    return;
  }

  if (status === 503 || /UNAVAILABLE|AbortError|aborted/i.test(rawMsg)) {
    res.status(503).json({
      error:
        'Gemini is experiencing temporary high demand right now. Please click retry in a few seconds.',
    });
    return;
  }

  res.status(502).json({
    error: 'Unable to generate an AI response right now. Please try again in a moment.',
  });
}

apiRouter.post('/ai/repo-summary', async (req: Request, res: Response) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    owner?: unknown;
    repo?: unknown;
    force?: unknown;
  };
  const owner = typeof body.owner === 'string' ? body.owner.trim() : '';
  const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
  const force = body.force === true;

  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  const canonicalSlug = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cacheKey = `ai-brief::${canonicalSlug}`;
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached && cached.status === 200 && cached.data && typeof cached.data === 'object') {
      res.json({ ...(cached.data as Record<string, unknown>), cached: true });
      return;
    }
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'AI summaries are not configured yet. Please check that GEMINI_API_KEY is set in Settings > Secrets.',
    });
    return;
  }

  const contextResult = await loadRepoAiContext(owner, repo);
  if (contextResult.ok === false) {
    res.status(contextResult.status).json({ error: contextResult.error });
    return;
  }

  const { repoInfo, promptContext } = contextResult;

  try {
    const { text: rawText, modelUsed } = await generateWithResilientGemini(ai, {
      contents: `Analyze this open-source GitHub repository and return a concise, technical evaluation brief for software developers.\n\n${promptContext}`,
      systemInstruction:
        'You are a pragmatic principal software engineer writing crisp, objective open-source evaluations for GitiStore. Ground every claim strictly in the provided repository metadata, latest release, and README excerpt. Avoid hype or marketing fluff. For recommendations, suggest 3 real, well-known, active public GitHub repositories in exact "owner/repo" format that serve as direct alternatives or complementary tools (never recommend the repository being analyzed). Keep each bullet under 18 words.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: '2-3 concise sentences explaining what the project does and why developers adopt it.',
          },
          idealFor: {
            type: Type.STRING,
            description: 'Short phrase describing the ideal user or engineering team.',
          },
          maturitySignal: {
            type: Type.STRING,
            description: 'Short 2-3 word maturity verdict such as Production-ready, Mature Standard, Active & Growing, or Early Stage.',
          },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Exactly 3 concise, grounded strengths.',
          },
          tradeOffs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2-3 candid trade-offs, limitations, or maintenance considerations.',
          },
          quickstartHint: {
            type: Type.STRING,
            description: 'One practical sentence (including exact install command if present in README) on how developers start using this project.',
          },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                fullName: {
                  type: Type.STRING,
                  description: 'Exact public GitHub repository slug in owner/repo format.',
                },
                name: {
                  type: Type.STRING,
                  description: 'Short human-readable project name.',
                },
                reason: {
                  type: Type.STRING,
                  description: 'Concise 1-sentence rationale on why to compare or pair this project.',
                },
              },
              required: ['fullName', 'name', 'reason'],
            },
            description: '3 real related or alternative public GitHub repositories.',
          },
        },
        required: [
          'summary',
          'idealFor',
          'maturitySignal',
          'strengths',
          'tradeOffs',
          'quickstartHint',
          'recommendations',
        ],
      },
    });

    let parsed: Partial<AiBriefPayload>;
    try {
      parsed = JSON.parse(rawText) as Partial<AiBriefPayload>;
    } catch {
      res.status(502).json({ error: 'Unable to parse structured AI summary response.' });
      return;
    }

    const cleanStrings = (arr: unknown, maxItems: number, maxLen: number): string[] => {
      if (!Array.isArray(arr)) return [];
      return arr
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim().slice(0, maxLen))
        .slice(0, maxItems);
    };

    const rawRecs = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
    const seenRecs = new Set<string>([canonicalSlug]);
    const candidateRecs: AiBriefRecommendation[] = [];
    for (const rec of rawRecs) {
      if (!rec || typeof rec !== 'object') continue;
      const slug = typeof rec.fullName === 'string' ? rec.fullName.trim().replace(/^\/+|\/+$/g, '') : '';
      if (!REPO_SLUG_REGEX.test(slug)) continue;
      const lowerSlug = slug.toLowerCase();
      if (seenRecs.has(lowerSlug)) continue;
      seenRecs.add(lowerSlug);
      const [, recRepo] = slug.split('/');
      candidateRecs.push({
        fullName: slug,
        name:
          typeof rec.name === 'string' && rec.name.trim()
            ? rec.name.trim().slice(0, 60)
            : recRepo,
        reason:
          typeof rec.reason === 'string' && rec.reason.trim()
            ? rec.reason.trim().slice(0, 180)
            : 'Related open-source project worth comparing.',
      });
      if (candidateRecs.length >= 4) break;
    }

    // Verify recommended slugs against live GitHub API in parallel so users never click a 404
    const verifiedResults = await Promise.all(
      candidateRecs.map(async (rec): Promise<AiBriefRecommendation | null> => {
        const [recOwner, recRepo] = rec.fullName.split('/');
        if (!isValidSegment(recOwner) || !isValidSegment(recRepo)) return null;
        const verifyRes = await fetchGitHubJson(
          `/repos/${encodeURIComponent(recOwner)}/${encodeURIComponent(recRepo)}`
        );
        if (verifyRes.status === 200 && verifyRes.data && typeof verifyRes.data === 'object') {
          const r = verifyRes.data as {
            full_name?: string;
            name?: string;
            description?: string | null;
            stargazers_count?: number;
            forks_count?: number;
            open_issues_count?: number;
            language?: string | null;
            default_branch?: string;
            pushed_at?: string;
            updated_at?: string;
            archived?: boolean;
            license?: { key?: string; spdx_id?: string | null; name?: string | null } | null;
            owner?: { avatar_url?: string };
          };
          if (r.archived) return null;
          return {
            fullName: r.full_name || rec.fullName,
            name: rec.name || r.name || recRepo,
            reason: rec.reason,
            stars: Number(r.stargazers_count ?? 0),
            forks: Number(r.forks_count ?? 0),
            openIssues: Number(r.open_issues_count ?? 0),
            language: r.language || 'Multi-language',
            license: formatLicenseLabel(r.license),
            description: (r.description || '').slice(0, 220),
            defaultBranch: r.default_branch || 'main',
            updatedAt: r.pushed_at || r.updated_at || new Date().toISOString(),
            avatarUrl: r.owner?.avatar_url,
            verified: true,
          };
        }
        // Only drop guaranteed 404/non-existent repos; preserve if GitHub is momentarily rate-limited
        if (verifyRes.status === 404) {
          return null;
        }
        return { ...rec, verified: false };
      })
    );

    const cleanRecs = verifiedResults
      .filter((item): item is AiBriefRecommendation => item !== null)
      .slice(0, 3);

    const brief: AiBriefPayload = {
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 600)
          : `${repoInfo.name || repo} is an open-source ${repoInfo.language || 'software'} project hosted on GitHub.`,
      idealFor:
        typeof parsed.idealFor === 'string' && parsed.idealFor.trim()
          ? parsed.idealFor.trim().slice(0, 160)
          : 'Developers evaluating open-source tooling.',
      maturitySignal:
        typeof parsed.maturitySignal === 'string' && parsed.maturitySignal.trim()
          ? parsed.maturitySignal.trim().slice(0, 40)
          : 'Active Project',
      strengths: cleanStrings(parsed.strengths, 4, 180),
      tradeOffs: cleanStrings(parsed.tradeOffs, 3, 180),
      quickstartHint:
        typeof parsed.quickstartHint === 'string' && parsed.quickstartHint.trim()
          ? parsed.quickstartHint.trim().slice(0, 260)
          : 'Clone the repository or download the latest release archive from the sidebar.',
      recommendations: cleanRecs,
    };

    const payload = {
      owner,
      repo,
      brief,
      cached: false,
      generatedAt: new Date().toISOString(),
      model: modelUsed,
    };

    setCached(cacheKey, 200, payload, null, AI_BRIEF_CACHE_TTL_MS);
    res.json(payload);
  } catch (err) {
    sendGeminiErrorResponse(res, err, 'ai/repo-summary');
  }
});

apiRouter.post('/ai/repo-ask', async (req: Request, res: Response) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    owner?: unknown;
    repo?: unknown;
    question?: unknown;
    history?: unknown;
  };
  const owner = typeof body.owner === 'string' ? body.owner.trim() : '';
  const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
  const question = typeof body.question === 'string' ? body.question.trim() : '';

  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }

  if (!question || question.length > 400) {
    res.status(400).json({ error: 'Ask a question between 1 and 400 characters.' });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'AI Q&A is not configured yet. Please check that GEMINI_API_KEY is set in Settings > Secrets.',
    });
    return;
  }

  const contextResult = await loadRepoAiContext(owner, repo);
  if (contextResult.ok === false) {
    res.status(contextResult.status).json({ error: contextResult.error });
    return;
  }

  const historyEntries = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is { role: 'user' | 'assistant'; text: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as { role?: unknown }).role === 'user' ||
              (item as { role?: unknown }).role === 'assistant') &&
            typeof (item as { text?: unknown }).text === 'string' &&
            (item as { text: string }).text.trim().length > 0
        )
        .slice(-4)
        .map((item) => `${item.role === 'user' ? 'Developer' : 'Assistant'}: ${item.text.trim().slice(0, 400)}`)
    : [];

  const conversationSection =
    historyEntries.length > 0
      ? `\nRecent Conversation:\n${historyEntries.join('\n')}\n`
      : '';

  try {
    const { text: rawText, modelUsed } = await generateWithResilientGemini(ai, {
      contents: `Repository Context:\n${contextResult.promptContext}${conversationSection}\nDeveloper Question:\n${question}`,
      systemInstruction:
        'You are a pragmatic staff software engineer answering a developer question about a GitHub repository. Base your answer strictly on the provided repository metadata, latest release, language breakdown, and README excerpt. If the README/metadata does not specify a detail, explicitly state that it is not documented in the repository README rather than guessing. Be concise, technical, and include exact CLI commands or file paths when present in the README.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Clear, grounded 2-5 sentence technical answer (inline backticks allowed for commands/files).',
          },
          followUps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 short suggested next questions the developer might ask about this repository (under 9 words each).',
          },
        },
        required: ['answer', 'followUps'],
      },
    });

    let parsed: { answer?: unknown; followUps?: unknown };
    try {
      parsed = JSON.parse(rawText) as { answer?: unknown; followUps?: unknown };
    } catch {
      res.status(502).json({ error: 'Unable to parse AI response.' });
      return;
    }

    const answer =
      typeof parsed.answer === 'string' && parsed.answer.trim()
        ? parsed.answer.trim().slice(0, 1400)
        : 'That detail is not covered in the repository README or metadata.';
    const followUps = Array.isArray(parsed.followUps)
      ? parsed.followUps
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim().slice(0, 90))
          .slice(0, 2)
      : [];

    res.json({
      owner,
      repo,
      answer,
      followUps,
      generatedAt: new Date().toISOString(),
      model: modelUsed,
    });
  } catch (err) {
    sendGeminiErrorResponse(res, err, 'ai/repo-ask');
  }
});

// ---------------------------------------------------------------------------
// User Identity, Media Validation & Reputation Verification (Rate-Limited)
// ---------------------------------------------------------------------------

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const profileRateBuckets = new Map<string, RateLimitBucket>();

function checkProfileRateLimit(
  req: Request,
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  const ip = forwarded || req.ip || 'unknown';
  const key = `${bucketKey}:${ip}`;
  const existing = profileRateBuckets.get(key);

  if (!existing || now >= existing.resetAt) {
    profileRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (profileRateBuckets.size > 2000) {
      for (const [k, v] of profileRateBuckets.entries()) {
        if (now >= v.resetAt) profileRateBuckets.delete(k);
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

const SERVER_RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'api', 'app', 'auth', 'billing', 'catalog', 'collections',
  'community', 'dashboard', 'discover', 'docs', 'edit', 'explore', 'gitihub', 'gitistore',
  'gitshelf', 'help', 'home', 'library', 'login', 'logout', 'me', 'member', 'members',
  'mod', 'moderator', 'new', 'notifications', 'null', 'official', 'privacy', 'profile',
  'profiles', 'rankings', 'repo', 'repos', 'reviews', 'root', 'search', 'security',
  'settings', 'share', 'signin', 'signup', 'staff', 'status', 'store', 'support', 'system',
  'terms', 'trending', 'u', 'undefined', 'user', 'users', 'verified',
]);
const SERVER_USERNAME_REGEX = /^[a-z0-9_][a-z0-9._-]{1,30}[a-z0-9_]$/;
const SERVER_DATA_IMG_REGEX = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/;

function isSafeHttpsServerUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 240 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

apiRouter.post('/profile/validate', (req: Request, res: Response) => {
  const rl = checkProfileRateLimit(req, 'profile-validate', 30, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      valid: false,
      error: `Too many validation requests. Retry in ${rl.retryAfterSec}s.`,
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  if (!displayName || displayName.length > 80) {
    errors.displayName = 'Display name must be between 1 and 80 characters.';
  }

  const rawUsername = typeof body.username === 'string' ? body.username.trim().toLowerCase().replace(/^@+/, '') : '';
  if (rawUsername) {
    if (rawUsername.length < 3 || rawUsername.length > 32) {
      errors.username = 'Username must be between 3 and 30 characters.';
    } else if (rawUsername.startsWith('.') || rawUsername.endsWith('.')) {
      errors.username = 'Username cannot start or end with a dot.';
    } else if (rawUsername.includes('..')) {
      errors.username = 'Username cannot contain consecutive dots.';
    } else if (!SERVER_USERNAME_REGEX.test(rawUsername)) {
      errors.username = 'Use lowercase letters, numbers, underscores (_), and dots (.).';
    } else if (SERVER_RESERVED_USERNAMES.has(rawUsername)) {
      errors.username = `"@${rawUsername}" is reserved. Please pick another username.`;
    }
  }

  const headline = typeof body.headline === 'string' ? body.headline.trim() : '';
  if (headline.length > 120) {
    errors.headline = 'Headline must be 120 characters or fewer.';
  }

  const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
  if (bio.length > 280) {
    errors.bio = 'Biography must be 280 characters or fewer.';
  }

  const location = typeof body.location === 'string' ? body.location.trim() : '';
  if (location.length > 60) {
    errors.location = 'Location must be 60 characters or fewer.';
  }

  const role = typeof body.role === 'string' ? body.role.trim() : '';
  if (role.length > 60) {
    errors.role = 'Role must be 60 characters or fewer.';
  }

  const websiteUrl = typeof body.websiteUrl === 'string' ? body.websiteUrl.trim() : '';
  if (websiteUrl && !isSafeHttpsServerUrl(websiteUrl)) {
    errors.websiteUrl = 'Website must be a valid https:// URL.';
  }

  const socialLinks = body.socialLinks && typeof body.socialLinks === 'object'
    ? (body.socialLinks as Record<string, unknown>)
    : null;
  if (socialLinks) {
    for (const field of ['github', 'x', 'linkedin', 'mastodon', 'customUrl']) {
      const val = typeof socialLinks[field] === 'string' ? (socialLinks[field] as string).trim() : '';
      if (val && !isSafeHttpsServerUrl(val)) {
        errors[`socialLinks.${field}`] = `Social link (${field}) must be a valid https:// URL.`;
      }
    }
  }

  const skills = Array.isArray(body.preferredStack) ? body.preferredStack : [];
  if (skills.length > 8) {
    errors.preferredStack = 'Select up to 8 skills or technologies.';
  }

  const valid = Object.keys(errors).length === 0;
  res.status(valid ? 200 : 400).json({
    valid,
    errors,
    normalizedUsername: rawUsername || null,
  });
});

apiRouter.post('/profile/validate-media', (req: Request, res: Response) => {
  const rl = checkProfileRateLimit(req, 'profile-media', 15, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      valid: false,
      error: `Upload rate limit reached. Retry in ${rl.retryAfterSec}s.`,
    });
    return;
  }

  const body = (req.body ?? {}) as { dataUrl?: unknown };
  const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';

  if (!dataUrl) {
    res.status(400).json({ valid: false, error: 'Missing image data.' });
    return;
  }

  const match = dataUrl.match(/^data:image\/(webp|jpeg|jpg|png|gif|avif);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({
      valid: false,
      error: 'Unsupported image format. Please upload a raster image (WebP, JPEG, PNG, GIF, or AVIF).',
    });
    return;
  }

  const format = match[1];
  const base64Body = match[2];
  const maxDataUrlLen = 900 * 1024;
  if (dataUrl.length > maxDataUrlLen) {
    res.status(413).json({
      valid: false,
      error: 'Image could not fit within database storage limits. Please crop or try another image.',
      maxBytes: maxDataUrlLen,
    });
    return;
  }

  const buffer = Buffer.from(base64Body, 'base64');
  res.json({
    valid: true,
    kind: 'avatar',
    format,
    byteSize: buffer.length,
    encodedSize: dataUrl.length,
    maxBytes: maxDataUrlLen,
  });
});

apiRouter.post('/reputation/evaluate', (req: Request, res: Response) => {
  const rl = checkProfileRateLimit(req, 'reputation-eval', 40, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({ error: `Rate limit reached. Retry in ${rl.retryAfterSec}s.` });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const savedRepos = Math.max(0, Math.min(500, Math.floor(Number(body.savedReposCount) || 0)));
  const annotatedRepos = Math.max(0, Math.min(savedRepos, Math.floor(Number(body.annotatedReposCount) || 0)));
  const languagesCount = Math.max(0, Math.min(30, Math.floor(Number(body.languagesCount) || 0)));
  const pinnedCount = Math.max(0, Math.min(savedRepos, Math.floor(Number(body.pinnedCount) || 0)));
  const populatedCollections = Math.max(0, Math.min(50, Math.floor(Number(body.populatedCollectionsCount) || 0)));
  const publicCollections = Math.max(0, Math.min(populatedCollections, Math.floor(Number(body.publicCollectionsCount) || 0)));
  const reviewsCount = Math.max(0, Math.min(100, Math.floor(Number(body.reviewsCount) || 0)));
  const detailedReviews = Math.max(0, Math.min(reviewsCount, Math.floor(Number(body.detailedReviewsCount) || 0)));
  const upvotesCount = Math.max(0, Math.min(500, Math.floor(Number(body.upvotesCount) || 0)));
  const helpfulVotes = Math.max(0, Math.min(200, Math.floor(Number(body.helpfulVotesReceived) || 0)));
  const followersCount = Math.max(0, Math.min(500, Math.floor(Number(body.followersCount) || 0)));

  const profilePts = Math.min(
    80,
    (body.hasRichIdentity ? 25 : 0) +
      (body.hasStack ? 15 : 0) +
      (body.hasGithub ? 20 : 0) +
      (body.hasPublicHandle ? 20 : 0)
  );
  const curationPts = Math.min(
    400,
    (savedRepos >= 1 ? 20 : 0) +
      (savedRepos >= 5 ? 40 : 0) +
      (savedRepos >= 15 ? 70 : 0) +
      (savedRepos >= 35 ? 90 : 0) +
      Math.min(10, annotatedRepos) * 10 +
      (languagesCount >= 4 ? 40 : 0) +
      (pinnedCount >= 3 ? 30 : 0)
  );
  const collectionsPts = Math.min(
    300,
    Math.min(6, populatedCollections) * 25 + Math.min(5, publicCollections) * 30
  );
  const effectiveReviews = Math.min(15, reviewsCount);
  const effectiveDetailed = Math.min(effectiveReviews, detailedReviews);
  const reviewsPts = Math.min(
    600,
    effectiveDetailed * 45 + (effectiveReviews - effectiveDetailed) * 30
  );
  const communityPts = Math.min(
    500,
    (upvotesCount >= 1 ? 15 : 0) +
      (upvotesCount >= 5 ? 35 : 0) +
      (upvotesCount >= 15 ? 50 : 0) +
      Math.min(200, helpfulVotes * 15) +
      (followersCount >= 1 ? 20 : 0) +
      (followersCount >= 10 ? 60 : 0)
  );

  const totalPoints = profilePts + curationPts + collectionsPts + reviewsPts + communityPts;
  const level =
    totalPoints >= 1500
      ? 'Legend'
      : totalPoints >= 700
        ? 'Expert'
        : totalPoints >= 300
          ? 'Curator'
          : totalPoints >= 100
            ? 'Contributor'
            : 'Explorer';

  res.json({
    totalPoints,
    level,
    breakdown: {
      profile: profilePts,
      curation: curationPts,
      collections: collectionsPts,
      reviews: reviewsPts,
      community: communityPts,
    },
    evaluatedAt: new Date().toISOString(),
  });
});

// Rate-limited contact form endpoint (validates all fields strictly server-side)
const contactRateLimit = new Map<string, { count: number; resetAt: number }>();

apiRouter.post('/contact', (req: Request, res: Response) => {
  const clientIp = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? 'unknown')
    .split(',')[0]
    .trim();
  const now = Date.now();
  const bucket = contactRateLimit.get(clientIp);
  if (bucket && now < bucket.resetAt && bucket.count >= 5) {
    res.status(429).json({
      error: 'Too many inquiries submitted recently. Please wait a few minutes before trying again.',
    });
    return;
  }
  if (!bucket || now >= bucket.resetAt) {
    contactRateLimit.set(clientIp, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    bucket.count += 1;
  }
  if (contactRateLimit.size > 500) {
    const oldest = contactRateLimit.keys().next().value;
    if (oldest) contactRateLimit.delete(oldest);
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const topic = typeof body.topic === 'string' ? body.topic.trim() : 'general';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  const allowedTopics = new Set([
    'general',
    'submission',
    'listing',
    'bug',
    'security',
    'privacy',
    'policy',
  ]);
  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Please provide your name (2 to 80 characters).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (!allowedTopics.has(topic)) {
    res.status(400).json({ error: 'Invalid inquiry topic selected.' });
    return;
  }
  if (message.length < 15 || message.length > 2000) {
    res.status(400).json({ error: 'Message must be between 15 and 2,000 characters.' });
    return;
  }

  const referenceId = `GH-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  console.log('[contact] inquiry received', { referenceId, topic, nameLength: name.length });
  res.status(200).json({
    ok: true,
    referenceId,
    receivedAt: new Date().toISOString(),
  });
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '300kb' }));
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
