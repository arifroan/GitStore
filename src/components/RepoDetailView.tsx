import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  Globe,
  Loader2,
  Package,
  Share2,
} from 'lucide-react';
import type {
  GitHubContentEntry,
  GitHubFilePreview,
  GitHubRelease,
  GitHubReleaseAsset,
  GitHubRepoResponse,
  StoreApp,
} from '../types/store';
import {
  detectAssetPlatform,
  fetchGitHubContents,
  fetchGitHubFilePreview,
  fetchGitHubLanguages,
  fetchGitHubReadme,
  fetchGitHubReleases,
  fetchGitHubRepo,
  formatBytes,
  formatCompactNumber,
  formatRelativeDate,
  getSourceTarUrl,
  getSourceZipUrl,
  groupAssetsByPlatform,
  toSafeExternalUrl,
  type AssetPlatform,
} from '../lib/githubApi';
import SafeMarkdown from './SafeMarkdown';

interface RepoDetailViewProps {
  owner: string;
  repo: string;
  initialApp?: StoreApp | null;
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: (app: StoreApp) => void;
}

type DetailTab = 'overview' | 'releases' | 'files' | 'details';

const PLATFORM_ORDER: AssetPlatform[] = [
  'macOS',
  'Windows',
  'Linux',
  'Android',
  'Source & Other',
];

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#3178C6',
  JavaScript: '#D97706',
  Rust: '#B45309',
  Go: '#0284C7',
  Python: '#2563EB',
  'C++': '#DB2777',
  C: '#475569',
  Zig: '#EA580C',
  Dart: '#0EA5E9',
  Shell: '#15803D',
  Swift: '#F97316',
  Kotlin: '#7C3AED',
  Java: '#B91C1C',
  HTML: '#E11D48',
  CSS: '#4F46E5',
};

