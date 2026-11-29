import type {
  GitHubRepoAnalyticsResponse,
  StoreApp,
} from '../types/store';
import { CURATED_APPS } from '../data/curatedApps';
import { OPEN_SOURCE_ALTERNATIVES } from '../data/discoveryContent';
import {
  formatRelativeDate,
  mapGitHubRepoToStoreApp,
  searchGitHubRepos,
} from './githubApi';
import { computeRepoHealth, type RepoHealthSummary } from './repoHealth';

export interface MaintenanceRiskAssessment {
  isLowMaintenance: boolean;
  severity: 'critical' | 'warning' | 'healthy';
  headline: string;
  summary: string;
  signals: string[];
  daysSinceActivity: number | null;
}

export type AlternativeSource =
  | 'curated-map'
  | 'peer-group'
  | 'catalog-heuristic'
  | 'github-search';

export interface RepoAlternativeRecommendation {
  app: StoreApp;
  health: RepoHealthSummary;
  source: AlternativeSource;
  sourceLabel: string;
  reason: string;
  matchScore: number;
}

interface SuccessorFallbackSeed {
  id: string;
  name: string;
  tagline: string;
  language: string;
  license: string;
  stars: number;
  category: StoreApp['category'];
  defaultBranch?: string;
}

interface CuratedSuccessorEntry {
  note: string;
  alternatives: Array<string | SuccessorFallbackSeed>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Explicit mapping of archived, deprecated, maintenance-mode, or legacy open-source
 * projects to their actively maintained modern open-source successors.
 */
const CURATED_SUCCESSOR_MAP: Record<string, CuratedSuccessorEntry> = {
  'moment/moment': {
    note: 'Moment.js is in maintenance mode; these modern date libraries are immutable and tree-shakable.',
    alternatives: [
      {
        id: 'date-fns/date-fns',
        name: 'date-fns',
        tagline: 'Modern, modular JavaScript date utility library with full TypeScript and tree-shaking support.',
        language: 'TypeScript',
        license: 'MIT',
        stars: 35600,
        category: 'Developer Tools',
      },
      {
        id: 'iamkun/dayjs',
        name: 'Day.js',
        tagline: 'Fast 2kB immutable date library with a largely Moment.js-compatible API.',
        language: 'JavaScript',
        license: 'MIT',
        stars: 47800,
        category: 'Developer Tools',
      },
      {
        id: 'moment/luxon',
        name: 'Luxon',
        tagline: 'Official successor to Moment.js with native Intl timezone and formatting support.',
        language: 'JavaScript',
        license: 'MIT',
        stars: 15800,
        category: 'Developer Tools',
      },
    ],
  },
  'request/request': {
    note: 'request is officially deprecated; these actively maintained HTTP clients support async/await and streams.',
    alternatives: [
      {
        id: 'nodejs/undici',
        name: 'Undici',
        tagline: 'Official high-performance HTTP/1.1 client for Node.js powering native fetch().',
        language: 'JavaScript',
        license: 'MIT',
        stars: 6800,
        category: 'Developer Tools',
      },
      {
        id: 'axios/axios',
        name: 'Axios',
        tagline: 'Promise-based HTTP client for the browser and Node.js with interceptors and cancellation.',
        language: 'JavaScript',
        license: 'MIT',
        stars: 106800,
        category: 'Developer Tools',
      },
      {
        id: 'sindresorhus/got',
        name: 'Got',
        tagline: 'Human-friendly and powerful HTTP request library for Node.js with retries and pagination.',
        language: 'TypeScript',
        license: 'MIT',
        stars: 14600,
        category: 'Developer Tools',
      },
    ],
  },
  'atom/atom': {
    note: 'Atom was officially archived in 2022; these actively developed open-source editors offer faster native performance.',
    alternatives: ['zed-industries/zed', 'microsoft/vscode', 'vscodium/vscodium', 'neovim/neovim'],
  },
  'facebook/create-react-app': {
    note: 'Create React App is deprecated for new apps; modern ESM bundlers and frameworks provide instant HMR and active maintenance.',
    alternatives: ['vitejs/vite', 'vercel/next.js', 'withastro/astro', 'remix-run/react-router'],
  },
  'ytdl-org/youtube-dl': {
    note: 'youtube-dl releases infrequently; yt-dlp is the actively maintained community fork with modern extractors.',
    alternatives: ['yt-dlp/yt-dlp', 'mpv-player/mpv'],
  },
  'palantir/tslint': {
    note: 'TSLint is deprecated; Biome and Oxc deliver unified high-speed TypeScript linting and formatting.',
    alternatives: ['biomejs/biome', 'oxc-project/oxc'],
  },
  'webpack/webpack': {
    note: 'Modern Rust and native ESM bundlers offer significantly faster dev startup and build times.',
    alternatives: ['vitejs/vite', 'oxc-project/oxc', 'biomejs/biome', 'oven-sh/bun'],
  },
  'gulpjs/gulp': {
    note: 'Modern zero-config build tools and task runners replace manual Gulp pipelines.',
    alternatives: ['vitejs/vite', 'biomejs/biome', 'oven-sh/bun'],
  },
  'gruntjs/grunt': {
    note: 'Grunt is legacy; modern ESM bundlers and runtimes simplify frontend and build workflows.',
    alternatives: ['vitejs/vite', 'biomejs/biome', 'oven-sh/bun'],
  },
  'bower/bower': {
    note: 'Bower is officially unmaintained; modern package managers handle lockfiles, workspaces, and caching.',
    alternatives: ['pnpm/pnpm', 'oven-sh/bun', 'vitejs/vite'],
  },
  'enzymejs/enzyme': {
    note: 'Enzyme does not support React 18+; Testing Library, Vitest, and Playwright are the active standards.',
    alternatives: [
      'vitest-dev/vitest',
      'microsoft/playwright',
      {
        id: 'testing-library/react-testing-library',
        name: 'React Testing Library',
        tagline: 'Simple and complete React DOM testing utilities encouraging accessible testing practices.',
        language: 'TypeScript',
        license: 'MIT',
        stars: 19200,
        category: 'Developer Tools',
      },
    ],
  },
  'ariya/phantomjs': {
    note: 'PhantomJS is archived; Playwright provides reliable cross-browser headless automation.',
    alternatives: ['microsoft/playwright', 'browser-use/browser-use'],
  },
  'seleniumhq/selenium': {
    note: 'Modern headless automation frameworks offer auto-waiting, tracing, and faster execution.',
    alternatives: ['microsoft/playwright', 'browser-use/browser-use'],
  },
  'angular/angular.js': {
    note: 'AngularJS (1.x) reached End-of-Life; modern reactive frameworks provide active security updates and TypeScript support.',
    alternatives: ['vuejs/core', 'facebook/react', 'sveltejs/svelte', 'withastro/astro'],
  },
  'jquery/jquery': {
    note: 'For modern interactive web apps, component frameworks and lightweight reactivity libraries replace imperative DOM scripting.',
    alternatives: ['sveltejs/svelte', 'vuejs/core', 'facebook/react', 'withastro/astro'],
  },
  'pypa/pipenv': {
    note: 'uv replaces pip, pipenv, and virtualenv with a single ultra-fast Rust binary.',
    alternatives: ['astral-sh/uv', 'astral-sh/ruff'],
  },
  'keepassx/keepassx': {
    note: 'KeePassX is unmaintained; KeePassXC and Vaultwarden are actively maintained open-source password vaults.',
    alternatives: ['keepassxreboot/keepassxc', 'dani-garcia/vaultwarden', 'bitwarden/clients'],
  },
  'keeweb/keeweb': {
    note: 'Actively maintained cross-platform and self-hosted open-source password managers.',
    alternatives: ['keepassxreboot/keepassxc', 'bitwarden/clients', 'dani-garcia/vaultwarden'],
  },
  'kong/insomnia': {
    note: 'Local-first, Git-friendly open-source API clients without forced cloud account sync.',
    alternatives: ['usebruno/bruno', 'hoppscotch/hoppscotch'],
  },
  'owncloud/core': {
    note: 'Nextcloud and Syncthing offer active community governance and modern self-hosted file synchronization.',
    alternatives: ['nextcloud/server', 'syncthing/syncthing', 'localsend/localsend'],
  },
  'gogs/gogs': {
    note: 'Actively maintained community forks for self-hosted Git hosting and CI.',
    alternatives: [
      {
        id: 'go-gitea/gitea',
        name: 'Gitea',
        tagline: 'Painless self-hosted all-in-one software development service including Git hosting, code review, and CI.',
        language: 'Go',
        license: 'MIT',
        stars: 47900,
        category: 'Self-Hosted',
      },
      'coollabsio/coolify',
    ],
  },
  'hashicorp/terraform': {
    note: 'OpenTofu is the Linux Foundation-backed open-source fork preserving the MPL-2.0 license.',
    alternatives: [
      {
        id: 'opentofu/opentofu',
        name: 'OpenTofu',
        tagline: 'Community-driven open-source infrastructure-as-code tool governed by the Linux Foundation.',
        language: 'Go',
        license: 'MPL-2.0',
        stars: 25100,
        category: 'DevOps & Cloud',
      },
      'kubernetes/kubernetes',
    ],
  },
  'redis/redis': {
    note: 'Valkey is the Linux Foundation open-source BSD fork, and Dragonfly offers a high-throughput drop-in replacement.',
    alternatives: [
      {
        id: 'valkey-io/valkey',
        name: 'Valkey',
        tagline: 'High-performance open-source in-memory key-value datastore maintained under the Linux Foundation.',
        language: 'C',
        license: 'BSD-3-Clause',
        stars: 21400,
        category: 'Databases & Backend',
      },
      'dragonflydb/dragonfly',
    ],
  },
  'apache/cordova': {
    note: 'Modern cross-platform mobile toolkits provide better native bridge performance and active SDK support.',
    alternatives: ['ionic-team/capacitor', 'expo/expo', 'flutter/flutter', 'facebook/react-native'],
  },
  'electron/electron': {
    note: 'Lightweight Rust and Go desktop frameworks drastically reduce app bundle size and RAM usage.',
    alternatives: ['tauri-apps/tauri', 'wailsapp/wails', 'flutter/flutter'],
  },
  'ogre3d/ogre': {
    note: 'Modern open-source 3D engines with active rendering pipelines and editor ecosystems.',
    alternatives: ['godotengine/godot', 'bevyengine/bevy', 'o3de/o3de', 'raysan5/raylib'],
  },
  'cocos2d/cocos2d-x': {
    note: 'Actively developed royalty-free 2D and 3D game engines.',
    alternatives: ['godotengine/godot', 'defold/defold', 'bevyengine/bevy', 'raysan5/raylib'],
  },
  'jupyter/notebook': {
    note: 'Reactive Python notebooks eliminate hidden cell state and run natively as clean Python scripts.',
    alternatives: ['marimo-team/marimo', 'pola-rs/polars', 'duckdb/duckdb'],
  },
  'travis-ci/travis-ci': {
    note: 'Modern container-native CI/CD and self-hosted deployment pipelines.',
    alternatives: ['coollabsio/coolify', 'dagger/dagger', 'temporalio/temporal'],
  },
  'notepad-plus-plus/notepad-plus-plus': {
    note: 'Cross-platform modern code editors with native performance and rich language server ecosystems.',
    alternatives: ['zed-industries/zed', 'vscodium/vscodium', 'neovim/neovim'],
  },
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'your',
  'into',
  'open',
  'source',
  'opensource',
  'free',
  'fast',
  'simple',
  'modern',
  'tool',
  'tools',
  'library',
  'framework',
  'app',
  'apps',
  'project',
  'github',
  'repository',
  'built',
  'based',
  'using',
  'written',
  'powered',
  'easy',
  'best',
  'high',
  'performance',
  'lightweight',
  'cross',
  'platform',
  'multi',
  'support',
  'allows',
  'helps',
  'makes',
  'build',
  'building',
  'create',
  'data',
  'code',
  'software',
  'system',
  'service',
  'client',
  'server',
]);

