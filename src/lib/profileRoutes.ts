export type DashboardSectionId =
  | 'overview'
  | 'profile'
  | 'apps'
  | 'collections'
  | 'reviews'
  | 'reputation'
  | 'notifications'
  | 'activity'
  | 'connections';

export type AppRouteView =
  | { kind: 'store' }
  | { kind: 'apps' }
  | { kind: 'categories' }
  | { kind: 'category-detail'; slug: string }
  | { kind: 'collections' }
  | { kind: 'collection-detail'; slug: string }
  | { kind: 'reviews' }
  | { kind: 'review-detail'; id: string }
  | { kind: 'trending' }
  | { kind: 'alternatives' }
  | { kind: 'rankings' }
  | { kind: 'repo'; owner: string; repo: string }
  | { kind: 'app-slug'; slug: string }
  | { kind: 'members' }
  | { kind: 'public-profile'; username: string }
  | { kind: 'github-user'; login: string }
  | { kind: 'about' }
  | { kind: 'contact' }
  | { kind: 'help' }
  | { kind: 'privacy' }
  | { kind: 'terms' }
  | { kind: 'login'; redirectTo?: string }
  | { kind: 'register'; redirectTo?: string }
  | { kind: 'forgot-password' }
  | { kind: 'reset-password'; oobCode?: string }
  | { kind: 'dashboard' }
  | { kind: 'dashboard-profile' }
  | { kind: 'dashboard-apps' }
  | { kind: 'dashboard-collections' }
  | { kind: 'dashboard-reviews' }
  | { kind: 'dashboard-reputation' }
  | { kind: 'dashboard-notifications' }
  | { kind: 'dashboard-activity' }
  | { kind: 'dashboard-connections' }
  | { kind: 'settings' }
  | { kind: 'settings-profile' }
  | { kind: 'settings-privacy' }
  | { kind: 'settings-appearance' }
  | { kind: 'settings-security' }
  | { kind: 'my-apps' }
  | { kind: 'my-collections' }
  | { kind: 'my-reviews' }
  | { kind: 'my-achievements' }
  | { kind: 'not-found'; path: string };

