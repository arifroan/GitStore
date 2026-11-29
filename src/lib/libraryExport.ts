import type { LibraryCollection, LibraryItem, RepoVisitRecord } from '../types/store';
import { formatCompactNumber } from './githubApi';

export interface LibraryExportOptions {
  items: LibraryItem[];
  collections: LibraryCollection[];
  scopeLabel: string;
  githubUsername?: string | null;
  includeAllCollections?: boolean;
  repoVisits?: Record<string, RepoVisitRecord>;
  exportedAt?: Date;
}

export interface LibraryJsonExportRepository extends LibraryItem {
  url: string;
  collectionName: string | null;
  collection: {
    id: string;
    name: string;
    color: LibraryCollection['color'];
    isPublic: boolean;
  } | null;
  lastVisitedAt: string | null;
  lastSeenReleaseTag: string | null;
  lastSeenReleasePublishedAt: string | null;
}

export interface LibraryJsonExportPayload {
  schemaVersion: 1;
  source: string;
  exportedAt: string;
  scope: string;
  username: string | null;
  counts: {
    repositories: number;
    collections: number;
    tagged: number;
    visited: number;
  };
  collections: LibraryCollection[];
  repositories: LibraryJsonExportRepository[];
}

function slugifySegment(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function getExportFileSlug(
  activeCollection: LibraryCollection | null,
  selectedFilter: string
): string {
  if (activeCollection) {
    return slugifySegment(activeCollection.name, 'collection');
  }
  if (selectedFilter === 'uncategorized') {
    return 'gitistore-uncategorized';
  }
  return 'gitistore';
}

export function buildExportFileBaseName(
  activeCollection: LibraryCollection | null,
  selectedFilter: string,
  now: Date = new Date()
): string {
  const slug = getExportFileSlug(activeCollection, selectedFilter);
  const dateStamp = now.toISOString().slice(0, 10);
  return `${slug}-library-${dateStamp}`;
}

function buildRepoUrl(owner: string, repo: string): string {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

function escapeMarkdownLinkText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
}

function escapeInlineCode(text: string): string {
  return text.replace(/`/g, "'");
}

function selectExportCollections(
  items: LibraryItem[],
  collections: LibraryCollection[],
  includeAllCollections: boolean
): LibraryCollection[] {
  if (includeAllCollections) {
    return collections;
  }
  const referencedIds = new Set(
    items
      .map((item) => item.collectionId)
      .filter((id): id is string => Boolean(id))
  );
  return collections.filter((col) => referencedIds.has(col.id));
}

export function buildLibraryJsonExport({
  items,
  collections,
  scopeLabel,
  githubUsername = null,
  includeAllCollections = false,
  repoVisits = {},
  exportedAt = new Date(),
}: LibraryExportOptions): string {
  const collectionMap = new Map(collections.map((col) => [col.id, col]));
  const exportedCollections = selectExportCollections(
    items,
    collections,
    includeAllCollections
  );

  let taggedCount = 0;
  let visitedCount = 0;

  const repositories: LibraryJsonExportRepository[] = items.map((item) => {
    const matchedCollection = item.collectionId
      ? collectionMap.get(item.collectionId) ?? null
      : null;
    const visitKey = (item.fullName || `${item.owner}/${item.repo}`).trim().toLowerCase();
    const visitRecord = repoVisits[visitKey] ?? null;
    const tags = item.tags ?? [];

    if (tags.length > 0) taggedCount += 1;
    if (visitRecord?.lastVisitedAt) visitedCount += 1;

    return {
      fullName: item.fullName,
      owner: item.owner,
      repo: item.repo,
      name: item.name,
      url: buildRepoUrl(item.owner, item.repo),
      description: item.description,
      category: item.category,
      language: item.language,
      stars: item.stars,
      defaultBranch: item.defaultBranch,
      ...(item.installCommand ? { installCommand: item.installCommand } : {}),
      collectionId: matchedCollection ? matchedCollection.id : null,
      collectionName: matchedCollection ? matchedCollection.name : null,
      collection: matchedCollection
        ? {
            id: matchedCollection.id,
            name: matchedCollection.name,
            color: matchedCollection.color,
            isPublic: Boolean(matchedCollection.isPublic),
          }
        : null,
      tags,
      pinned: Boolean(item.pinned),
      wishlisted: Boolean(item.wishlisted),
      ...(item.note ? { note: item.note } : {}),
      savedAt: item.savedAt,
      lastVisitedAt: visitRecord?.lastVisitedAt ?? null,
      lastSeenReleaseTag: visitRecord?.lastSeenReleaseTag ?? null,
      lastSeenReleasePublishedAt: visitRecord?.lastSeenReleasePublishedAt ?? null,
    };
  });

  const payload: LibraryJsonExportPayload = {
    schemaVersion: 1,
    source: 'GitiStore',
    exportedAt: exportedAt.toISOString(),
    scope: scopeLabel,
    username: githubUsername || null,
    counts: {
      repositories: items.length,
      collections: exportedCollections.length,
      tagged: taggedCount,
      visited: visitedCount,
    },
    collections: exportedCollections.map((col) => ({
      id: col.id,
      name: col.name,
      color: col.color,
      ...(col.description ? { description: col.description } : {}),
      isPublic: Boolean(col.isPublic),
      createdAt: col.createdAt,
      updatedAt: col.updatedAt,
    })),
    repositories,
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

function formatMarkdownItem(item: LibraryItem): string[] {
  const repoUrl = buildRepoUrl(item.owner, item.repo);
  const label = escapeMarkdownLinkText(item.fullName || `${item.owner}/${item.repo}`);
  const metaParts: string[] = [];

  if (item.language) {
    metaParts.push(item.language);
  }
  if (typeof item.stars === 'number' && item.stars > 0) {
    metaParts.push(`★ ${formatCompactNumber(item.stars)}`);
  }
  if (item.category) {
    metaParts.push(item.category);
  }

  const tagSegment =
    item.tags && item.tags.length > 0
      ? ` · ${item.tags.map((tag) => `\`#${escapeInlineCode(tag)}\``).join(' ')}`
      : '';

  const headlineMeta = metaParts.length > 0 ? ` — ${metaParts.join(' · ')}` : '';
  const lines: string[] = [`- **[${label}](${repoUrl})**${headlineMeta}${tagSegment}`];

  const cleanDescription = item.description?.replace(/\s+/g, ' ').trim();
  if (cleanDescription) {
    lines.push(`  ${cleanDescription}`);
  }

  const cleanInstall = item.installCommand?.trim();
  if (cleanInstall) {
    lines.push(`  - Install: \`${escapeInlineCode(cleanInstall)}\``);
  }

  const cleanNote = item.note?.trim();
  if (cleanNote) {
    const noteLines = cleanNote.split(/\r?\n/);
    lines.push(`  > Note: ${noteLines[0]}`);
    for (let i = 1; i < noteLines.length; i += 1) {
      lines.push(`  > ${noteLines[i]}`);
    }
  }

  return lines;
}

