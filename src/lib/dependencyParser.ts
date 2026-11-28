import type {
  DependencyGroup,
  DependencyRiskLevel,
  ParsedDependencyItem,
  ParsedDependencyManifest,
  StackHighlight,
} from '../types/store';

export const MAX_MANIFEST_BYTES = 512 * 1024;
export const MAX_DEPENDENCIES_PER_MANIFEST = 250;

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const LEGACY_NPM_PACKAGES: Record<string, { level: DependencyRiskLevel; note: string }> = {
  request: {
    level: 'warning',
    note: 'Deprecated HTTP client — consider native fetch, undici, or axios',
  },
  'request-promise': {
    level: 'warning',
    note: 'Deprecated wrapper around request',
  },
  'request-promise-native': {
    level: 'warning',
    note: 'Deprecated wrapper around request',
  },
  'node-sass': {
    level: 'warning',
    note: 'Deprecated native binding — migrate to Dart sass',
  },
  tslint: {
    level: 'caution',
    note: 'Deprecated linter — superseded by ESLint + typescript-eslint',
  },
  moment: {
    level: 'caution',
    note: 'Legacy maintenance mode — consider date-fns, dayjs, or Temporal',
  },
  'crypto-js': {
    level: 'warning',
    note: 'Discontinued package — prefer Web Crypto API or node:crypto',
  },
  faker: {
    level: 'warning',
    note: 'Unmaintained original package — use @faker-js/faker',
  },
  'node-uuid': {
    level: 'caution',
    note: 'Deprecated — use uuid or crypto.randomUUID()',
  },
  'uglify-js': {
    level: 'caution',
    note: 'Legacy minifier — consider terser or esbuild',
  },
  'left-pad': {
    level: 'caution',
    note: 'Deprecated — use String.prototype.padStart()',
  },
  'event-stream': {
    level: 'warning',
    note: 'Historical supply-chain incident — verify version & lockfile',
  },
  colors: {
    level: 'caution',
    note: 'Verify pinned version — prefer picocolors or chalk',
  },
  lodash: {
    level: 'ok',
    note: '',
  },
};

const LEGACY_PYPI_PACKAGES: Record<string, { level: DependencyRiskLevel; note: string }> = {
  pycrypto: {
    level: 'warning',
    note: 'Unmaintained with known CVEs — migrate to cryptography or pycryptodome',
  },
  nose: {
    level: 'caution',
    note: 'Unmaintained test runner — migrate to pytest',
  },
  'python-jose': {
    level: 'caution',
    note: 'Slow maintenance — consider PyJWT or joserfc',
  },
  mock: {
    level: 'caution',
    note: 'Legacy backport — use stdlib unittest.mock',
  },
  futures: {
    level: 'caution',
    note: 'Python 2 backport — use stdlib concurrent.futures',
  },
  'django-rest-swagger': {
    level: 'warning',
    note: 'Deprecated — consider drf-spectacular',
  },
};

const STACK_CATALOG: Record<
  string,
  { label: string; category: StackHighlight['category'] }