export const RESERVED_USERNAMES = new Set<string>([
  'about',
  'admin',
  'administrator',
  'alternatives',
  'api',
  'app',
  'apps',
  'auth',
  'billing',
  'catalog',
  'categories',
  'collections',
  'community',
  'contact',
  'dashboard',
  'discover',
  'docs',
  'edit',
  'explore',
  'forgot-password',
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
  'my-achievements',
  'my-apps',
  'my-collections',
  'my-reviews',
  'new',
  'notifications',
  'null',
  'official',
  'privacy',
  'profile',
  'profiles',
  'rankings',
  'register',
  'repo',
  'repos',
  'reset-password',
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

// Primary Instagram/X handle format: lowercase letters, numbers, underscores, and dots (3-30 chars)
export const USERNAME_REGEX = /^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$/;
// Backward-compatible matcher including legacy hyphenated handles (3-32 chars)
export const LEGACY_USERNAME_REGEX = /^[a-z0-9_][a-z0-9._-]{1,30}[a-z0-9_]$/;
const REPO_SEGMENT_REGEX = /^[A-Za-z0-9_.-]{1,100}$/;
const SLUG_SEGMENT_REGEX = /^[A-Za-z0-9_.-]{1,120}$/;
const GITHUB_LOGIN_ROUTE_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

export const USERNAME_RENAME_COOLDOWN_DAYS = 14;
export const USERNAME_RENAME_COOLDOWN_MS = USERNAME_RENAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export function validateUsername(
  raw: string,
  options?: { allowLegacyHyphen?: boolean }
): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = raw.trim().toLowerCase().replace(/^@+/, '');
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Username is required.' };
  }
  const maxLen = options?.allowLegacyHyphen ? 32 : 30;
  if (normalized.length < 3 || normalized.length > maxLen) {
    return {
      valid: false,
      normalized,
      error: `Username must be between 3 and ${maxLen} characters.`,
    };
  }
  if (normalized.startsWith('.') || normalized.endsWith('.')) {
    return {
      valid: false,
      normalized,
      error: 'Username cannot start or end with a dot.',
    };
  }
  if (normalized.includes('..')) {
    return {
      valid: false,
      normalized,
      error: 'Username cannot contain consecutive dots.',
    };
  }
  const matcher = options?.allowLegacyHyphen ? LEGACY_USERNAME_REGEX : USERNAME_REGEX;
  if (!matcher.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Use lowercase letters, numbers, underscores (_), and dots (.).',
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

export interface UsernameCooldownStatus {
  locked: boolean;
  daysRemaining: number;
  hoursRemaining: number;
  nextChangeDate: Date | null;
  nextChangeLabel: string | null;
}

export function getUsernameCooldownStatus(
  usernameChangedAt?: string | null,
  nowMs = Date.now()
): UsernameCooldownStatus {
  if (!usernameChangedAt) {
    return {
      locked: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      nextChangeDate: null,
      nextChangeLabel: null,
    };
  }
  const changedMs = Date.parse(usernameChangedAt);
  if (!Number.isFinite(changedMs)) {
    return {
      locked: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      nextChangeDate: null,
      nextChangeLabel: null,
    };
  }
  const unlockMs = changedMs + USERNAME_RENAME_COOLDOWN_MS;
  const remainingMs = unlockMs - nowMs;
  if (remainingMs <= 0) {
    return {
      locked: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      nextChangeDate: null,
      nextChangeLabel: null,
    };
  }
  const nextChangeDate = new Date(unlockMs);
  const daysRemaining = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  const hoursRemaining = Math.ceil(remainingMs / (60 * 60 * 1000));
  const nextChangeLabel = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: nextChangeDate.getFullYear() !== new Date(nowMs).getFullYear() ? 'numeric' : undefined,
  }).format(nextChangeDate);
  return {
    locked: true,
    daysRemaining,
    hoursRemaining,
    nextChangeDate,
    nextChangeLabel,
  };
}

/**
 * Generates clean, Instagram/X-style handle candidates using dots & underscores
 * derived from a desired handle, display name, or GitHub username.
 */
export function generateUsernameCandidates(params: {
  desired?: string | null;
  displayName?: string | null;
  githubUsername?: string | null;
  exclude?: string | null;
}): string[] {
  const cleanPart = (val: string) =>
    val
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9._]+/g, '.')
      .replace(/\.{2,}/g, '.')
      .replace(/^\.+|\.+$/g, '');

  const rawWords = (params.displayName ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const desiredBase = cleanPart(params.desired ?? '').replace(/[._]+$/, '');
  const ghBase = cleanPart(params.githubUsername ?? '').replace(/-/g, '_');
  const first = rawWords[0] || '';
  const last = rawWords[1] || '';

  const seed = desiredBase || ghBase || (first && last ? `${first}.${last}` : first) || 'dev';
  const root = seed.replace(/[._]/g, '').slice(0, 18) || 'dev';

  const pool: string[] = [];
  if (desiredBase) {
    pool.push(
      `${desiredBase}.dev`,
      `${desiredBase}_dev`,
      `${desiredBase}.hq`,
      `${desiredBase}_codes`,
      `the.${desiredBase}`,
      `${desiredBase}.io`,
      `${desiredBase}_builds`,
      `${desiredBase}01`,
      `${desiredBase}_99`
    );
  }
  if (first && last) {
    pool.push(`${first}.${last}`, `${first}_${last}`, `${first}.${last}.dev`, `${first[0]}.${last}`);
  }
  if (ghBase) {
    pool.push(ghBase, `${ghBase}.dev`, `${ghBase}_gh`);
  }
  pool.push(`${root}.dev`, `${root}_oss`, `its.${root}`, `${root}.lab`, `${root}_dev`);

  const excludeNorm = (params.exclude ?? '').trim().toLowerCase().replace(/^@+/, '');
  const seen = new Set<string>();
  const validList: string[] = [];
  for (const candidate of pool) {
    const trimmed = candidate.slice(0, 30).replace(/\.+$/, '');
    const check = validateUsername(trimmed);
    if (!check.valid) continue;
    if (check.normalized === excludeNorm || seen.has(check.normalized)) continue;
    seen.add(check.normalized);
    validList.push(check.normalized);
    if (validList.length >= 10) break;
  }
  return validList;
}

