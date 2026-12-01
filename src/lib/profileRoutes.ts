export type AppRouteView =
  | { kind: 'store' }
  | { kind: 'trending' }
  | { kind: 'catalog' }
  | { kind: 'alternatives' }
  | { kind: 'rankings' }
  | { kind: 'repo'; owner: string; repo: string }
  | { kind: 'library' }
  | { kind: 'profile' }
  | { kind: 'settings-profile' }
  | { kind: 'settings-privacy' }
  | { kind: 'members' }
  | { kind: 'public-profile'; username: string };

export const RESERVED_USERNAMES = new Set<string>([
  'admin',
  'administrator',
  'alternatives',
  'api',
  'app',
  'auth',
  'billing',
  'catalog',
  'collections',
  'community',
  'dashboard',
  'discover',
  'docs',
  'edit',
  'explore',
  'gitihub',
  'gitistore',
  'gitshelf',
  'help',
  'home',
  'library',
  'login',
  'logout',
  'me',
  'member',
  'members',
  'mod',
  'moderator',
  'new',
  'notifications',
  'null',
  'official',
  'privacy',
  'profile',
  'profiles',
  'rankings',
  'repo',
  'repos',
  'reviews',
  'root',
  'search',
  'security',
  'settings',
  'share',
  'signin',
  'signup',
  'staff',
  'status',
  'store',
  'support',
  'system',
  'terms',
  'trending',
  'u',
  'undefined',
  'user',
  'users',
  'verified',
]);

export const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
const REPO_SEGMENT_REGEX = /^[A-Za-z0-9_.-]{1,100}$/;

export function validateUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = raw.trim().toLowerCase().replace(/^@+/, '');
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Username is required.' };
  }
  if (normalized.length < 3 || normalized.length > 32) {
    return {
      valid: false,
      normalized,
      error: 'Username must be between 3 and 32 characters.',
    };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Use lowercase letters, numbers, and single hyphens (cannot start or end with a hyphen).',
    };
  }
  if (normalized.includes('--')) {
    return {
      valid: false,
      normalized,
      error: 'Username cannot contain consecutive hyphens.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: `"@${normalized}" is a reserved platform handle. Please choose another.`,
    };
  }
  return { valid: true, normalized, error: null };
}

export function parseAppRoute(pathname: string, search: string): AppRouteView {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';

  // Clean multi-page path routes take precedence
  if (cleanPath === '/trending') {
    return { kind: 'trending' };
  }
  if (cleanPath === '/catalog' || cleanPath === '/explore') {
    return { kind: 'catalog' };
  }
  if (cleanPath === '/alternatives') {
    return { kind: 'alternatives' };
  }
  if (cleanPath === '/rankings' || cleanPath === '/top-100') {
    return { kind: 'rankings' };
  }
  if (cleanPath === '/settings/profile') {
    return { kind: 'settings-profile' };
  }
  if (cleanPath === '/settings/privacy') {
    return { kind: 'settings-privacy' };
  }
  if (cleanPath === '/members') {
    return { kind: 'members' };
  }
  if (cleanPath === '/profile') {
    return { kind: 'profile' };
  }
  if (cleanPath === '/library') {
    return { kind: 'library' };
  }

  const repoMatch = cleanPath.match(/^\/repo\/([^/]+)\/([^/]+)$/);
  if (repoMatch) {
    try {
      const owner = decodeURIComponent(repoMatch[1]).trim();
      const repo = decodeURIComponent(repoMatch[2]).trim();
      if (REPO_SEGMENT_REGEX.test(owner) && REPO_SEGMENT_REGEX.test(repo)) {
        return { kind: 'repo', owner, repo };
      }
    } catch {
      // ignore malformed URI components
    }
  }

  const publicMatch = cleanPath.match(/^\/u\/([a-zA-Z0-9-]+)$/);
  if (publicMatch) {
    const check = validateUsername(publicMatch[1]);
    if (check.valid) {
      return { kind: 'public-profile', username: check.normalized };
    }
  }

  // Backward compatibility with ?curator=<slug>
  try {
    const params = new URLSearchParams(search);
    const curator = params.get('curator')?.trim().toLowerCase();
    if (curator && USERNAME_REGEX.test(curator)) {
      return { kind: 'public-profile', username: curator };
    }
  } catch {
    // ignore malformed query strings
  }

  return { kind: 'store' };
}

export function buildRepoPath(owner: string, repo: string): string {
  return `/repo/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}`;
}