> = {
  // JS / TS Frameworks & UI
  react: { label: 'React', category: 'Framework' },
  next: { label: 'Next.js', category: 'Framework' },
  vue: { label: 'Vue', category: 'Framework' },
  nuxt: { label: 'Nuxt', category: 'Framework' },
  svelte: { label: 'Svelte', category: 'Framework' },
  '@sveltejs/kit': { label: 'SvelteKit', category: 'Framework' },
  astro: { label: 'Astro', category: 'Framework' },
  'solid-js': { label: 'SolidJS', category: 'Framework' },
  '@angular/core': { label: 'Angular', category: 'Framework' },
  electron: { label: 'Electron', category: 'Framework' },
  '@tauri-apps/api': { label: 'Tauri', category: 'Framework' },
  tailwindcss: { label: 'Tailwind CSS', category: 'UI' },
  '@radix-ui/react-dialog': { label: 'Radix UI', category: 'UI' },
  'framer-motion': { label: 'Framer Motion', category: 'UI' },
  three: { label: 'Three.js', category: 'UI' },
  recharts: { label: 'Recharts', category: 'UI' },
  // JS / TS Backend & Data
  express: { label: 'Express', category: 'Backend' },
  fastify: { label: 'Fastify', category: 'Backend' },
  hono: { label: 'Hono', category: 'Backend' },
  '@nestjs/core': { label: 'NestJS', category: 'Backend' },
  prisma: { label: 'Prisma', category: 'Data' },
  '@prisma/client': { label: 'Prisma', category: 'Data' },
  'drizzle-orm': { label: 'Drizzle ORM', category: 'Data' },
  mongoose: { label: 'Mongoose', category: 'Data' },
  pg: { label: 'PostgreSQL', category: 'Data' },
  redis: { label: 'Redis', category: 'Data' },
  ioredis: { label: 'Redis', category: 'Data' },
  firebase: { label: 'Firebase', category: 'Backend' },
  '@supabase/supabase-js': { label: 'Supabase', category: 'Backend' },
  graphql: { label: 'GraphQL', category: 'Backend' },
  zod: { label: 'Zod', category: 'Tooling' },
  // JS / TS Build & Test
  typescript: { label: 'TypeScript', category: 'Tooling' },
  vite: { label: 'Vite', category: 'Tooling' },
  webpack: { label: 'Webpack', category: 'Tooling' },
  esbuild: { label: 'esbuild', category: 'Tooling' },
  vitest: { label: 'Vitest', category: 'Testing' },
  jest: { label: 'Jest', category: 'Testing' },
  playwright: { label: 'Playwright', category: 'Testing' },
  '@playwright/test': { label: 'Playwright', category: 'Testing' },
  // JS / TS AI
  openai: { label: 'OpenAI SDK', category: 'AI / ML' },
  '@anthropic-ai/sdk': { label: 'Anthropic SDK', category: 'AI / ML' },
  '@google/genai': { label: 'Google GenAI', category: 'AI / ML' },
  langchain: { label: 'LangChain', category: 'AI / ML' },
  ai: { label: 'Vercel AI SDK', category: 'AI / ML' },
  // Python Frameworks, AI & Data
  django: { label: 'Django', category: 'Framework' },
  flask: { label: 'Flask', category: 'Framework' },
  fastapi: { label: 'FastAPI', category: 'Framework' },
  starlette: { label: 'Starlette', category: 'Backend' },
  uvicorn: { label: 'Uvicorn', category: 'Backend' },
  celery: { label: 'Celery', category: 'Backend' },
  sqlalchemy: { label: 'SQLAlchemy', category: 'Data' },
  pydantic: { label: 'Pydantic', category: 'Tooling' },
  torch: { label: 'PyTorch', category: 'AI / ML' },
  tensorflow: { label: 'TensorFlow', category: 'AI / ML' },
  transformers: { label: 'Transformers', category: 'AI / ML' },
  diffusers: { label: 'Diffusers', category: 'AI / ML' },
  'scikit-learn': { label: 'scikit-learn', category: 'AI / ML' },
  numpy: { label: 'NumPy', category: 'Data' },
  pandas: { label: 'Pandas', category: 'Data' },
  polars: { label: 'Polars', category: 'Data' },
  scipy: { label: 'SciPy', category: 'Data' },
  matplotlib: { label: 'Matplotlib', category: 'UI' },
  streamlit: { label: 'Streamlit', category: 'Framework' },
  gradio: { label: 'Gradio', category: 'Framework' },
  pytest: { label: 'pytest', category: 'Testing' },
  httpx: { label: 'HTTPX', category: 'Backend' },
  requests: { label: 'Requests', category: 'Backend' },
  cryptography: { label: 'Cryptography', category: 'Security' },
};

