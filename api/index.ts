import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';

const GITHUB_API_ORIGIN = 'https://api.github.com';
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
const MAX_FILE_PREVIEW_BYTES = 200 * 1024;

interface CacheEntry {
  status: number;
  data: unknown;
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

function setCached(key: string, status: number, data: unknown): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, {
    status,
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

async function fetchGitHubJson(apiPath: string): Promise<{ status: number; data: unknown }> {
  const cached = getCached(apiPath);
  if (cached) {
    return { status: cached.status, data: cached.data };
  }

  const targetUrl = new URL(apiPath, GITHUB_API_ORIGIN);
  if (targetUrl.origin !== GITHUB_API_ORIGIN) {
    return { status: 400, data: { error: 'Invalid upstream request path' } };
  }

  const baseHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'GitiStore-GitiHub/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = token
    ? { ...baseHeaders, Authorization: `Bearer ${token}` }
    : baseHeaders;

  try {
    let response = await fetch(targetUrl.toString(), { headers });
    // If an environment token is invalid or expired, fall back to unauthenticated public access
    if (response.status === 401 && token) {
      response = await fetch(targetUrl.toString(), { headers: baseHeaders });
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json()
      : { message: await response.text() };

    if (response.ok) {
      setCached(apiPath, response.status, data);
    }

    return { status: response.status, data };
  } catch {
    return {
      status: 502,
      data: { error: 'Unable to reach GitHub right now. Please try again.' },
    };
  }
}

export const apiRouter = express.Router();

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

apiRouter.get('/github/search', async (req: Request, res: Response) => {
  const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!rawQ || rawQ.length > 200) {
    res.status(400).json({ error: 'Search query must be between 1 and 200 characters.' });
    return;
  }

  const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'stars';
  const sort = ALLOWED_SEARCH_SORTS.has(rawSort) ? rawSort : 'stars';

  const pageNum = Math.min(Math.max(Number.parseInt(String(req.query.page ?? '1'), 10) || 1, 1), 10);
  const perPageNum = Math.min(Math.max(Number.parseInt(String(req.query.per_page ?? '12'), 10) || 12, 1), 24);

  const params = new URLSearchParams({
    q: rawQ,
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

apiRouter.get('/github/repo/:owner/:repo/releases', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=10`
  );
  res.status(result.status).json(result.data);
});

apiRouter.get('/github/repo/:owner/:repo/readme', async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`
  );
  if (result.status !== 200 || !result.data || typeof result.data !== 'object') {
    res.status(result.status).json(result.data);
    return;
  }

  const payload = result.data as {
    content?: string;
    encoding?: string;
    name?: string;
    path?: string;
    html_url?: string;
  };

  let markdown = '';
  if (payload.content && payload.encoding === 'base64') {
    markdown = Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf-8');
  }

  res.json({
    name: payload.name ?? 'README.md',
    path: payload.path ?? 'README.md',
    html_url: payload.html_url ?? '',
    markdown,
  });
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

  const endpoint = safePath
    ? `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath}`
    : `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`;

  const result = await fetchGitHubJson(endpoint);
  res.status(result.status).json(result.data);
});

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

  const result = await fetchGitHubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath}`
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
    res.json({
      name: fileData.name ?? '',
      path: fileData.path ?? rawPath,
      size,
      truncated: true,
      content: '',
      html_url: fileData.html_url ?? '',
      download_url: fileData.download_url ?? null,
    });
    return;
  }

  let decoded = '';
  if (fileData.content && fileData.encoding === 'base64') {
    const buf = Buffer.from(fileData.content.replace(/\n/g, ''), 'base64');
    const isBinary = buf.subarray(0, 1024).includes(0);
    if (isBinary) {
      res.json({
        name: fileData.name ?? '',
        path: fileData.path ?? rawPath,
        size,
        binary: true,
        content: '',
        html_url: fileData.html_url ?? '',
        download_url: fileData.download_url ?? null,
      });
      return;
    }
    decoded = buf.toString('utf-8');
  }

  res.json({
    name: fileData.name ?? '',
    path: fileData.path ?? rawPath,
    size,
    truncated: false,
    binary: false,
    content: decoded,
    html_url: fileData.html_url ?? '',
    download_url: fileData.download_url ?? null,
  });
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
