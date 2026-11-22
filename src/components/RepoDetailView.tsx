import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Folder,
  GitCommitHorizontal,
  GitCompareArrows,
  Globe,
  List,
  Loader2,
  Package,
  RefreshCw,
  Scale,
  Share2,
  Users,
} from 'lucide-react';
import type {
  GitHubContentEntry,
  GitHubContributorsSummary,
  GitHubFilePreview,
  GitHubLatestCommit,
  GitHubLicenseDetails,
  GitHubRelease,
  GitHubReleaseAsset,
  GitHubRepoResponse,
  GitHubStarGrowthResponse,
  GitHubStarHistoryResponse,
  LatestReleaseSummary,
  LibraryCollection,
  LibraryItem,
  StoreApp,
} from '../types/store';
import {
  detectAssetPlatform,
  fetchGitHubContents,
  fetchGitHubContributors,
  fetchGitHubFilePreview,
  fetchGitHubLanguages,
  fetchGitHubLatestCommit,
  fetchGitHubLicense,
  fetchGitHubReadme,
  fetchGitHubReleases,
  fetchGitHubRepo,
  fetchGitHubStarGrowth,
  fetchGitHubStarHistory,
  formatBytes,
  formatCompactNumber,
  formatFullDateTime,
  formatRelativeDate,
  formatShortDate,
  getSourceTarUrl,
  getSourceZipUrl,
  groupAssetsByPlatform,
  primeCachedLatestRelease,
  toSafeExternalUrl,
  type AssetPlatform,
} from '../lib/githubApi';
import SafeMarkdown, {
  estimateMarkdownReadMinutes,
  extractMarkdownHeadings,
} from './SafeMarkdown';
import StarGrowthSparkline from './StarGrowthSparkline';
import StarHistoryChart from './StarHistoryChart';
import AiRepoBriefPanel from './AiRepoBriefPanel';
import SimilarReposSection from './SimilarReposSection';

interface RepoDetailViewProps {
  owner: string;
  repo: string;
  initialApp?: StoreApp | null;
  isSaved: boolean;
  savedItem?: LibraryItem | null;
  collections?: LibraryCollection[];
  isCompared?: boolean;
  comparedSet?: Set<string>;
  onBack: () => void;
  onSelectRepo?: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onToggleSave: (app: StoreApp) => void;
  onUpdateItemCuration?: (
    fullName: string,
    patch: { collectionId?: string | null; note?: string; tags?: string[] }
  ) => void;
  onToggleCompare?: (app: StoreApp) => void;
  onOpenCompare?: () => void;
  onReleaseSnapshot?: (fullName: string, latest: LatestReleaseSummary | null) => void;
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
  'C#': '#15803D',
  Zig: '#EA580C',
  Dart: '#0EA5E9',
  Shell: '#16A34A',
  Swift: '#F97316',
  Kotlin: '#7C3AED',
  Java: '#B91C1C',
  HTML: '#E11D48',
  CSS: '#4F46E5',
  SCSS: '#BE185D',
  Ruby: '#DC2626',
  PHP: '#4338CA',
  Vue: '#059669',
  Svelte: '#EA580C',
  Lua: '#1D4ED8',
  Dockerfile: '#0369A1',
  Makefile: '#65A30D',
  'Jupyter Notebook': '#C2410C',
  Other: '#94A3B8',
};