export function buildPublicProfilePath(username: string): string {
  const clean = username.trim().toLowerCase().replace(/^@+/, '');
  return `/u/${encodeURIComponent(clean)}`;
}

export function buildPublicProfileAbsoluteUrl(username: string): string {
  const path = buildPublicProfilePath(username);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function pushAppPath(path: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== path) {
      window.history.pushState({}, '', path);
    }
  } catch {
    // ignore history restrictions in sandboxed frames
  }
}

export function getRouteDocumentTitle(route: AppRouteView): string {
  const suffix = 'GitiStore/GitiHub';
  switch (route.kind) {
    case 'trending':
      return `Trending Repositories · ${suffix}`;
    case 'catalog':
      return `Explore & Categories · ${suffix}`;
    case 'alternatives':
      return `Open-Source Alternatives · ${suffix}`;
    case 'rankings':
      return `Top 100 GitHub Rankings · ${suffix}`;
    case 'repo':
      return `${route.owner}/${route.repo} · ${suffix}`;
    case 'library':
      return `Library Workspace · ${suffix}`;
    case 'members':
      return `Members Directory · ${suffix}`;
    case 'profile':
      return `Account Dashboard · ${suffix}`;
    case 'settings-profile':
      return `Profile Editor · ${suffix}`;
    case 'settings-privacy':
      return `Privacy Centre · ${suffix}`;
    case 'public-profile':
      return `@${route.username} · ${suffix}`;
    default:
      return `${suffix} — GitHub App Store`;
  }
}

export function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export const AVATAR_MAX_BYTES = 72 * 1024; // 72 KB compressed data URL
export const COVER_MAX_BYTES = 180 * 1024; // 180 KB compressed data URL
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function validateProfileImageValue(
  value: string | null | undefined,
  kind: 'avatar' | 'cover'
): { valid: boolean; error: string | null } {
  if (!value) return { valid: true, error: null };
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, error: null };

  // Allow curated CSS/preset identifiers for covers
  if (kind === 'cover' && trimmed.startsWith('preset:')) {
    const ok = /^preset:[a-z0-9-]{2,32}$/.test(trimmed);
    return ok ? { valid: true, error: null } : { valid: false, error: 'Invalid cover preset.' };
  }

  if (trimmed.startsWith('https://')) {
    if (trimmed.length > 500 || /\s/.test(trimmed)) {
      return { valid: false, error: 'Image URL is too long or contains whitespace.' };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return { valid: false, error: 'Image URL must use HTTPS.' };
      }
      return { valid: true, error: null };
    } catch {
      return { valid: false, error: 'Invalid HTTPS image URL.' };
    }
  }

  if (trimmed.startsWith('data:image/')) {
    if (!SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
      return {
        valid: false,
        error: 'Only WebP, JPEG, and PNG images are supported.',
      };
    }
    const maxBytes = kind === 'avatar' ? AVATAR_MAX_BYTES : COVER_MAX_BYTES;
    if (trimmed.length > maxBytes) {
      return {
        valid: false,
        error: `${kind === 'avatar' ? 'Avatar' : 'Cover'} image exceeds the optimized size limit. Please crop or choose a smaller image.`,
      };
    }
    return { valid: true, error: null };
  }

  return {
    valid: false,
    error: 'Image must be an uploaded WebP/JPEG/PNG image or a valid HTTPS URL.',
  };
}

export interface CoverPreset {
  id: string;
  label: string;
  className: string;
}

export const COVER_PRESETS: CoverPreset[] = [
  {
    id: 'preset:graphite-grid',
    label: 'Graphite Grid',
    className:
      'bg-[#111318] dark:bg-[#0D1117] bg-[radial-gradient(#273043_1px,transparent_1px)] [background-size:16px_16px]',
  },
  {
    id: 'preset:slate-minimal',
    label: 'Slate Minimal',
    className: 'bg-slate-900 dark:bg-[#111622]',
  },
  {
    id: 'preset:cobalt-ink',
    label: 'Cobalt Ink',
    className: 'bg-[#0F1B33] dark:bg-[#0D172B]',
  },
  {
    id: 'preset:zinc-paper',
    label: 'Zinc Architectural',
    className:
      'bg-slate-100 dark:bg-[#161B26] bg-[linear-gradient(to_right,rgba(148,163,184,0.16)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.16)_1px,transparent_1px)] [background-size:24px_24px]',
  },
  {
    id: 'preset:emerald-terminal',
    label: 'Terminal Slate',
    className: 'bg-[#0E1918] dark:bg-[#0B1413]',
  },
];