/**
 * Generates up to 16 lowercase search tokens/prefixes (Pillar 5 bounded list)
 * so GitiHub members can be found quickly by handle, name, or partial prefix.
 */
export function buildMemberSearchPrefixes(
  slug: string,
  displayName: string,
  githubUsername?: string | null
): string[] {
  const tokens = new Set<string>();
  const addPrefixes = (raw: string, maxPrefixes = 5) => {
    const clean = raw.trim().toLowerCase().replace(/^@+/, '');
    if (!clean) return;
    tokens.add(clean.slice(0, 32));
    for (let len = 2; len <= Math.min(clean.length, maxPrefixes + 1); len += 1) {
      tokens.add(clean.slice(0, len));
    }
  };

  const cleanSlug = slug.trim().toLowerCase();
  addPrefixes(cleanSlug, 6);
  for (const part of cleanSlug.split(/[._-]+/)) {
    if (part.length >= 2) addPrefixes(part, 3);
  }

  const nameParts = displayName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s._-]+/g, ' ')
    .split(/\s+/)
    .filter((p) => p.length >= 2);
  for (const part of nameParts.slice(0, 2)) {
    addPrefixes(part, 4);
  }

  if (githubUsername) {
    addPrefixes(githubUsername, 3);
  }

  return Array.from(tokens)
    .filter((t) => t.length >= 1 && t.length <= 32)
    .slice(0, 16);
}

/**
 * Validates that a post-login redirect target is strictly a safe relative in-app path.
 */
export function getSafeRedirectTarget(raw: string | null | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return undefined;
  }
  // Never redirect back into an auth screen
  if (
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/register') ||
    trimmed.startsWith('/forgot-password') ||
    trimmed.startsWith('/reset-password')
  ) {
    return '/dashboard';
  }
  return trimmed.slice(0, 200);
}

export function buildLoginRedirectPath(returnTo: string): string {
  const safe = getSafeRedirectTarget(returnTo);
  if (!safe || safe === '/dashboard') return '/login';
  return `/login?redirect=${encodeURIComponent(safe)}`;
}

export function isDashboardRoute(route: AppRouteView): boolean {
  switch (route.kind) {
    case 'dashboard':
    case 'dashboard-profile':
    case 'dashboard-apps':
    case 'dashboard-collections':
    case 'dashboard-reviews':
    case 'dashboard-reputation':
    case 'dashboard-notifications':
    case 'dashboard-activity':
    case 'dashboard-connections':
      return true;
    default:
      return false;
  }
}

export function getDashboardSectionFromRoute(route: AppRouteView): DashboardSectionId | null {
  switch (route.kind) {
    case 'dashboard':
      return 'overview';
    case 'dashboard-profile':
      return 'profile';
    case 'dashboard-apps':
      return 'apps';
    case 'dashboard-collections':
      return 'collections';
    case 'dashboard-reviews':
    case 'my-reviews':
      return 'reviews';
    case 'dashboard-reputation':
    case 'my-achievements':
      return 'reputation';
    case 'dashboard-notifications':
      return 'notifications';
    case 'dashboard-activity':
      return 'activity';
    case 'dashboard-connections':
      return 'connections';
    default:
      return null;
  }
}

export function buildDashboardPath(section: DashboardSectionId): string {
  return section === 'overview' ? '/dashboard' : `/dashboard/${section}`;
}

