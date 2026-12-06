import type { CollectionColor, LibraryItem } from '../types/store';

export interface SharedLibrarySnapshotItem {
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  category: string;
  language: string;
  stars: number;
  defaultBranch: string;
  note?: string;
  tags?: string[];
}

export interface SharedLibrarySnapshot {
  id: string;
  source: 'cloud' | 'url';
  title: string;
  curator?: string;
  color: CollectionColor;
  createdAt: string;
  items: SharedLibrarySnapshotItem[];
}

const VALID_SHARE_ID_REGEX = /^[a-zA-Z0-9_-]{8,32}$/;
const VALID_SLUG_REGEX = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const ALLOWED_COLORS: ReadonlySet<CollectionColor> = new Set([
  'blue',
  'emerald',
  'amber',
  'violet',
  'rose',
  'slate',
]);

export const MAX_URL_SHARE_REPOS = 40;
export const MAX_CLOUD_SHARE_REPOS = 100;

export function isValidShareId(value: string | null | undefined): value is string {
  return typeof value === 'string' && VALID_SHARE_ID_REGEX.test(value.trim());
}

export function generateShareId(length = 10): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let id = '';
  for (let i = 0; i < length; i += 1) {
    id += alphabet[bytes[i] % alphabet.length];
  }
  return id;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string | null {
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function getPublicShareOrigin(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function buildCloudShareUrl(shareId: string): string {
  const base = getPublicShareOrigin();
  const params = new URLSearchParams({ share: shareId });
  return `${base}?${params.toString()}`;
}

/**
 * Encodes a compact, self-contained public-facing URL for up to 40 repositories
 * so even unsigned-in guests can share their curated collection via URL or QR code.
 */
export function buildCompactCollectionShareUrl(options: {
  title: string;
  color: CollectionColor;
  curator?: string | null;
  items: LibraryItem[];
}): { url: string; truncatedCount: number } {
  const safeTitle = options.title.trim().slice(0, 64) || 'Curated Library';
  const safeColor: CollectionColor = ALLOWED_COLORS.has(options.color) ? options.color : 'blue';
  const safeCurator = options.curator?.trim().slice(0, 48) || undefined;

  const validSlugs: string[] = [];
  const seen = new Set<string>();
  for (const item of options.items) {
    const slug = `${item.owner}/${item.repo}`;
    const lower = slug.toLowerCase();
    if (!VALID_SLUG_REGEX.test(slug) || seen.has(lower)) continue;
    seen.add(lower);
    validSlugs.push(slug);
    if (validSlugs.length >= MAX_URL_SHARE_REPOS) break;
  }

  const payload: {
    v: 1;
    t: string;
    c: CollectionColor;
    u?: string;
    r: string[];
  } = {
    v: 1,
    t: safeTitle,
    c: safeColor,
    r: validSlugs,
  };
  if (safeCurator) {
    payload.u = safeCurator;
  }

  const encoded = toBase64Url(JSON.stringify(payload));
  const base = getPublicShareOrigin();
  const params = new URLSearchParams({ collection: encoded });
  return {
    url: `${base}?${params.toString()}`,
    truncatedCount: Math.max(0, options.items.length - validSlugs.length),
  };
}

export function decodeCompactCollectionParam(rawParam: string): SharedLibrarySnapshot | null {
  if (!rawParam || rawParam.length > 4096) return null;
  const decoded = fromBase64Url(rawParam.trim());
  if (!decoded) return null;

  try {
    const parsed = JSON.parse(decoded) as {
      v?: unknown;
      t?: unknown;
      c?: unknown;
      u?: unknown;
      r?: unknown;
    };
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !Array.isArray(parsed.r)) {
      return null;
    }

    const title =
      typeof parsed.t === 'string' && parsed.t.trim().length > 0
        ? parsed.t.trim().slice(0, 80)
        : 'Shared Collection';
    const color: CollectionColor =
      typeof parsed.c === 'string' && ALLOWED_COLORS.has(parsed.c as CollectionColor)
        ? (parsed.c as CollectionColor)
        : 'blue';
    const curator =
      typeof parsed.u === 'string' && parsed.u.trim().length > 0
        ? parsed.u.trim().slice(0, 60)
        : undefined;

    const items: SharedLibrarySnapshotItem[] = [];
    const seen = new Set<string>();
    for (const entry of parsed.r) {
      if (typeof entry !== 'string') continue;
      const slug = entry.trim();
      if (!VALID_SLUG_REGEX.test(slug)) continue;
      const lower = slug.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      const [owner, repo] = slug.split('/');
      items.push({
        fullName: slug,
        owner,
        repo,
        name: repo,
        description: 'Open-source repository on GitHub.',
        category: 'Developer Tools',
        language: 'GitHub',
        stars: 0,
        defaultBranch: 'main',
      });
      if (items.length >= MAX_URL_SHARE_REPOS) break;
    }

    if (items.length === 0) return null;

    return {
      id: 'url-share',
      source: 'url',
      title,
      curator,
      color,
      createdAt: new Date().toISOString(),
      items,
    };
  } catch {
    return null;
  }
}

export type ActiveShareRoute =
  | { kind: 'cloud'; shareId: string }
  | { kind: 'url'; snapshot: SharedLibrarySnapshot }
  | null;

export function parseShareRouteFromSearch(search: string): ActiveShareRoute {
  const params = new URLSearchParams(search);
  const shareId = params.get('share')?.trim();
  if (isValidShareId(shareId)) {
    return { kind: 'cloud', shareId };
  }

  const encodedCollection = params.get('collection');
  if (encodedCollection) {
    const decoded = decodeCompactCollectionParam(encodedCollection);
    if (decoded) {
      return { kind: 'url', snapshot: decoded };
    }
  }

  return null;
}

export type RepoDetailTabId =
  | 'overview'
  | 'readme'
  | 'analytics'
  | 'releases'
  | 'dependencies'
  | 'files'
  | 'details';

const ALLOWED_REPO_TABS: ReadonlySet<RepoDetailTabId> = new Set([
  'overview',
  'readme',
  'analytics',
  'releases',
  'dependencies',
  'files',
  'details',
]);

export function sanitizeRepoDetailTab(value: unknown): RepoDetailTabId | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().toLowerCase() as RepoDetailTabId;
  return ALLOWED_REPO_TABS.has(trimmed) ? trimmed : undefined;
}