function buildNpmRegistryUrl(name: string): string {
  const safeName = name
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `https://www.npmjs.com/package/${safeName}`;
}

function buildPypiRegistryUrl(name: string): string {
  return `https://pypi.org/project/${encodeURIComponent(name)}/`;
}

function assessNpmDependency(
  name: string,
  rawSpec: string
): {
  specStatus: ParsedDependencyItem['specStatus'];
  riskLevel: DependencyRiskLevel;
  riskNote: string | null;
} {
  const spec = rawSpec.trim();
  const lowerSpec = spec.toLowerCase();
  const lowerName = name.toLowerCase();

  const legacy = LEGACY_NPM_PACKAGES[lowerName];
  if (legacy && legacy.note) {
    return {
      specStatus: 'legacy',
      riskLevel: legacy.level,
      riskNote: legacy.note,
    };
  }

  if (
    lowerSpec.startsWith('http://') ||
    lowerSpec.startsWith('https://') ||
    lowerSpec.startsWith('git+') ||
    lowerSpec.startsWith('git://') ||
    lowerSpec.startsWith('github:') ||
    lowerSpec.startsWith('gitlab:') ||
    lowerSpec.startsWith('bitbucket:') ||
    lowerSpec.startsWith('file:') ||
    lowerSpec.startsWith('link:')
  ) {
    return {
      specStatus: 'vcs-url',
      riskLevel: lowerSpec.startsWith('http://') ? 'warning' : 'caution',
      riskNote: lowerSpec.startsWith('http://')
        ? 'Insecure HTTP dependency URL — verify integrity and switch to HTTPS or registry'
        : 'Direct VCS/URL source — bypasses registry immutability checks',
    };
  }

  if (
    !spec ||
    spec === '*' ||
    lowerSpec === 'latest' ||
    lowerSpec === 'next' ||
    lowerSpec === 'canary' ||
    lowerSpec === 'x' ||
    lowerSpec === 'x.x.x'
  ) {
    return {
      specStatus: 'unpinned',
      riskLevel: 'warning',
      riskNote: 'Unpinned version — may pull unexpected breaking or unreviewed releases',
    };
  }

  if (/(?:^|\s)>=?\s*\d/.test(spec) && !spec.includes('<') && !spec.includes(' - ')) {
    return {
      specStatus: 'broad-range',
      riskLevel: 'caution',
      riskNote: 'Unbounded upper version range — could cross major breaking releases',
    };
  }

  if (/(?:alpha|beta|rc|canary|nightly|dev|next|experimental)\b/i.test(spec)) {
    return {
      specStatus: 'prerelease',
      riskLevel: 'caution',
      riskNote: 'Pre-release version — APIs or stability may change before GA',
    };
  }

  if (lowerSpec.startsWith('workspace:') || lowerSpec.startsWith('catalog:')) {
    return {
      specStatus: 'workspace',
      riskLevel: 'ok',
      riskNote: 'Internal monorepo workspace package',
    };
  }

  if (/^v?\d+\.\d+\.\d+$/.test(spec)) {
    return {
      specStatus: 'exact',
      riskLevel: 'ok',
      riskNote: null,
    };
  }

  return {
    specStatus: 'semver-range',
    riskLevel: 'ok',
    riskNote: null,
  };
}