export function isProtectedRoute(route: AppRouteView): boolean {
  switch (route.kind) {
    case 'dashboard':
    case 'dashboard-profile':
    case 'dashboard-apps':
    case 'dashboard-collections':
    case 'dashboard-reviews':
    case 'dashboard-reputation':
    case 'dashboard-notifications':
    case 'dashboard-activity':
    case 'dashboard-connections':
    case 'settings':
    case 'settings-profile':
    case 'settings-privacy':
    case 'settings-appearance':
    case 'settings-security':
    case 'my-reviews':
    case 'my-achievements':
      return true;
    default:
      return false;
  }
}

export function isNoIndexRoute(route: AppRouteView): boolean {
  switch (route.kind) {
    case 'login':
    case 'register':
    case 'forgot-password':
    case 'reset-password':
    case 'dashboard':
    case 'dashboard-profile':
    case 'dashboard-apps':
    case 'dashboard-collections':
    case 'dashboard-reviews':
    case 'dashboard-reputation':
    case 'dashboard-notifications':
    case 'dashboard-activity':
    case 'dashboard-connections':
    case 'settings':
    case 'settings-profile':
    case 'settings-privacy':
    case 'settings-appearance':
    case 'settings-security':
    case 'my-apps':
    case 'my-collections':
    case 'my-reviews':
    case 'my-achievements':
    case 'not-found':
      return true;
    default:
      return false;
  }
}