function getDaysSince(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, (Date.now() - ms) / DAY_MS);
}

/**
 * Evaluates whether a repository currently exhibits low maintenance activity
 * based on archived status, recency of commits/pushes, transparent Health Score,
 * and live analytics velocity when available.
 */
export function assessMaintenanceRisk(
  app: StoreApp,
  health: RepoHealthSummary,
  options?: {
    lastCommitTimestamp?: string | null;
    analyticsActivityLevel?: GitHubRepoAnalyticsResponse['activityLevel'] | null;
  }
): MaintenanceRiskAssessment {
  const effectiveTimestamp = options?.lastCommitTimestamp || app.updatedAt;
  const daysSinceActivity = getDaysSince(effectiveTimestamp);
  const signals: string[] = [];

  if (app.archived) {
    signals.push('Repository is archived (read-only)');
  }

  if (daysSinceActivity !== null) {
    if (daysSinceActivity >= 365) {
      const years = Math.floor(daysSinceActivity / 365);
      signals.push(
        `No commits in over ${years === 1 ? 'a year' : `${years} years`} (${formatRelativeDate(effectiveTimestamp)})`
      );
    } else if (daysSinceActivity >= 180) {
      signals.push(`No recent commits in 6+ months (${formatRelativeDate(effectiveTimestamp)})`);
    } else if (daysSinceActivity >= 90) {
      signals.push(`Slowing activity — last push ${formatRelativeDate(effectiveTimestamp)}`);
    }
  }

  if (health.score < 70) {
    signals.push(`Maintenance Grade ${health.grade} (${health.score}/100)`);
  }

  if (options?.analyticsActivityLevel === 'Low Recent Activity') {
    signals.push('Low recent commit velocity');
  }

  const isCritical = Boolean(
    app.archived || (daysSinceActivity !== null && daysSinceActivity >= 365) || health.score < 55
  );
  const isLowMaintenance = Boolean(
    isCritical ||
      (daysSinceActivity !== null && daysSinceActivity >= 90) ||
      health.score < 70 ||
      options?.analyticsActivityLevel === 'Low Recent Activity'
  );

  if (isCritical) {
    return {
      isLowMaintenance: true,
      severity: 'critical',
      headline: app.archived
        ? 'Archived project — consider an active replacement'
        : 'Stale maintenance detected — active alternatives recommended',
      summary:
        'This repository shows very low or halted maintenance activity. Review these actively maintained open-source alternatives before adopting it in new projects.',
      signals,
      daysSinceActivity,
    };
  }

  if (isLowMaintenance) {
    return {
      isLowMaintenance: true,
      severity: 'warning',
      headline: 'Low maintenance activity — explore well-maintained alternatives',
      summary:
        'Recent update cadence or health metrics indicate slower maintenance. Here are similar open-source projects with stronger active development.',
      signals,
      daysSinceActivity,
    };
  }

  return {
    isLowMaintenance: false,
    severity: 'healthy',
    headline: 'Well-maintained open-source alternatives',
    summary: `This project is actively maintained (Grade ${health.grade} · ${health.score}/100). Explore peer open-source tools in the same space for comparison.`,
    signals: [],
    daysSinceActivity,
  };
}