function assessPythonDependency(
  name: string,
  rawSpec: string,
  isVcsOrUrl: boolean
): {
  specStatus: ParsedDependencyItem['specStatus'];
  riskLevel: DependencyRiskLevel;
  riskNote: string | null;
} {
  const spec = rawSpec.trim();
  const lowerSpec = spec.toLowerCase();
  const lowerName = name.toLowerCase().replace(/_/g, '-');

  const legacy = LEGACY_PYPI_PACKAGES[lowerName];
  if (legacy && legacy.note) {
    return {
      specStatus: 'legacy',
      riskLevel: legacy.level,
      riskNote: legacy.note,
    };
  }

  if (isVcsOrUrl) {
    const insecureHttp = lowerSpec.includes('http://');
    return {
      specStatus: 'vcs-url',
      riskLevel: insecureHttp ? 'warning' : 'caution',
      riskNote: insecureHttp
        ? 'Insecure HTTP URL install — prefer HTTPS or pinned PyPI release'
        : 'Direct VCS/URL requirement — verify commit hash and upstream source',
    };
  }

  if (!spec || spec === '*') {
    return {
      specStatus: 'unpinned',
      riskLevel: 'warning',
      riskNote: 'Unpinned requirement — installs arbitrary latest PyPI version',
    };
  }

  if (/(?:a\d+|b\d+|rc\d+|\.dev\d+|alpha|beta)/i.test(spec)) {
    return {
      specStatus: 'prerelease',
      riskLevel: 'caution',
      riskNote: 'Pre-release specifier — may change before stable release',
    };
  }

  if (spec.includes('==') || spec.includes('===')) {
    return {
      specStatus: 'exact',
      riskLevel: 'ok',
      riskNote: null,
    };
  }

  if ((spec.includes('>=') || spec.includes('>')) && !spec.includes('<') && !spec.includes('~=')) {
    return {
      specStatus: 'broad-range',
      riskLevel: 'caution',
      riskNote: 'No upper version cap — major upgrades could introduce breaking changes',
    };
  }

  return {
    specStatus: 'semver-range',
    riskLevel: 'ok',
    riskNote: null,
  };
}

function buildRiskSignals(deps: ParsedDependencyItem[]): ParsedDependencyManifest['riskSignals'] {
  const counts = {
    unpinned: 0,
    vcsUrl: 0,
    legacy: 0,
    broadRange: 0,
    prerelease: 0,
  };

  for (const dep of deps) {
    if (dep.specStatus === 'unpinned') counts.unpinned += 1;
    else if (dep.specStatus === 'vcs-url') counts.vcsUrl += 1;
    else if (dep.specStatus === 'legacy') counts.legacy += 1;
    else if (dep.specStatus === 'broad-range') counts.broadRange += 1;
    else if (dep.specStatus === 'prerelease') counts.prerelease += 1;
  }

  const signals: ParsedDependencyManifest['riskSignals'] = [];
  if (counts.legacy > 0) {
    signals.push({
      id: 'legacy',
      level: 'warning',
      label: `${counts.legacy} deprecated or legacy ${counts.legacy === 1 ? 'package' : 'packages'}`,
      detail: 'Flagged for known deprecation or maintenance risks.',
    });
  }
  if (counts.unpinned > 0) {
    signals.push({
      id: 'unpinned',
      level: 'warning',
      label: `${counts.unpinned} unpinned ${counts.unpinned === 1 ? 'version' : 'versions'}`,
      detail: 'Wildcard or unconstrained specs can drift across installs.',
    });
  }
  if (counts.vcsUrl > 0) {
    signals.push({
      id: 'vcs-url',
      level: 'caution',
      label: `${counts.vcsUrl} direct VCS or URL ${counts.vcsUrl === 1 ? 'source' : 'sources'}`,
      detail: 'Installed outside standard registry immutability guarantees.',
    });
  }
  if (counts.broadRange > 0) {
    signals.push({
      id: 'broad-range',
      level: 'caution',
      label: `${counts.broadRange} unbounded >= ${counts.broadRange === 1 ? 'range' : 'ranges'}`,
      detail: 'No upper major-version cap specified in manifest.',
    });
  }
  if (counts.prerelease > 0) {
    signals.push({
      id: 'prerelease',
      level: 'caution',
      label: `${counts.prerelease} pre-release ${counts.prerelease === 1 ? 'dependency' : 'dependencies'}`,
      detail: 'Relies on alpha, beta, or release-candidate builds.',
    });
  }

  return signals;
}