export function parseAppRoute(pathname: string, search = ''): AppRouteView {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    params = new URLSearchParams();
  }

  // Homepage (preserving backward compatibility with ?curator=<slug>)
  if (cleanPath === '/') {
    const curator = params.get('curator')?.trim().toLowerCase();
    if (curator && validateUsername(curator, { allowLegacyHyphen: true }).valid) {
      return { kind: 'public-profile', username: curator };
    }
    return { kind: 'store' };
  }

  // Public directory & discovery routes
  if (cleanPath === '/apps' || cleanPath === '/catalog' || cleanPath === '/explore') {
    return { kind: 'apps' };
  }
  if (cleanPath === '/categories') {
    return { kind: 'categories' };
  }
  if (cleanPath === '/collections') {
    return { kind: 'collections' };
  }
  if (cleanPath === '/reviews') {
    return { kind: 'reviews' };
  }
  if (cleanPath === '/trending') {
    return { kind: 'trending' };
  }
  if (cleanPath === '/alternatives') {
    return { kind: 'alternatives' };
  }
  if (cleanPath === '/rankings' || cleanPath === '/top-100') {
    return { kind: 'rankings' };
  }
  if (cleanPath === '/members') {
    return { kind: 'members' };
  }

  // Informational & legal routes
  if (cleanPath === '/about') return { kind: 'about' };
  if (cleanPath === '/contact') return { kind: 'contact' };
  if (cleanPath === '/help') return { kind: 'help' };
  if (cleanPath === '/privacy') return { kind: 'privacy' };
  if (cleanPath === '/terms') return { kind: 'terms' };

  // Auth routes
  if (cleanPath === '/login' || cleanPath === '/signin') {
    return { kind: 'login', redirectTo: getSafeRedirectTarget(params.get('redirect')) };
  }
  if (cleanPath === '/register' || cleanPath === '/signup') {
    return { kind: 'register', redirectTo: getSafeRedirectTarget(params.get('redirect')) };
  }
  if (cleanPath === '/forgot-password') {
    return { kind: 'forgot-password' };
  }
  if (cleanPath === '/reset-password') {
    return { kind: 'reset-password', oobCode: params.get('oobCode')?.trim() || undefined };
  }

  // Account & Dashboard workspace routes
  if (cleanPath === '/dashboard') {
    return { kind: 'dashboard' };
  }
  if (cleanPath === '/dashboard/profile' || cleanPath === '/profile') {
    return { kind: 'dashboard-profile' };
  }
  if (cleanPath === '/dashboard/apps') {
    return { kind: 'dashboard-apps' };
  }
  if (cleanPath === '/dashboard/collections') {
    return { kind: 'dashboard-collections' };
  }
  if (cleanPath === '/dashboard/reviews') {
    return { kind: 'dashboard-reviews' };
  }
  if (cleanPath === '/dashboard/reputation') {
    return { kind: 'dashboard-reputation' };
  }
  if (cleanPath === '/dashboard/notifications') {
    return { kind: 'dashboard-notifications' };
  }
  if (cleanPath === '/dashboard/activity') {
    return { kind: 'dashboard-activity' };
  }
  if (cleanPath === '/dashboard/connections') {
    return { kind: 'dashboard-connections' };
  }
  if (cleanPath === '/settings') {
    return { kind: 'settings' };
  }
  if (cleanPath === '/settings/profile') {
    return { kind: 'settings-profile' };
  }
  if (cleanPath === '/settings/privacy') {
    return { kind: 'settings-privacy' };
  }
  if (cleanPath === '/settings/appearance') {
    return { kind: 'settings-appearance' };
  }
  if (cleanPath === '/settings/security') {
    return { kind: 'settings-security' };
  }
  if (cleanPath === '/my-apps' || cleanPath === '/library') {
    return { kind: 'my-apps' };
  }
  if (cleanPath === '/my-collections') {
    return { kind: 'my-collections' };
  }
  if (cleanPath === '/my-reviews') {
    return { kind: 'my-reviews' };
  }
  if (cleanPath === '/my-achievements') {
    return { kind: 'my-achievements' };
  }

  // Parameterized routes: /repo/:owner/:repo and /apps/:owner/:repo
  const repoMatch = cleanPath.match(/^\/(?:repo|apps)\/([^/]+)\/([^/]+)$/);
  if (repoMatch) {
    try {
      const owner = decodeURIComponent(repoMatch[1]).trim();
      const repo = decodeURIComponent(repoMatch[2]).trim();
      if (REPO_SEGMENT_REGEX.test(owner) && REPO_SEGMENT_REGEX.test(repo)) {
        return { kind: 'repo', owner, repo };
      }
    } catch {
      // fall through to 404
    }
  }

  // Single-segment /apps/:slug (curated slug or owner--repo)
  const appSlugMatch = cleanPath.match(/^\/apps\/([^/]+)$/);
  if (appSlugMatch) {
    try {
      const slug = decodeURIComponent(appSlugMatch[1]).trim();
      if (SLUG_SEGMENT_REGEX.test(slug)) {
        return { kind: 'app-slug', slug };
      }
    } catch {
      // fall through to 404
    }
  }

  // /categories/:slug
  const catMatch = cleanPath.match(/^\/categories\/([^/]+)$/);
  if (catMatch) {
    try {
      const slug = decodeURIComponent(catMatch[1]).trim().toLowerCase();
      if (SLUG_SEGMENT_REGEX.test(slug)) {
        return { kind: 'category-detail', slug };
      }
    } catch {
      // fall through to 404
    }
  }

  // /collections/:slug
  const colMatch = cleanPath.match(/^\/collections\/([^/]+)$/);
  if (colMatch) {
    try {
      const slug = decodeURIComponent(colMatch[1]).trim();
      if (SLUG_SEGMENT_REGEX.test(slug)) {
        return { kind: 'collection-detail', slug };
      }
    } catch {
      // fall through to 404
    }
  }

  // /reviews/:id
  const revMatch = cleanPath.match(/^\/reviews\/([^/]+)$/);
  if (revMatch) {
    try {
      const id = decodeURIComponent(revMatch[1]).trim();
      if (id.length >= 2 && id.length <= 200) {
        return { kind: 'review-detail', id };
      }
    } catch {
      // fall through to 404
    }
  }

  // Canonical /@username route (Instagram / X style)
  const atProfileMatch = cleanPath.match(/^\/@([^/]+)$/);
  if (atProfileMatch) {
    try {
      const decoded = decodeURIComponent(atProfileMatch[1]);
      const check = validateUsername(decoded, { allowLegacyHyphen: true });
      if (check.valid) {
        return { kind: 'public-profile', username: check.normalized };
      }
    } catch {
      // fall through to 404
    }
  }

  // Legacy /u/:username route (kept for full backward compatibility)
  const publicMatch = cleanPath.match(/^\/u\/([^/]+)$/);
  if (publicMatch) {
    try {
      const decoded = decodeURIComponent(publicMatch[1]);
      const check = validateUsername(decoded, { allowLegacyHyphen: true });
      if (check.valid) {
        return { kind: 'public-profile', username: check.normalized };
      }
    } catch {
      // fall through to 404
    }
  }

  // External GitHub developer profile route: /github/:login (read-only, non-followable)
  const githubUserMatch = cleanPath.match(/^\/github\/([^/]+)$/);
  if (githubUserMatch) {
    try {
      const login = decodeURIComponent(githubUserMatch[1]).trim().replace(/^@+/, '');
      if (GITHUB_LOGIN_ROUTE_REGEX.test(login)) {
        return { kind: 'github-user', login };
      }
    } catch {
      // fall through to 404
    }
  }

  return { kind: 'not-found', path: cleanPath };
}