export default function RepoDetailView({
  owner,
  repo,
  initialApp,
  isSaved,
  savedItem,
  collections = [],
  isCompared = false,
  comparedSet,
  onBack,
  onSelectRepo,
  onToggleSave,
  onUpdateItemCuration,
  onToggleCompare,
  onOpenCompare,
  onReleaseSnapshot,
}: RepoDetailViewProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [repoData, setRepoData] = useState<GitHubRepoResponse | null>(null);
  const [releases, setReleases] = useState<GitHubRelease[]>([]);
  const [readme, setReadme] = useState<string>('');
  const [readmeMeta, setReadmeMeta] = useState<{
    name: string;
    path: string;
    htmlUrl: string;
  } | null>(null);
  const [readmeLoading, setReadmeLoading] = useState(true);
  const [readmeError, setReadmeError] = useState<string | null>(null);
  const [readmeViewMode, setReadmeViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [copiedReadme, setCopiedReadme] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [languages, setLanguages] = useState<Record<string, number>>({});
  const [latestCommit, setLatestCommit] = useState<GitHubLatestCommit | null>(null);
  const [licenseDetails, setLicenseDetails] = useState<GitHubLicenseDetails | null>(null);
  const [contributors, setContributors] = useState<GitHubContributorsSummary | null>(null);
  const [contributorsLoading, setContributorsLoading] = useState(true);
  const [starGrowth, setStarGrowth] = useState<GitHubStarGrowthResponse | null>(null);
  const [starGrowthLoading, setStarGrowthLoading] = useState(true);
  const [starGrowthError, setStarGrowthError] = useState<string | null>(null);
  const [starHistory, setStarHistory] = useState<GitHubStarHistoryResponse | null>(null);
  const [starHistoryLoading, setStarHistoryLoading] = useState(true);
  const [starHistoryError, setStarHistoryError] = useState<string | null>(null);
  const [showLicenseText, setShowLicenseText] = useState(false);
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
  const [shareToastVisible, setShareToastVisible] = useState(false);
  const shareToastTimerRef = useRef<number | null>(null);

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
    setReadme('');
    setReadmeMeta(null);
    setReadmeLoading(true);
    setReadmeError(null);
    setReadmeViewMode('rendered');
    setCopiedReadme(false);
    setTocOpen(false);
    setLatestCommit(null);
    setLicenseDetails(null);
    setContributors(null);
    setContributorsLoading(true);
    setStarGrowth(null);
    setStarGrowthLoading(true);
    setStarGrowthError(null);
    setStarHistory(null);
    setStarHistoryLoading(true);
    setStarHistoryError(null);
    setShowLicenseText(false);
    setShareStatus('idle');
    setShareToastVisible(false);
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current);
      shareToastTimerRef.current = null;
    }
    setInstallMethod(initialApp?.installHint ? 'hint' : 'git');

    async function loadAll() {
      try {
        const [repoRes, releasesRes, readmeRes, langsRes, commitRes, licenseRes, contributorsRes] =
          await Promise.allSettled([
            fetchGitHubRepo(owner, repo),
            fetchGitHubReleases(owner, repo),
            fetchGitHubReadme(owner, repo),
            fetchGitHubLanguages(owner, repo),
            fetchGitHubLatestCommit(owner, repo),
            fetchGitHubLicense(owner, repo),
            fetchGitHubContributors(owner, repo),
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
          const primaryRelease = published.find((r) => !r.prerelease) ?? published[0] ?? null;
          const summary: LatestReleaseSummary | null =
            primaryRelease && primaryRelease.tag_name && primaryRelease.published_at
              ? {
                  tagName: primaryRelease.tag_name,
                  name: primaryRelease.name || primaryRelease.tag_name,
                  publishedAt: primaryRelease.published_at,
                  htmlUrl: primaryRelease.html_url || '',
                  prerelease: Boolean(primaryRelease.prerelease),
                }
              : null;
          const slug = `${owner}/${repo}`;
          primeCachedLatestRelease(slug, summary);
          onReleaseSnapshot?.(slug, summary);
        } else {
          setReleases([]);
        }

        if (readmeRes.status === 'fulfilled') {
          setReadme(readmeRes.value.markdown || '');
          setReadmeMeta({
            name: readmeRes.value.name || 'README.md',
            path: readmeRes.value.path || 'README.md',
            htmlUrl: readmeRes.value.html_url || '',
          });
          setReadmeError(null);
        } else {
          setReadme('');
          setReadmeMeta(null);
          const msg =
            readmeRes.reason instanceof Error
              ? readmeRes.reason.message
              : 'Unable to load README documentation.';
          if (!/no readme|not found|404/i.test(msg)) {
            setReadmeError(msg);
          }
        }
        setReadmeLoading(false);

        if (langsRes.status === 'fulfilled' && langsRes.value) {
          setLanguages(langsRes.value);
        } else {
          setLanguages({});
        }

        if (commitRes.status === 'fulfilled') {
          setLatestCommit(commitRes.value);
        } else {
          setLatestCommit(null);
        }

        if (licenseRes.status === 'fulfilled') {
          setLicenseDetails(licenseRes.value);
        } else {
          setLicenseDetails(null);
        }

        if (contributorsRes.status === 'fulfilled') {
          setContributors(contributorsRes.value);
        } else {
          setContributors(null);
        }
        setContributorsLoading(false);
      } finally {
        if (!cancelled) {
          setLoading(false);
          setReadmeLoading(false);
          setContributorsLoading(false);
        }
      }
    }

    async function loadStarGrowth() {
      try {
        const growth = await fetchGitHubStarGrowth(owner, repo);
        if (!cancelled) {
          setStarGrowth(growth);
        }
      } catch (err) {
        if (!cancelled) {
          setStarGrowthError(
            err instanceof Error ? err.message : 'Unable to load stargazing activity.'
          );
        }
      } finally {
        if (!cancelled) {
          setStarGrowthLoading(false);
        }
      }
    }

    async function loadStarHistory() {
      try {
        const historyData = await fetchGitHubStarHistory(owner, repo);
        if (!cancelled) {
          setStarHistory(historyData);
        }
      } catch (err) {
        if (!cancelled) {
          setStarHistoryError(
            err instanceof Error ? err.message : 'Unable to load lifetime star history.'
          );
        }
      } finally {
        if (!cancelled) {
          setStarHistoryLoading(false);
        }
      }
    }

    loadAll();
    loadStarGrowth();
    loadStarHistory();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, initialApp]);

  const handleRetryStarHistory = useCallback(async () => {
    setStarHistoryLoading(true);
    setStarHistoryError(null);
    try {
      const historyData = await fetchGitHubStarHistory(owner, repo, true);
      setStarHistory(historyData);
    } catch (err) {
      setStarHistoryError(
        err instanceof Error ? err.message : 'Unable to load lifetime star history.'
      );
    } finally {
      setStarHistoryLoading(false);
    }
  }, [owner, repo]);

  const handleRetryReadme = useCallback(async () => {
    setReadmeLoading(true);
    setReadmeError(null);
    try {
      const data = await fetchGitHubReadme(owner, repo);
      setReadme(data.markdown || '');
      setReadmeMeta({
        name: data.name || 'README.md',
        path: data.path || 'README.md',
        htmlUrl: data.html_url || '',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load README documentation.';
      if (/no readme|not found|404/i.test(msg)) {
        setReadme('');
        setReadmeMeta(null);
      } else {
        setReadmeError(msg);
      }
    } finally {
      setReadmeLoading(false);
    }
  }, [owner, repo]);

  const handleCopyReadme = useCallback(async () => {
    if (!readme) return;
    try {
      await navigator.clipboard.writeText(readme);
      setCopiedReadme(true);
      setTimeout(() => setCopiedReadme(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  }, [readme]);

  const readmeHeadings = useMemo(() => extractMarkdownHeadings(readme), [readme]);
  const readmeReadMinutes = useMemo(() => estimateMarkdownReadMinutes(readme), [readme]);
  const safeReadmeGitHubUrl = useMemo(() => {
    const candidate =
      readmeMeta?.htmlUrl ||
      `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}#readme`;
    return toSafeExternalUrl(candidate);
  }, [readmeMeta, owner, repo]);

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
  const licenseSpdx =
    (licenseDetails?.spdxId && licenseDetails.spdxId !== 'NOASSERTION'
      ? licenseDetails.spdxId
      : null) ||
    (repoData?.license?.spdx_id && repoData.license.spdx_id !== 'NOASSERTION'
      ? repoData.license.spdx_id
      : null);
  const license = licenseSpdx || initialApp?.license || 'Not specified';
  const licenseFullName =
    licenseDetails?.name ||
    repoData?.license?.name ||
    (initialApp?.license ? `${initialApp.license} License` : 'No license detected');
  const primaryLanguage = repoData?.language || initialApp?.language || 'Multi-language';
  const updatedAt = repoData?.pushed_at || repoData?.updated_at || initialApp?.updatedAt;
  const lastCommitTimestamp = latestCommit?.timestamp || repoData?.pushed_at || updatedAt;
  const safeHomepage = toSafeExternalUrl(repoData?.homepage || initialApp?.homepage);
  const safeGitHubUrl = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const safeCommitUrl = toSafeExternalUrl(latestCommit?.htmlUrl);
  const safeCommitAvatarUrl = toSafeExternalUrl(latestCommit?.authorAvatarUrl);
  const safeLicenseUrl = toSafeExternalUrl(licenseDetails?.htmlUrl);
  const safeContributorsUrl =
    toSafeExternalUrl(contributors?.htmlUrl) || `${safeGitHubUrl}/graphs/contributors`;
  const formattedContributorsCount =
    typeof contributors?.count === 'number'
      ? `${contributors.count.toLocaleString('en-US')}${contributors.isApproximate ? '+' : ''}`
      : null;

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

  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current !== null) {
        window.clearTimeout(shareToastTimerRef.current);
      }
    };
  }, []);

  const triggerCopiedToast = useCallback(() => {
    setShareStatus('copied');
    setShareToastVisible(true);
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current);
    }
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareStatus('idle');
      setShareToastVisible(false);
      shareToastTimerRef.current = null;
    }, 2200);
  }, []);

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(safeGitHubUrl);
      triggerCopiedToast();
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
        triggerCopiedToast();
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
    openIssues: repoData?.open_issues_count ?? initialApp?.openIssues,
    weeklyCommits: initialApp?.weeklyCommits,
    latestVersion: latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch,
    updatedAt: updatedAt || new Date().toISOString(),
    createdAt: repoData?.created_at || initialApp?.createdAt,
    archived: repoData?.archived ?? initialApp?.archived,
    defaultBranch,
    homepage: safeHomepage || undefined,
    installHint: initialApp?.installHint,
    coverImage: initialApp?.coverImage || '',
    avatarUrl: repoData?.owner?.avatar_url || initialApp?.avatarUrl,
  };

  // Compute full language percentages with Other bucket when >7 languages exist
  const { languageEntries, totalLanguageBytes } = useMemo(() => {
    const entriesList = Object.entries(languages).filter(([, bytes]) => bytes > 0);
    const total = entriesList.reduce((acc, [, bytes]) => acc + bytes, 0);
    if (total === 0) {
      return { languageEntries: [], totalLanguageBytes: 0 };
    }
    const sorted = entriesList.sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 7).map(([name, bytes]) => ({
      name,
      bytes,
      pct: (bytes / total) * 100,
    }));
    if (sorted.length > 7) {
      const otherBytes = sorted.slice(7).reduce((acc, [, bytes]) => acc + bytes, 0);
      if (otherBytes > 0) {
        top.push({
          name: 'Other',
          bytes: otherBytes,
          pct: (otherBytes / total) * 100,
        });
      }
    }
    return { languageEntries: top, totalLanguageBytes: total };
  }, [languages]);

  const pathBreadcrumbs = currentPath ? currentPath.split('/').filter(Boolean) : [];

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      {/* Breadcrumb bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Storefront</span>
          </button>
          <span aria-hidden="true">/</span>
          <span className="truncate">{currentStoreApp.category}</span>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-xs text-[#111318] dark:text-slate-100 truncate">
            {owner}/{repo}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
          {safeHomepage && (
            <a
              href={safeHomepage}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Website</span>
            </a>
          )}
          <a
            href={safeGitHubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
          >
            <span>View on GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={handleShare}
            aria-label={`Copy ${owner}/${repo} GitHub URL to clipboard`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              shareStatus === 'copied'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            {shareStatus === 'copied' ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Share2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{shareStatus === 'copied' ? 'Copied!' : 'Share'}</span>
          </button>
        </div>
      </div>

      {error && !repoData && !initialApp ? (
        <div className="my-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center max-w-xl mx-auto">
          <h1 className="font-display text-2xl font-semibold text-[#111318] dark:text-slate-100">
            Repository unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{error}</p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors cursor-pointer"
            >
              Return to Storefront
            </button>
            <a
              href={safeGitHubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
            >
              Open on GitHub
            </a>
          </div>
        </div>
      ) : (
        <>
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
                  className="w-14 h-14 rounded-xl border border-slate-200 dark:border-slate-800 object-cover bg-white dark:bg-[#121620] shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex items-center justify-center text-slate-600 dark:text-slate-400 shrink-0">
                  <Package className="w-6 h-6 stroke-[1.5]" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                  <span>{owner}</span>
                  <span aria-hidden="true">·</span>
                  <span>{primaryLanguage}</span>
                  <span aria-hidden="true">·</span>
                  <span>{license}</span>
                </div>
                <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-slate-100 text-balance">
                  {displayName}
                </h1>
                <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                  {displayDesc}
                </p>
              </div>
            </div>

            {/* Key stats row (clean unboxed metrics with hairline divider) */}
            <div className="mt-6 py-4 border-y border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Stars</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                  {formatCompactNumber(stars)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Forks</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                  {formatCompactNumber(forks)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Latest Release</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] dark:text-slate-100 tabular-nums truncate">
                  {latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch}
                </div>
              </div>
              <div title={formatFullDateTime(lastCommitTimestamp)}>
                <div className="text-xs text-slate-500 dark:text-slate-400">Last Commit</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#111318] dark:text-slate-100 tabular-nums">
                  {formatRelativeDate(lastCommitTimestamp)}
                </div>
                {lastCommitTimestamp && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {formatShortDate(lastCommitTimestamp)}
                  </div>
                )}
              </div>
            </div>

            {/* Interactive View Tabs */}
            <div
              role="tablist"
              aria-label="Repository sections"
              className="mt-6 flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg w-fit max-w-full overflow-x-auto"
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
                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Panel Content */}
            <div className="mt-6">
              {activeTab === 'overview' && (
                <div>
                  <AiRepoBriefPanel
                    owner={owner}
                    repo={repo}
                    displayName={displayName}
                    comparedSet={comparedSet}
                    onOpenRepo={(recOwner, recRepo, recApp) => {
                      if (onSelectRepo) {
                        onSelectRepo(recOwner, recRepo, recApp);
                      }
                    }}
                    onToggleCompare={onToggleCompare}
                  />

                  <StarHistoryChart
                    owner={owner}
                    repo={repo}
                    history={starHistory}
                    historyLoading={starHistoryLoading}
                    historyError={starHistoryError}
                    onRetryHistory={handleRetryStarHistory}
                    recentGrowth={starGrowth}
                    recentLoading={starGrowthLoading}
                    recentError={starGrowthError}
                    defaultRange="all"
                  />

                  <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    {/* Documentation Header Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BookOpen className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span className="font-mono text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                          {readmeMeta?.name || 'README.md'}
                        </span>
                        {!readmeLoading && readme && (
                          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {readmeHeadings.length > 0
                              ? `${readmeHeadings.length} sections · ${readmeReadMinutes} min read`
                              : `${readmeReadMinutes} min read`}
                          </span>
                        )}
                      </div>

                      {!readmeLoading && readme && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {readmeHeadings.length >= 2 && readmeViewMode === 'rendered' && (
                            <button
                              type="button"
                              onClick={() => setTocOpen((prev) => !prev)}
                              aria-expanded={tocOpen}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <List className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                              <span>Contents</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                                  tocOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          )}

                          <div
                            role="group"
                            aria-label="README display mode"
                            className="inline-flex items-center p-0.5 rounded-md bg-[#ECEFF4] dark:bg-[#191F2C]"
                          >
                            <button
                              type="button"
                              onClick={() => setReadmeViewMode('rendered')}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                readmeViewMode === 'rendered'
                                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReadmeViewMode('raw');
                                setTocOpen(false);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                readmeViewMode === 'raw'
                                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                              }`}
                            >
                              <Code2 className="w-3 h-3" />
                              <span>Raw</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={handleCopyReadme}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {copiedReadme ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                            )}
                            <span>{copiedReadme ? 'Copied' : 'Copy'}</span>
                          </button>

                          {safeReadmeGitHubUrl && (
                            <a
                              href={safeReadmeGitHubUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                              <span>GitHub</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Collapsible Table of Contents */}
                    {tocOpen && readmeViewMode === 'rendered' && readmeHeadings.length >= 2 && (
                      <nav
                        aria-label="README table of contents"
                        className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#FAFBFC] dark:bg-[#0D1119]"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                          On this page
                        </p>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                          {readmeHeadings.map((heading) => (
                            <li
                              key={heading.slug}
                              className={
                                heading.level === 3
                                  ? 'pl-4'
                                  : heading.level === 2
                                    ? 'pl-1.5'
                                    : ''
                              }
                            >
                              <a
                                href={`#readme-${heading.slug}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  const el = document.getElementById(`readme-${heading.slug}`);
                                  if (el) {
                                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                  }
                                  setTocOpen(false);
                                }}
                                className="block py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate transition-colors"
                              >
                                {heading.text}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </nav>
                    )}

                    {/* Documentation Content */}
                    <div className="p-6 sm:p-8">
                      {readmeLoading ? (
                        <div className="space-y-4 animate-pulse">
                          <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded w-1/3" />
                          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-5/6" />
                          <div className="h-32 bg-slate-100 dark:bg-slate-800 rounded w-full mt-4" />
                        </div>
                      ) : readmeError ? (
                        <div className="py-10 text-center">
                          <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                            Could not load README documentation
                          </p>
                          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                            {readmeError}
                          </p>
                          <button
                            type="button"
                            onClick={handleRetryReadme}
                            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry README</span>
                          </button>
                        </div>
                      ) : readme ? (
                        readmeViewMode === 'rendered' ? (
                          <SafeMarkdown
                            content={readme}
                            owner={owner}
                            repo={repo}
                            branch={defaultBranch}
                            idPrefix="readme"
                          />
                        ) : (
                          <pre className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] overflow-x-auto font-mono text-[13px] leading-relaxed text-[#111318] dark:text-slate-200 whitespace-pre">
                            <code>{readme}</code>
                          </pre>
                        )
                      ) : (
                        <div className="py-10 text-center">
                          <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                            No README preview available
                          </p>
                          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                            You can still download releases, clone the repository, or inspect the source tree directly.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'releases' && (
                <div className="space-y-6">
                  {loading ? (
                    <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading GitHub releases...</span>
                    </div>
                  ) : releases.length === 0 ? (
                    <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8">
                      <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                        No tagged binary releases found
                      </h2>
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                        This repository distributes software directly from its source branch ({defaultBranch}). Download the full source archive below.
                      </p>
                      <div className="mt-5 flex flex-wrap gap-3">
                        <a
                          href={getSourceZipUrl(owner, repo, defaultBranch)}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Source ZIP</span>
                        </a>
                        <a
                          href={getSourceTarUrl(owner, repo, defaultBranch)}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap"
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
                        className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                      >
                        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              <span>{rel.tag_name}</span>
                              <span aria-hidden="true">·</span>
                              <span>Published {formatRelativeDate(rel.published_at)}</span>
                              {rel.prerelease && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700 dark:text-amber-400">Pre-release</span>
                                </>
                              )}
                            </div>
                            <h2 className="mt-1 font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                              {rel.name || rel.tag_name}
                            </h2>
                          </div>
                          {toSafeExternalUrl(rel.html_url) && (
                            <a
                              href={toSafeExternalUrl(rel.html_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] whitespace-nowrap"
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
                                <tr className="bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                                  <th className="py-2.5 px-6 font-medium">Artifact</th>
                                  <th className="py-2.5 px-4 font-medium">Platform</th>
                                  <th className="py-2.5 px-4 font-medium text-right">Size</th>
                                  <th className="py-2.5 px-4 font-medium text-right">Downloads</th>
                                  <th className="py-2.5 px-6 font-medium text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                                {rel.assets.slice(0, 12).map((asset) => {
                                  const dlUrl = toSafeExternalUrl(asset.browser_download_url);
                                  return (
                                    <tr key={asset.id} className="hover:bg-[#F8F9FB]/70 dark:hover:bg-[#181E2B]/70 transition-colors">
                                      <td className="py-3 px-6 font-mono text-xs text-[#111318] dark:text-slate-100 max-w-[260px] truncate">
                                        {asset.name}
                                      </td>
                                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                        {detectAssetPlatform(asset.name)}
                                      </td>
                                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                                        {formatBytes(asset.size)}
                                      </td>
                                      <td className="py-3 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                                        {formatCompactNumber(asset.download_count)}
                                      </td>
                                      <td className="py-3 px-6 text-right whitespace-nowrap">
                                        {dlUrl && (
                                          <a
                                            href={dlUrl}
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2"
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
                          <div className="px-6 py-5 border-t border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B]">
                            <SafeMarkdown
                              content={rel.body.slice(0, 2200)}
                              owner={owner}
                              repo={repo}
                              branch={defaultBranch}
                              idPrefix={`release-${rel.id}`}
                            />
                          </div>
                        )}
                      </section>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'files' && (
                <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {/* Path bar */}
                  <div className="px-5 py-3.5 bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-xs font-mono overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentPath('');
                        setSelectedFile(null);
                      }}
                      className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      {repo}
                    </button>
                    {pathBreadcrumbs.map((seg, idx) => {
                      const target = pathBreadcrumbs.slice(0, idx + 1).join('/');
                      return (
                        <span key={target} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentPath(target);
                              setSelectedFile(null);
                            }}
                            className="text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline cursor-pointer"
                          >
                            {seg}
                          </button>
                        </span>
                      );
                    })}
                    {selectedFile && (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        <span className="text-[#111318] dark:text-slate-100 font-medium">{selectedFile.name}</span>
                      </span>
                    )}
                  </div>

                  {selectedFile ? (
                    <div>
                      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => setSelectedFile(null)}
                            className="inline-flex items-center gap-1 font-sans font-medium text-slate-700 dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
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
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                            >
                              {copiedFile ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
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
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Raw file</span>
                            </a>
                          )}
                        </div>
                      </div>

                      {selectedFile.binary || selectedFile.truncated ? (
                        <div className="p-8 text-center">
                          <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                            {selectedFile.binary
                              ? 'Binary file preview is not supported in browser.'
                              : 'File exceeds the 200 KB inline preview limit.'}
                          </p>
                          {toSafeExternalUrl(selectedFile.download_url || selectedFile.html_url) && (
                            <a
                              href={toSafeExternalUrl(selectedFile.download_url || selectedFile.html_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Open Raw File</span>
                            </a>
                          )}
                        </div>
                      ) : (
                        <pre className="p-5 overflow-x-auto font-mono text-[13px] leading-relaxed text-[#111318] dark:text-slate-100 bg-[#FAFBFD] dark:bg-[#0E121B] max-h-[600px]">
                          <code>{selectedFile.content}</code>
                        </pre>
                      )}
                    </div>
                  ) : filesLoading || fileLoading ? (
                    <div className="p-8 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{fileLoading ? 'Loading file content...' : 'Loading directory...'}</span>
                    </div>
                  ) : filesError ? (
                    <div className="p-8 text-sm text-red-600 dark:text-red-400">{filesError}</div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {currentPath && (
                        <button
                          type="button"
                          onClick={() => {
                            const parent = pathBreadcrumbs.slice(0, -1).join('/');
                            setCurrentPath(parent);
                          }}
                          className="w-full px-5 py-2.5 flex items-center gap-3 text-left text-sm font-mono text-slate-600 dark:text-slate-400 hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B] transition-colors cursor-pointer"
                        >
                          <Folder className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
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
                          className="w-full px-5 py-2.5 flex items-center justify-between gap-4 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            {entry.type === 'dir' ? (
                              <Folder className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                            ) : (
                              <FileCode2 className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                            )}
                            <span className="text-sm text-[#111318] dark:text-slate-100 truncate font-mono text-[13px]">
                              {entry.name}
                            </span>
                          </span>
                          <span className="text-xs font-mono text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                            {entry.type === 'file' ? formatBytes(entry.size) : 'Folder'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'details' && (
                <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-8">
                  {/* Lifetime & 30-Day Star History Chart */}
                  <StarHistoryChart
                    owner={owner}
                    repo={repo}
                    history={starHistory}
                    historyLoading={starHistoryLoading}
                    historyError={starHistoryError}
                    onRetryHistory={handleRetryStarHistory}
                    recentGrowth={starGrowth}
                    recentLoading={starGrowthLoading}
                    recentError={starGrowthError}
                    defaultRange="30d"
                    embedded
                  />

                  {/* Latest Commit Activity */}
                  <div className="pt-6 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                        Latest Commit
                      </h2>
                      {safeCommitUrl && latestCommit && (
                        <a
                          href={safeCommitUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                        >
                          <span>{latestCommit.shortSha}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {latestCommit ? (
                      <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-4">
                        <p className="text-sm font-medium text-[#111318] dark:text-slate-100 leading-snug">
                          {latestCommit.message}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                          <div className="flex items-center gap-2 min-w-0">
                            {safeCommitAvatarUrl && (
                              <img
                                src={safeCommitAvatarUrl}
                                alt={`${latestCommit.authorName} avatar`}
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-full border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                              />
                            )}
                            <span className="font-medium text-[#111318] dark:text-slate-100 truncate">
                              {latestCommit.authorName}
                            </span>
                            {latestCommit.authorLogin && (
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                @{latestCommit.authorLogin}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatRelativeDate(latestCommit.timestamp)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatFullDateTime(latestCommit.timestamp)}</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                        Last repository activity: {formatFullDateTime(lastCommitTimestamp)}
                      </p>
                    )}
                  </div>

                  {/* Language Composition */}
                  <div className="pt-6 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                        Language Breakdown
                      </h2>
                      {totalLanguageBytes > 0 && (
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBytes(totalLanguageBytes)} analyzed
                        </span>
                      )}
                    </div>
                    {languageEntries.length > 0 ? (
                      <div className="mt-4">
                        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                          {languageEntries.map((lang) => (
                            <div
                              key={lang.name}
                              style={{
                                width: `${Math.max(lang.pct, 1.5)}%`,
                                backgroundColor: LANGUAGE_COLORS[lang.name] || '#64748B',
                              }}
                              title={`${lang.name}: ${lang.pct.toFixed(1)}% (${formatBytes(lang.bytes)})`}
                            />
                          ))}
                        </div>
                        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                          {languageEntries.map((lang) => (
                            <div
                              key={lang.name}
                              className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/80 gap-3"
                            >
                              <span className="inline-flex items-center gap-2 font-medium text-[#111318] dark:text-slate-100 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: LANGUAGE_COLORS[lang.name] || '#64748B',
                                  }}
                                />
                                <span className="truncate">{lang.name}</span>
                              </span>
                              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                {lang.pct.toFixed(1)}% · {formatBytes(lang.bytes)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                        Primary language: {primaryLanguage}
                      </p>
                    )}
                  </div>

                  {/* License Information */}
                  <div className="pt-6 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                        License Information
                      </h2>
                      {safeLicenseUrl && (
                        <a
                          href={safeLicenseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                        >
                          <span>{licenseDetails?.fileName || 'LICENSE'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">License Name</div>
                        <div className="mt-1 font-medium text-[#111318] dark:text-slate-100">{licenseFullName}</div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">SPDX Identifier</div>
                        <div className="mt-1 font-mono text-[#111318] dark:text-slate-100">
                          {licenseSpdx || 'Custom / Unspecified'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">Source File</div>
                        <div className="mt-1 font-mono text-[#111318] dark:text-slate-100">
                          {licenseDetails?.path || 'Not detected'}
                        </div>
                      </div>
                    </div>

                    {licenseDetails?.content && (
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={() => setShowLicenseText((prev) => !prev)}
                          className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                        >
                          {showLicenseText ? 'Hide license text' : 'View license text'}
                        </button>
                        {showLicenseText && (
                          <pre className="mt-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0E121B] font-mono text-xs leading-relaxed text-slate-700 dark:text-slate-300 overflow-x-auto max-h-72 whitespace-pre-wrap">
                            {licenseDetails.content}
                            {licenseDetails.truncated ? '\n\n[License preview truncated — open file on GitHub for full text]' : ''}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Additional Repository Specifications */}
                  <div className="pt-6 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 gap-6 text-sm">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Default Branch</div>
                      <div className="mt-1 font-mono text-[#111318] dark:text-slate-100">{defaultBranch}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Open Issues</div>
                      <div className="mt-1 font-mono text-[#111318] dark:text-slate-100 tabular-nums">
                        {formatCompactNumber(openIssues)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Watchers</div>
                      <div className="mt-1 font-mono text-[#111318] dark:text-slate-100 tabular-nums">
                        {formatCompactNumber(repoData?.subscribers_count ?? repoData?.watchers_count ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Contributors</div>
                      <div className="mt-1">
                        <a
                          href={safeContributorsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[#1D4ED8] dark:text-[#60A5FA] hover:underline tabular-nums"
                        >
                          <span>
                            {contributorsLoading && formattedContributorsCount === null
                              ? 'Loading...'
                              : formattedContributorsCount ?? 'View on GitHub'}
                          </span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Repository Size</div>
                      <div className="mt-1 font-mono text-[#111318] dark:text-slate-100 tabular-nums">
                        {repoData?.size ? formatBytes(repoData.size * 1024) : 'Live on GitHub'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Created</div>
                      <div className="mt-1 font-mono text-[#111318] dark:text-slate-100 tabular-nums">
                        {formatShortDate(repoData?.created_at)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Last Push</div>
                      <div className="mt-1 font-mono text-[#111318] dark:text-slate-100 tabular-nums">
                        {formatShortDate(repoData?.pushed_at || updatedAt)}
                      </div>
                    </div>
                  </div>

                  {repoData?.topics && repoData.topics.length > 0 && (
                    <div className="pt-6 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="text-xs text-slate-500 dark:text-slate-400 mb-2">Topics</div>
                      <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {repoData.topics.join(' · ')}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Sticky Contiguous Download & Metadata Modules (4 cols) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
            <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                  Get {displayName}
                </h2>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch}
                </span>
              </div>

              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Direct download from official GitHub releases and archives.
              </p>

              {/* OS Platform Selector when binary assets exist */}
              {availablePlatforms.length > 0 && (
                <div className="mt-5">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Platform</div>
                  <div className="flex flex-wrap gap-1 p-1 bg-[#F1F3F7] dark:bg-[#1B2230] rounded-lg">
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
                            ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        {platform}
                      </button>
                    ))}
                  </div>

                  {/* Specific file selector if multiple builds exist for selected platform */}
                  <div className="mt-3">
                    <label htmlFor="asset-select" className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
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
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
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
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Source Package</div>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F3F7] dark:bg-[#1B2230] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setSelectedAssetId('source-zip')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        selectedAssetId === 'source-zip'
                          ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                      }`}
                    >
                      ZIP Archive
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAssetId('source-tar')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        selectedAssetId === 'source-tar'
                          ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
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
                className="mt-5 w-full py-3 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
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
                      ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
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
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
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

              {/* Quick collection assignment when saved */}
              {isSaved && savedItem && collections.length > 0 && onUpdateItemCuration && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-2">
                  <label
                    htmlFor="detail-collection-select"
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
                  >
                    Collection
                  </label>
                  <select
                    id="detail-collection-select"
                    value={
                      savedItem.collectionId &&
                      collections.some((c) => c.id === savedItem.collectionId)
                        ? savedItem.collectionId
                        : ''
                    }
                    onChange={(e) =>
                      onUpdateItemCuration(savedItem.fullName, {
                        collectionId: e.target.value || null,
                      })
                    }
                    className="text-xs font-medium bg-transparent text-[#111318] dark:text-slate-100 focus:outline-none cursor-pointer truncate max-w-[170px]"
                  >
                    <option value="" className="bg-white dark:bg-[#121620]">
                      Uncategorized
                    </option>
                    {collections.map((col) => (
                      <option
                        key={col.id}
                        value={col.id}
                        className="bg-white dark:bg-[#121620]"
                      >
                        {col.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {onToggleCompare && (
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleCompare(currentStoreApp)}
                    aria-pressed={isCompared}
                    className={`flex-1 py-2.5 px-4 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                      isCompared
                        ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <GitCompareArrows className="w-4 h-4 shrink-0" />
                    <span>{isCompared ? 'Selected for Compare' : 'Compare Repository'}</span>
                  </button>
                  {isCompared && onOpenCompare && (
                    <button
                      type="button"
                      onClick={onOpenCompare}
                      className="py-2.5 px-3.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open
                    </button>
                  )}
                </div>
              )}

              {/* Quick CLI Install / Clone Block */}
              <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Install via Terminal</span>
                  <div className="flex items-center gap-2 text-xs">
                    {initialApp?.installHint && (
                      <button
                        type="button"
                        onClick={() => setInstallMethod('hint')}
                        className={`cursor-pointer transition-colors ${
                          installMethod === 'hint'
                            ? 'text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                            : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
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
                          ? 'text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                      }`}
                    >
                      Git
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstallMethod('gh')}
                      className={`cursor-pointer transition-colors ${
                        installMethod === 'gh'
                          ? 'text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                      }`}
                    >
                      GitHub CLI
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-2.5">
                  <code className="flex-1 font-mono text-xs text-[#111318] dark:text-slate-100 truncate">
                    {activeInstallCommand}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCommand}
                    aria-label="Copy install command"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] shrink-0 cursor-pointer"
                  >
                    {copiedCmd ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Quick direct links */}
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <a
                  href={getSourceZipUrl(owner, repo, defaultBranch)}
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors"
                >
                  Source ZIP
                </a>
                <a
                  href={getSourceTarUrl(owner, repo, defaultBranch)}
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors"
                >
                  Source TAR.GZ
                </a>
                <a
                  href={`${safeGitHubUrl}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors"
                >
                  All Releases
                </a>
              </div>
            </div>

            {/* Repository Metadata Summary Card (30-Day Star Growth, License, Last Commit Timestamp, Language Breakdown) */}
            <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                  Repository Metadata
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Full details
                </button>
              </div>

              {/* 30-Day Stargazing Growth Sparkline */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <StarGrowthSparkline
                  data={starGrowth}
                  loading={starGrowthLoading}
                  error={starGrowthError}
                  variant="compact"
                />
              </div>

              {/* Last Commit Timestamp & Summary */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                    <span>Last Commit</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatRelativeDate(lastCommitTimestamp)}
                  </span>
                </div>
                <div className="mt-1.5 font-mono text-xs text-[#111318] dark:text-slate-100 tabular-nums">
                  {loading && !lastCommitTimestamp
                    ? 'Loading commit timestamp...'
                    : formatFullDateTime(lastCommitTimestamp)}
                </div>
                {latestCommit && (
                  <div className="mt-2 rounded-lg bg-[#F8F9FB] dark:bg-[#0E121B] border border-slate-100 dark:border-slate-800/80 px-3 py-2">
                    <p className="text-xs text-[#111318] dark:text-slate-100 line-clamp-2 leading-relaxed">
                      {latestCommit.message}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">{latestCommit.authorName}</span>
                      {safeCommitUrl ? (
                        <a
                          href={safeCommitUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[#1D4ED8] dark:text-[#60A5FA] hover:underline shrink-0"
                        >
                          <GitCommitHorizontal className="w-3 h-3" />
                          <span>{latestCommit.shortSha}</span>
                        </a>
                      ) : (
                        <span className="font-mono shrink-0">{latestCommit.shortSha}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Contributors */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <a
                  href={safeContributorsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-2 text-xs rounded-lg -mx-2 px-2 py-1.5 hover:bg-[#F8F9FB] dark:hover:bg-[#0E121B] transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                    <Users className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors" />
                    <span>Contributors</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0">
                    <span>
                      {contributorsLoading && formattedContributorsCount === null
                        ? 'Loading...'
                        : formattedContributorsCount !== null
                          ? formattedContributorsCount
                          : 'View on GitHub'}
                    </span>
                    <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors" />
                  </span>
                </a>
              </div>

              {/* License Information */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <Scale className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                    <span>License</span>
                  </span>
                  {licenseSpdx && (
                    <span className="font-mono text-slate-500 dark:text-slate-400">{licenseSpdx}</span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#111318] dark:text-slate-100 font-medium truncate">
                    {licenseFullName}
                  </span>
                  {safeLicenseUrl && (
                    <a
                      href={safeLicenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>{licenseDetails?.fileName || 'LICENSE'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              {/* Language Breakdown */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Languages</span>
                  {languageEntries.length > 0 && (
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {Object.keys(languages).length}{' '}
                      {Object.keys(languages).length === 1 ? 'language' : 'languages'}
                    </span>
                  )}
                </div>

                {loading && languageEntries.length === 0 ? (
                  <div className="mt-2.5 space-y-2 animate-pulse">
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
                    <div className="h-3 w-2/3 rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                ) : languageEntries.length > 0 ? (
                  <div className="mt-2.5">
                    <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                      {languageEntries.map((lang) => (
                        <div
                          key={lang.name}
                          style={{
                            width: `${Math.max(lang.pct, 2)}%`,
                            backgroundColor: LANGUAGE_COLORS[lang.name] || '#64748B',
                          }}
                          title={`${lang.name}: ${lang.pct.toFixed(1)}%`}
                        />
                      ))}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
                      {languageEntries.slice(0, 6).map((lang) => (
                        <div
                          key={lang.name}
                          className="flex items-center justify-between gap-1.5 text-xs min-w-0"
                        >
                          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: LANGUAGE_COLORS[lang.name] || '#64748B',
                              }}
                            />
                            <span className="truncate">{lang.name}</span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {lang.pct.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Primary language: <span className="text-[#111318] dark:text-slate-100 font-medium">{primaryLanguage}</span>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>

        <SimilarReposSection
          owner={owner}
          repo={repo}
          languageColors={LANGUAGE_COLORS}
          comparedSet={comparedSet}
          onSelectRepo={onSelectRepo}
          onToggleCompare={onToggleCompare}
        />
        </>
      )}

      {shareToastVisible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] px-3.5 py-2.5 shadow-lg text-xs font-medium"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>Copied!</span>
          <span className="font-mono text-[11px] text-slate-300 dark:text-slate-600 max-w-[200px] truncate">
            {owner}/{repo}
          </span>
        </div>
      )}
    </div>
  );
}
