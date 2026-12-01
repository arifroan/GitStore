import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  FolderKanban,
  Layers,
  Loader2,
  Search,
  Share2,
  Star,
  User as UserIcon,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { CURATED_APPS } from '../data/curatedApps';
import { fetchDirectoryMembers } from '../lib/firebase';
import { formatCompactNumber } from '../lib/githubApi';
import { buildPublicProfilePath, buildRepoPath, isPlainLeftClick } from '../lib/profileRoutes';
import type { PublicCuratorProfileData, StoreApp } from '../types/store';

interface CollectionsPageProps {
  slug?: string;
  savedSet: Set<string>;
  onNavigate: (path: string) => void;
  onSelectRepo: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onToggleSave: (app: StoreApp) => void;
  onSaveBundleToCollection?: (collectionName: string, apps: StoreApp[]) => void;
}

interface UnifiedCollection {
  slug: string;
  title: string;
  description: string;
  source: 'curated' | 'community';
  curatorName: string;
  curatorUsername?: string;
  updatedAt?: string;
  apps: Array<{
    fullName: string;
    owner: string;
    repo: string;
    name: string;
    language: string;
    stars: number;
    description?: string;
    storeApp?: StoreApp;
  }>;
}

interface CuratedStackDef {
  slug: string;
  title: string;
  description: string;
  repoIds: string[];
}

const EDITORIAL_STACKS: CuratedStackDef[] = [
  {
    slug: 'local-ai-workstation',
    title: 'Local AI Workstation',
    description:
      'Private, offline-capable LLM runtimes, inference servers, and developer interfaces you can run on local hardware.',
    repoIds: ['ollama/ollama', 'open-webui/open-webui', 'ggerganov/llama.cpp', 'vllm-project/vllm'],
  },
  {
    slug: 'modern-rust-cli-kit',
    title: 'Modern Rust & Systems CLI Kit',
    description:
      'High-speed command-line tools replacing legacy POSIX utilities with instant search, packaging, and shell productivity.',
    repoIds: ['astral-sh/uv', 'zed-industries/zed', 'BurntSushi/ripgrep', 'sharkdp/bat', 'ajeetdsouza/zoxide'],
  },
  {
    slug: 'self-hosted-essentials',
    title: 'Self-Hosted Home & Team Cloud',
    description:
      'Battle-tested open-source services for photos, passwords, automation, and file sync on your own server.',
    repoIds: ['immich-app/immich', 'dani-garcia/vaultwarden', 'n8n-io/n8n', 'nextcloud/server'],
  },
  {
    slug: 'creator-media-studio',
    title: 'Open-Source Creator & Media Studio',
    description:
      'Broadcast streaming, video editing, 3D graphics, and vector design software with zero subscription lock-in.',
    repoIds: ['obsproject/obs-studio', 'blender/blender', 'penpot/penpot', 'audacity/audacity'],
  },
];

function buildEditorialCollections(): UnifiedCollection[] {
  const byId = new Map(CURATED_APPS.map((a) => [a.id.toLowerCase(), a]));
  return EDITORIAL_STACKS.map((stack) => {
    const apps = stack.repoIds
      .map((id) => byId.get(id.toLowerCase()))
      .filter((a): a is StoreApp => Boolean(a))
      .map((a) => ({
        fullName: a.id,
        owner: a.owner,
        repo: a.repo,
        name: a.name,
        language: a.language,
        stars: a.stars,
        description: a.tagline,
        storeApp: a,
      }));
    return {
      slug: stack.slug,
      title: stack.title,
      description: stack.description,
      source: 'curated' as const,
      curatorName: 'GitiHub Editorial',
      apps,
    };
  }).filter((col) => col.apps.length > 0);
}

