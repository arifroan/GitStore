import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitCommitHorizontal,
  GitCompareArrows,
  Globe,
  Layers,
  Link2,
  Loader2,
  Package,
  Scale,
  Share2,
  ShieldCheck,
  Star,
  Terminal,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import type { User } from 'firebase/auth';
import type {
  GitHubContributorsSummary,
  GitHubLatestCommit,
  GitHubLicenseDetails,
  GitHubRelease,
  GitHubReleaseAsset,
  GitHubRepoAnalyticsResponse,
  GitHubRepoDependenciesResponse,
  GitHubRepoResponse,
  GitHubStarGrowthResponse,
  GitHubStarHistoryResponse,
  LatestReleaseSummary,
  LibraryCollection,
  LibraryItem,
  MembershipLevel,
  ModerationReportInput,
  RepoReviewItem,
  StoreApp,
} from '../types/store';
import {
  detectAssetPlatform,
  fetchGitHubContributors,
  fetchGitHubLanguages,
  fetchGitHubLatestCommit,
  fetchGitHubLicense,
  fetchGitHubReadme,
  fetchGitHubReleases,
  fetchGitHubRepo,
  fetchGitHubRepoAnalytics,
  fetchGitHubRepoDependencies,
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
import ReleaseFrequencySparkline from './ReleaseFrequencySparkline';
import SimilarReposSection from './SimilarReposSection';
import LicenseBadgeTooltip from './LicenseBadgeTooltip';
import { LanguageBadge } from './RepoMetaBadge';
import ReadmeTab from './ReadmeTab';
import ReleasesTab from './ReleasesTab';
import SpringVersionBadge from './SpringVersionBadge';
import RepoHealthCard from './RepoHealthCard';
import RepoCommunityPanel from './RepoCommunityPanel';

const StarHistoryChart = lazy(() => import('./StarHistoryChart'));
const AiRepoBriefPanel = lazy(() => import('./AiRepoBriefPanel'));
const DependenciesTab = lazy(() => import('./DependenciesTab'));
const SourceBrowserTab = lazy(() => import('./SourceBrowserTab'));
const AnalyticsTab = lazy(() => import('./AnalyticsTab'));
const ShareRepoModal = lazy(() => import('./ShareRepoModal'));
const ContributorsModal = lazy(() => import('./ContributorsModal'));

function DetailPanelFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-3 animate-pulse"
    >
      <div className="h-4 w-40 rounded bg-slate-200/80 dark:bg-slate-800" />
      <div className="h-3 w-64 rounded bg-slate-100 dark:bg-slate-800/70" />
      <div className="h-36 w-full rounded-lg bg-slate-100/80 dark:bg-slate-800/50" />
    </div>
  );
}
import RepoAlternativesSection from './RepoAlternativesSection';
import ArchiveDownloadBadge, { summarizeReleaseArchiveDownloads } from './ArchiveDownloadBadge';
import { computeRepoHealth } from '../lib/repoHealth';
import {
  buildEnvironmentInstallerPresets,
  buildInstallSuggestions,
  detectUserOS,
  extractReadmeInstallationSection,
  getArtifactInstallGuide,
  OS_LABELS,
  type DetectedOS,
  type EnvPresetId,
} from '../lib/installSuggestions';
import { assessMaintenanceRisk } from '../lib/repoAlternatives';
import {
  deleteRepoReview,
  fetchRepoArchiveDownloadStats,
  fetchRepoCommunityData,
  publishSharedRepoLink,
  recordRepoArchiveDownload,
  toggleRepoUpvote,
  upsertRepoReview,
  type RepoArchiveDownloadCounts,
} from '../lib/firebase';
import {
  buildCloudRepoShareUrl,
  buildDirectRepoShareUrl,
  isValidShareId,
  type RepoDetailTabId,
  type SharedRepoFinding,
} from '../lib/libraryShare';

export interface RepoBreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface RepoDetailViewProps {
  owner: string;
  repo: string;
  initialApp?: StoreApp | null;
  breadcrumbs?: RepoBreadcrumbItem[];
  backLabel?: string;
  isSaved: boolean;
  savedItem?: LibraryItem | null;
  collections?: LibraryCollection[];
  isCompared?: boolean;
  comparedSet?: Set<string>;
  user?: User | null;
  githubUsername?: string | null;
  currentUsername?: string | null;
  currentPhotoUrl?: string | null;
  currentMembershipLevel?: MembershipLevel | null;
  blockedUids?: Set<string>;
  sharedFinding?: SharedRepoFinding | null;
  onDismissSharedFinding?: () => void;
  onOpenAuth?: () => void;
  onOpenMemberProfile?: (username: string) => void;
  onBlockAuthor?: (authorUid: string, authorName: string, authorUsername?: string) => Promise<void>;
  onReportReview?: (input: ModerationReportInput) => Promise<void>;
  onBack: () => void;
  onSelectRepo?: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onToggleSave: (app: StoreApp) => void;
  onUpdateItemCuration?: (
    fullName: string,
    patch: { collectionId?: string | null; note?: string; tags?: string[]; wishlisted?: boolean }
  ) => void;
  onToggleCompare?: (app: StoreApp) => void;
  onOpenCompare?: () => void;
  onReleaseSnapshot?: (fullName: string, latest: LatestReleaseSummary | null) => void;
}

type DetailTab = RepoDetailTabId;

const DETAIL_TAB_ORDER: DetailTab[] = [
  'overview',
  'readme',
  'analytics',
  'releases',
  'dependencies',
  'files',
  'details',
];

const PLATFORM_ORDER: AssetPlatform[] = [
  'macOS',
  'Windows',
  'Linux',
  'Android',
  'Source & Other',
];

const FILES_FILTER_STORAGE_PREFIX = 'gitihub:repo-files-filter:';

function getFilesFilterStorageKey(owner: string, repo: string): string {
  return `${FILES_FILTER_STORAGE_PREFIX}${owner.toLowerCase()}/${repo.toLowerCase()}`;
}

function readPersistedFilesFilter(owner: string, repo: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(getFilesFilterStorageKey(owner, repo)) ?? '';
  } catch {
    return '';
  }
}