export function buildRepoPath(owner: string, repo: string): string {
  return `/apps/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}`;
}

export function buildPublicProfilePath(username: string): string {
  const clean = username.trim().toLowerCase().replace(/^@+/, '');
  return `/@${encodeURIComponent(clean)}`;
}

export function buildGitHubUserPath(login: string): string {
  const clean = login.trim().replace(/^@+/, '');
  return `/github/${encodeURIComponent(clean)}`;
}

export function buildPublicProfileAbsoluteUrl(username: string): string {
  const path = buildPublicProfilePath(username);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function pushAppPath(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  try {
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== path) {
      if (replace) {
        window.history.replaceState({}, '', path);
      } else {
        window.history.pushState({}, '', path);
      }
    }
  } catch {
    // ignore history restrictions in sandboxed frames
  }
}

export function getRouteDocumentTitle(route: AppRouteView): string {
  const suffix = 'GitiHub';
  switch (route.kind) {
    case 'apps':
      return `Software Directory & Search · ${suffix}`;
    case 'categories':
      return `Software Categories · ${suffix}`;
    case 'category-detail':
      return `${route.slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Software · ${suffix}`;
    case 'collections':
      return `Curated Software Collections · ${suffix}`;
    case 'collection-detail':
      return `Collection · ${suffix}`;
    case 'reviews':
      return `Community Software Reviews · ${suffix}`;
    case 'review-detail':
      return `Community Review · ${suffix}`;
    case 'trending':
      return `Trending Repositories · ${suffix}`;
    case 'alternatives':
      return `Open-Source Alternatives · ${suffix}`;
    case 'rankings':
      return `Top 100 GitHub Rankings · ${suffix}`;
    case 'repo':
      return `${route.owner}/${route.repo} · ${suffix}`;
    case 'app-slug':
      return `${route.slug} · ${suffix}`;
    case 'members':
      return `Community Members Directory · ${suffix}`;
    case 'public-profile':
      return `@${route.username} · ${suffix}`;
    case 'github-user':
      return `${route.login} on GitHub · ${suffix}`;
    case 'about':
      return `About GitiHub · Open-Source Software Platform`;
    case 'contact':
      return `Contact GitiHub · Support & Feedback`;
    case 'help':
      return `Help Centre & FAQ · ${suffix}`;
    case 'privacy':
      return `Privacy Policy · ${suffix}`;
    case 'terms':
      return `Terms of Service · ${suffix}`;
    case 'login':
      return `Sign In · ${suffix}`;
    case 'register':
      return `Create Account · ${suffix}`;
    case 'forgot-password':
      return `Account Recovery · ${suffix}`;
    case 'reset-password':
      return `Reset Password · ${suffix}`;
    case 'dashboard':
      return `Dashboard Overview · ${suffix}`;
    case 'dashboard-profile':
      return `Profile & Showcase · Dashboard · ${suffix}`;
    case 'dashboard-apps':
      return `Saved Software · Dashboard · ${suffix}`;
    case 'dashboard-collections':
      return `Collections · Dashboard · ${suffix}`;
    case 'dashboard-reviews':
      return `Reviews · Dashboard · ${suffix}`;
    case 'dashboard-reputation':
      return `Reputation & Badges · Dashboard · ${suffix}`;
    case 'dashboard-notifications':
      return `Notifications · Dashboard · ${suffix}`;
    case 'dashboard-activity':
      return `Activity & Shares · Dashboard · ${suffix}`;
    case 'dashboard-connections':
      return `GitHub Connections · Dashboard · ${suffix}`;
    case 'settings':
      return `Account Settings · ${suffix}`;
    case 'settings-profile':
      return `Edit Profile · ${suffix}`;
    case 'settings-privacy':
      return `Privacy Controls · ${suffix}`;
    case 'settings-appearance':
      return `Appearance Settings · ${suffix}`;
    case 'settings-security':
      return `Account Security · ${suffix}`;
    case 'my-apps':
      return `My Saved Apps · ${suffix}`;
    case 'my-collections':
      return `My Collections · ${suffix}`;
    case 'my-reviews':
      return `My Reviews · ${suffix}`;
    case 'my-achievements':
      return `Achievements & Reputation · ${suffix}`;
    case 'not-found':
      return `Page Not Found · ${suffix}`;
    default:
      return `GitiHub — Open-Source Software & GitHub App Store`;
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

export const AVATAR_MAX_BYTES = 16 * 1024; // 16 KB (16,384 chars) Firestore free-tier budget
export const COVER_MAX_BYTES = 48 * 1024; // 48 KB (49,152 chars) Firestore free-tier budget
export const SOCIAL_AVATAR_THUMB_MAX_BYTES = 4 * 1024; // 4 KB (4,096 chars) denormalized follow/review thumb
export const MAX_RAW_IMAGE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB browser-safety decode cap
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export interface ProfileMediaBudgetInfo {
  mode: 'none' | 'preset' | 'https' | 'data';
  bytes: number;
  maxBytes: number;
  maxKb: number;
  kbLabel: string;
  overLimit: boolean;
}

export function getProfileMediaBudgetInfo(
  value: string | null | undefined,
  kind: 'avatar' | 'cover'
): ProfileMediaBudgetInfo {
  const maxBytes = kind === 'avatar' ? AVATAR_MAX_BYTES : COVER_MAX_BYTES;
  const maxKb = Math.round(maxBytes / 1024);
  const trimmed = (value ?? '').trim();

  if (!trimmed) {
    return { mode: 'none', bytes: 0, maxBytes, maxKb, kbLabel: '0 KB', overLimit: false };
  }
  if (kind === 'cover' && trimmed.startsWith('preset:')) {
    return { mode: 'preset', bytes: 0, maxBytes, maxKb, kbLabel: 'Preset · 0 KB', overLimit: false };
  }
  if (trimmed.startsWith('https://')) {
    return { mode: 'https', bytes: trimmed.length, maxBytes, maxKb, kbLabel: 'External HTTPS', overLimit: false };
  }
  const bytes = trimmed.length;
  const kb = (bytes / 1024).toFixed(1);
  return {
    mode: 'data',
    bytes,
    maxBytes,
    maxKb,
    kbLabel: `${kb} / ${maxKb} KB`,
    overLimit: bytes > maxBytes,
  };
}

export function validateProfileImageValue(
  value: string | null | undefined,
  kind: 'avatar' | 'cover'
): { valid: boolean; error: string | null } {
  if (!value) return { valid: true, error: null };
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, error: null };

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
    const maxKb = Math.round(maxBytes / 1024);
    if (trimmed.length > maxBytes) {
      return {
        valid: false,
        error: `${kind === 'avatar' ? 'Avatar' : 'Cover'} image exceeds the ${maxKb} KB Firebase free-tier limit. Please re-optimize or choose another image.`,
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