export interface SharedRepoFinding {
  id: string;
  source: 'cloud' | 'url';
  fullName: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  category: string;
  language: string;
  stars: number;
  defaultBranch: string;
  curator?: string;
  note?: string;
  tags?: string[];
  activeTab?: RepoDetailTabId;
  createdAt: string;
}

export type ActiveRepoShareRoute =
  | { kind: 'cloud'; shareId: string }
  | { kind: 'url'; finding: SharedRepoFinding }
  | null;

function sanitizeShareCurator(raw: string | null | undefined): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  // Strip email-like strings to avoid exposing PII in public share URLs
  if (trimmed.includes('@gmail.') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed.slice(0, 60);
}

function sanitizeShareTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const cleaned = entry.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 5) break;
  }
  return result;
}

function isSafeRepoSlug(slug: string): boolean {
  if (!VALID_SLUG_REGEX.test(slug)) return false;
  const [owner, repo] = slug.split('/');
  if (!owner || !repo) return false;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return false;
  return true;
}

export function buildCloudRepoShareUrl(shareId: string): string {
  const base = getPublicShareOrigin();
  const params = new URLSearchParams({ r: shareId });
  return `${base}?${params.toString()}`;
}

export function buildDirectRepoShareUrl(options: {
  owner: string;
  repo: string;
  curator?: string | null;
  note?: string | null;
  tags?: string[] | null;
  activeTab?: RepoDetailTabId;
}): string {
  const safeOwner = options.owner.trim().slice(0, 100);
  const safeRepo = options.repo.trim().slice(0, 100);
  const slug = `${safeOwner}/${safeRepo}`;
  const base = getPublicShareOrigin();
  if (!isSafeRepoSlug(slug)) {
    return base;
  }

  const params = new URLSearchParams({ repo: slug });
  const safeTab = sanitizeRepoDetailTab(options.activeTab);
  if (safeTab && safeTab !== 'overview') {
    params.set('tab', safeTab);
  }

  const safeCurator = sanitizeShareCurator(options.curator);
  const safeNote = (options.note ?? '').trim().slice(0, 500) || undefined;
  const safeTags = sanitizeShareTags(options.tags);

  if (safeCurator || safeNote || safeTags.length > 0) {
    const findingPayload: { v: 1; u?: string; n?: string; g?: string[] } = { v: 1 };
    if (safeCurator) findingPayload.u = safeCurator;
    if (safeNote) findingPayload.n = safeNote;
    if (safeTags.length > 0) findingPayload.g = safeTags;
    params.set('finding', toBase64Url(JSON.stringify(findingPayload)));
  }

  return `${base}?${params.toString()}`;
}