function tokenize(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return new Set(tokens);
}

function seedToStoreApp(seed: SuccessorFallbackSeed): StoreApp {
  const [owner, repo] = seed.id.split('/');
  const recentIso = new Date(Date.now() - 3 * DAY_MS).toISOString();
  return {
    id: seed.id,
    owner,
    repo,
    name: seed.name,
    tagline: seed.tagline,
    description: seed.tagline,
    category: seed.category,
    platforms: ['macos', 'windows', 'linux', 'web'],
    language: seed.language,
    license: seed.license,
    stars: seed.stars,
    forks: Math.round(seed.stars * 0.08),
    openIssues: Math.round(seed.stars * 0.008),
    latestVersion: seed.defaultBranch || 'main',
    updatedAt: recentIso,
    defaultBranch: seed.defaultBranch || 'main',
    coverImage: '',
  };
}

/**
 * Recommends similar, well-maintained open-source alternatives using:
 * 1. Explicit legacy/archived successor mappings (`CURATED_SUCCESSOR_MAP`)
 * 2. Proprietary-replacement peer groups (`OPEN_SOURCE_ALTERNATIVES`)
 * 3. Weighted catalog similarity heuristic across all 236 curated repos
 */
export function findCuratedAlternatives(
  app: StoreApp,
  topics: string[] = [],
  limit = 6
): {
  items: RepoAlternativeRecommendation[];
  mappingNote: string | null;
  hasDirectMapping: boolean;
} {
  const currentIdLower = app.id.toLowerCase();
  const byId = new Map<string, StoreApp>();
  for (const item of CURATED_APPS) {
    byId.set(item.id.toLowerCase(), item);
  }

  const results = new Map<string, RepoAlternativeRecommendation>();
  let mappingNote: string | null = null;
  let hasDirectMapping = false;

  // Layer 1A: Explicit Legacy/Successor Mapping
  const directEntry = CURATED_SUCCESSOR_MAP[currentIdLower];
  if (directEntry) {
    mappingNote = directEntry.note;
    hasDirectMapping = true;
    directEntry.alternatives.forEach((altRef, idx) => {
      const resolved =
        typeof altRef === 'string'
          ? byId.get(altRef.toLowerCase()) ?? null
          : byId.get(altRef.id.toLowerCase()) ?? seedToStoreApp(altRef);
      if (!resolved || resolved.id.toLowerCase() === currentIdLower || resolved.archived) {
        return;
      }
      const health = computeRepoHealth(resolved);
      if (health.score < 70) return;
      results.set(resolved.id.toLowerCase(), {
        app: resolved,
        health,
        source: 'curated-map',
        sourceLabel: 'Curated successor',
        reason: `Recommended modern replacement · Grade ${health.grade}`,
        matchScore: 140 - idx * 4 + health.score * 0.2,
      });
    });
  }

  // Layer 1B: Sibling peer groups from OPEN_SOURCE_ALTERNATIVES
  for (const group of OPEN_SOURCE_ALTERNATIVES) {
    const memberIds = group.replacementRepoIds.map((id) => id.toLowerCase());
    if (!memberIds.includes(currentIdLower)) continue;
    hasDirectMapping = true;
    for (const siblingId of memberIds) {
      if (siblingId === currentIdLower || results.has(siblingId)) continue;
      const sibling = byId.get(siblingId);
      if (!sibling || sibling.archived) continue;
      const health = computeRepoHealth(sibling);
      if (health.score < 72) continue;
      results.set(siblingId, {
        app: sibling,
        health,
        source: 'peer-group',
        sourceLabel: 'Peer alternative',
        reason: `Peer ${group.proprietaryDomain.toLowerCase()} replacement for ${group.proprietaryName}`,
        matchScore: 115 + health.score * 0.2,
      });
    }
  }

  // Layer 2: Semantic & taxonomy similarity heuristic across all curated repos
  const sourceTokens = tokenize(
    `${app.name} ${app.repo} ${app.tagline} ${app.description} ${topics.join(' ')}`
  );

  for (const candidate of CURATED_APPS) {
    const candKey = candidate.id.toLowerCase();
    if (candKey === currentIdLower || results.has(candKey) || candidate.archived) {
      continue;
    }

    const health = computeRepoHealth(candidate);
    // Strict well-maintained threshold for recommended alternatives
    if (health.score < 75) continue;

    let score = 0;
    const reasons: string[] = [];

    const sameCategory = candidate.category === app.category;
    if (sameCategory) {
      score += 28;
      reasons.push(candidate.category);
    }

    const candTokens = tokenize(
      `${candidate.name} ${candidate.repo} ${candidate.tagline} ${candidate.description}`
    );
    const sharedTokens: string[] = [];
    for (const tok of sourceTokens) {
      if (candTokens.has(tok)) sharedTokens.push(tok);
    }

    // If a direct curated successor mapping already exists, only append catalog
    // items that also share concrete domain keywords (avoid diluting exact successors).
    if (directEntry && sharedTokens.length === 0) {
      continue;
    }

    if (sharedTokens.length > 0) {
      score += Math.min(sharedTokens.length * 14, 48);
      reasons.push(`Matches ${sharedTokens.slice(0, 2).join(', ')}`);
    }

    if (
      app.language &&
      candidate.language &&
      app.language.toLowerCase() === candidate.language.toLowerCase()
    ) {
      score += 10;
      if (reasons.length < 2) reasons.push(`Same language (${candidate.language})`);
    }

    const sharedPlatforms = candidate.platforms.filter((p) => app.platforms.includes(p));
    if (sharedPlatforms.length > 0) {
      score += Math.min(sharedPlatforms.length * 2, 8);
    }

    // Require either shared topical tokens or same category with decent alignment
    if (sharedTokens.length === 0 && score < 36) continue;
    if (score < 28) continue;

    // Health & adoption quality weighting
    score += Math.round(health.score * 0.16);
    score += Math.min(Math.round(Math.log10(Math.max(candidate.stars, 10)) * 2), 10);

    results.set(candKey, {
      app: candidate,
      health,
      source: 'catalog-heuristic',
      sourceLabel: 'Catalog match',
      reason: reasons.slice(0, 2).join(' · ') || `Active in ${candidate.category}`,
      matchScore: score,
    });
  }

  const sorted = Array.from(results.values())
    .sort((a, b) => b.matchScore - a.matchScore || b.health.score - a.health.score || b.app.stars - a.app.stars)
    .slice(0, limit);

  return {
    items: sorted,
    mappingNote,
    hasDirectMapping,
  };
}