export function parsePackageJsonManifest(
  rawText: string,
  meta: { path?: string; htmlUrl: string }
): ParsedDependencyManifest | null {
  if (!rawText || rawText.length > MAX_MANIFEST_BYTES) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const pkg = parsed as Record<string, unknown>;
  const groups: { key: string; group: DependencyGroup }[] = [
    { key: 'dependencies', group: 'runtime' },
    { key: 'devDependencies', group: 'dev' },
    { key: 'peerDependencies', group: 'peer' },
    { key: 'optionalDependencies', group: 'optional' },
  ];

  const allDeps: ParsedDependencyItem[] = [];
  const counts = {
    total: 0,
    runtime: 0,
    dev: 0,
    peer: 0,
    optional: 0,
    pinned: 0,
    attention: 0,
  };

  for (const { key, group } of groups) {
    if (!Object.prototype.hasOwnProperty.call(pkg, key)) continue;
    const section = pkg[key];
    if (!section || typeof section !== 'object' || Array.isArray(section)) continue;

    for (const [depName, depVersion] of Object.entries(section as Record<string, unknown>)) {
      if (BLOCKED_KEYS.has(depName)) continue;
      if (typeof depVersion !== 'string') continue;
      const cleanName = depName.trim().slice(0, 120);
      const cleanSpec = depVersion.trim().slice(0, 160);
      if (!cleanName) continue;

      const assessment = assessNpmDependency(cleanName, cleanSpec);
      counts.total += 1;
      counts[group] += 1;
      if (assessment.specStatus === 'exact' || assessment.specStatus === 'semver-range' || assessment.specStatus === 'workspace') {
        counts.pinned += 1;
      }
      if (assessment.riskLevel !== 'ok') {
        counts.attention += 1;
      }

      allDeps.push({
        name: cleanName,
        spec: cleanSpec || '*',
        group,
        ecosystem: 'npm',
        registryUrl: buildNpmRegistryUrl(cleanName),
        specStatus: assessment.specStatus,
        riskLevel: assessment.riskLevel,
        riskNote: assessment.riskNote,
      });
    }
  }

  // Sort: runtime first, then warning/caution items first within each group, then alphabetical
  const groupRank: Record<DependencyGroup, number> = {
    runtime: 0,
    peer: 1,
    optional: 2,
    dev: 3,
  };
  const riskRank: Record<DependencyRiskLevel, number> = {
    warning: 0,
    caution: 1,
    ok: 2,
  };
  allDeps.sort(
    (a, b) =>
      groupRank[a.group] - groupRank[b.group] ||
      riskRank[a.riskLevel] - riskRank[b.riskLevel] ||
      a.name.localeCompare(b.name)
  );

  const truncated = allDeps.length > MAX_DEPENDENCIES_PER_MANIFEST;
  const limitedDeps = allDeps.slice(0, MAX_DEPENDENCIES_PER_MANIFEST);

  const engines: Record<string, string> = {};
  if (pkg.engines && typeof pkg.engines === 'object' && !Array.isArray(pkg.engines)) {
    for (const [k, v] of Object.entries(pkg.engines as Record<string, unknown>)) {
      if (!BLOCKED_KEYS.has(k) && typeof v === 'string' && v.trim()) {
        engines[k.slice(0, 32)] = v.trim().slice(0, 64);
      }
    }
  }

  const scriptsCount =
    pkg.scripts && typeof pkg.scripts === 'object' && !Array.isArray(pkg.scripts)
      ? Object.keys(pkg.scripts as Record<string, unknown>).length
      : 0;

  return {
    fileName: 'package.json',
    path: meta.path || 'package.json',
    ecosystem: 'npm',
    htmlUrl: meta.htmlUrl,
    meta: {
      packageName: typeof pkg.name === 'string' ? pkg.name.trim().slice(0, 120) : undefined,
      packageVersion: typeof pkg.version === 'string' ? pkg.version.trim().slice(0, 48) : undefined,
      packageManager:
        typeof pkg.packageManager === 'string'
          ? pkg.packageManager.trim().slice(0, 64)
          : undefined,
      engines: Object.keys(engines).length > 0 ? engines : undefined,
      hasWorkspaces: Boolean(pkg.workspaces),
      scriptsCount,
    },
    counts,
    truncated,
    riskSignals: buildRiskSignals(allDeps),
    dependencies: limitedDeps,
  };
}