export default function RepoDetailView({
  owner,
  repo,
  initialApp,
  isSaved,
  onBack,
  onToggleSave,
}: RepoDetailViewProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [repoData, setRepoData] = useState<GitHubRepoResponse | null>(null);
  const [releases, setReleases] = useState<GitHubRelease[]>([]);
  const [readme, setReadme] = useState<string>('');
  const [languages, setLanguages] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Download selector state
  const [selectedPlatform, setSelectedPlatform] = useState<AssetPlatform>('macOS');
  const [selectedAssetId, setSelectedAssetId] = useState<number | 'source-zip' | 'source-tar'>('source-zip');
  const [installMethod, setInstallMethod] = useState<'hint' | 'git' | 'gh'>(
    initialApp?.installHint ? 'hint' : 'git'
  );
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'shared' | 'copied'>('idle');

  // Interactive File Explorer state
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState<GitHubContentEntry[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<GitHubFilePreview | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [copiedFile, setCopiedFile] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveTab('overview');
    setCurrentPath('');
    setEntries([]);
    setSelectedFile(null);
    setInstallMethod(initialApp?.installHint ? 'hint' : 'git');

    async function loadAll() {
      try {
        const [repoRes, releasesRes, readmeRes, langsRes] = await Promise.allSettled([
          fetchGitHubRepo(owner, repo),
          fetchGitHubReleases(owner, repo),
          fetchGitHubReadme(owner, repo),
          fetchGitHubLanguages(owner, repo),
        ]);

        if (cancelled) return;

        if (repoRes.status === 'fulfilled') {
          setRepoData(repoRes.value);
        } else if (!initialApp) {
          setError(repoRes.reason instanceof Error ? repoRes.reason.message : 'Repository could not be loaded.');
        }

        if (releasesRes.status === 'fulfilled' && Array.isArray(releasesRes.value)) {
          const published = releasesRes.value.filter((r) => !r.draft);
          setReleases(published);
        } else {
          setReleases([]);
        }

        if (readmeRes.status === 'fulfilled') {
          setReadme(readmeRes.value.markdown || '');
        } else {
          setReadme('');
        }

        if (langsRes.status === 'fulfilled' && langsRes.value) {
          setLanguages(langsRes.value);
        } else {
          setLanguages({});
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, initialApp]);

  // Latest release and grouped binary assets
  const latestRelease = useMemo(() => {
    const stable = releases.find((r) => !r.prerelease);
    return stable ?? releases[0] ?? null;
  }, [releases]);

  const groupedLatestAssets = useMemo(() => {
    return groupAssetsByPlatform(latestRelease?.assets ?? []);
  }, [latestRelease]);

  const availablePlatforms = useMemo(() => {
    return PLATFORM_ORDER.filter((p) => groupedLatestAssets[p].length > 0);
  }, [groupedLatestAssets]);

  // Auto-select the best default platform and binary asset when releases load
  useEffect(() => {
    if (availablePlatforms.length > 0) {
      const preferred = availablePlatforms[0];
      setSelectedPlatform(preferred);
      setSelectedAssetId(groupedLatestAssets[preferred][0].id);
    } else {
      setSelectedAssetId('source-zip');
    }
  }, [availablePlatforms, groupedLatestAssets]);

  // Load directory contents when user opens Files tab or navigates path
  useEffect(() => {
    if (activeTab !== 'files') return;
    let cancelled = false;
    setFilesLoading(true);
    setFilesError(null);

    fetchGitHubContents(owner, repo, currentPath)
      .then((list) => {
        if (cancelled) return;
        const sorted = [...list].sort((a, b) => {
          if (a.type === 'dir' && b.type !== 'dir') return -1;
          if (a.type !== 'dir' && b.type === 'dir') return 1;
          return a.name.localeCompare(b.name);
        });
        setEntries(sorted);
      })
      .catch((err) => {
        if (!cancelled) {
          setFilesError(err instanceof Error ? err.message : 'Unable to load repository files.');
        }
      })
      .finally(() => {
        if (!cancelled) setFilesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, owner, repo, currentPath]);

  const handleOpenFile = async (entry: GitHubContentEntry) => {
    setFileLoading(true);
    try {
      const preview = await fetchGitHubFilePreview(owner, repo, entry.path);
      setSelectedFile(preview);
    } catch {
      setSelectedFile({
        name: entry.name,
        path: entry.path,
        size: entry.size,
        content: '',
        truncated: true,
        html_url: entry.html_url,
        download_url: entry.download_url,
      });
    } finally {
      setFileLoading(false);
    }
  };

  const displayName = initialApp?.name || repoData?.name || repo;
  const displayDesc =
    repoData?.description ||
    initialApp?.description ||
    'Open-source repository hosted on GitHub.';
  const defaultBranch = repoData?.default_branch || initialApp?.defaultBranch || 'main';
  const stars = repoData?.stargazers_count ?? initialApp?.stars ?? 0;
  const forks = repoData?.forks_count ?? initialApp?.forks ?? 0;
  const openIssues = repoData?.open_issues_count ?? 0;
  const license =
    (repoData?.license?.spdx_id && repoData.license.spdx_id !== 'NOASSERTION'
      ? repoData.license.spdx_id
      : null) ||
    initialApp?.license ||
    'Open Source';
  const primaryLanguage = repoData?.language || initialApp?.language || 'Multi-language';
  const updatedAt = repoData?.pushed_at || repoData?.updated_at || initialApp?.updatedAt;
  const safeHomepage = toSafeExternalUrl(repoData?.homepage || initialApp?.homepage);
  const safeGitHubUrl = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const selectedAsset: GitHubReleaseAsset | null = useMemo(() => {
    if (typeof selectedAssetId !== 'number' || !latestRelease) return null;
    return latestRelease.assets.find((a) => a.id === selectedAssetId) ?? null;
  }, [selectedAssetId, latestRelease]);

  const activeDownloadUrl = useMemo(() => {
    if (selectedAsset) {
      return toSafeExternalUrl(selectedAsset.browser_download_url) || getSourceZipUrl(owner, repo, defaultBranch);
    }
    if (selectedAssetId === 'source-tar') {
      return getSourceTarUrl(owner, repo, defaultBranch);
    }
    return getSourceZipUrl(owner, repo, defaultBranch);
  }, [selectedAsset, selectedAssetId, owner, repo, defaultBranch]);

  const activeDownloadLabel = useMemo(() => {
    if (selectedAsset) {
      return `Download ${selectedPlatform} (${formatBytes(selectedAsset.size)})`;
    }
    if (selectedAssetId === 'source-tar') {
      return 'Download Source (.tar.gz)';
    }
    return 'Download Source (.zip)';
  }, [selectedAsset, selectedAssetId, selectedPlatform]);

  const activeInstallCommand = useMemo(() => {
    if (installMethod === 'hint' && initialApp?.installHint) {
      return initialApp.installHint.command;
    }
    if (installMethod === 'gh') {
      return `gh repo clone ${owner}/${repo}`;
    }
    return `git clone https://github.com/${owner}/${repo}.git`;
  }, [installMethod, initialApp, owner, repo]);

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(activeInstallCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleShare = async () => {
    const shareData: ShareData = {
      title: `${displayName} (${owner}/${repo})`,
      text: displayDesc,
      url: safeGitHubUrl,
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        setShareStatus('shared');
        setTimeout(() => setShareStatus('idle'), 2000);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall through to clipboard copy if Web Share is disallowed in iframe/desktop context
      }
    }

    try {
      await navigator.clipboard.writeText(safeGitHubUrl);
      setShareStatus('copied');
      setTimeout(() => setShareStatus('idle'), 2000);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = safeGitHubUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setShareStatus('copied');
        setTimeout(() => setShareStatus('idle'), 2000);
      } finally {
        textarea.remove();
      }
    }
  };

  const handleCopyFileContent = async () => {
    if (!selectedFile?.content) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopiedFile(true);
      setTimeout(() => setCopiedFile(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const currentStoreApp: StoreApp = {
    id: `${owner}/${repo}`,
    owner,
    repo,
    name: displayName,
    tagline: displayDesc,
    description: displayDesc,
    category: initialApp?.category || 'Developer Tools',
    platforms: initialApp?.platforms || ['macos', 'windows', 'linux'],
    language: primaryLanguage,
    license,
    stars,
    forks,
    latestVersion: latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch,
    updatedAt: updatedAt || new Date().toISOString(),
    defaultBranch,
    homepage: safeHomepage || undefined,
    installHint: initialApp?.installHint,
    coverImage: initialApp?.coverImage || '',
    avatarUrl: repoData?.owner?.avatar_url,
  };

  // Compute language percentages
  const languageEntries = useMemo(() => {
    const entriesList = Object.entries(languages);
    const total = entriesList.reduce((acc, [, bytes]) => acc + bytes, 0);
    if (total === 0) return [];
    return entriesList
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, bytes]) => ({
        name,
        bytes,
        pct: (bytes / total) * 100,
      }));
  }, [languages]);

  const pathBreadcrumbs = currentPath ? currentPath.split('/').filter(Boolean) : [];

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      {/* Breadcrumb bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Storefront</span>
          </button>
          <span aria-hidden="true">/</span>
          <span className="truncate">{currentStoreApp.category}</span>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-xs text-[#111318] truncate">
            {owner}/{repo}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs font-medium text-slate-600 shrink-0">
          {safeHomepage && (
            <a
              href={safeHomepage}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Website</span>
            </a>
          )}
          <a
            href={safeGitHubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
          >
            <span>View on GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {error && !repoData && !initialApp ? (
        <div className="my-12 rounded-xl border border-slate-200 bg-white p-10 text-center max-w-xl mx-auto">
          <h1 className="font-display text-2xl font-semibold text-[#111318]">
            Repository unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">{error}</p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#111318] text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
            >
              Return to Storefront
            </button>
            <a
              href={safeGitHubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 text-slate-700 hover:border-slate-300 transition-colors"
            >
              Open on GitHub
            </a>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Content Column (8 cols) */}
          <div className="lg:col-span-8 min-w-0">
            {/* App Title Header */}
            <div className="flex items-start gap-4">
              {repoData?.owner?.avatar_url ? (
                <img
                  src={repoData.owner.avatar_url}
                  alt={`${owner} organization avatar`}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-xl border border-slate-200 object-cover bg-white shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 shrink-0">
                  <Package className="w-6 h-6 stroke-[1.5]" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <span>{owner}</span>
                  <span aria-hidden="true">·</span>
                  <span>{primaryLanguage}</span>
                  <span aria-hidden="true">·</span>
                  <span>{license}</span>
                </div>
                <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] text-balance">
                  {displayName}
                </h1>
                <p className="mt-2 text-[15px] text-slate-600 leading-relaxed max-w-2xl">
                  {displayDesc}
                </p>
              </div>
            </div>

            {/* Key stats row (clean unboxed metrics with hairline divider) */}
            <div className="mt-6 py-4 border-y border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500">Stars</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] tabular-nums">
                  {formatCompactNumber(stars)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Forks</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] tabular-nums">
                  {formatCompactNumber(forks)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Latest Release</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] tabular-nums truncate">
                  {latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Updated</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] tabular-nums">
                  {formatRelativeDate(updatedAt)}
                </div>
              </div>
            </div>

            {/* Interactive View Tabs */}
            <div
              role="tablist"
              aria-label="Repository sections"
              className="mt-6 flex items-center gap-1 p-1 bg-[#ECEFF4] rounded-lg w-fit max-w-full overflow-x-auto"
            >
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'releases', label: `Releases (${releases.length})` },
                  { id: 'files', label: 'Files & Source' },
                  { id: 'details', label: 'Details' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    activeTab === tab.id
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-slate-600 hover:text-[#111318]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Panel Content */}
            <div className="mt-6">
              {activeTab === 'overview' && (
                <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8">
                  {loading ? (
                    <div className="space-y-4 animate-pulse">
                      <div className="h-6 bg-slate-100 rounded w-1/3" />
                      <div className="h-4 bg-slate-100 rounded w-full" />
                      <div className="h-4 bg-slate-100 rounded w-5/6" />
                      <div className="h-32 bg-slate-100 rounded w-full mt-4" />
                    </div>
                  ) : readme ? (
                    <SafeMarkdown
                      content={readme}
                      owner={owner}
                      repo={repo}
                      branch={defaultBranch}
                    />
                  ) : (
                    <div className="py-10 text-center">
                      <p className="font-display text-base font-semibold text-[#111318]">
                        No README preview available
                      </p>
                      <p className="mt-1.5 text-sm text-slate-500">
                        You can still download releases, clone the repository, or inspect the source tree directly.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'releases' && (
                <div className="space-y-6">
                  {loading ? (
                    <div className="bg-white rounded-xl border border-slate-200 p-8 flex items-center gap-3 text-sm text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading GitHub releases...</span>
                    </div>
                  ) : releases.length === 0 ? (
                    <div className="bg-white rounded-xl border border-slate-200 p-8">
                      <h2 className="font-display text-lg font-semibold text-[#111318]">
                        No tagged binary releases found
                      </h2>
                      <p className="mt-1.5 text-sm text-slate-600">
                        This repository distributes software directly from its source branch ({defaultBranch}). Download the full source archive below.
                      </p>
                      <div className="mt-5 flex flex-wrap gap-3">
                        <a
                          href={getSourceZipUrl(owner, repo, defaultBranch)}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Source ZIP</span>
                        </a>
                        <a
                          href={getSourceTarUrl(owner, repo, defaultBranch)}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:border-slate-300 transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Source TAR.GZ</span>
                        </a>
                      </div>
                    </div>
                  ) : (
                    releases.map((rel) => (
                      <section
                        key={rel.id}
                        className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                      >
                        <div className="px-6 py-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                              <span>{rel.tag_name}</span>
                              <span aria-hidden="true">·</span>
                              <span>Published {formatRelativeDate(rel.published_at)}</span>
                              {rel.prerelease && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700">Pre-release</span>
                                </>
                              )}
                            </div>
                            <h2 className="mt-1 font-display text-lg font-semibold text-[#111318]">
                              {rel.name || rel.tag_name}
                            </h2>
                          </div>
                          {toSafeExternalUrl(rel.html_url) && (
                            <a
                              href={toSafeExternalUrl(rel.html_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#1D4ED8] whitespace-nowrap"
                            >
                              <span>Release notes</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        {rel.assets.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="bg-[#F8F9FB] border-b border-slate-200 text-xs text-slate-500">
                                  <th className="py-2.5 px-6 font-medium">Artifact</th>
                                  <th className="py-2.5 px-4 font-medium">Platform</th>
                                  <th className="py-2.5 px-4 font-medium text-right">Size</th>
                                  <th className="py-2.5 px-4 font-medium text-right">Downloads</th>
                                  <th className="py-2.5 px-6 font-medium text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-sm">
                                {rel.assets.slice(0, 12).map((asset) => {
                                  const dlUrl = toSafeExternalUrl(asset.browser_download_url);
                                  return (
                                    <tr key={asset.id} className="hover:bg-[#F8F9FB]/70 transition-colors">
                                      <td className="py-3 px-6 font-mono text-xs text-[#111318] max-w-[260px] truncate">
                                        {asset.name}
                                      </td>
                                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                                        {detectAssetPlatform(asset.name)}
                                      </td>
                                      <td className="py-3 px-4 text-xs font-mono text-slate-600 text-right tabular-nums whitespace-nowrap">
                                        {formatBytes(asset.size)}
                                      </td>
                                      <td className="py-3 px-4 text-xs font-mono text-slate-500 text-right tabular-nums whitespace-nowrap">
                                        {formatCompactNumber(asset.download_count)}
                                      </td>
                                      <td className="py-3 px-6 text-right whitespace-nowrap">
                                        {dlUrl && (
                                          <a
                                            href={dlUrl}
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline underline-offset-2"
                                          >
                                            <Download className="w-3.5 h-3.5" />
                                            <span>Download</span>
                                          </a>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {rel.body && (
                          <div className="px-6 py-5 border-t border-slate-100 bg-[#FAFBFD]">
                            <SafeMarkdown
                              content={rel.body.slice(0, 2200)}
                              owner={owner}
                              repo={repo}
                              branch={defaultBranch}
                            />
                          </div>
                        )}
                      </section>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'files' && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  {/* Path bar */}
                  <div className="px-5 py-3.5 bg-[#F8F9FB] border-b border-slate-200 flex items-center gap-1.5 text-xs font-mono overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentPath('');
                        setSelectedFile(null);
                      }}
                      className="text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      {repo}
                    </button>
                    {pathBreadcrumbs.map((seg, idx) => {
                      const target = pathBreadcrumbs.slice(0, idx + 1).join('/');
                      return (
                        <span key={target} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentPath(target);
                              setSelectedFile(null);
                            }}
                            className="text-slate-700 hover:text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            {seg}
                          </button>
                        </span>
                      );
                    })}
                    {selectedFile && (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-[#111318] font-medium">{selectedFile.name}</span>
                      </span>
                    )}
                  </div>

                  {selectedFile ? (
                    <div>
                      <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => setSelectedFile(null)}
                            className="inline-flex items-center gap-1 font-sans font-medium text-slate-700 hover:text-[#1D4ED8] cursor-pointer"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back to directory</span>
                          </button>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(selectedFile.size)}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          {selectedFile.content && (
                            <button
                              type="button"
                              onClick={handleCopyFileContent}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#111318] cursor-pointer"
                            >
                              {copiedFile ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedFile ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                          {toSafeExternalUrl(selectedFile.download_url) && (
                            <a
                              href={toSafeExternalUrl(selectedFile.download_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Raw file</span>
                            </a>
                          )}
                        </div>
                      </div>

                      {selectedFile.binary || selectedFile.truncated ? (
                        <div className="p-8 text-center">
                          <p className="text-sm font-medium text-[#111318]">
                            {selectedFile.binary
                              ? 'Binary file preview is not supported in browser.'
                              : 'File exceeds the 200 KB inline preview limit.'}
                          </p>
                          {toSafeExternalUrl(selectedFile.download_url || selectedFile.html_url) && (
                            <a
                              href={toSafeExternalUrl(selectedFile.download_url || selectedFile.html_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] text-white hover:bg-[#1D4ED8] transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Open Raw File</span>
                            </a>
                          )}
                        </div>
                      ) : (
                        <pre className="p-5 overflow-x-auto font-mono text-[13px] leading-relaxed text-[#111318] bg-[#FAFBFD] max-h-[600px]">
                          <code>{selectedFile.content}</code>
                        </pre>
                      )}
                    </div>
                  ) : filesLoading || fileLoading ? (
                    <div className="p-8 flex items-center gap-3 text-sm text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{fileLoading ? 'Loading file content...' : 'Loading directory...'}</span>
                    </div>
                  ) : filesError ? (
                    <div className="p-8 text-sm text-red-600">{filesError}</div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {currentPath && (
                        <button
                          type="button"
                          onClick={() => {
                            const parent = pathBreadcrumbs.slice(0, -1).join('/');
                            setCurrentPath(parent);
                          }}
                          className="w-full px-5 py-2.5 flex items-center gap-3 text-left text-sm font-mono text-slate-600 hover:bg-[#F8F9FB] transition-colors cursor-pointer"
                        >
                          <Folder className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>..</span>
                        </button>
                      )}
                      {entries.map((entry) => (
                        <button
                          key={entry.path}
                          type="button"
                          onClick={() => {
                            if (entry.type === 'dir') {
                              setCurrentPath(entry.path);
                            } else if (entry.type === 'file') {
                              handleOpenFile(entry);
                            }
                          }}
                          className="w-full px-5 py-2.5 flex items-center justify-between gap-4 text-left hover:bg-[#F8F9FB] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            {entry.type === 'dir' ? (
                              <Folder className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                            ) : (
                              <FileCode2 className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="text-sm text-[#111318] truncate font-mono text-[13px]">
                              {entry.name}
                            </span>
                          </span>
                          <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                            {entry.type === 'file' ? formatBytes(entry.size) : 'Folder'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'details' && (
                <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-8">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#111318]">
                      Language Composition
                    </h2>
                    {languageEntries.length > 0 ? (
                      <div className="mt-4">
                        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-100">
                          {languageEntries.map((lang) => (
                            <div
                              key={lang.name}
                              style={{
                                width: `${Math.max(lang.pct, 1.5)}%`,
                                backgroundColor: LANGUAGE_COLORS[lang.name] || '#64748B',
                              }}
                              title={`${lang.name}: ${lang.pct.toFixed(1)}%`}
                            />
                          ))}
                        </div>
                        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {languageEntries.map((lang) => (
                            <div
                              key={lang.name}
                              className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100"
                            >
                              <span className="font-medium text-[#111318]">{lang.name}</span>
                              <span className="font-mono text-slate-500 tabular-nums">
                                {lang.pct.toFixed(1)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">
                        Primary language: {primaryLanguage}
                      </p>
                    )}
                  </div>

                  <div className="pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Default Branch</div>
                      <div className="mt-1 font-mono text-[#111318]">{defaultBranch}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Open Issues</div>
                      <div className="mt-1 font-mono text-[#111318] tabular-nums">
                        {formatCompactNumber(openIssues)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">License</div>
                      <div className="mt-1 text-[#111318]">{repoData?.license?.name || license}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Repository Size</div>
                      <div className="mt-1 font-mono text-[#111318] tabular-nums">
                        {repoData?.size ? formatBytes(repoData.size * 1024) : 'Live on GitHub'}
                      </div>
                    </div>
                  </div>

                  {repoData?.topics && repoData.topics.length > 0 && (
                    <div className="pt-6 border-t border-slate-100">
                      <div className="text-xs text-slate-500 mb-2">Topics</div>
                      <div className="text-sm text-slate-700 leading-relaxed">
                        {repoData.topics.join(' · ')}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Sticky Contiguous Download & Install Module (4 cols) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-[#111318]">
                  Get {displayName}
                </h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch}
                </span>
              </div>

              <p className="mt-1 text-xs text-slate-500">
                Direct download from official GitHub releases and archives.
              </p>

              {/* OS Platform Selector when binary assets exist */}
              {availablePlatforms.length > 0 && (
                <div className="mt-5">
                  <div className="text-xs font-medium text-slate-700 mb-2">Platform</div>
                  <div className="flex flex-wrap gap-1 p-1 bg-[#F1F3F7] rounded-lg">
                    {availablePlatforms.map((platform) => (
                      <button
                        key={platform}
                        type="button"
                        onClick={() => {
                          setSelectedPlatform(platform);
                          const first = groupedLatestAssets[platform][0];
                          if (first) setSelectedAssetId(first.id);
                        }}
                        className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          selectedPlatform === platform
                            ? 'bg-white text-[#111318] shadow-xs'
                            : 'text-slate-600 hover:text-[#111318]'
                        }`}
                      >
                        {platform}
                      </button>
                    ))}
                  </div>

                  {/* Specific file selector if multiple builds exist for selected platform */}
                  <div className="mt-3">
                    <label htmlFor="asset-select" className="block text-xs text-slate-500 mb-1.5">
                      Build artifact
                    </label>
                    <select
                      id="asset-select"
                      value={String(selectedAssetId)}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'source-zip' || val === 'source-tar') {
                          setSelectedAssetId(val);
                        } else {
                          setSelectedAssetId(Number(val));
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-white text-[#111318] focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {groupedLatestAssets[selectedPlatform].map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.name} ({formatBytes(asset.size)})
                        </option>
                      ))}
                      <option value="source-zip">Source Archive (.zip)</option>
                      <option value="source-tar">Source Archive (.tar.gz)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Source archive switcher if no binary releases exist */}
              {availablePlatforms.length === 0 && (
                <div className="mt-5">
                  <div className="text-xs font-medium text-slate-700 mb-2">Source Package</div>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F3F7] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setSelectedAssetId('source-zip')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        selectedAssetId === 'source-zip'
                          ? 'bg-white text-[#111318] shadow-xs'
                          : 'text-slate-600 hover:text-[#111318]'
                      }`}
                    >
                      ZIP Archive
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAssetId('source-tar')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        selectedAssetId === 'source-tar'
                          ? 'bg-white text-[#111318] shadow-xs'
                          : 'text-slate-600 hover:text-[#111318]'
                      }`}
                    >
                      TAR.GZ Archive
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Download CTA */}
              <a
                href={activeDownloadUrl}
                rel="noopener noreferrer"
                className="mt-5 w-full py-3 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="truncate">{activeDownloadLabel}</span>
              </a>

              {/* Secondary Save to Library & Share buttons */}
              <div className="mt-2.5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onToggleSave(currentStoreApp)}
                  className={`flex-1 py-2.5 px-4 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isSaved
                      ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8]'
                      : 'border-slate-200 bg-white text-[#111318] hover:border-slate-300'
                  }`}
                >
                  {isSaved ? <Check className="w-4 h-4 shrink-0" /> : <Bookmark className="w-4 h-4 shrink-0" />}
                  <span>{isSaved ? 'Saved' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={`Share ${displayName} repository URL`}
                  className={`py-2.5 px-4 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    shareStatus !== 'idle'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-[#111318] hover:border-slate-300'
                  }`}
                >
                  {shareStatus !== 'idle' ? (
                    <Check className="w-4 h-4 shrink-0" />
                  ) : (
                    <Share2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {shareStatus === 'shared'
                      ? 'Shared'
                      : shareStatus === 'copied'
                        ? 'Copied'
                        : 'Share'}
                  </span>
                </button>
              </div>

              {/* Quick CLI Install / Clone Block */}
              <div className="mt-6 pt-6 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-medium text-slate-700">Install via Terminal</span>
                  <div className="flex items-center gap-2 text-xs">
                    {initialApp?.installHint && (
                      <button
                        type="button"
                        onClick={() => setInstallMethod('hint')}
                        className={`cursor-pointer transition-colors ${
                          installMethod === 'hint'
                            ? 'text-[#1D4ED8] font-medium'
                            : 'text-slate-500 hover:text-[#111318]'
                        }`}
                      >
                        {initialApp.installHint.label}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setInstallMethod('git')}
                      className={`cursor-pointer transition-colors ${
                        installMethod === 'git'
                          ? 'text-[#1D4ED8] font-medium'
                          : 'text-slate-500 hover:text-[#111318]'
                      }`}
                    >
                      Git
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstallMethod('gh')}
                      className={`cursor-pointer transition-colors ${
                        installMethod === 'gh'
                          ? 'text-[#1D4ED8] font-medium'
                          : 'text-slate-500 hover:text-[#111318]'
                      }`}
                    >
                      GitHub CLI
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-2.5">
                  <code className="flex-1 font-mono text-xs text-[#111318] truncate">
                    {activeInstallCommand}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCommand}
                    aria-label="Copy install command"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#1D4ED8] shrink-0 cursor-pointer"
                  >
                    {copiedCmd ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Quick direct links */}
              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <a
                  href={getSourceZipUrl(owner, repo, defaultBranch)}
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] transition-colors"
                >
                  Source ZIP
                </a>
                <a
                  href={getSourceTarUrl(owner, repo, defaultBranch)}
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] transition-colors"
                >
                  Source TAR.GZ
                </a>
                <a
                  href={`${safeGitHubUrl}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] transition-colors"
                >
                  All Releases
                </a>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