/**
 * Builds a focused GitHub repository search query to discover actively maintained,
 * non-archived open-source alternatives pushed within the last 6 months.
 */
export function buildActiveAlternativesSearchQuery(
  app: StoreApp,
  topics: string[] = []
): string {
  const sixMonthsAgo = new Date(Date.now() - 180 * DAY_MS).toISOString().slice(0, 10);
  const cleanTopics = topics
    .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''))
    .filter((t) => t.length >= 2 && t.length <= 28 && t !== app.repo.toLowerCase());

  const parts: string[] = [];

  if (cleanTopics.length >= 2) {
    parts.push(`topic:${cleanTopics[0]}`, `topic:${cleanTopics[1]}`);
  } else if (cleanTopics.length === 1) {
    parts.push(`topic:${cleanTopics[0]}`);
    const descTerms = Array.from(tokenize(app.description || app.tagline)).slice(0, 2);
    if (descTerms.length > 0) parts.push(...descTerms);
  } else {
    const terms = Array.from(
      tokenize(`${app.description || app.tagline} ${app.category}`)
    ).slice(0, 3);
    if (terms.length > 0) {
      parts.push(...terms);
    } else {
      parts.push(app.repo.replace(/[^a-zA-Z0-9-]/g, ' '));
    }
  }

  parts.push('archived:false', `pushed:>=${sixMonthsAgo}`, 'stars:>=150');

  return parts.join(' ').trim().slice(0, 195);
}