function writePersistedFilesFilter(owner: string, repo: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getFilesFilterStorageKey(owner, repo);
    if (value) {
      window.sessionStorage.setItem(key, value);
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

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
  breadcrumbs,
  backLabel,
  isSaved,
  savedItem,
  collections = [],
  isCompared = false,
  comparedSet,
  user = null,
  githubUsername = null,
  currentUsername = null,
  currentPhotoUrl = null,
  currentMembershipLevel = null,
  blockedUids,
  sharedFinding = null,
  onDismissSharedFinding,
  onOpenAuth,
  onOpenMemberProfile,
  onBlockAuthor,
  onReportReview,
  onBack,
  onSelectRepo,
  onToggleSave,
  onUpdateItemCuration,
  onToggleCompare,
  onOpenCompare,
  onReleaseSnapshot,
}: RepoDetailViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const smoothScrollY = useSpring(scrollY, {
    stiffness: 320,
    damping: 36,
    mass: 0.45,
  });
  const [isHeaderPinned, setIsHeaderPinned] = useState(false);

  useMotionValueEvent(scrollY, 'change', (latest) => {
    const pinned = latest > 96;
    setIsHeaderPinned((prev) => (prev === pinned ? prev : pinned));
  });

  const heroTitleScale = useTransform(smoothScrollY, [0, 145], [1, 0.86]);
  const heroTitleY = useTransform(smoothScrollY, [0, 145], [0, -8]);
  const heroTitleOpacity = useTransform(smoothScrollY, [0, 145], [1, 0.3]);

  const stickyTitleOpacity = useTransform(smoothScrollY, [48, 132], [0, 1]);
  const stickyTitleY = useTransform(smoothScrollY, [48, 132], [8, 0]);
  const stickyTitleScale = useTransform(smoothScrollY, [48, 132], [1.08, 1]);

  const [activeTab, setActiveTab] = useState<DetailTab>(sharedFinding?.activeTab ?? 'overview');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [filesFilterTerm, setFilesFilterTerm] = useState<string>(() =>
    readPersistedFilesFilter(owner, repo)
  );

  const handleFilesFilterTermChange = useCallback(
    (nextTerm: string) => {
      setFilesFilterTerm(nextTerm);
      writePersistedFilesFilter(owner, repo, nextTerm);
    },
    [owner, repo]
  );

  const handleSelectTab = useCallback(
    (nextTab: DetailTab) => {
      if (nextTab === activeTab) return;
      const prevIdx = DETAIL_TAB_ORDER.indexOf(activeTab);
      const nextIdx = DETAIL_TAB_ORDER.indexOf(nextTab);
      setTabDirection(nextIdx >= prevIdx ? 1 : -1);
      setActiveTab(nextTab);
    },
    [activeTab]
  );

  const handleOpenReleasesTab = useCallback(() => {
    handleSelectTab('releases');
  }, [handleSelectTab]);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [contributorsModalOpen, setContributorsModalOpen] = useState(false);
  const [repoData, setRepoData] = useState<GitHubRepoResponse | null>(null);
  const [releases, setReleases] = useState<GitHubRelease[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(true);
  const [releasesError, setReleasesError] = useState<string | null>(null);
  const [readme, setReadme] = useState<string>('');
  const [readmeMeta, setReadmeMeta] = useState<{
    name: string;
    path: string;
    htmlUrl: string;
  } | null>(null);
  const [readmeLoading, setReadmeLoading] = useState(true);
  const [readmeError, setReadmeError] = useState<string | null>(null);
  const [languages, setLanguages] = useState<Record<string, number>>({});
  const [latestCommit, setLatestCommit] = useState<GitHubLatestCommit | null>(null);
  const [licenseDetails, setLicenseDetails] = useState<GitHubLicenseDetails | null>(null);
  const [contributors, setContributors] = useState<GitHubContributorsSummary | null>(null);
  const [contributorsLoading, setContributorsLoading] = useState(true);
  const [failedHeaderContributorAvatars, setFailedHeaderContributorAvatars] = useState<
    Record<string, boolean>
  >({});
  const [starGrowth, setStarGrowth] = useState<GitHubStarGrowthResponse | null>(null);
  const [starGrowthLoading, setStarGrowthLoading] = useState(true);
  const [starGrowthError, setStarGrowthError] = useState<string | null>(null);
  const [starHistory, setStarHistory] = useState<GitHubStarHistoryResponse | null>(null);
  const [starHistoryLoading, setStarHistoryLoading] = useState(true);
  const [starHistoryError, setStarHistoryError] = useState<string | null>(null);
  const [showLicenseText, setShowLicenseText] = useState(false);
  const [latestChangelogExpanded, setLatestChangelogExpanded] = useState(false);
  const [latestChangelogViewMode, setLatestChangelogViewMode] = useState<'formatted' | 'raw'>(
    'formatted'
  );
  const [changelogCopied, setChangelogCopied] = useState(false);
  const changelogCopiedTimerRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Download & smart install selector state
  const detectedOS = useMemo<DetectedOS>(() => detectUserOS(), []);
  const [selectedPlatform, setSelectedPlatform] = useState<AssetPlatform>(() => {
    if (detectedOS === 'windows') return 'Windows';
    if (detectedOS === 'linux') return 'Linux';
    return 'macOS';
  });
  const [selectedAssetId, setSelectedAssetId] = useState<number | 'source-zip' | 'source-tar'>('source-zip');
  const [targetInstallOS, setTargetInstallOS] = useState<DetectedOS>(detectedOS);
  const [installMethodId, setInstallMethodId] = useState<string>('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [installStepsOpen, setInstallStepsOpen] = useState(false);
  const [copiedVerifyCmd, setCopiedVerifyCmd] = useState(false);
  const [sidebarToolTab, setSidebarToolTab] = useState<'presets' | 'gh'>('presets');
  const [activeEnvPresetId, setActiveEnvPresetId] = useState<EnvPresetId>('docker-compose');
  const [dockerPresetFormat, setDockerPresetFormat] = useState<'cli' | 'yaml'>('cli');
  const [copiedEnvPresetId, setCopiedEnvPresetId] = useState<EnvPresetId | null>(null);
  const [ghCliMode, setGhCliMode] = useState<'clone' | 'release'>('clone');
  const [ghCliCopied, setGhCliCopied] = useState(false);
  const [cloneCopied, setCloneCopied] = useState(false);
  const [copyLinkStatus, setCopyLinkStatus] = useState<'idle' | 'generating' | 'copied'>('idle');
  const [shareStatus, setShareStatus] = useState<'idle' | 'shared' | 'copied'>('idle');
  const [toastFeedback, setToastFeedback] = useState<{ label: string; detail: string } | null>(null);
  const shareToastTimerRef = useRef<number | null>(null);
  const cloneCopiedTimerRef = useRef<number | null>(null);
  const cmdCopiedTimerRef = useRef<number | null>(null);
  const verifyCmdTimerRef = useRef<number | null>(null);
  const envPresetCopiedTimerRef = useRef<number | null>(null);
  const ghCliCopiedTimerRef = useRef<number | null>(null);
  const copyLinkTimerRef = useRef<number | null>(null);
  const copyLinkRequestIdRef = useRef(0);
  const cachedShareLinkRef = useRef<{ key: string; url: string; mode: 'cloud' | 'url' } | null>(null);

  // Dependencies tab state (lazy-loaded on tab activation)
  const [dependenciesData, setDependenciesData] = useState<GitHubRepoDependenciesResponse | null>(null);
  const [dependenciesLoading, setDependenciesLoading] = useState(false);
  const [dependenciesError, setDependenciesError] = useState<string | null>(null);
  const [dependenciesLoaded, setDependenciesLoaded] = useState(false);
  const depsRequestIdRef = useRef(0);

  // Analytics tab state (lazy-loaded on tab activation)
  const [analyticsData, setAnalyticsData] = useState<GitHubRepoAnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsLoaded, setAnalyticsLoaded] = useState(false);
  const analyticsRequestIdRef = useRef(0);

  // Firebase Community Upvotes & Reviews state
  const [communityVoters, setCommunityVoters] = useState<string[]>([]);
  const [communityReviews, setCommunityReviews] = useState<RepoReviewItem[]>([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [communityError, setCommunityError] = useState<string | null>(null);
  const [upvoting, setUpvoting] = useState(false);
  const [trackedArchiveDownloads, setTrackedArchiveDownloads] =
    useState<RepoArchiveDownloadCounts>({ zipCount: 0, tarCount: 0 });
  const [archiveDownloadsLoading, setArchiveDownloadsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveTab(sharedFinding?.activeTab ?? 'overview');
    setShareModalOpen(false);
    setReadme('');
    setReadmeMeta(null);
    setReleasesLoading(true);
    setReleasesError(null);
    setReadmeLoading(true);
    setReadmeError(null);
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
    depsRequestIdRef.current += 1;
    setDependenciesData(null);
    setDependenciesLoading(false);
    setDependenciesError(null);
    setDependenciesLoaded(false);
    analyticsRequestIdRef.current += 1;
    setAnalyticsData(null);
    setAnalyticsLoading(false);
    setAnalyticsError(null);
    setAnalyticsLoaded(false);
    setCopiedCmd(false);
    setActiveEnvPresetId('docker-compose');
    setDockerPresetFormat('cli');
    setCopiedEnvPresetId(null);
    setGhCliMode('clone');
    setGhCliCopied(false);
    setCloneCopied(false);
    copyLinkRequestIdRef.current += 1;
    cachedShareLinkRef.current = null;
    setCopyLinkStatus('idle');
    setShareStatus('idle');
    setToastFeedback(null);
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current);
      shareToastTimerRef.current = null;
    }
    if (cloneCopiedTimerRef.current !== null) {
      window.clearTimeout(cloneCopiedTimerRef.current);
      cloneCopiedTimerRef.current = null;
    }
    if (cmdCopiedTimerRef.current !== null) {
      window.clearTimeout(cmdCopiedTimerRef.current);
      cmdCopiedTimerRef.current = null;
    }
    if (verifyCmdTimerRef.current !== null) {
      window.clearTimeout(verifyCmdTimerRef.current);
      verifyCmdTimerRef.current = null;
    }
    if (envPresetCopiedTimerRef.current !== null) {
      window.clearTimeout(envPresetCopiedTimerRef.current);
      envPresetCopiedTimerRef.current = null;
    }
    if (ghCliCopiedTimerRef.current !== null) {
      window.clearTimeout(ghCliCopiedTimerRef.current);
      ghCliCopiedTimerRef.current = null;
    }
    if (copyLinkTimerRef.current !== null) {
      window.clearTimeout(copyLinkTimerRef.current);
      copyLinkTimerRef.current = null;
    }
    if (changelogCopiedTimerRef.current !== null) {
      window.clearTimeout(changelogCopiedTimerRef.current);
      changelogCopiedTimerRef.current = null;
    }
    setLatestChangelogExpanded(false);
    setLatestChangelogViewMode('formatted');
    setChangelogCopied(false);
    setInstallMethodId('');
    setInstallStepsOpen(false);
    setCopiedVerifyCmd(false);
    setSidebarToolTab('presets');
    setTargetInstallOS(detectedOS);
    setFailedHeaderContributorAvatars({});
    setContributorsModalOpen(false);
    setFilesFilterTerm(readPersistedFilesFilter(owner, repo));
    setIsHeaderPinned(typeof window !== 'undefined' ? window.scrollY > 96 : false);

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
          setReleasesError(null);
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
          const relMsg =
            releasesRes.status === 'rejected' && releasesRes.reason instanceof Error
              ? releasesRes.reason.message
              : 'Unable to load GitHub releases right now.';
          if (!/not found|404/i.test(relMsg)) {
            setReleasesError(relMsg);
          }
        }
        setReleasesLoading(false);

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
          setReleasesLoading(false);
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

    async function loadCommunity() {
      setCommunityLoading(true);
      setCommunityError(null);
      try {
        const data = await fetchRepoCommunityData(owner, repo);
        if (!cancelled) {
          setCommunityVoters(data.voterUids);
          setCommunityReviews(data.reviews);
        }
      } catch {
        if (!cancelled) {
          setCommunityError('Community reviews are temporarily unavailable.');
        }
      } finally {
        if (!cancelled) {
          setCommunityLoading(false);
        }
      }
    }

    async function loadArchiveDownloads() {
      setArchiveDownloadsLoading(true);
      setTrackedArchiveDownloads({ zipCount: 0, tarCount: 0 });
      try {
        const stats = await fetchRepoArchiveDownloadStats(owner, repo);
        if (!cancelled) {
          setTrackedArchiveDownloads(stats);
        }
      } catch {
        // Non-blocking: fall back to GitHub release archive counts if Firestore is temporarily unreachable
      } finally {
        if (!cancelled) {
          setArchiveDownloadsLoading(false);
        }
      }
    }

    loadAll();
    loadStarGrowth();
    loadStarHistory();
    void loadCommunity();
    void loadArchiveDownloads();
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
      const data = await fetchGitHubReadme(owner, repo, { force: true });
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

  const handleRetryReleases = useCallback(async () => {
    setReleasesLoading(true);
    setReleasesError(null);
    try {
      const data = await fetchGitHubReleases(owner, repo, { force: true });
      const published = Array.isArray(data) ? data.filter((r) => !r.draft) : [];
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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load GitHub releases right now.';
      if (/not found|404/i.test(msg)) {
        setReleases([]);
      } else {
        setReleasesError(msg);
      }
    } finally {
      setReleasesLoading(false);
    }
  }, [owner, repo, onReleaseSnapshot]);

  const readmeHeadings = useMemo(() => extractMarkdownHeadings(readme), [readme]);
  const readmeReadMinutes = useMemo(() => estimateMarkdownReadMinutes(readme), [readme]);
  const readmeInstallSection = useMemo(() => extractReadmeInstallationSection(readme), [readme]);
  const readmeInstallSlug = useMemo(() => {
    if (!readmeInstallSection) return null;
    const matched = readmeHeadings.find(
      (h) => h.text.trim().toLowerCase() === readmeInstallSection.heading.trim().toLowerCase()
    );
    return matched?.slug || readmeInstallSection.slug;
  }, [readmeInstallSection, readmeHeadings]);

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

  const loadDependencies = useCallback(
    async (force = false) => {
      const requestId = ++depsRequestIdRef.current;
      const targetBranch = repoData?.default_branch || initialApp?.defaultBranch || 'HEAD';
      setDependenciesLoading(true);
      setDependenciesError(null);
      try {
        const res = await fetchGitHubRepoDependencies(owner, repo, {
          branch: targetBranch,
          force,
        });
        if (depsRequestIdRef.current !== requestId) return;
        setDependenciesData(res);
        setDependenciesLoaded(true);
      } catch (err) {
        if (depsRequestIdRef.current !== requestId) return;
        setDependenciesError(
          err instanceof Error ? err.message : 'Unable to inspect repository dependencies.'
        );
      } finally {
        if (depsRequestIdRef.current === requestId) {
          setDependenciesLoading(false);
        }
      }
    },
    [owner, repo, repoData?.default_branch, initialApp?.defaultBranch]
  );

  // Lazy-load dependencies manifest analysis when user opens the Dependencies tab
  useEffect(() => {
    if (
      activeTab !== 'dependencies' ||
      dependenciesLoaded ||
      dependenciesLoading ||
      dependenciesError
    ) {
      return;
    }
    void loadDependencies(false);
  }, [activeTab, dependenciesLoaded, dependenciesLoading, dependenciesError, loadDependencies]);

  const loadAnalytics = useCallback(
    async (force = false) => {
      const requestId = ++analyticsRequestIdRef.current;
      setAnalyticsLoading(true);
      setAnalyticsError(null);
      try {
        const res = await fetchGitHubRepoAnalytics(owner, repo, { force });
        if (analyticsRequestIdRef.current !== requestId) return;
        setAnalyticsData(res);
        setAnalyticsLoaded(true);
      } catch (err) {
        if (analyticsRequestIdRef.current !== requestId) return;
        setAnalyticsError(
          err instanceof Error ? err.message : 'Unable to load repository analytics.'
        );
      } finally {
        if (analyticsRequestIdRef.current === requestId) {
          setAnalyticsLoading(false);
        }
      }
    },
    [owner, repo]
  );

  // Lazy-load repository analytics when user opens the Analytics tab
  useEffect(() => {
    if (
      activeTab !== 'analytics' ||
      analyticsLoaded ||
      analyticsLoading ||
      analyticsError
    ) {
      return;
    }
    void loadAnalytics(false);
  }, [activeTab, analyticsLoaded, analyticsLoading, analyticsError, loadAnalytics]);

  const totalDependencyCount = useMemo(() => {
    if (!dependenciesData) return null;
    return dependenciesData.manifests.reduce((sum, m) => sum + m.counts.total, 0);
  }, [dependenciesData]);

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
  const safeCloneUrl = `${safeGitHubUrl}.git`;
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

  const releaseArchiveSummary = useMemo(
    () => summarizeReleaseArchiveDownloads(releases),
    [releases]
  );

  const totalZipArchiveDownloads =
    releaseArchiveSummary.zipDownloads + trackedArchiveDownloads.zipCount;
  const totalTarArchiveDownloads =
    releaseArchiveSummary.tarDownloads + trackedArchiveDownloads.tarCount;

  const handlePrimaryDownloadClick = useCallback(() => {
    // Only track source archive downloads in Firestore; GitHub counts release asset downloads natively
    if (selectedAsset) return;
    const format: 'zip' | 'tar' = selectedAssetId === 'source-tar' ? 'tar' : 'zip';
    setTrackedArchiveDownloads((prev) => ({
      zipCount: prev.zipCount + (format === 'zip' ? 1 : 0),
      tarCount: prev.tarCount + (format === 'tar' ? 1 : 0),
    }));
    void recordRepoArchiveDownload(user ?? null, owner, repo, format)
      .then((updated) => {
        if (updated) {
          setTrackedArchiveDownloads(updated);
        }
      })
      .catch(() => {
        // Non-blocking: never interrupt the browser download
      });
  }, [selectedAsset, selectedAssetId, user, owner, repo]);

  const installSuggestions = useMemo(
    () =>
      buildInstallSuggestions({
        owner,
        repo,
        os: targetInstallOS,
        primaryLanguage: repoData?.language || initialApp?.language,
        languages,
        topics: repoData?.topics ?? [],
        category: initialApp?.category,
        platforms: initialApp?.platforms,
        readme,
        installHint: initialApp?.installHint,
        latestReleaseAssets: latestRelease?.assets ?? [],
      }),
    [
      owner,
      repo,
      targetInstallOS,
      repoData?.language,
      repoData?.topics,
      initialApp?.language,
      initialApp?.category,
      initialApp?.platforms,
      initialApp?.installHint,
      languages,
      readme,
      latestRelease?.assets,
    ]
  );

  const activeInstallSuggestion = useMemo(() => {
    if (installMethodId) {
      const matched = installSuggestions.find((s) => s.id === installMethodId);
      if (matched) return matched;
    }
    return installSuggestions[0];
  }, [installSuggestions, installMethodId]);

  const activeInstallCommand =
    activeInstallSuggestion?.command || `git clone https://github.com/${owner}/${repo}.git`;

  const activeInstallPrompt = useMemo(() => {
    const lower = activeInstallCommand.trim().toLowerCase();
    if (
      lower.startsWith('winget ') ||
      lower.startsWith('choco ') ||
      lower.startsWith('scoop ') ||
      lower.startsWith('irm ') ||
      lower.startsWith('iwr ')
    ) {
      return 'PS>';
    }
    return '$';
  }, [activeInstallCommand]);

  const selectedArtifactInstallGuide = useMemo(
    () =>
      selectedAsset
        ? getArtifactInstallGuide(
            selectedAsset.name,
            selectedAsset.browser_download_url,
            targetInstallOS,
            repo,
            latestRelease?.tag_name
          )
        : null,
    [selectedAsset, targetInstallOS, repo, latestRelease?.tag_name]
  );

  const envInstallerPresets = useMemo(
    () =>
      buildEnvironmentInstallerPresets({
        owner,
        repo,
        defaultBranch,
        category: initialApp?.category,
        topics: repoData?.topics ?? [],
        readme,
        installHint: initialApp?.installHint,
        latestReleaseAssets: latestRelease?.assets ?? [],
      }),
    [
      owner,
      repo,
      defaultBranch,
      initialApp?.category,
      initialApp?.installHint,
      repoData?.topics,
      readme,
      latestRelease?.assets,
    ]
  );

  const activeEnvPreset = useMemo(
    () => envInstallerPresets.find((preset) => preset.id === activeEnvPresetId) ?? envInstallerPresets[0],
    [envInstallerPresets, activeEnvPresetId]
  );

  const activeEnvSnippet =
    activeEnvPreset.id === 'docker-compose' && dockerPresetFormat === 'yaml' && activeEnvPreset.composeYaml
      ? activeEnvPreset.composeYaml
      : activeEnvPreset.command;

  const ghCliCommand =
    ghCliMode === 'release' && latestRelease?.tag_name
      ? `gh release download ${latestRelease.tag_name} -R ${owner}/${repo}`
      : `gh repo clone ${owner}/${repo}`;

  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current !== null) {
        window.clearTimeout(shareToastTimerRef.current);
      }
      if (cloneCopiedTimerRef.current !== null) {
        window.clearTimeout(cloneCopiedTimerRef.current);
      }
      if (cmdCopiedTimerRef.current !== null) {
        window.clearTimeout(cmdCopiedTimerRef.current);
      }
      if (verifyCmdTimerRef.current !== null) {
        window.clearTimeout(verifyCmdTimerRef.current);
      }
      if (envPresetCopiedTimerRef.current !== null) {
        window.clearTimeout(envPresetCopiedTimerRef.current);
      }
      if (ghCliCopiedTimerRef.current !== null) {
        window.clearTimeout(ghCliCopiedTimerRef.current);
      }
      if (copyLinkTimerRef.current !== null) {
        window.clearTimeout(copyLinkTimerRef.current);
      }
    };
  }, []);

  const copyTextWithFallback = useCallback(async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        return document.execCommand('copy');
      } finally {
        textarea.remove();
      }
    }
  }, []);

  const showToastFeedback = useCallback((label: string, detail: string) => {
    setToastFeedback({ label, detail });
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current);
    }
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareStatus('idle');
      setToastFeedback(null);
      shareToastTimerRef.current = null;
    }, 2200);
  }, []);

  const handleCopyCommand = async () => {
    const ok = await copyTextWithFallback(activeInstallCommand);
    if (ok) {
      setCopiedCmd(true);
      if (cmdCopiedTimerRef.current !== null) {
        window.clearTimeout(cmdCopiedTimerRef.current);
      }
      cmdCopiedTimerRef.current = window.setTimeout(() => {
        setCopiedCmd(false);
        cmdCopiedTimerRef.current = null;
      }, 2200);
      showToastFeedback('Copied!', activeInstallCommand);
    }
  };

  const handleCopyVerifyCommand = async () => {
    if (!selectedArtifactInstallGuide) return;
    const ok = await copyTextWithFallback(selectedArtifactInstallGuide.verifyCommand);
    if (ok) {
      setCopiedVerifyCmd(true);
      if (verifyCmdTimerRef.current !== null) {
        window.clearTimeout(verifyCmdTimerRef.current);
      }
      verifyCmdTimerRef.current = window.setTimeout(() => {
        setCopiedVerifyCmd(false);
        verifyCmdTimerRef.current = null;
      }, 2200);
      showToastFeedback('Verification command copied', selectedArtifactInstallGuide.verifyCommand);
    }
  };

  const handleCopyGhCliCommand = async () => {
    const ok = await copyTextWithFallback(ghCliCommand);
    if (ok) {
      setGhCliCopied(true);
      if (ghCliCopiedTimerRef.current !== null) {
        window.clearTimeout(ghCliCopiedTimerRef.current);
      }
      ghCliCopiedTimerRef.current = window.setTimeout(() => {
        setGhCliCopied(false);
        ghCliCopiedTimerRef.current = null;
      }, 2200);
      showToastFeedback('GitHub CLI command copied', ghCliCommand);
    }
  };

  const handleOneClickEnvPreset = async (
    presetId: EnvPresetId,
    formatOverride?: 'cli' | 'yaml'
  ) => {
    const preset = envInstallerPresets.find((item) => item.id === presetId);
    if (!preset) return;
    setActiveEnvPresetId(presetId);
    const nextFormat = formatOverride ?? dockerPresetFormat;
    const isYaml = presetId === 'docker-compose' && nextFormat === 'yaml' && Boolean(preset.composeYaml);
    const payload = isYaml && preset.composeYaml ? preset.composeYaml : preset.command;
    const ok = await copyTextWithFallback(payload);
    if (ok) {
      setCopiedEnvPresetId(presetId);
      if (envPresetCopiedTimerRef.current !== null) {
        window.clearTimeout(envPresetCopiedTimerRef.current);
      }
      envPresetCopiedTimerRef.current = window.setTimeout(() => {
        setCopiedEnvPresetId(null);
        envPresetCopiedTimerRef.current = null;
      }, 2200);
      showToastFeedback(
        isYaml ? 'compose.yml copied' : `${preset.label} preset copied`,
        isYaml ? `Docker Compose manifest for ${owner}/${repo}` : payload
      );
    }
  };

  useEffect(() => {
    if (
      sharedFinding &&
      sharedFinding.owner.toLowerCase() === owner.toLowerCase() &&
      sharedFinding.repo.toLowerCase() === repo.toLowerCase() &&
      sharedFinding.activeTab
    ) {
      setActiveTab(sharedFinding.activeTab);
    }
  }, [sharedFinding, owner, repo]);

  const handleCopyCloneUrl = async () => {
    const ok = await copyTextWithFallback(safeCloneUrl);
    if (ok) {
      setCloneCopied(true);
      if (cloneCopiedTimerRef.current !== null) {
        window.clearTimeout(cloneCopiedTimerRef.current);
      }
      cloneCopiedTimerRef.current = window.setTimeout(() => {
        setCloneCopied(false);
        cloneCopiedTimerRef.current = null;
      }, 2200);
      showToastFeedback('Clone URL copied', safeCloneUrl);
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

  const handleCopyShareableLink = async () => {
    if (copyLinkStatus === 'generating') return;

    const matchingFinding =
      sharedFinding &&
      sharedFinding.owner.toLowerCase() === owner.toLowerCase() &&
      sharedFinding.repo.toLowerCase() === repo.toLowerCase()
        ? sharedFinding
        : null;

    const canPublishCloud = Boolean(user && user.emailVerified);
    const personalNote = savedItem?.note?.trim() ?? '';
    const personalTags = savedItem?.tags ?? [];
    const effectiveNote = personalNote || matchingFinding?.note?.trim() || '';
    const effectiveTags = personalTags.length > 0 ? personalTags : matchingFinding?.tags ?? [];

    const rawDisplayName = user?.displayName?.trim() ?? '';
    const safeUserDisplayName =
      rawDisplayName &&
      !rawDisplayName.includes('@gmail.') &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawDisplayName)
        ? rawDisplayName.slice(0, 60)
        : undefined;
    const effectiveCurator = githubUsername
      ? `@${githubUsername}`
      : safeUserDisplayName ?? matchingFinding?.curator ?? undefined;

    const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}::${activeTab}::${effectiveNote}::${effectiveTags.join('|')}::${effectiveCurator ?? ''}::${canPublishCloud ? 'cloud' : 'url'}`;
    const requestId = ++copyLinkRequestIdRef.current;

    let resolvedUrl = '';
    let resolvedMode: 'cloud' | 'url' = 'url';

    if (cachedShareLinkRef.current && cachedShareLinkRef.current.key === cacheKey) {
      resolvedUrl = cachedShareLinkRef.current.url;
      resolvedMode = cachedShareLinkRef.current.mode;
    } else if (
      matchingFinding &&
      matchingFinding.source === 'cloud' &&
      isValidShareId(matchingFinding.id) &&
      (matchingFinding.activeTab ?? 'overview') === activeTab &&
      !personalNote &&
      personalTags.length === 0
    ) {
      resolvedUrl = buildCloudRepoShareUrl(matchingFinding.id);
      resolvedMode = 'cloud';
      cachedShareLinkRef.current = { key: cacheKey, url: resolvedUrl, mode: resolvedMode };
    } else if (canPublishCloud && user && user.emailVerified) {
      setCopyLinkStatus('generating');
      try {
        const published = await publishSharedRepoLink(user, {
          owner: currentStoreApp.owner,
          repo: currentStoreApp.repo,
          name: currentStoreApp.name,
          description: currentStoreApp.description || currentStoreApp.tagline || '',
          category: currentStoreApp.category || 'Developer Tools',
          language: currentStoreApp.language || 'Multi-language',
          stars: currentStoreApp.stars ?? 0,
          defaultBranch: currentStoreApp.defaultBranch || 'main',
          curator: effectiveCurator ?? null,
          note: effectiveNote || null,
          tags: effectiveTags,
          activeTab,
        });
        if (requestId !== copyLinkRequestIdRef.current) return;
        resolvedUrl = buildCloudRepoShareUrl(published.shareId);
        resolvedMode = 'cloud';
        cachedShareLinkRef.current = { key: cacheKey, url: resolvedUrl, mode: resolvedMode };
      } catch {
        if (requestId !== copyLinkRequestIdRef.current) return;
        resolvedUrl = buildDirectRepoShareUrl({
          owner: currentStoreApp.owner,
          repo: currentStoreApp.repo,
          curator: effectiveCurator ?? null,
          note: effectiveNote || null,
          tags: effectiveTags,
          activeTab,
        });
        resolvedMode = 'url';
        cachedShareLinkRef.current = { key: cacheKey, url: resolvedUrl, mode: resolvedMode };
      }
    } else {
      resolvedUrl = buildDirectRepoShareUrl({
        owner: currentStoreApp.owner,
        repo: currentStoreApp.repo,
        curator: effectiveCurator ?? null,
        note: effectiveNote || null,
        tags: effectiveTags,
        activeTab,
      });
      resolvedMode = 'url';
      cachedShareLinkRef.current = { key: cacheKey, url: resolvedUrl, mode: resolvedMode };
    }

    if (requestId !== copyLinkRequestIdRef.current) return;

    const copied = await copyTextWithFallback(resolvedUrl);
    if (requestId !== copyLinkRequestIdRef.current) return;

    if (copied) {
      setCopyLinkStatus('copied');
      if (copyLinkTimerRef.current !== null) {
        window.clearTimeout(copyLinkTimerRef.current);
      }
      copyLinkTimerRef.current = window.setTimeout(() => {
        setCopyLinkStatus('idle');
        copyLinkTimerRef.current = null;
      }, 2200);
      showToastFeedback(
        resolvedMode === 'cloud' ? 'Permanent link copied' : 'Shareable link copied',
        resolvedUrl
      );
    } else {
      setCopyLinkStatus('idle');
      setShareModalOpen(true);
    }
  };

  const handleShare = async () => {
    const matchingFinding =
      sharedFinding &&
      sharedFinding.owner.toLowerCase() === owner.toLowerCase() &&
      sharedFinding.repo.toLowerCase() === repo.toLowerCase()
        ? sharedFinding
        : null;

    const personalNote = savedItem?.note?.trim() ?? '';
    const personalTags = savedItem?.tags ?? [];
    const effectiveNote = personalNote || matchingFinding?.note?.trim() || '';
    const effectiveTags = personalTags.length > 0 ? personalTags : matchingFinding?.tags ?? [];

    const rawDisplayName = user?.displayName?.trim() ?? '';
    const safeUserDisplayName =
      rawDisplayName &&
      !rawDisplayName.includes('@gmail.') &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawDisplayName)
        ? rawDisplayName.slice(0, 60)
        : undefined;
    const effectiveCurator = githubUsername
      ? `@${githubUsername}`
      : safeUserDisplayName ?? matchingFinding?.curator ?? undefined;
    const canPublishCloud = Boolean(user && user.emailVerified);
    const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}::${activeTab}::${effectiveNote}::${effectiveTags.join('|')}::${effectiveCurator ?? ''}::${canPublishCloud ? 'cloud' : 'url'}`;

    let shareUrl = '';
    if (cachedShareLinkRef.current && cachedShareLinkRef.current.key === cacheKey) {
      shareUrl = cachedShareLinkRef.current.url;
    } else if (
      matchingFinding &&
      matchingFinding.source === 'cloud' &&
      isValidShareId(matchingFinding.id) &&
      (matchingFinding.activeTab ?? 'overview') === activeTab &&
      !personalNote &&
      personalTags.length === 0
    ) {
      shareUrl = buildCloudRepoShareUrl(matchingFinding.id);
    } else {
      shareUrl = buildDirectRepoShareUrl({
        owner: currentStoreApp.owner,
        repo: currentStoreApp.repo,
        curator: effectiveCurator ?? null,
        note: effectiveNote || null,
        tags: effectiveTags,
        activeTab,
      });
    }

    const shareText = effectiveNote
      ? `${displayName} (${owner}/${repo}) — ${effectiveNote.slice(0, 180)}`
      : displayDesc
        ? `${displayName} (${owner}/${repo}) — ${displayDesc.slice(0, 180)}`
        : `Explore ${owner}/${repo} on GitShelf`;

    const shareData: ShareData = {
      title: `${displayName} · ${owner}/${repo}`,
      text: shareText,
      url: shareUrl,
    };

    const canUseNativeShare =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (typeof navigator.canShare !== 'function' || navigator.canShare(shareData));

    if (canUseNativeShare) {
      try {
        await navigator.share(shareData);
        setShareStatus('shared');
        showToastFeedback('Shared repository', `${owner}/${repo}`);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall through to the in-app social share modal if native share is unavailable or blocked
      }
    }

    setShareModalOpen(true);
  };

  const repoHealth = useMemo(
    () =>
      computeRepoHealth(currentStoreApp, {
        weeklyCommits: analyticsData?.commitsPerWeekAvg ?? undefined,
        releaseCount: releases.length > 0 ? releases.length : undefined,
        latestReleaseDate: latestRelease?.published_at ?? undefined,
        contributorCount: contributors?.count ?? undefined,
        hasLicense: Boolean(licenseSpdx),
      }),
    [
      currentStoreApp,
      analyticsData?.commitsPerWeekAvg,
      releases.length,
      latestRelease?.published_at,
      contributors?.count,
      licenseSpdx,
    ]
  );

  const maintenanceRisk = useMemo(
    () =>
      assessMaintenanceRisk(currentStoreApp, repoHealth, {
        lastCommitTimestamp,
        analyticsActivityLevel: analyticsData?.activityLevel ?? null,
      }),
    [currentStoreApp, repoHealth, lastCommitTimestamp, analyticsData?.activityLevel]
  );

  const hasUpvoted = Boolean(user && communityVoters.includes(user.uid));
  const upvoteCount = communityVoters.length;

  const handleToggleUpvote = async () => {
    if (!user) {
      onOpenAuth?.();
      return;
    }
    if (user.email && !user.emailVerified) {
      onOpenAuth?.();
      showToastFeedback('Verification required', 'Verify your email to upvote repositories');
      return;
    }
    if (upvoting) return;
    setUpvoting(true);
    try {
      const nextState = await toggleRepoUpvote(user, owner, repo, hasUpvoted);
      setCommunityVoters((prev) =>
        nextState
          ? prev.includes(user.uid)
            ? prev
            : [...prev, user.uid]
          : prev.filter((uid) => uid !== user.uid)
      );
      showToastFeedback(
        nextState ? 'Upvoted repository' : 'Upvote removed',
        `${owner}/${repo}`
      );
    } catch {
      showToastFeedback('Action unavailable', 'Could not update upvote right now');
    } finally {
      setUpvoting(false);
    }
  };

  const handleSubmitReview = async (payload: {
    rating: number;
    useCase: string;
    body: string;
  }) => {
    if (!user) {
      onOpenAuth?.();
      return;
    }
    const authorLabel = githubUsername
      ? `@${githubUsername}`
      : user.displayName || 'Community Member';
    const saved = await upsertRepoReview(user, {
      owner,
      repo,
      authorName: authorLabel,
      authorUsername: currentUsername,
      authorAvatarUrl: currentPhotoUrl ?? user.photoURL,
      authorLevel: currentMembershipLevel,
      rating: payload.rating,
      useCase: payload.useCase,
      body: payload.body,
    });
    setCommunityReviews((prev) => {
      const filtered = prev.filter((r) => r.ownerUid !== saved.ownerUid);
      return [saved, ...filtered];
    });
    showToastFeedback('Review published', `${owner}/${repo}`);
  };

  const handleDeleteReview = async () => {
    if (!user) return;
    await deleteRepoReview(user, owner, repo);
    setCommunityReviews((prev) => prev.filter((r) => r.ownerUid !== user.uid));
    showToastFeedback('Review removed', `${owner}/${repo}`);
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

  const resolvedBreadcrumbs: RepoBreadcrumbItem[] =
    breadcrumbs && breadcrumbs.length > 0
      ? breadcrumbs
      : [{ label: 'Directory', href: '/apps', onClick: onBack }];

  const resolvedBackLabel =
    backLabel || resolvedBreadcrumbs[resolvedBreadcrumbs.length - 1]?.label || 'Directory';

  return (
    <div
      key={`${owner}/${repo}`}
      className="repo-detail-container max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8"
    >
      {/* Sticky Repository Header (scroll-triggered title shrink & pin at top of viewport) */}
      <header
        className={`repo-detail-header sticky top-16 z-30 -mx-4 sm:-mx-6 -mt-6 sm:-mt-8 px-4 sm:px-6 py-3 bg-[#F8F9FB]/92 dark:bg-[#0B0E14]/92 backdrop-blur-md border-b transition-[border-color,box-shadow,background-color] duration-200 ${
          isHeaderPinned
            ? 'border-slate-200 dark:border-slate-800 shadow-[0_1px_10px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_12px_rgba(0,0,0,0.35)]'
            : 'border-slate-200/80 dark:border-slate-800/80'
        }`}
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label={`Back to ${resolvedBackLabel}`}
              title={`Return to ${resolvedBackLabel}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline max-w-[170px] truncate">{resolvedBackLabel}</span>
            </button>

            <motion.span
              style={
                prefersReducedMotion || (error && !repoData && !initialApp)
                  ? undefined
                  : { opacity: stickyTitleOpacity }
              }
              className="h-4 w-px bg-slate-200 dark:bg-slate-800 shrink-0"
              aria-hidden="true"
            />

            <motion.div
              style={
                prefersReducedMotion || (error && !repoData && !initialApp)
                  ? undefined
                  : {
                      opacity: stickyTitleOpacity,
                      y: stickyTitleY,
                      scale: stickyTitleScale,
                      transformOrigin: 'left center',
                    }
              }
              aria-hidden={
                !prefersReducedMotion && !(error && !repoData && !initialApp) && !isHeaderPinned
              }
              className={`flex items-center gap-2 min-w-0 will-change-transform ${
                !prefersReducedMotion && !(error && !repoData && !initialApp) && !isHeaderPinned
                  ? 'pointer-events-none select-none'
                  : ''
              }`}
            >
              <button
                type="button"
                tabIndex={
                  !prefersReducedMotion && !(error && !repoData && !initialApp) && !isHeaderPinned
                    ? -1
                    : 0
                }
                onClick={() =>
                  window.scrollTo({
                    top: 0,
                    behavior: prefersReducedMotion ? 'auto' : 'smooth',
                  })
                }
                title={`Scroll to top of ${displayName}`}
                className="flex items-center gap-2 min-w-0 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] rounded-md"
              >
                {repoData?.owner?.avatar_url && (
                  <img
                    src={repoData.owner.avatar_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-md border border-slate-200 dark:border-slate-700 object-cover bg-white dark:bg-[#121620] shrink-0"
                  />
                )}
                <span className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                  {displayName}
                </span>
              </button>
              <span className="hidden xl:inline font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                {owner}/{repo}
              </span>
              <span
                className="inline-flex items-center gap-1 font-mono text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums shrink-0 pl-1"
                title={`${stars.toLocaleString('en-US')} GitHub stars`}
              >
                <Star
                  className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 fill-amber-500/20 shrink-0"
                  aria-hidden="true"
                />
                <span>{formatCompactNumber(stars)}</span>
              </span>
              <span
                className="hidden md:inline text-slate-300 dark:text-slate-700 shrink-0"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="hidden md:inline font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {primaryLanguage}
              </span>
            </motion.div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
            {safeHomepage && (
              <a
                href={safeHomepage}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden xl:inline-flex items-center gap-1.5 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Website</span>
              </a>
            )}
            <a
              href={safeGitHubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden lg:inline-flex items-center gap-1.5 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              disabled={upvoting}
              onClick={() => void handleToggleUpvote()}
              aria-pressed={hasUpvoted}
              aria-label={hasUpvoted ? `Remove upvote from ${owner}/${repo}` : `Upvote ${owner}/${repo}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums disabled:opacity-60 ${
                hasUpvoted
                  ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{hasUpvoted ? 'Upvoted' : 'Upvote'}</span>
              {upvoteCount > 0 && <span className="font-mono">({upvoteCount})</span>}
            </button>
            <button
              type="button"
              onClick={handleCopyCloneUrl}
              title={safeCloneUrl}
              aria-label={`Copy Git clone URL ${safeCloneUrl} to clipboard`}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cloneCopied
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              {cloneCopied ? (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Terminal className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              )}
              <span>{cloneCopied ? 'Copied!' : 'Clone URL'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShareableLink()}
              disabled={copyLinkStatus === 'generating'}
              title={`Copy permanent shareable link for ${owner}/${repo}`}
              aria-label={`Copy shareable link for ${owner}/${repo} to clipboard`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all duration-150 ease-out hover:scale-[1.03] active:scale-[0.98] disabled:hover:scale-100 motion-reduce:transform-none whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65 ${
                copyLinkStatus === 'copied'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8] dark:hover:border-[#60A5FA]/45 dark:hover:text-[#60A5FA]'
              }`}
            >
              {copyLinkStatus === 'generating' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : copyLinkStatus === 'copied' ? (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">
                {copyLinkStatus === 'generating'
                  ? 'Generating…'
                  : copyLinkStatus === 'copied'
                    ? 'Link Copied'
                    : 'Copy Shareable Link'}
              </span>
              <span className="hidden sm:inline lg:hidden">
                {copyLinkStatus === 'generating'
                  ? 'Generating…'
                  : copyLinkStatus === 'copied'
                    ? 'Copied!'
                    : 'Copy Link'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              title={`Share ${owner}/${repo}`}
              aria-label={`Share ${owner}/${repo}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all duration-150 ease-out hover:scale-[1.03] active:scale-[0.98] motion-reduce:transform-none whitespace-nowrap shrink-0 cursor-pointer ${
                shareStatus === 'copied' || shareStatus === 'shared'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8] dark:hover:border-[#60A5FA]/45 dark:hover:text-[#60A5FA]'
              }`}
            >
              {shareStatus === 'copied' || shareStatus === 'shared' ? (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {shareStatus === 'shared'
                  ? 'Shared'
                  : shareStatus === 'copied'
                    ? 'Link Copied'
                    : 'Share'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Shared Curated Finding Banner */}
      {sharedFinding &&
        sharedFinding.owner.toLowerCase() === owner.toLowerCase() &&
        sharedFinding.repo.toLowerCase() === repo.toLowerCase() && (
          <div className="mt-6 rounded-xl border border-[#1D4ED8]/25 dark:border-[#60A5FA]/30 bg-white dark:bg-[#121620] px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                  <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Shared Finding</span>
                </span>
                {sharedFinding.curator && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Curated by <span className="font-medium text-[#111318] dark:text-slate-100">{sharedFinding.curator}</span>
                    </span>
                  </>
                )}
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {sharedFinding.source === 'cloud' ? 'Cloud permalink' : 'Direct link'}
                </span>
              </div>

              {sharedFinding.note && (
                <p className="text-sm text-[#111318] dark:text-slate-200 leading-relaxed">
                  “{sharedFinding.note}”
                </p>
              )}

              {sharedFinding.tags && sharedFinding.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 pt-0.5">
                  {sharedFinding.tags.map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isSaved && (
                <button
                  type="button"
                  onClick={() => onToggleSave(currentStoreApp)}
                  className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5 shrink-0" />
                  <span>Save to Library</span>
                </button>
              )}
              {onDismissSharedFinding && (
                <button
                  type="button"
                  onClick={onDismissSharedFinding}
                  aria-label="Dismiss shared finding banner"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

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
              Return to {resolvedBackLabel}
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
        <motion.nav
          key={`breadcrumb-${owner}/${repo}`}
          aria-label="Breadcrumb"
          initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
          }
          className="mt-5 flex items-center justify-between gap-4 pb-3.5 border-b border-slate-200/75 dark:border-slate-800/75"
        >
          <ol className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0 overflow-x-auto whitespace-nowrap refined-scrollbar py-0.5">
            {resolvedBreadcrumbs.map((crumb, idx) => (
              <li
                key={`${crumb.label}-${idx}`}
                className="inline-flex items-center gap-1.5 shrink-0"
              >
                {idx > 0 && (
                  <ChevronRight
                    className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0"
                    aria-hidden="true"
                  />
                )}
                {crumb.href ? (
                  <a
                    href={crumb.href}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                        return;
                      }
                      if (crumb.onClick) {
                        e.preventDefault();
                        crumb.onClick();
                      }
                    }}
                    title={crumb.label}
                    className="max-w-[180px] sm:max-w-[260px] truncate hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                  >
                    {crumb.label}
                  </a>
                ) : crumb.onClick ? (
                  <button
                    type="button"
                    onClick={crumb.onClick}
                    title={crumb.label}
                    className="max-w-[180px] sm:max-w-[260px] truncate hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors cursor-pointer"
                  >
                    {crumb.label}
                  </button>
                ) : (
                  <span className="max-w-[180px] sm:max-w-[260px] truncate" title={crumb.label}>
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
            <li className="inline-flex items-center gap-1.5 min-w-0 shrink-0">
              <ChevronRight
                className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0"
                aria-hidden="true"
              />
              <span
                aria-current="page"
                title={`${owner}/${repo}`}
                className="font-medium text-[#111318] dark:text-slate-100 max-w-[180px] sm:max-w-[280px] truncate"
              >
                {displayName}
              </span>
            </li>
          </ol>

          <button
            type="button"
            onClick={onBack}
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[220px] truncate">Back to {resolvedBackLabel}</span>
          </button>
        </motion.nav>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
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
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                  <span>{owner}</span>
                  <span aria-hidden="true">·</span>
                  <LanguageBadge language={primaryLanguage} size="md" />
                  <span aria-hidden="true">·</span>
                  <LicenseBadgeTooltip
                    license={license}
                    licenseSpdx={licenseSpdx}
                    licenseFullName={licenseFullName}
                    licenseUrl={safeLicenseUrl}
                    licenseFilePath={licenseDetails?.path}
                    onInspectLicense={() => {
                      setActiveTab('details');
                      if (licenseDetails?.content) {
                        setShowLicenseText(true);
                      }
                    }}
                  />
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      repoHealth.tone === 'emerald'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : repoHealth.tone === 'blue'
                          ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                          : repoHealth.tone === 'amber'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    Grade {repoHealth.grade} ({repoHealth.score}/100)
                  </span>
                  {maintenanceRisk.isLowMaintenance && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('overview');
                          window.setTimeout(() => {
                            document
                              .getElementById('alternatives')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }, 60);
                        }}
                        className="font-sans font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        View active alternatives
                      </button>
                    </>
                  )}
                </div>
                <motion.h1
                  style={
                    prefersReducedMotion
                      ? undefined
                      : {
                          scale: heroTitleScale,
                          y: heroTitleY,
                          opacity: heroTitleOpacity,
                          transformOrigin: 'left center',
                        }
                  }
                  className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-slate-100 text-balance will-change-transform"
                >
                  {displayName}
                </motion.h1>
                <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                  {displayDesc}
                </p>

                <ArchiveDownloadBadge
                  zipDownloads={totalZipArchiveDownloads}
                  tarDownloads={totalTarArchiveDownloads}
                  loading={loading && releases.length === 0 && archiveDownloadsLoading}
                  onClick={() => {
                    if (releases.length > 0) {
                      handleSelectTab('releases');
                    } else {
                      document
                        .getElementById('repo-download-card')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }
                  }}
                />
              </div>
            </div>

            {/* Top Contributors Horizontal Avatar Strip (clickable to open full contributors modal) */}
            {((contributorsLoading && !contributors?.topContributors?.length) ||
              (contributors?.topContributors && contributors.topContributors.length > 0)) && (
              <div
                aria-label="Top contributors"
                className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2"
              >
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Top contributors
                </span>

                {contributorsLoading && !contributors?.topContributors?.length ? (
                  <div className="flex items-center -space-x-2" aria-hidden="true">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="w-7 h-7 rounded-full bg-slate-200/80 dark:bg-slate-800 ring-2 ring-white dark:ring-[#0B0E14] animate-pulse"
                      />
                    ))}
                  </div>
                ) : (
                  (() => {
                    const allTop = contributors?.topContributors ?? [];
                    const previewAvatars = allTop.slice(0, 8);
                    const totalKnownCount =
                      typeof contributors?.count === 'number' ? contributors.count : allTop.length;
                    const remainingCount = Math.max(0, totalKnownCount - previewAvatars.length);

                    return (
                      <button
                        type="button"
                        onClick={() => setContributorsModalOpen(true)}
                        aria-label={`View top contributors for ${owner}/${repo}`}
                        title="View top contributors"
                        className="group inline-flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0 rounded-lg py-0.5 pr-1.5 -ml-0.5 pl-0.5 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] cursor-pointer"
                      >
                        <span className="flex items-center -space-x-2">
                          {previewAvatars.map((contributor) => {
                            const safeAvatarUrl = toSafeExternalUrl(contributor.avatarUrl);
                            const showImage = Boolean(
                              safeAvatarUrl && !failedHeaderContributorAvatars[contributor.login]
                            );

                            return (
                              <span
                                key={contributor.login}
                                title={
                                  contributor.contributions > 0
                                    ? `@${contributor.login} · ${contributor.contributions.toLocaleString('en-US')} contributions`
                                    : `@${contributor.login}`
                                }
                                className="relative block w-7 h-7 rounded-full ring-2 ring-white dark:ring-[#0B0E14] bg-slate-100 dark:bg-slate-800 overflow-hidden transition-transform duration-150 ease-out group-hover:first:translate-x-0 hover:z-10 hover:scale-110 motion-reduce:transform-none"
                              >
                                {showImage ? (
                                  <img
                                    src={safeAvatarUrl!}
                                    alt={`${contributor.login} avatar`}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    onError={() =>
                                      setFailedHeaderContributorAvatars((prev) => ({
                                        ...prev,
                                        [contributor.login]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="w-full h-full flex items-center justify-center text-[11px] font-mono font-semibold uppercase text-slate-600 dark:text-slate-300">
                                    {contributor.login.slice(0, 1)}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </span>

                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] group-hover:underline underline-offset-2 transition-colors whitespace-nowrap">
                          {remainingCount > 0
                            ? `+${remainingCount.toLocaleString('en-US')}${contributors?.isApproximate ? '+' : ''} more`
                            : `View all (${allTop.length})`}
                        </span>
                      </button>
                    );
                  })()
                )}
              </div>
            )}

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
              {latestRelease ? (
                <button
                  type="button"
                  aria-expanded={latestChangelogExpanded}
                  aria-controls="latest-release-changelog-panel"
                  onClick={() => setLatestChangelogExpanded((prev) => !prev)}
                  title={
                    latestRelease.published_at
                      ? `${formatFullDateTime(latestRelease.published_at)} — Click to ${
                          latestChangelogExpanded ? 'hide' : 'view'
                        } full changelog`
                      : `Click to ${latestChangelogExpanded ? 'hide' : 'view'} full changelog`
                  }
                  className="group text-left rounded-md -m-1.5 p-1.5 hover:bg-[#F8F9FB] dark:hover:bg-[#161B28] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:focus-visible:outline-[#60A5FA] transition-colors duration-150 cursor-pointer"
                >
                  <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>Latest Release</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-transform duration-150 ${
                        latestChangelogExpanded ? 'rotate-180 text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-0.5 font-mono text-base font-medium text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] tabular-nums truncate transition-colors">
                    {latestRelease.tag_name}
                  </div>
                  {latestRelease.published_at && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {formatShortDate(latestRelease.published_at)}
                    </div>
                  )}
                </button>
              ) : (
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Latest Release</div>
                  <div className="mt-0.5 font-mono text-base font-medium text-[#111318] dark:text-slate-100 tabular-nums truncate">
                    {initialApp?.latestVersion || defaultBranch}
                  </div>
                </div>
              )}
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

            {/* Expandable Latest Release Changelog */}
            {loading && !latestRelease ? (
              <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-4 sm:px-5 py-3.5 animate-pulse flex items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="h-3.5 w-48 bg-slate-100 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
                <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded shrink-0" />
              </div>
            ) : latestRelease ? (
              (() => {
                const rawChangelog = (latestRelease.body ?? '').trim();
                const hasChangelog = rawChangelog.length > 0;
                const lineCount = hasChangelog
                  ? rawChangelog.split(/\r?\n/).filter((line) => line.trim().length > 0).length
                  : 0;
                const wordCount = hasChangelog
                  ? rawChangelog.split(/\s+/).filter(Boolean).length
                  : 0;
                const releaseTitle =
                  latestRelease.name &&
                  latestRelease.name.trim() !== latestRelease.tag_name.trim()
                    ? latestRelease.name.trim()
                    : null;
                const safeReleaseUrl = toSafeExternalUrl(latestRelease.html_url);

                const handleCopyChangelog = () => {
                  if (!hasChangelog) return;
                  const finishCopy = () => {
                    setChangelogCopied(true);
                    if (changelogCopiedTimerRef.current !== null) {
                      window.clearTimeout(changelogCopiedTimerRef.current);
                    }
                    changelogCopiedTimerRef.current = window.setTimeout(() => {
                      setChangelogCopied(false);
                      changelogCopiedTimerRef.current = null;
                    }, 2000);
                  };
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(rawChangelog).then(finishCopy).catch(() => {});
                  }
                };

                return (
                  <section
                    aria-label="Latest release changelog"
                    className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden"
                  >
                    <button
                      id="latest-release-changelog-toggle"
                      type="button"
                      aria-expanded={latestChangelogExpanded}
                      aria-controls="latest-release-changelog-panel"
                      onClick={() => setLatestChangelogExpanded((prev) => !prev)}
                      className="w-full min-h-[52px] px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-4 hover:bg-[#F8F9FB] dark:hover:bg-[#161B28] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1D4ED8] dark:focus-visible:outline-[#60A5FA] transition-colors duration-150 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <FileText
                            className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                            Latest Release Changelog
                          </span>
                          <SpringVersionBadge
                            version={latestRelease.tag_name}
                            className="px-1.5 py-0.5 rounded-md bg-[#1D4ED8]/8 dark:bg-[#60A5FA]/12 font-mono text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums"
                          />
                          {releaseTitle && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[260px] sm:max-w-[360px]">
                                {releaseTitle}
                              </span>
                            </>
                          )}
                          {latestRelease.prerelease && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                Pre-release
                              </span>
                            </>
                          )}
                        </div>
                        <div className="mt-1 pl-6 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            Released {formatRelativeDate(latestRelease.published_at)} (
                            {formatShortDate(latestRelease.published_at)})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {hasChangelog
                              ? `${lineCount} ${lineCount === 1 ? 'line' : 'lines'} · ${wordCount.toLocaleString()} ${
                                  wordCount === 1 ? 'word' : 'words'
                                }`
                              : 'No changelog text provided'}
                          </span>
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] whitespace-nowrap shrink-0">
                        <span className="hidden sm:inline">
                          {latestChangelogExpanded ? 'Hide changelog' : 'Show full changelog'}
                        </span>
                        <span className="sm:hidden">
                          {latestChangelogExpanded ? 'Hide' : 'Expand'}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-150 ${
                            latestChangelogExpanded ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                    </button>

                    <AnimatePresence initial={false}>
                      {latestChangelogExpanded && (
                        <motion.div
                          id="latest-release-changelog-panel"
                          role="region"
                          aria-labelledby="latest-release-changelog-toggle"
                          initial={
                            prefersReducedMotion
                              ? { opacity: 1 }
                              : { opacity: 0, y: -4 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          exit={
                            prefersReducedMotion
                              ? { opacity: 1 }
                              : { opacity: 0, y: -4 }
                          }
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }
                          }
                          className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B]"
                        >
                          {hasChangelog && (
                            <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200/70 dark:border-slate-800/70 bg-white/80 dark:bg-[#121620]/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div
                                role="group"
                                aria-label="Changelog display format"
                                className="inline-flex items-center p-0.5 rounded-md bg-[#ECEFF4] dark:bg-[#191F2C]"
                              >
                                <button
                                  type="button"
                                  aria-pressed={latestChangelogViewMode === 'formatted'}
                                  onClick={() => setLatestChangelogViewMode('formatted')}
                                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                                    latestChangelogViewMode === 'formatted'
                                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                                  }`}
                                >
                                  Formatted
                                </button>
                                <button
                                  type="button"
                                  aria-pressed={latestChangelogViewMode === 'raw'}
                                  onClick={() => setLatestChangelogViewMode('raw')}
                                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                                    latestChangelogViewMode === 'raw'
                                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                                  }`}
                                >
                                  Raw text
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={handleCopyChangelog}
                                className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white whitespace-nowrap cursor-pointer"
                              >
                                {changelogCopied ? (
                                  <>
                                    <Check
                                      className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                      aria-hidden="true"
                                    />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Copy changelog</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}

                          <div className="px-4 sm:px-6 py-5">
                            {hasChangelog ? (
                              latestChangelogViewMode === 'formatted' ? (
                                <SafeMarkdown
                                  content={rawChangelog}
                                  owner={owner}
                                  repo={repo}
                                  branch={defaultBranch}
                                  idPrefix={`latest-changelog-${latestRelease.id}`}
                                />
                              ) : (
                                <pre className="whitespace-pre-wrap break-words font-mono text-xs sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto">
                                  {rawChangelog}
                                </pre>
                              )
                            ) : (
                              <p className="text-sm text-slate-600 dark:text-slate-400">
                                No changelog text was published for{' '}
                                <span className="font-mono text-[#111318] dark:text-slate-200">
                                  {latestRelease.tag_name}
                                </span>
                                . Open the release on GitHub to inspect commit history and artifacts.
                              </p>
                            )}
                          </div>

                          <div className="px-4 sm:px-5 py-3 border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#121620] flex flex-wrap items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => setLatestChangelogExpanded(false)}
                              className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white whitespace-nowrap cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5 rotate-180" aria-hidden="true" />
                              <span>Collapse changelog</span>
                            </button>

                            <div className="flex flex-wrap items-center gap-3">
                              {releases.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleSelectTab('releases')}
                                  className="font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] whitespace-nowrap cursor-pointer tabular-nums"
                                >
                                  All releases ({releases.length})
                                </button>
                              )}
                              {safeReleaseUrl && (
                                <a
                                  href={safeReleaseUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap"
                                >
                                  <span>View on GitHub</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </section>
                );
              })()
            ) : null}

            {/* 12-Month Release Frequency Sparkline */}
            <ReleaseFrequencySparkline
              repoFullName={`${owner}/${repo}`}
              releases={releases}
              loading={loading}
              onOpenReleases={handleOpenReleasesTab}
            />

            {/* Interactive View Tabs */}
            <div
              role="tablist"
              aria-label="Repository sections"
              className="mt-6 flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg w-fit max-w-full overflow-x-auto refined-scrollbar"
            >
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'readme', label: 'README' },
                  { id: 'analytics', label: 'Analytics' },
                  { id: 'releases', label: `Releases (${releases.length})` },
                  {
                    id: 'dependencies',
                    label:
                      totalDependencyCount !== null && totalDependencyCount > 0
                        ? `Dependencies (${totalDependencyCount})`
                        : 'Dependencies',
                  },
                  { id: 'files', label: 'Source Browser' },
                  { id: 'details', label: 'Details' },
                ] as const
              ).map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`repo-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`repo-tabpanel-${tab.id}`}
                    onClick={() => handleSelectTab(tab.id)}
                    className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      isSelected
                        ? 'text-[#111318] dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="repo-detail-active-tab-pill"
                        aria-hidden="true"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 480, damping: 36, mass: 0.7 }
                        }
                        className="absolute inset-0 rounded-md bg-white dark:bg-[#242C3D] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Panel Content */}
            <div className="mt-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeTab}
                  id={`repo-tabpanel-${activeTab}`}
                  role="tabpanel"
                  aria-labelledby={`repo-tab-${activeTab}`}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 0, x: tabDirection * 12, y: 2 }
                  }
                  animate={{ opacity: 1, x: 0, y: 0 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 0, x: tabDirection * -8, y: -1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
                  }
                >
              {activeTab === 'overview' && (
                <div>
                  <Suspense fallback={<DetailPanelFallback label="Loading AI repository brief" />}>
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
                  </Suspense>

                  <Suspense fallback={<DetailPanelFallback label="Loading star history chart" />}>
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
                      releases={releases}
                      defaultRange="all"
                    />
                  </Suspense>

                  <RepoHealthCard
                    health={repoHealth}
                    isLiveEnriched={Boolean(repoData || releases.length > 0 || analyticsData)}
                  />

                  {maintenanceRisk.isLowMaintenance && (
                    <RepoAlternativesSection
                      app={currentStoreApp}
                      health={repoHealth}
                      risk={maintenanceRisk}
                      topics={repoData?.topics ?? []}
                      languageColors={LANGUAGE_COLORS}
                      comparedSet={comparedSet}
                      placement="elevated"
                      onSelectRepo={onSelectRepo}
                      onToggleCompare={onToggleCompare}
                      onToggleSave={onToggleSave}
                    />
                  )}

                  {/* Project Documentation Launcher Card */}
                  <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                          <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                            Project Documentation
                          </h2>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            · {readmeMeta?.name || 'README.md'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                          {readmeLoading
                            ? 'Fetching repository README documentation...'
                            : readme
                              ? `${readmeHeadings.length > 0 ? `${readmeHeadings.length} sections · ` : ''}${readmeReadMinutes} min read rendered from Markdown.`
                              : readmeError
                                ? 'README could not be loaded automatically — open the README tab to retry.'
                                : 'No root README.md detected for this repository.'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!readmeLoading && readmeInstallSection && readmeInstallSlug && (
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectTab('readme');
                              window.setTimeout(() => {
                                const el = document.getElementById(`readme-${readmeInstallSlug}`);
                                if (el) {
                                  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }
                              }, 80);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Installation Guide</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSelectTab('readme')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Open README</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {!readmeLoading && readmeHeadings.length > 0 && (
                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">Sections:</span>
                        {readmeHeadings.slice(0, 6).map((heading) => (
                          <button
                            key={heading.slug}
                            type="button"
                            onClick={() => {
                              setActiveTab('readme');
                              window.setTimeout(() => {
                                const el = document.getElementById(`readme-${heading.slug}`);
                                if (el) {
                                  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }
                              }, 80);
                            }}
                            className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors truncate max-w-[200px] cursor-pointer"
                          >
                            {heading.text}
                          </button>
                        ))}
                        {readmeHeadings.length > 6 && (
                          <span className="font-mono tabular-nums">
                            +{readmeHeadings.length - 6} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <RepoCommunityPanel
                    owner={owner}
                    repo={repo}
                    displayName={displayName}
                    user={user}
                    githubUsername={githubUsername}
                    currentUsername={currentUsername}
                    blockedUids={blockedUids}
                    upvoteCount={upvoteCount}
                    hasUpvoted={hasUpvoted}
                    upvoting={upvoting}
                    reviews={communityReviews}
                    loading={communityLoading}
                    error={communityError}
                    onToggleUpvote={() => void handleToggleUpvote()}
                    onSubmitReview={handleSubmitReview}
                    onDeleteReview={handleDeleteReview}
                    onOpenAuth={onOpenAuth}
                    onOpenMemberProfile={onOpenMemberProfile}
                    onBlockAuthor={onBlockAuthor}
                    onReportReview={onReportReview}
                  />
                </div>
              )}

              {activeTab === 'readme' && (
                <ReadmeTab
                  owner={owner}
                  repo={repo}
                  branch={defaultBranch}
                  markdown={readme}
                  meta={readmeMeta}
                  loading={readmeLoading}
                  error={readmeError}
                  onRefresh={() => void handleRetryReadme()}
                  onOpenSourceBrowser={() => handleSelectTab('files')}
                />
              )}

              {activeTab === 'analytics' && (
                <Suspense fallback={<DetailPanelFallback label="Loading repository analytics" />}>
                  <AnalyticsTab
                    owner={owner}
                    repo={repo}
                    fallbackTopics={repoData?.topics ?? []}
                    totalContributorsCount={contributors?.count ?? null}
                    data={analyticsData}
                    loading={analyticsLoading}
                    error={analyticsError}
                    onRetry={(force) => void loadAnalytics(Boolean(force))}
                  />
                </Suspense>
              )}

              {activeTab === 'releases' && (
                <ReleasesTab
                  key={`${owner}/${repo}`}
                  owner={owner}
                  repo={repo}
                  defaultBranch={defaultBranch}
                  releases={releases}
                  loading={releasesLoading}
                  error={releasesError}
                  onRetry={() => void handleRetryReleases()}
                  primaryLanguage={repoData?.language || initialApp?.language}
                  languages={languages}
                  topics={repoData?.topics ?? []}
                  category={initialApp?.category}
                  platforms={initialApp?.platforms}
                  readme={readme}
                  installHint={initialApp?.installHint}
                />
              )}

              {activeTab === 'dependencies' && (
                <Suspense fallback={<DetailPanelFallback label="Loading dependencies inspector" />}>
                  <DependenciesTab
                    owner={owner}
                    repo={repo}
                    data={dependenciesData}
                    loading={dependenciesLoading}
                    error={dependenciesError}
                    onRetry={(force) => void loadDependencies(Boolean(force))}
                    onOpenFilesTab={() => handleSelectTab('files')}
                  />
                </Suspense>
              )}

              {activeTab === 'files' && (
                <Suspense fallback={<DetailPanelFallback label="Loading source file browser" />}>
                  <SourceBrowserTab
                    owner={owner}
                    repo={repo}
                    branch={defaultBranch}
                    filterTerm={filesFilterTerm}
                    onFilterTermChange={handleFilesFilterTermChange}
                  />
                </Suspense>
              )}

              {activeTab === 'details' && (
                <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-8">
                  {/* Lifetime & 30-Day Star History Chart */}
                  <Suspense fallback={<DetailPanelFallback label="Loading star history chart" />}>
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
                      releases={releases}
                      defaultRange="30d"
                      embedded
                    />
                  </Suspense>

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
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Right Sticky Contiguous Download & Metadata Modules (4 cols) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-[136px] space-y-5">
            <div
              id="repo-download-card"
              className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                  Get {displayName}
                </h2>
                <SpringVersionBadge
                  version={latestRelease?.tag_name || initialApp?.latestVersion || defaultBranch}
                  className="px-2 py-0.5 rounded-md border border-slate-200/90 dark:border-slate-700/80 bg-[#F8F9FB] dark:bg-[#161C29] font-mono text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums cursor-pointer"
                />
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
                onClick={handlePrimaryDownloadClick}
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
                  aria-label={`Share ${displayName} via persistent link`}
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
                  <span>{shareStatus !== 'idle' ? 'Link Copied' : 'Share'}</span>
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

              {/* Smart CLI Install / Clone Block */}
              <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    Install via Terminal
                  </span>
                  <div
                    role="group"
                    aria-label="Target operating system"
                    className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0E121B] border border-slate-200/80 dark:border-slate-800"
                  >
                    {(['macos', 'windows', 'linux'] as DetectedOS[]).map((osKey) => {
                      const active = targetInstallOS === osKey;
                      return (
                        <button
                          key={osKey}
                          type="button"
                          onClick={() => {
                            setTargetInstallOS(osKey);
                            setInstallMethodId('');
                            setCopiedCmd(false);
                          }}
                          aria-pressed={active}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-[#1B2232] text-[#111318] dark:text-slate-100 shadow-2xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                          }`}
                        >
                          {OS_LABELS[osKey]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeInstallSuggestion && (
                  <p className="mb-2.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {activeInstallSuggestion.recommended
                      ? `Recommended for ${OS_LABELS[targetInstallOS]}`
                      : OS_LABELS[targetInstallOS]}
                    {targetInstallOS === detectedOS ? ' (detected)' : ''}
                    <span aria-hidden="true"> · </span>
                    {activeInstallSuggestion.reason}
                  </p>
                )}

                <div
                  role="tablist"
                  aria-label="Installation package managers"
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mb-2.5 text-xs"
                >
                  {installSuggestions.map((option) => {
                    const isSelected = activeInstallSuggestion?.id === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => {
                          setInstallMethodId(option.id);
                          setCopiedCmd(false);
                        }}
                        className={`cursor-pointer transition-colors whitespace-nowrap pb-0.5 border-b-2 ${
                          isSelected
                            ? 'border-[#1D4ED8] dark:border-[#60A5FA] text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                            : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-stretch gap-2">
                  <div className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-2.5 flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="font-mono text-[11px] text-slate-400 dark:text-slate-500 select-none shrink-0"
                    >
                      {activeInstallPrompt}
                    </span>
                    <code
                      title={activeInstallCommand}
                      className="block w-full font-mono text-xs text-[#111318] dark:text-slate-100 truncate select-all"
                    >
                      {activeInstallCommand}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand()}
                    aria-label={`Quick copy install command: ${activeInstallCommand}`}
                    className={`px-3.5 py-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      copiedCmd
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0B0E14]'
                        : 'bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white'
                    }`}
                  >
                    {copiedCmd ? (
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{copiedCmd ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>

                {/* Installing & Checksum Verification Steps Disclosure */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setInstallStepsOpen((prev) => !prev)}
                    aria-expanded={installStepsOpen}
                    className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {installStepsOpen
                        ? 'Hide installing steps'
                        : selectedArtifactInstallGuide
                          ? 'Installing & verify steps'
                          : 'Installing steps'}
                    </span>
                    <ChevronDown
                      className={`w-3 h-3 transition-transform duration-150 ${
                        installStepsOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {readmeInstallSlug && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectTab('readme');
                        window.setTimeout(() => {
                          const el = document.getElementById(`readme-${readmeInstallSlug}`);
                          if (el) {
                            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }
                        }, 80);
                      }}
                      className="text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      README guide
                    </button>
                  )}
                </div>

                <AnimatePresence initial={false}>
                  {installStepsOpen && (
                    <motion.div
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16 }}
                      className="mt-2.5 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-3 space-y-2.5"
                    >
                      {selectedArtifactInstallGuide ? (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-[#111318] dark:text-slate-200 truncate">
                              {selectedArtifactInstallGuide.formatLabel}
                            </span>
                            {latestRelease?.tag_name && (
                              <span className="font-mono text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                                {latestRelease.tag_name}
                              </span>
                            )}
                          </div>
                          <ol className="space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                            {selectedArtifactInstallGuide.steps.map((step, idx) => (
                              <li key={step} className="flex items-baseline gap-1.5">
                                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                  0{idx + 1}.
                                </span>
                                <span>{step}</span>
                              </li>
                            ))}
                          </ol>
                          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                            <code
                              title={selectedArtifactInstallGuide.verifyCommand}
                              className="font-mono text-[10px] text-slate-600 dark:text-slate-300 truncate select-all flex-1 min-w-0"
                            >
                              {selectedArtifactInstallGuide.verifyCommand}
                            </code>
                            <button
                              type="button"
                              onClick={() => void handleCopyVerifyCommand()}
                              className={`px-2 py-1 rounded border text-[10px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                copiedVerifyCmd
                                  ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                                  : 'bg-white dark:bg-[#121620] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                              }`}
                            >
                              {copiedVerifyCmd ? (
                                <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <Copy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>{copiedVerifyCmd ? 'Copied' : 'SHA-256'}</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <ol className="space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          <li className="flex items-baseline gap-1.5">
                            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                              01.
                            </span>
                            <span>
                              Run the {activeInstallSuggestion?.label || 'terminal'} command above in your shell on {OS_LABELS[targetInstallOS]}.
                            </span>
                          </li>
                          <li className="flex items-baseline gap-1.5">
                            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                              02.
                            </span>
                            <span>
                              {activeInstallSuggestion?.source === 'vcs'
                                ? `Enter the "${repo}" directory and follow build instructions in README.`
                                : `Verify the installation by running "${repo} --help" or checking your PATH.`}
                            </span>
                          </li>
                        </ol>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Consolidated Additional Setup (Environment Presets & GitHub CLI) */}
              <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div
                    role="tablist"
                    aria-label="Additional setup tools"
                    className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0E121B] border border-slate-200/80 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sidebarToolTab === 'presets'}
                      onClick={() => setSidebarToolTab('presets')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        sidebarToolTab === 'presets'
                          ? 'bg-white dark:bg-[#1B2232] text-[#111318] dark:text-slate-100 shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                      }`}
                    >
                      <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Presets</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sidebarToolTab === 'gh'}
                      onClick={() => setSidebarToolTab('gh')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        sidebarToolTab === 'gh'
                          ? 'bg-white dark:bg-[#1B2232] text-[#111318] dark:text-slate-100 shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                      }`}
                    >
                      <Terminal className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>GitHub CLI</span>
                    </button>
                  </div>

                  {sidebarToolTab === 'presets' ? (
                    activeEnvPreset.id === 'docker-compose' && activeEnvPreset.composeYaml ? (
                      <div
                        role="group"
                        aria-label="Docker Compose output format"
                        className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0E121B] border border-slate-200/80 dark:border-slate-800"
                      >
                        {(
                          [
                            { id: 'cli', label: 'CLI' },
                            { id: 'yaml', label: 'compose.yml' },
                          ] as const
                        ).map((mode) => {
                          const active = dockerPresetFormat === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => {
                                setDockerPresetFormat(mode.id);
                                setCopiedEnvPresetId(null);
                              }}
                              aria-pressed={active}
                              className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'bg-white dark:bg-[#1B2232] text-[#111318] dark:text-slate-100 shadow-2xs'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                              }`}
                            >
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                        {activeEnvPreset.sourceLabel !== 'Preset' ? activeEnvPreset.sourceLabel : 'One-click copy'}
                      </span>
                    )
                  ) : latestRelease?.tag_name ? (
                    <div
                      role="group"
                      aria-label="GitHub CLI command type"
                      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0E121B] border border-slate-200/80 dark:border-slate-800"
                    >
                      {(
                        [
                          { id: 'clone', label: 'Clone' },
                          { id: 'release', label: 'Release' },
                        ] as const
                      ).map((mode) => {
                        const active = ghCliMode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => {
                              setGhCliMode(mode.id);
                              setGhCliCopied(false);
                            }}
                            aria-pressed={active}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              active
                                ? 'bg-white dark:bg-[#1B2232] text-[#111318] dark:text-slate-100 shadow-2xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                            }`}
                          >
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                      gh cli
                    </span>
                  )}
                </div>

                {sidebarToolTab === 'presets' ? (
                  <>
                    <div
                      role="group"
                      aria-label="One-click environment installer presets"
                      className="grid grid-cols-3 gap-1.5 mb-2.5"
                    >
                      {envInstallerPresets.map((preset) => {
                        const isSelected = activeEnvPreset.id === preset.id;
                        const isCopied = copiedEnvPresetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => void handleOneClickEnvPreset(preset.id)}
                            aria-pressed={isSelected}
                            title={`Select and copy ${preset.label} installer`}
                            className={`px-2 py-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                              isCopied
                                ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                                : isSelected
                                  ? 'bg-[#F8F9FB] dark:bg-[#161C29] border-[#1D4ED8] dark:border-[#60A5FA] text-[#1D4ED8] dark:text-[#60A5FA]'
                                  : 'bg-white dark:bg-[#0E121B] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#111318] dark:hover:text-slate-100'
                            }`}
                          >
                            {isCopied && (
                              <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{isCopied ? 'Copied' : preset.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {activeEnvPreset.id === 'docker-compose' &&
                    dockerPresetFormat === 'yaml' &&
                    activeEnvPreset.composeYaml ? (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] overflow-hidden">
                        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200/80 dark:border-slate-800/80">
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            compose.yml
                            {activeEnvPreset.sourceLabel !== 'Preset' ? ` · ${activeEnvPreset.sourceLabel}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleOneClickEnvPreset('docker-compose', 'yaml')}
                            aria-label="Copy compose.yml snippet"
                            className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              copiedEnvPresetId === 'docker-compose'
                                ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0B0E14]'
                                : 'bg-white dark:bg-[#161C29] border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                            }`}
                          >
                            {copiedEnvPresetId === 'docker-compose' ? (
                              <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                            )}
                            <span>{copiedEnvPresetId === 'docker-compose' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        <pre className="px-3 py-2.5 font-mono text-[11px] leading-relaxed text-[#111318] dark:text-slate-100 overflow-x-auto select-all">
                          {activeEnvPreset.composeYaml}
                        </pre>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] pl-3 pr-1.5 py-1.5 flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="font-mono text-xs text-slate-400 dark:text-slate-500 select-none shrink-0"
                        >
                          $
                        </span>
                        <code
                          title={activeEnvSnippet}
                          className="flex-1 min-w-0 font-mono text-xs text-[#111318] dark:text-slate-100 truncate select-all"
                        >
                          {activeEnvSnippet}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleOneClickEnvPreset(activeEnvPreset.id)}
                          aria-label={`Copy ${activeEnvPreset.label} command: ${activeEnvSnippet}`}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            copiedEnvPresetId === activeEnvPreset.id
                              ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0B0E14]'
                              : 'bg-white dark:bg-[#161C29] border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                          }`}
                        >
                          {copiedEnvPresetId === activeEnvPreset.id ? (
                            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{copiedEnvPresetId === activeEnvPreset.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] pl-3 pr-1.5 py-1.5 flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="font-mono text-xs text-slate-400 dark:text-slate-500 select-none shrink-0"
                    >
                      $
                    </span>
                    <code
                      title={ghCliCommand}
                      className="flex-1 min-w-0 font-mono text-xs text-[#111318] dark:text-slate-100 truncate select-all"
                    >
                      {ghCliCommand}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyGhCliCommand()}
                      aria-label={`Copy GitHub CLI command: ${ghCliCommand}`}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        ghCliCopied
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0B0E14]'
                          : 'bg-white dark:bg-[#161C29] border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                      }`}
                    >
                      {ghCliCopied ? (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{ghCliCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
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

        {(!maintenanceRisk.isLowMaintenance || activeTab !== 'overview') && (
          <RepoAlternativesSection
            app={currentStoreApp}
            health={repoHealth}
            risk={maintenanceRisk}
            topics={repoData?.topics ?? []}
            languageColors={LANGUAGE_COLORS}
            comparedSet={comparedSet}
            placement="standard"
            onSelectRepo={onSelectRepo}
            onToggleCompare={onToggleCompare}
            onToggleSave={onToggleSave}
          />
        )}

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

      {shareModalOpen && (
        <Suspense fallback={null}>
          <ShareRepoModal
            open={shareModalOpen}
            app={currentStoreApp}
            savedItem={savedItem}
            currentTab={activeTab}
            safeGitHubUrl={safeGitHubUrl}
            user={user}
            githubUsername={githubUsername}
            onClose={() => setShareModalOpen(false)}
            onOpenAuth={onOpenAuth}
            onCopiedFeedback={(label, detail) => {
              setShareStatus('copied');
              showToastFeedback(label, detail);
            }}
          />
        </Suspense>
      )}

      {contributorsModalOpen && (
        <Suspense fallback={null}>
          <ContributorsModal
            open={contributorsModalOpen}
            owner={owner}
            repo={repo}
            displayName={displayName}
            contributors={contributors?.topContributors ?? []}
            totalCount={contributors?.count ?? null}
            isApproximate={contributors?.isApproximate}
            contributorsGraphUrl={safeContributorsUrl}
            onClose={() => setContributorsModalOpen(false)}
          />
        </Suspense>
      )}

      {toastFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] px-3.5 py-2.5 shadow-lg text-xs font-medium"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{toastFeedback.label}</span>
          <span className="font-mono text-[11px] text-slate-300 dark:text-slate-600 max-w-[240px] truncate">
            {toastFeedback.detail}
          </span>
        </div>
      )}
    </div>
  );
}
