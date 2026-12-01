import { CATEGORY_COVERS, CURATED_APPS, STORE_CATEGORIES } from '../data/curatedApps';
import type { StoreApp, StoreCategory } from '../types/store';

export type ConcreteCategory = Exclude<StoreCategory, 'All Apps'>;

export interface CategoryMeta {
  slug: string;
  name: ConcreteCategory;
  shortSummary: string;
  description: string;
  coverImage: string;
  relatedSlugs: string[];
}

export function toCategorySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const CATEGORY_COPY: Record<
  ConcreteCategory,
  { shortSummary: string; description: string; related: ConcreteCategory[] }
> = {
  'Developer Tools': {
    shortSummary: 'Code editors, API clients, Git workflows, and local developer utilities.',
    description:
      'High-craft open-source editors, debuggers, API clients, and engineering utilities built to speed up everyday software development.',
    related: ['CLI & Systems', 'Web & UI Frameworks', 'DevOps & Cloud'],
  },
  'Desktop Apps': {
    shortSummary: 'Native cross-platform desktop applications for productivity and notes.',
    description:
      'Polished, privacy-respecting desktop software for macOS, Windows, and Linux with verified GitHub release installers.',
    related: ['Creative & Media', 'Developer Tools', 'Security & Privacy'],
  },
  'AI & Local ML': {
    shortSummary: 'Local LLM runtimes, inference engines, and open-weight AI workstations.',
    description:
      'Run open-weight language, vision, and audio models privately on your own hardware without proprietary API lock-in.',
    related: ['Automation & AI Agents', 'Data Science & Engineering', 'Developer Tools'],
  },
  'Automation & AI Agents': {
    shortSummary: 'Workflow automation engines, agent orchestrators, and low-code pipelines.',
    description:
      'Self-hostable automation platforms, agentic frameworks, and event-driven pipelines connecting APIs and models.',
    related: ['AI & Local ML', 'Self-Hosted', 'DevOps & Cloud'],
  },
  'Web & UI Frameworks': {
    shortSummary: 'Modern frontend frameworks, component libraries, and full-stack web kits.',
    description:
      'Production-proven JavaScript, TypeScript, and CSS frameworks for building fast, accessible web applications.',
    related: ['Developer Tools', 'Mobile & Cross-Platform', 'Databases & Backend'],
  },
  'Mobile & Cross-Platform': {
    shortSummary: 'Cross-platform mobile SDKs, hybrid runtimes, and native app frameworks.',
    description:
      'Open-source toolkits for shipping fast iOS, Android, desktop, and web applications from unified codebases.',
    related: ['Web & UI Frameworks', 'Desktop Apps', 'Game Dev & 3D Graphics'],
  },
  'Data Science & Engineering': {
    shortSummary: 'Notebooks, analytics engines, ETL pipelines, and visualization tools.',
    description:
      'Open-source columnar query engines, reproducible notebooks, and high-throughput data transformation frameworks.',
    related: ['AI & Local ML', 'Databases & Backend', 'CLI & Systems'],
  },
  'Databases & Backend': {
    shortSummary: 'SQL/NoSQL engines, BaaS platforms, auth servers, and API backends.',
    description:
      'Reliable open-source databases, real-time backends, and scalable server frameworks powering production workloads.',
    related: ['DevOps & Cloud', 'Self-Hosted', 'Data Science & Engineering'],
  },
  'Game Dev & 3D Graphics': {
    shortSummary: 'Game engines, 3D modeling suites, shaders, and real-time rendering tools.',
    description:
      'Community-driven 2D/3D engines and graphics pipelines with permissive licensing and zero royalty restrictions.',
    related: ['Creative & Media', 'Mobile & Cross-Platform', 'Desktop Apps'],
  },
  'Creative & Media': {
    shortSummary: 'Video editors, streaming studios, audio DAWs, and design software.',
    description:
      'Studio-grade open-source media creation tools for broadcasting, illustration, photography, and post-production.',
    related: ['Desktop Apps', 'Game Dev & 3D Graphics', 'Self-Hosted'],
  },
  'CLI & Systems': {
    shortSummary: 'Fast terminal tools, shells, package managers, and Rust/Go utilities.',
    description:
      'Blazing-fast command-line tools and systems utilities engineered in Rust, Go, Zig, and C for modern terminals.',
    related: ['Developer Tools', 'DevOps & Cloud', 'Security & Privacy'],
  },
  'Self-Hosted': {
    shortSummary: 'Private cloud replacements for storage, photos, collaboration, and media.',
    description:
      'Take control of your personal and team infrastructure with battle-tested self-hostable web applications.',
    related: ['Security & Privacy', 'Databases & Backend', 'Automation & AI Agents'],
  },
  'Security & Privacy': {
    shortSummary: 'Password managers, encryption tools, VPNs, and security scanners.',
    description:
      'Auditable open-source cryptography, credential vaults, network privacy tools, and vulnerability scanners.',
    related: ['Self-Hosted', 'CLI & Systems', 'DevOps & Cloud'],
  },
  'DevOps & Cloud': {
    shortSummary: 'Containers, orchestration, observability, and infrastructure-as-code.',
    description:
      'Cloud-native deployment platforms, container runtimes, monitoring stacks, and CI/CD automation tools.',
    related: ['Databases & Backend', 'CLI & Systems', 'Self-Hosted'],
  },
};

export const CATEGORY_CATALOG: CategoryMeta[] = STORE_CATEGORIES.filter(
  (c): c is ConcreteCategory => c !== 'All Apps'
).map((name) => {
  const copy = CATEGORY_COPY[name];
  return {
    slug: toCategorySlug(name),
    name,
    shortSummary: copy.shortSummary,
    description: copy.description,
    coverImage: CATEGORY_COVERS[name],
    relatedSlugs: copy.related.map((r) => toCategorySlug(r)),
  };
});

export function getCategoryBySlug(slug: string): CategoryMeta | null {
  const clean = slug.trim().toLowerCase();
  return CATEGORY_CATALOG.find((c) => c.slug === clean) ?? null;
}

export function getAppsForCategory(categoryName: ConcreteCategory): StoreApp[] {
  return CURATED_APPS.filter((app) => app.category === categoryName);
}

/**
 * Resolves a single-segment software slug like "zed", "obs-studio", or "zed-industries--zed"
 * against the curated application catalog.
 */
export function resolveAppBySlug(slug: string): StoreApp | null {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;

  // Support owner--repo format as well as bare repo or normalized app name
  const normalized = clean.replace(/--/g, '/');
  const exactId = CURATED_APPS.find((app) => app.id.toLowerCase() === normalized);
  if (exactId) return exactId;

  const byRepo = CURATED_APPS.find((app) => app.repo.toLowerCase() === clean);
  if (byRepo) return byRepo;

  const bySlugName = CURATED_APPS.find(
    (app) => toCategorySlug(app.name) === clean
  );
  return bySlugName ?? null;
}

export function buildAppSlug(app: Pick<StoreApp, 'owner' | 'repo'>): string {
  return `${encodeURIComponent(app.owner)}/${encodeURIComponent(app.repo)}`;
}