function decodeCompactFindingParam(
  rawParam: string | null
): { curator?: string; note?: string; tags?: string[] } {
  if (!rawParam || rawParam.length > 2048) return {};
  const decoded = fromBase64Url(rawParam.trim());
  if (!decoded) return {};
  try {
    const parsed = JSON.parse(decoded) as {
      v?: unknown;
      u?: unknown;
      n?: unknown;
      g?: unknown;
    };
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return {};
    const curator =
      typeof parsed.u === 'string' ? sanitizeShareCurator(parsed.u) : undefined;
    const note =
      typeof parsed.n === 'string' && parsed.n.trim().length > 0
        ? parsed.n.trim().slice(0, 500)
        : undefined;
    const tags = sanitizeShareTags(parsed.g);
    return {
      curator,
      note,
      tags: tags.length > 0 ? tags : undefined,
    };
  } catch {
    return {};
  }
}

export function parseRepoShareRouteFromSearch(search: string): ActiveRepoShareRoute {
  const params = new URLSearchParams(search);
  const shareId = params.get('r')?.trim();
  if (isValidShareId(shareId)) {
    return { kind: 'cloud', shareId };
  }

  const rawSlug = params.get('repo')?.trim();
  if (rawSlug && isSafeRepoSlug(rawSlug)) {
    const [owner, repo] = rawSlug.split('/');
    const activeTab = sanitizeRepoDetailTab(params.get('tab'));
    const decodedFinding = decodeCompactFindingParam(params.get('finding'));
    return {
      kind: 'url',
      finding: {
        id: 'url-repo-share',
        source: 'url',
        fullName: `${owner}/${repo}`,
        owner,
        repo,
        name: repo,
        description: '',
        category: 'Developer Tools',
        language: 'Multi-language',
        stars: 0,
        defaultBranch: 'main',
        curator: decodedFinding.curator,
        note: decodedFinding.note,
        tags: decodedFinding.tags,
        activeTab,
        createdAt: new Date().toISOString(),
      },
    };
  }

  return null;
}

const VALID_CURATOR_SLUG_REGEX = /^[a-z0-9_][a-z0-9._-]{1,30}[a-z0-9_]$/;

export function isValidCuratorSlug(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.length >= 3 &&
    trimmed.length <= 32 &&
    VALID_CURATOR_SLUG_REGEX.test(trimmed) &&
    !trimmed.includes('..')
  );
}

export function sanitizeCuratorSlugInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30);
}

export function buildPublicCuratorProfileUrl(slug: string): string {
  const clean = slug.trim().toLowerCase().replace(/^@+/, '');
  if (typeof window === 'undefined') {
    return isValidCuratorSlug(clean) ? `/@${encodeURIComponent(clean)}` : '/';
  }
  if (!isValidCuratorSlug(clean)) return window.location.origin;
  return `${window.location.origin}/@${encodeURIComponent(clean)}`;
}

export function parseCuratorSlugFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const raw = params.get('curator')?.trim().toLowerCase();
  return isValidCuratorSlug(raw) ? raw : null;
}