function stripInlinePythonComment(line: string): string {
  // Comments in requirements.txt are preceded by whitespace (or start of line) so URLs with #egg= remain intact
  const trimmed = line.trim();
  if (trimmed.startsWith('#')) return '';
  const match = /\s+#/.exec(trimmed);
  return match ? trimmed.slice(0, match.index).trim() : trimmed;
}

export function parseRequirementsTxtManifest(
  rawText: string,
  meta: { path?: string; htmlUrl: string }
): ParsedDependencyManifest | null {
  if (!rawText || rawText.length > MAX_MANIFEST_BYTES) {
    return null;
  }

  // Rejoin escaped multiline entries cleanly
  const normalizedLines: string[] = [];
  let buffer = '';
  for (const rawLine of rawText.split(/\r?\n/)) {
    const cleaned = stripInlinePythonComment(rawLine);
    if (!cleaned) {
      if (buffer) {
        normalizedLines.push(buffer.trim());
        buffer = '';
      }
      continue;
    }
    if (cleaned.endsWith('\\')) {
      buffer += `${cleaned.slice(0, -1).trim()} `;
    } else {
      normalizedLines.push(`${buffer}${cleaned}`.trim());
      buffer = '';
    }
  }
  if (buffer.trim()) {
    normalizedLines.push(buffer.trim());
  }

  const allDeps: ParsedDependencyItem[] = [];
  const referencedFiles: string[] = [];
  const seen = new Set<string>();
  const counts = {
    total: 0,
    runtime: 0,
    dev: 0,
    peer: 0,
    optional: 0,
    pinned: 0,
    attention: 0,
  };

  for (const line of normalizedLines) {
    // Capture referenced requirement files (-r other.txt / --requirement other.txt)
    const refMatch = /^(?:-r|--requirement|-c|--constraint)\s+(.+)$/i.exec(line);
    if (refMatch) {
      const refPath = refMatch[1].trim().slice(0, 120);
      if (refPath && referencedFiles.length < 10) {
        referencedFiles.push(refPath);
      }
      continue;
    }

    // Skip pip configuration flags (--index-url, --extra-index-url, --trusted-host, -f, etc.)
    if (
      /^(?:--index-url|--extra-index-url|-i|--find-links|-f|--trusted-host|--no-binary|--only-binary|--prefer-binary|--pre|--require-hashes|--use-feature)\b/i.test(
        line
      )
    ) {
      continue;
    }

    // Strip trailing --hash=... / --install-option=... tokens
    const withoutFlags = line.replace(/\s+--[a-z-]+(?:=|\s+)\S+/gi, '').trim();
    if (!withoutFlags) continue;

    // Handle editable (-e) or direct VCS / URL requirements
    const isEditable = /^(?:-e|--editable)\s+/i.test(withoutFlags);
    const body = isEditable ? withoutFlags.replace(/^(?:-e|--editable)\s+/i, '').trim() : withoutFlags;
    if (!body || body === '.' || body.startsWith('./') || body.startsWith('../')) {
      continue;
    }

    // Split optional environment markers (`; python_version < "3.11"`)
    const markerIdx = body.indexOf(';');
    const reqCore = (markerIdx >= 0 ? body.slice(0, markerIdx) : body).trim();
    const envMarker = markerIdx >= 0 ? body.slice(markerIdx + 1).trim().slice(0, 80) : '';

    let name = '';
    let spec = '';
    let isVcsOrUrl = false;

    // PEP 508 direct URL: `pkg @ https://...` or `pkg[extra] @ git+https://...`
    const atIdx = reqCore.indexOf(' @ ');
    if (atIdx > 0) {
      const left = reqCore.slice(0, atIdx).trim();
      const right = reqCore.slice(atIdx + 3).trim();
      name = left.replace(/\[[^\]]*\]/g, '').trim();
      spec = right.slice(0, 140);
      isVcsOrUrl = true;
    } else if (/^(?:git\+|hg\+|svn\+|bzr\+|https?:\/\/)/i.test(reqCore)) {
      isVcsOrUrl = true;
      const eggMatch = /#egg=([A-Za-z0-9_.-]+)/i.exec(reqCore);
      if (eggMatch) {
        name = eggMatch[1];
      } else {
        const lastSeg = reqCore.split('/').filter(Boolean).pop() ?? 'vcs-package';
        name = lastSeg.replace(/\.git(?:@.*)?$/i, '').replace(/[^A-Za-z0-9_.-]/g, '') || 'vcs-package';
      }
      spec = reqCore.slice(0, 140);
    } else {
      // Standard PEP 508 package name + optional [extras] + optional version specifier
      const stdMatch = /^([A-Za-z0-9][A-Za-z0-9._-]{0,119})(?:\[[^\]]*\])?\s*(.*)$/.exec(reqCore);
      if (!stdMatch) continue;
      name = stdMatch[1].trim();
      spec = stdMatch[2].trim().slice(0, 140);
    }

    if (!name) continue;
    const dedupeKey = name.toLowerCase().replace(/_/g, '-');
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const assessment = assessPythonDependency(name, spec, isVcsOrUrl);
    counts.total += 1;
    counts.runtime += 1;
    if (assessment.specStatus === 'exact' || assessment.specStatus === 'semver-range') {
      counts.pinned += 1;
    }
    if (assessment.riskLevel !== 'ok') {
      counts.attention += 1;
    }

    const displaySpec = spec || (envMarker ? `* (${envMarker})` : 'unpinned');
    allDeps.push({
      name,
      spec: displaySpec,
      group: 'runtime',
      ecosystem: 'pypi',
      registryUrl: buildPypiRegistryUrl(name),
      specStatus: assessment.specStatus,
      riskLevel: assessment.riskLevel,
      riskNote: assessment.riskNote,
    });
  }

  if (allDeps.length === 0 && referencedFiles.length === 0) {
    return null;
  }

  const riskRank: Record<DependencyRiskLevel, number> = {
    warning: 0,
    caution: 1,
    ok: 2,
  };
  allDeps.sort(
    (a, b) => riskRank[a.riskLevel] - riskRank[b.riskLevel] || a.name.localeCompare(b.name)
  );

  const truncated = allDeps.length > MAX_DEPENDENCIES_PER_MANIFEST;
  return {
    fileName: 'requirements.txt',
    path: meta.path || 'requirements.txt',
    ecosystem: 'pypi',
    htmlUrl: meta.htmlUrl,
    meta: {
      referencedFiles: referencedFiles.length > 0 ? referencedFiles : undefined,
    },
    counts,
    truncated,
    riskSignals: buildRiskSignals(allDeps),
    dependencies: allDeps.slice(0, MAX_DEPENDENCIES_PER_MANIFEST),
  };
}

export function extractStackHighlights(
  manifests: ParsedDependencyManifest[]
): StackHighlight[] {
  const highlights: StackHighlight[] = [];
  const seenLabels = new Set<string>();

  for (const manifest of manifests) {
    for (const dep of manifest.dependencies) {
      const normalized = dep.name.toLowerCase().replace(/_/g, '-');
      const match = STACK_CATALOG[dep.name.toLowerCase()] ?? STACK_CATALOG[normalized];
      if (!match || seenLabels.has(match.label)) continue;
      seenLabels.add(match.label);
      highlights.push({
        label: match.label,
        category: match.category,
        packageName: dep.name,
      });
      if (highlights.length >= 10) return highlights;
    }
  }

  return highlights;
}