/**
 * Live GitHub search heuristic to find actively maintained open-source alternatives
 * beyond the curated catalog, strictly filtering out archived and stale projects.
 */
export async function fetchLiveActiveAlternatives(
  app: StoreApp,
  topics: string[] = [],
  excludeIds: Set<string> = new Set(),
  limit = 6
): Promise<{ items: RepoAlternativeRecommendation[]; queryUsed: string }> {
  const queryUsed = buildActiveAlternativesSearchQuery(app, topics);
  const langFilter =
    topics.length === 0 &&
    app.language &&
    app.language !== 'Multi-language' &&
    /^[a-zA-Z0-9+#.-]{1,24}$/.test(app.language)
      ? app.language
      : undefined;

  const response = await searchGitHubRepos(queryUsed, 'stars', 1, {
    language: langFilter,
  });

  const currentLower = app.id.toLowerCase();
  const candidates: RepoAlternativeRecommendation[] = [];

  for (const raw of response.items || []) {
    const fullLower = raw.full_name.toLowerCase();
    if (fullLower === currentLower || excludeIds.has(fullLower)) continue;
    if (raw.archived) continue;

    const mapped = mapGitHubRepoToStoreApp(raw);
    const daysSincePush = getDaysSince(raw.pushed_at || raw.updated_at);
    if (daysSincePush !== null && daysSincePush > 180) continue;

    const health = computeRepoHealth(mapped, {
      hasLicense: Boolean(raw.license?.spdx_id && raw.license.spdx_id !== 'NOASSERTION'),
    });
    if (health.score < 70) continue;

    const sharedTopics = (raw.topics || []).filter((t) =>
      topics.some((src) => src.toLowerCase() === t.toLowerCase())
    );

    const reason =
      sharedTopics.length > 0
        ? `Active GitHub alternative · Matches #${sharedTopics.slice(0, 2).join(', #')}`
        : `Active ${mapped.language} alternative · Updated ${formatRelativeDate(mapped.updatedAt)}`;

    candidates.push({
      app: mapped,
      health,
      source: 'github-search',
      sourceLabel: 'Live GitHub search',
      reason,
      matchScore: health.score + Math.min(Math.round(Math.log10(Math.max(mapped.stars, 10)) * 5), 25),
    });

    if (candidates.length >= limit) break;
  }

  return {
    items: candidates.sort(
      (a, b) => b.health.score - a.health.score || b.app.stars - a.app.stars
    ),
    queryUsed,
  };
}