export function buildLibraryMarkdownExport({
  items,
  collections,
  scopeLabel,
  githubUsername = null,
  exportedAt = new Date(),
}: LibraryExportOptions): string {
  const dateStamp = exportedAt.toISOString().slice(0, 10);
  const title = githubUsername
    ? `# @${githubUsername}'s GitHub Library`
    : '# GitiStore Library';
  const repoCountLabel = `${items.length} ${items.length === 1 ? 'repository' : 'repositories'}`;

  const lines: string[] = [
    title,
    '',
    `> Exported from GitiStore on ${dateStamp} · ${repoCountLabel} · Scope: ${scopeLabel}`,
    '',
  ];

  const validCollectionIds = new Set(collections.map((c) => c.id));
  const groupedByCollection = new Map<string, LibraryItem[]>();
  const uncategorized: LibraryItem[] = [];

  for (const item of items) {
    if (item.collectionId && validCollectionIds.has(item.collectionId)) {
      const existing = groupedByCollection.get(item.collectionId) ?? [];
      existing.push(item);
      groupedByCollection.set(item.collectionId, existing);
    } else {
      uncategorized.push(item);
    }
  }

  let sectionsWritten = 0;

  for (const col of collections) {
    const colItems = groupedByCollection.get(col.id);
    if (!colItems || colItems.length === 0) continue;
    lines.push(`## ${col.name} (${colItems.length})`);
    lines.push('');
    for (const item of colItems) {
      lines.push(...formatMarkdownItem(item));
    }
    lines.push('');
    sectionsWritten += 1;
  }

  if (uncategorized.length > 0) {
    const heading =
      sectionsWritten === 0
        ? `## Saved Repositories (${uncategorized.length})`
        : `## Uncategorized (${uncategorized.length})`;
    lines.push(heading);
    lines.push('');
    for (const item of uncategorized) {
      lines.push(...formatMarkdownItem(item));
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