export default function CollectionsPage({
  slug,
  savedSet,
  onNavigate,
  onSelectRepo,
  onToggleSave,
  onSaveBundleToCollection,
}: CollectionsPageProps) {
  const [members, setMembers] = useState<PublicCuratorProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'curated' | 'community'>('all');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [savedBundleSlug, setSavedBundleSlug] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchDirectoryMembers(48)
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allCollections = useMemo<UnifiedCollection[]>(() => {
    const editorial = buildEditorialCollections();
    const community: UnifiedCollection[] = [];

    for (const member of members) {
      for (const col of member.publicCollections) {
        if (!col.repos || col.repos.length === 0) continue;
        community.push({
          slug: `${member.slug}--${col.id}`,
          title: col.name,
          description:
            col.description ||
            `Public software collection curated by ${member.displayName} (@${member.slug}).`,
          source: 'community',
          curatorName: member.displayName,
          curatorUsername: member.slug,
          updatedAt: col.updatedAt,
          apps: col.repos.map((r) => ({
            fullName: r.fullName,
            owner: r.owner,
            repo: r.repo,
            name: r.name,
            language: r.language,
            stars: r.stars,
          })),
        });
      }
    }

    return [...community, ...editorial];
  }, [members]);

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleShareCollection = async (targetSlug: string) => {
    try {
      const url = `${window.location.origin}/collections/${encodeURIComponent(targetSlug)}`;
      await navigator.clipboard.writeText(url);
      setCopiedSlug(targetSlug);
      setTimeout(() => setCopiedSlug(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  // Detail View: /collections/:slug
  if (slug) {
    const found = allCollections.find((c) => c.slug.toLowerCase() === slug.toLowerCase());

    if (loading && !found) {
      return (
        <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-16 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8] dark:text-[#60A5FA] mx-auto" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Loading collection...</p>
        </section>
      );
    }

    if (!found) {
      return (
        <>
          <PageHeader
            eyebrow="Public Collections"
            title="Collection not found"
            description="This collection may be private, unpublished, or the link may be incorrect."
            breadcrumbs={[
              { label: 'Home', path: '/' },
              { label: 'Collections', path: '/collections' },
              { label: slug },
            ]}
            onNavigate={onNavigate}
          />
          <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-12 text-center">
            <a
              href="/collections"
              onClick={handleLink('/collections')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Browse All Collections</span>
            </a>
          </section>
        </>
      );
    }

    return (
      <>
        <PageHeader
          eyebrow={found.source === 'community' ? 'Community Collection' : 'Editorial Stack'}
          title={found.title}
          description={found.description}
          breadcrumbs={[
            { label: 'Home', path: '/' },
            { label: 'Collections', path: '/collections' },
            { label: found.title },
          ]}
          onNavigate={onNavigate}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {onSaveBundleToCollection && found.apps.some((a) => Boolean(a.storeApp)) && (
                <button
                  type="button"
                  onClick={() => {
                    const saveable = found.apps
                      .map((a) => a.storeApp)
                      .filter((a): a is StoreApp => Boolean(a));
                    onSaveBundleToCollection(found.title, saveable);
                    setSavedBundleSlug(found.slug);
                    setTimeout(() => setSavedBundleSlug(null), 2200);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {savedBundleSlug === found.slug ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                  <span>{savedBundleSlug === found.slug ? 'Saved to Library' : 'Save Stack'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleShareCollection(found.slug)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedSlug === found.slug ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span>{copiedSlug === found.slug ? 'Link Copied' : 'Share'}</span>
              </button>
            </div>
          }
        />

        <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Curated by</span>
              {found.curatorUsername ? (
                <a
                  href={buildPublicProfilePath(found.curatorUsername)}
                  onClick={handleLink(buildPublicProfilePath(found.curatorUsername))}
                  className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                >
                  {found.curatorName} (@{found.curatorUsername})
                </a>
              ) : (
                <span className="font-medium text-[#111318] dark:text-slate-100">
                  {found.curatorName}
                </span>
              )}
            </div>
            <span className="font-mono tabular-nums">{found.apps.length} repositories</span>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {found.apps.map((item) => {
              const isSaved = savedSet.has(item.fullName);
              return (
                <div
                  key={item.fullName}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                      <span className="truncate">{item.language || 'Open Source'}</span>
                      <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                        <Star className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                        {formatCompactNumber(item.stars)}
                      </span>
                    </div>

                    <a
                      href={buildRepoPath(item.owner, item.repo)}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onSelectRepo(item.owner, item.repo, item.storeApp ?? null);
                      }}
                      className="mt-2 block group"
                    >
                      <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                        {item.name}
                      </h2>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {item.fullName}
                      </p>
                    </a>

                    {item.description && (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <a
                      href={buildRepoPath(item.owner, item.repo)}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onSelectRepo(item.owner, item.repo, item.storeApp ?? null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                    >
                      <span>Inspect & Download</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>

                    {item.storeApp && (
                      <button
                        type="button"
                        onClick={() => onToggleSave(item.storeApp!)}
                        className={`text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                          isSaved
                            ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </>
    );
  }

  // Collections Directory: /collections
  const filteredCollections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCollections.filter((col) => {
      if (sourceFilter !== 'all' && col.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        col.title.toLowerCase().includes(q) ||
        col.description.toLowerCase().includes(q) ||
        col.curatorName.toLowerCase().includes(q) ||
        col.apps.some((a) => a.name.toLowerCase().includes(q) || a.fullName.toLowerCase().includes(q))
      );
    });
  }, [allCollections, sourceFilter, search]);

  return (
    <>
      <PageHeader
        eyebrow="Curated Software Bundles"
        title="Public Collections"
        description="Explore curated open-source software stacks from GitiHub editors and public community curators. Create your own collections from your account library."
        breadcrumbs={[{ label: 'Home', path: '/' }, { label: 'Collections' }]}
        onNavigate={onNavigate}
        actions={
          <a
            href="/my-collections"
            onClick={handleLink('/my-collections')}
            className="px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            Manage My Collections
          </a>
        }
      />

      <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search collections, curators, or software..."
              aria-label="Search collections"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-sm text-[#111318] dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#ECEFF4] dark:bg-[#191F2C] self-start sm:self-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'curated', label: 'Editorial' },
                { id: 'community', label: 'Community' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceFilter(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  sourceFilter === opt.id
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {loading && allCollections.length === 0 ? (
          <div className="mt-10 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8] mx-auto" />
          </div>
        ) : filteredCollections.length === 0 ? (
          <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
            <FolderKanban className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="mt-3 font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              No collections match your filter
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {sourceFilter === 'community'
                ? 'No public community collections have been published yet. Publish one from your Library Workspace!'
                : 'Try another keyword or clear your active filter.'}
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredCollections.map((col) => (
              <a
                key={col.slug}
                href={`/collections/${encodeURIComponent(col.slug)}`}
                onClick={handleLink(`/collections/${encodeURIComponent(col.slug)}`)}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 p-5 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span>{col.source === 'community' ? 'Community' : 'Editorial Stack'}</span>
                    <span className="tabular-nums">{col.apps.length} apps</span>
                  </div>
                  <h2 className="mt-2 font-display text-lg font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                    {col.title}
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                    {col.description}
                  </p>

                  <div className="mt-4 space-y-1.5">
                    {col.apps.slice(0, 3).map((app) => (
                      <div
                        key={app.fullName}
                        className="flex items-center justify-between gap-2 text-xs py-1 px-2.5 rounded-md bg-[#F8F9FB] dark:bg-[#0B0E14]"
                      >
                        <span className="font-medium text-[#111318] dark:text-slate-200 truncate">
                          {app.name}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {formatCompactNumber(app.stars)} ★
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    By {col.curatorName}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] shrink-0">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open</span>
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
