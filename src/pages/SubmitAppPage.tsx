import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FolderPlus,
  GitBranch,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AppSubmission,
  GitHubRelease,
  GitHubRepoResponse,
  PlatformId,
  StoreApp,
  StoreCategory,
} from '../types/store';
import { CURATED_APPS, STORE_CATEGORIES } from '../data/curatedApps';
import {
  detectAssetPlatform,
  fetchGitHubReleases,
  fetchGitHubRepo,
  formatCompactNumber,
  formatRelativeDate,
  parseRepoInput,
  toSafeExternalUrl,
} from '../lib/githubApi';
import { buildInstallSuggestions } from '../lib/installSuggestions';
import {
  createAppSubmission,
  deleteAppSubmission,
  fetchPublishedAppSubmissions,
  fetchUserAppSubmissions,
  formatUserFacingFirestoreError,
  getAppSubmission,
  updateAppSubmission,
} from '../lib/firebase';
import PageHeader from '../components/PageHeader';

interface SubmitAppPageProps {
  user: User | null;
  submitterDisplayName: string;
  submitterUsername: string | null;
  savedSet: Set<string>;
  isOffline: boolean;
  onNavigate: (path: string) => void;
  onOpenAuth: () => void;
  onSelectRepo: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onToggleSave: (app: StoreApp) => void;
}

type SubmitTab = 'submit' | 'community' | 'mine';
type PlatformOption = Exclude<PlatformId, 'all'>;
type CategoryOption = Exclude<StoreCategory, 'All Apps'>;

interface VerifiedRepoState {
  repoData: GitHubRepoResponse;
  latestRelease: GitHubRelease | null;
  duplicateInCatalog: StoreApp | null;
  duplicateSubmission: AppSubmission | null;
}

const DOMAIN_OPTIONS: CategoryOption[] = STORE_CATEGORIES.filter(
  (c): c is CategoryOption => c !== 'All Apps'
);

const PLATFORM_OPTIONS: { id: PlatformOption; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
  { id: 'web', label: 'Web' },
  { id: 'android', label: 'Android' },
];

function formatRepoDisplayName(repoName: string): string {
  return repoName
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 120);
}

function inferCategoryFromRepo(repo: GitHubRepoResponse): CategoryOption {
  const haystack = [
    repo.name,
    repo.description ?? '',
    repo.language ?? '',
    ...(repo.topics ?? []),
  ]
    .join(' ')
    .toLowerCase();

  if (/\b(llm|ollama|ml|machine-learning|ai|deep-learning|pytorch|whisper|diffusion|transformer)\b/.test(haystack)) {
    if (/\b(agent|workflow|automation|mcp|n8n|orchestrat)\b/.test(haystack)) {
      return 'Automation & AI Agents';
    }
    return 'AI & Local ML';
  }
  if (/\b(docker|kubernetes|k8s|terraform|helm|devops|ci-cd|cloud|prometheus|grafana)\b/.test(haystack)) {
    return 'DevOps & Cloud';
  }
  if (/\b(self-hosted|selfhosted|homelab|nas|media-server|bookmark|wiki|notes-server)\b/.test(haystack)) {
    return 'Self-Hosted';
  }
  if (/\b(security|privacy|encrypt|vpn|password|auth|audit|pentest|firewall|zero-trust)\b/.test(haystack)) {
    return 'Security & Privacy';
  }
  if (/\b(postgres|mysql|sqlite|redis|database|sql|orm|backend|graphql|supabase|vector-db)\b/.test(haystack)) {
    return 'Databases & Backend';
  }
  if (/\b(cli|terminal|shell|tui|zsh|tmux|rust-cli|command-line|system-monitor)\b/.test(haystack)) {
    return 'CLI & Systems';
  }
  if (/\b(react|vue|svelte|nextjs|astro|tailwind|ui-kit|component-library|frontend|css)\b/.test(haystack)) {
    return 'Web & UI Frameworks';
  }
  if (/\b(android|ios|flutter|react-native|mobile|swiftui|kotlin-multiplatform)\b/.test(haystack)) {
    return 'Mobile & Cross-Platform';
  }
  if (/\b(game|3d|webgl|threejs|godot|shader|graphics|vulkan|blender)\b/.test(haystack)) {
    return 'Game Dev & 3D Graphics';
  }
  if (/\b(video|audio|image|design|photo|ffmpeg|daw|music|podcast|editor)\b/.test(haystack)) {
    return 'Creative & Media';
  }
  if (/\b(data-science|analytics|jupyter|pandas|spark|duckdb|etl|pipeline|bi)\b/.test(haystack)) {
    return 'Data Science & Engineering';
  }
  if (/\b(electron|tauri|desktop|gui|menubar|macos-app|windows-app)\b/.test(haystack)) {
    return 'Desktop Apps';
  }
  return 'Developer Tools';
}

function inferPlatformsFromRepo(
  repo: GitHubRepoResponse,
  latestRelease: GitHubRelease | null
): PlatformOption[] {
  const detected = new Set<PlatformOption>();

  for (const asset of latestRelease?.assets ?? []) {
    const plat = detectAssetPlatform(asset.name);
    if (plat === 'macOS') detected.add('macos');
    if (plat === 'Windows') detected.add('windows');
    if (plat === 'Linux') detected.add('linux');
    if (plat === 'Android') detected.add('android');
  }

  const topics = (repo.topics ?? []).join(' ').toLowerCase();
  if (topics.includes('macos') || topics.includes('osx')) detected.add('macos');
  if (topics.includes('windows')) detected.add('windows');
  if (topics.includes('linux')) detected.add('linux');
  if (topics.includes('android')) detected.add('android');
  if (topics.includes('web') || topics.includes('webapp') || topics.includes('self-hosted')) {
    detected.add('web');
  }

  if (detected.size === 0) {
    return ['macos', 'windows', 'linux'];
  }
  return Array.from(detected);
}

function submissionToStoreApp(sub: AppSubmission): StoreApp {
  return {
    id: sub.fullName,
    owner: sub.owner,
    repo: sub.repo,
    name: sub.name,
    tagline: sub.tagline,
    description: sub.description || sub.tagline,
    category: sub.category,
    platforms: sub.platforms,
    language: sub.language,
    license: sub.license,
    stars: sub.stars,
    latestVersion: sub.latestVersion,
    updatedAt: sub.updatedAt,
    defaultBranch: sub.defaultBranch,
    homepage: sub.homepage,
    installHint:
      sub.installCommand
        ? {
            label: sub.installLabel || 'CLI',
            command: sub.installCommand,
          }
        : undefined,
    coverImage: sub.avatarUrl || '',
    avatarUrl: sub.avatarUrl,
  };
}

export default function SubmitAppPage({
  user,
  submitterDisplayName,
  submitterUsername,
  savedSet,
  isOffline,
  onNavigate,
  onOpenAuth,
  onSelectRepo,
  onToggleSave,
}: SubmitAppPageProps) {
  const [activeTab, setActiveTab] = useState<SubmitTab>('submit');

  // Step 1: GitHub verification input & status
  const [repoInput, setRepoInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verified, setVerified] = useState<VerifiedRepoState | null>(null);

  // Step 2: Submission form fields (used for both new submissions and editing own submission)
  const [editingSubmission, setEditingSubmission] = useState<AppSubmission | null>(null);
  const [appName, setAppName] = useState('');
  const [tagline, setTagline] = useState('');
  const [category, setCategory] = useState<CategoryOption>('Developer Tools');
  const [platforms, setPlatforms] = useState<PlatformOption[]>(['macos', 'windows', 'linux']);
  const [homepage, setHomepage] = useState('');
  const [installLabel, setInstallLabel] = useState('');
  const [installCommand, setInstallCommand] = useState('');
  const [submitterNote, setSubmitterNote] = useState('');

  // Submit / feedback state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [publishedSuccess, setPublishedSuccess] = useState<AppSubmission | null>(null);

  // Community & My Submissions feeds
  const [communitySubmissions, setCommunitySubmissions] = useState<AppSubmission[]>([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [communityError, setCommunityError] = useState<string | null>(null);
  const [mySubmissions, setMySubmissions] = useState<AppSubmission[]>([]);
  const [myLoading, setMyLoading] = useState(false);
  const [filterCategory, setFilterCategory] = useState<StoreCategory>('All Apps');
  const [filterQuery, setFilterQuery] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const loadCommunitySubmissions = useCallback(async () => {
    setCommunityLoading(true);
    setCommunityError(null);
    try {
      const list = await fetchPublishedAppSubmissions(48);
      setCommunitySubmissions(list);
    } catch (err) {
      setCommunityError(
        formatUserFacingFirestoreError(err, 'Could not load community submissions right now.')
      );
    } finally {
      setCommunityLoading(false);
    }
  }, []);

  const loadMySubmissions = useCallback(async () => {
    if (!user) {
      setMySubmissions([]);
      return;
    }
    setMyLoading(true);
    try {
      const list = await fetchUserAppSubmissions(user);
      setMySubmissions(list);
    } catch {
      // Non-blocking fallback: filter from published community list
      setMySubmissions((prev) => prev);
    } finally {
      setMyLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadCommunitySubmissions();
  }, [loadCommunitySubmissions]);

  useEffect(() => {
    void loadMySubmissions();
  }, [loadMySubmissions]);

  const handleVerifyRepo = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setVerifyError(null);
    setSubmitError(null);
    setPublishedSuccess(null);
    setEditingSubmission(null);

    if (isOffline) {
      setVerifyError('Verifying a GitHub repository requires an active internet connection.');
      return;
    }

    const parsed = parseRepoInput(repoInput);
    if (!parsed) {
      setVerifyError(
        'Enter a valid GitHub repository URL or owner/repo slug (for example: zed-industries/zed).'
      );
      return;
    }

    setVerifying(true);
    setVerified(null);

    try {
      const [repoData, releases, existingSubmission] = await Promise.all([
        fetchGitHubRepo(parsed.owner, parsed.repo),
        fetchGitHubReleases(parsed.owner, parsed.repo).catch(() => [] as GitHubRelease[]),
        getAppSubmission(parsed.owner, parsed.repo).catch(() => null),
      ]);

      const canonicalOwner = repoData.owner?.login || parsed.owner;
      const canonicalRepo = repoData.name || parsed.repo;

      const duplicateInCatalog =
        CURATED_APPS.find(
          (app) =>
            app.owner.toLowerCase() === canonicalOwner.toLowerCase() &&
            app.repo.toLowerCase() === canonicalRepo.toLowerCase()
        ) ?? null;

      const latestRelease = releases.find((r) => !r.draft) ?? releases[0] ?? null;

      setVerified({
        repoData,
        latestRelease,
        duplicateInCatalog,
        duplicateSubmission: existingSubmission,
      });

      // Auto-populate form fields
      const inferredCategory = inferCategoryFromRepo(repoData);
      const inferredPlatforms = inferPlatformsFromRepo(repoData, latestRelease);
      const suggestions = buildInstallSuggestions({
        owner: canonicalOwner,
        repo: canonicalRepo,
        os: 'macos',
        primaryLanguage: repoData.language ?? null,
        topics: repoData.topics ?? [],
        category: inferredCategory,
        platforms: inferredPlatforms,
        latestReleaseAssets: latestRelease?.assets,
      });
      const primarySuggestion =
        suggestions.find((s) => s.id !== 'git-clone' && s.id !== 'gh-cli') ?? suggestions[0];

      setAppName(formatRepoDisplayName(canonicalRepo));
      setTagline((repoData.description || '').trim().slice(0, 180));
      setCategory(inferredCategory);
      setPlatforms(inferredPlatforms);
      const safeHome = toSafeExternalUrl(repoData.homepage);
      setHomepage(safeHome && safeHome.startsWith('https://') ? safeHome : '');
      setInstallLabel(primarySuggestion ? primarySuggestion.label.slice(0, 40) : '');
      setInstallCommand(primarySuggestion ? primarySuggestion.command.slice(0, 240) : '');
      setSubmitterNote('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch repository from GitHub.';
      setVerifyError(msg);
    } finally {
      setVerifying(false);
    }
  };

  const handleStartEditSubmission = (sub: AppSubmission) => {
    setEditingSubmission(sub);
    setVerified(null);
    setVerifyError(null);
    setSubmitError(null);
    setPublishedSuccess(null);
    setRepoInput(sub.fullName);
    setAppName(sub.name);
    setTagline(sub.tagline);
    setCategory(sub.category);
    setPlatforms(sub.platforms.length > 0 ? sub.platforms : ['macos', 'windows', 'linux']);
    setHomepage(sub.homepage ?? '');
    setInstallLabel(sub.installLabel ?? '');
    setInstallCommand(sub.installCommand ?? '');
    setSubmitterNote(sub.submitterNote ?? '');
    setActiveTab('submit');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTogglePlatform = (id: PlatformOption) => {
    setPlatforms((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((p) => p !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handlePublishOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (isOffline) {
      setSubmitError('Publishing requires an internet connection.');
      return;
    }
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!user.emailVerified) {
      setSubmitError('Please verify your email address in your account settings before publishing.');
      return;
    }

    const cleanName = appName.trim();
    const cleanTagline = tagline.trim();
    const cleanHomepage = homepage.trim();

    if (!cleanName) {
      setSubmitError('Please enter an application name.');
      return;
    }
    if (cleanTagline.length < 4) {
      setSubmitError('Please provide a concise tagline (at least 4 characters).');
      return;
    }
    if (cleanHomepage && !/^https:\/\/[^\s]+$/i.test(cleanHomepage)) {
      setSubmitError('Homepage URL must start with https:// (or leave it blank).');
      return;
    }

    setSubmitting(true);
    try {
      if (editingSubmission) {
        await updateAppSubmission(user, editingSubmission.repoKey, {
          name: cleanName,
          tagline: cleanTagline,
          category,
          platforms,
          homepage: cleanHomepage || undefined,
          installLabel: installLabel.trim() || undefined,
          installCommand: installCommand.trim() || undefined,
          submitterNote: submitterNote.trim() || undefined,
        });

        const updated: AppSubmission = {
          ...editingSubmission,
          name: cleanName,
          tagline: cleanTagline,
          category,
          platforms,
          homepage: cleanHomepage || undefined,
          installLabel: installLabel.trim() || undefined,
          installCommand: installCommand.trim() || undefined,
          submitterNote: submitterNote.trim() || undefined,
          updatedAt: new Date().toISOString(),
        };

        setCommunitySubmissions((prev) =>
          prev.map((item) => (item.repoKey === updated.repoKey ? updated : item))
        );
        setMySubmissions((prev) =>
          prev.map((item) => (item.repoKey === updated.repoKey ? updated : item))
        );
        setPublishedSuccess(updated);
        setEditingSubmission(null);
      } else if (verified) {
        if (verified.repoData.archived) {
          setSubmitError('Archived repositories cannot be submitted as active apps.');
          return;
        }
        if (verified.duplicateInCatalog || verified.duplicateSubmission) {
          setSubmitError('This repository is already listed in GitiHub.');
          return;
        }

        const ownerLogin = verified.repoData.owner?.login || verified.repoData.full_name.split('/')[0];
        const repoSlug = verified.repoData.name;
        const created = await createAppSubmission(user, {
          owner: ownerLogin,
          repo: repoSlug,
          name: cleanName,
          tagline: cleanTagline,
          description: (verified.repoData.description || cleanTagline).trim().slice(0, 500),
          category,
          platforms,
          language: verified.repoData.language || 'Unknown',
          license:
            verified.repoData.license?.spdx_id && verified.repoData.license.spdx_id !== 'NOASSERTION'
              ? verified.repoData.license.spdx_id
              : verified.repoData.license?.name || 'Open Source',
          stars: verified.repoData.stargazers_count || 0,
          defaultBranch: verified.repoData.default_branch || 'main',
          latestVersion:
            verified.latestRelease?.tag_name || verified.repoData.default_branch || 'main',
          homepage: cleanHomepage || undefined,
          installLabel: installLabel.trim() || undefined,
          installCommand: installCommand.trim() || undefined,
          avatarUrl: verified.repoData.owner?.avatar_url || undefined,
          submitterName: submitterDisplayName || user.displayName || 'Developer',
          submitterUsername,
          submitterNote: submitterNote.trim() || undefined,
        });

        setCommunitySubmissions((prev) => [
          created,
          ...prev.filter((item) => item.repoKey !== created.repoKey),
        ]);
        setMySubmissions((prev) => [
          created,
          ...prev.filter((item) => item.repoKey !== created.repoKey),
        ]);
        setPublishedSuccess(created);
        setVerified(null);
        setRepoInput('');
      }
    } catch (err) {
      setSubmitError(
        formatUserFacingFirestoreError(
          err,
          'Could not save your submission. Please check the fields and try again.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSubmission = async (sub: AppSubmission) => {
    if (!user) return;
    setDeletingKey(sub.repoKey);
    try {
      await deleteAppSubmission(user, sub.repoKey);
      setCommunitySubmissions((prev) => prev.filter((item) => item.repoKey !== sub.repoKey));
      setMySubmissions((prev) => prev.filter((item) => item.repoKey !== sub.repoKey));
      setConfirmDeleteKey(null);
      if (editingSubmission?.repoKey === sub.repoKey) {
        setEditingSubmission(null);
      }
    } catch (err) {
      setCommunityError(formatUserFacingFirestoreError(err, 'Could not withdraw this submission.'));
    } finally {
      setDeletingKey(null);
    }
  };

  const canFillForm =
    Boolean(editingSubmission) ||
    Boolean(
      verified &&
        !verified.repoData.archived &&
        !verified.duplicateInCatalog &&
        !verified.duplicateSubmission
    );

  const previewMeta = useMemo(() => {
    if (editingSubmission) {
      return {
        fullName: editingSubmission.fullName,
        language: editingSubmission.language,
        license: editingSubmission.license,
        stars: editingSubmission.stars,
        latestVersion: editingSubmission.latestVersion,
        avatarUrl: editingSubmission.avatarUrl,
        archived: false,
      };
    }
    if (verified) {
      return {
        fullName: verified.repoData.full_name,
        language: verified.repoData.language || 'Unknown',
        license:
          verified.repoData.license?.spdx_id && verified.repoData.license.spdx_id !== 'NOASSERTION'
            ? verified.repoData.license.spdx_id
            : verified.repoData.license?.name || 'Unspecified',
        stars: verified.repoData.stargazers_count || 0,
        latestVersion:
          verified.latestRelease?.tag_name || verified.repoData.default_branch || 'main',
        avatarUrl: verified.repoData.owner?.avatar_url,
        archived: Boolean(verified.repoData.archived),
      };
    }
    return null;
  }, [editingSubmission, verified]);

  const readinessChecks = useMemo(() => {
    const hasRepo = Boolean(previewMeta);
    const notArchived = Boolean(previewMeta && !previewMeta.archived);
    const hasLicense = Boolean(
      previewMeta && previewMeta.license && previewMeta.license !== 'Unspecified'
    );
    const hasDetails = appName.trim().length > 0 && tagline.trim().length >= 4;
    const hasInstallPath = Boolean(installCommand.trim() || previewMeta?.latestVersion);
    return [
      { label: 'Public GitHub repository verified', ok: hasRepo },
      { label: 'Active (non-archived) maintenance', ok: notArchived },
      { label: 'Open-source license detected', ok: hasLicense },
      { label: 'App name, domain & tagline complete', ok: hasDetails },
      { label: 'Install command or release tag ready', ok: hasInstallPath },
    ];
  }, [previewMeta, appName, tagline, installCommand]);

  const filteredSubmissions = useMemo(() => {
    const source = activeTab === 'mine' ? mySubmissions : communitySubmissions;
    const q = filterQuery.trim().toLowerCase();
    return source.filter((item) => {
      if (filterCategory !== 'All Apps' && item.category !== filterCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.fullName.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [activeTab, communitySubmissions, mySubmissions, filterCategory, filterQuery]);

  return (
    <div className="min-h-[70vh] bg-[#F8F9FB] dark:bg-[#0B0E14]">
      <PageHeader
        eyebrow="Developer Portal"
        title="Submit an Open-Source App"
        description="Validate any public GitHub repository live, preview its GitiHub storefront listing, and publish it directly to the community directory."
        breadcrumbs={[{ label: 'Submit App' }]}
        onNavigate={onNavigate}
        actions={
          <div
            role="tablist"
            aria-label="Submit portal sections"
            className="inline-flex items-center p-1 rounded-lg bg-[#ECEFF4] dark:bg-[#191F2C]"
          >
            {(
              [
                { id: 'submit', label: editingSubmission ? 'Edit Listing' : 'Submit New' },
                {
                  id: 'community',
                  label: `Community (${communitySubmissions.length})`,
                },
                ...(user
                  ? [{ id: 'mine' as const, label: `My Submissions (${mySubmissions.length})` }]
                  : []),
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        }
      />

      <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {activeTab === 'submit' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Verification & Metadata Form (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Published Confirmation Banner */}
              {publishedSuccess && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-[#111318] dark:text-slate-100">
                        {publishedSuccess.name} is live in Community Submissions
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 font-mono">
                        {publishedSuccess.fullName} · {publishedSuccess.category}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectRepo(
                          publishedSuccess.owner,
                          publishedSuccess.repo,
                          submissionToStoreApp(publishedSuccess)
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Open App Page</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('community')}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                    >
                      View Queue
                    </button>
                  </div>
                </div>
              )}

              {/* Step 1: Verify GitHub Repository */}
              {!editingSubmission && (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1D4ED8] dark:text-[#60A5FA]">
                        Step 1 · GitHub Verification
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-[#111318] dark:text-slate-100">
                        Verify a Public Repository
                      </h2>
                    </div>
                  </div>

                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                    Paste a GitHub URL or <span className="font-mono">owner/repo</span> slug. GitiHub automatically checks duplicates and pre-fills release metadata.
                  </p>

                  <form onSubmit={(e) => void handleVerifyRepo(e)} className="mt-4 flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1 min-w-0">
                      <GitBranch
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={repoInput}
                        onChange={(e) => setRepoInput(e.target.value)}
                        placeholder="https://github.com/owner/repo or owner/repo"
                        aria-label="GitHub repository URL or slug"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-sm font-mono text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D4ED8]/10 dark:focus:ring-[#60A5FA]/15 transition-all"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={verifying || !repoInput.trim()}
                      className="px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {verifying ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Verifying...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Verify on GitHub</span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Quick example chips */}
                  <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Examples:</span>
                    {['ghostty-org/ghostty', 'astral-sh/uv', 'jesseduffield/lazygit'].map(
                      (sample, idx) => (
                        <span key={sample} className="inline-flex items-center gap-2.5">
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <button
                            type="button"
                            onClick={() => setRepoInput(sample)}
                            className="font-mono text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline cursor-pointer"
                          >
                            {sample}
                          </button>
                        </span>
                      )
                    )}
                  </div>

                  {/* Error banner */}
                  {verifyError && (
                    <div className="mt-4 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{verifyError}</span>
                    </div>
                  )}

                  {/* Duplicate in Curated Catalog */}
                  {verified?.duplicateInCatalog && (
                    <div className="mt-4 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <p className="font-semibold text-[#111318] dark:text-slate-100">
                            Already featured in GitiHub’s Curated Catalog
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                            <span className="font-mono">{verified.duplicateInCatalog.id}</span> is already indexed under {verified.duplicateInCatalog.category}.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectRepo(
                            verified.duplicateInCatalog!.owner,
                            verified.duplicateInCatalog!.repo,
                            verified.duplicateInCatalog
                          )
                        }
                        className="px-3.5 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Open in GitiHub</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Duplicate in Community Submissions */}
                  {!verified?.duplicateInCatalog && verified?.duplicateSubmission && (
                    <div className="mt-4 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/60 dark:bg-blue-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <p className="font-semibold text-[#111318] dark:text-slate-100">
                            Already submitted to Community Submissions
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                            Submitted by {verified.duplicateSubmission.submitterName} in {verified.duplicateSubmission.category}.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {user && verified.duplicateSubmission.submitterUid === user.uid && (
                          <button
                            type="button"
                            onClick={() =>
                              handleStartEditSubmission(verified.duplicateSubmission!)
                            }
                            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-[#111318] dark:text-slate-100 cursor-pointer"
                          >
                            Edit Yours
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onSelectRepo(
                              verified.duplicateSubmission!.owner,
                              verified.duplicateSubmission!.repo,
                              submissionToStoreApp(verified.duplicateSubmission!)
                            )
                          }
                          className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <span>Inspect Repo</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Archived Repository Warning */}
                  {verified?.repoData.archived && (
                    <div className="mt-4 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-4 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Repository is archived on GitHub</p>
                        <p className="mt-0.5">
                          GitiHub only accepts actively maintained, non-archived open-source repositories for community listings.
                        </p>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Step 2: Customize Listing Metadata */}
              {canFillForm && (
                <form
                  onSubmit={(e) => void handlePublishOrUpdate(e)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1D4ED8] dark:text-[#60A5FA]">
                        {editingSubmission ? 'Editing Submission' : 'Step 2 · Storefront Metadata'}
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-[#111318] dark:text-slate-100">
                        {editingSubmission
                          ? `Update ${editingSubmission.fullName}`
                          : 'Configure Your App Listing'}
                      </h2>
                    </div>
                    {editingSubmission && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubmission(null);
                          setRepoInput('');
                        }}
                        className="text-xs font-medium text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                      >
                        Cancel edit
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="submit-app-name"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Application Name
                      </label>
                      <input
                        id="submit-app-name"
                        type="text"
                        required
                        maxLength={120}
                        value={appName}
                        onChange={(e) => setAppName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="submit-app-category"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Software Domain
                      </label>
                      <select
                        id="submit-app-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as CategoryOption)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                      >
                        {DOMAIN_OPTIONS.map((dom) => (
                          <option key={dom} value={dom}>
                            {dom}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="submit-app-tagline"
                        className="text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Short Tagline
                      </label>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {tagline.length}/180
                      </span>
                    </div>
                    <input
                      id="submit-app-tagline"
                      type="text"
                      required
                      minLength={4}
                      maxLength={180}
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="Fast, GPU-accelerated terminal emulator written in Zig"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Supported Platforms
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {PLATFORM_OPTIONS.map((opt) => {
                        const selected = platforms.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => handleTogglePlatform(opt.id)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]'
                                : 'border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="submit-install-label"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Package Manager <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="submit-install-label"
                        type="text"
                        maxLength={40}
                        value={installLabel}
                        onChange={(e) => setInstallLabel(e.target.value)}
                        placeholder="Homebrew, npm, Cargo"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-mono text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="submit-install-cmd"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        CLI Install Command <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="submit-install-cmd"
                        type="text"
                        maxLength={240}
                        value={installCommand}
                        onChange={(e) => setInstallCommand(e.target.value)}
                        placeholder="brew install --cask ghostty"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-mono text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="submit-homepage"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Project Homepage <span className="text-slate-400 font-normal">(HTTPS, optional)</span>
                    </label>
                    <input
                      id="submit-homepage"
                      type="url"
                      maxLength={240}
                      value={homepage}
                      onChange={(e) => setHomepage(e.target.value)}
                      placeholder="https://example.org"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-mono text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="submit-note"
                        className="text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Curator Note <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {submitterNote.length}/400
                      </span>
                    </div>
                    <textarea
                      id="submit-note"
                      rows={3}
                      maxLength={400}
                      value={submitterNote}
                      onChange={(e) => setSubmitterNote(e.target.value)}
                      placeholder="Why developers should check out this open-source tool..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] resize-y"
                    />
                  </div>

                  {submitError && (
                    <div className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                    {!user ? (
                      <>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          Sign in to publish your verified listing—your form draft stays intact.
                        </p>
                        <button
                          type="button"
                          onClick={onOpenAuth}
                          className="px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Sign In to Publish
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Publishing as <strong className="text-[#111318] dark:text-slate-100">{submitterDisplayName}</strong>
                        </span>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="px-5 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>{editingSubmission ? 'Saving Changes...' : 'Publishing...'}</span>
                            </>
                          ) : (
                            <>
                              <FolderPlus className="w-3.5 h-3.5" />
                              <span>
                                {editingSubmission ? 'Save Changes' : 'Publish to GitiHub'}
                              </span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </form>
              )}
            </div>

            {/* Right Sticky Column: Live Storefront Preview & Readiness Checklist (5 cols) */}
            <aside className="lg:col-span-5 lg:sticky lg:top-[84px] space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                  Live Storefront Preview
                </p>

                <div className="mt-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <span className="text-[#1D4ED8] dark:text-[#60A5FA] font-medium truncate">
                          {category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{previewMeta?.language || 'Language'}</span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-[#111318] dark:text-slate-100 truncate">
                        {appName.trim() || 'Your App Name'}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {previewMeta?.fullName || 'owner/repository'}
                      </p>
                    </div>
                    {previewMeta?.avatarUrl ? (
                      <img
                        src={previewMeta.avatarUrl}
                        alt=""
                        className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4 text-slate-400" />
                      </div>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 min-h-[2.25rem]">
                    {tagline.trim() ||
                      'Verify a public GitHub repository to auto-fill description, release tag, and installation hints.'}
                  </p>

                  {installCommand.trim() && (
                    <div className="mt-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-2.5 py-1.5 flex items-center gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      <Terminal className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{installCommand.trim()}</span>
                    </div>
                  )}

                  <div className="mt-3.5 pt-3 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-3 h-3 text-amber-500" />
                      <span>{previewMeta ? formatCompactNumber(previewMeta.stars) : '—'}</span>
                    </span>
                    <span className="truncate">
                      {previewMeta?.license || 'License'} · {platforms.join(', ')}
                    </span>
                  </div>
                </div>

                {/* Readiness checklist */}
                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                  <p className="text-xs font-semibold text-[#111318] dark:text-slate-100 mb-2.5">
                    Submission Readiness
                  </p>
                  <ul className="space-y-2">
                    {readinessChecks.map((check) => (
                      <li
                        key={check.label}
                        className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400"
                      >
                        {check.ok ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <span className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                        )}
                        <span className={check.ok ? 'text-[#111318] dark:text-slate-200' : ''}>
                          {check.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          /* Community Submissions / My Submissions Directory */
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filter submissions by name, repo, or language..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter submissions by domain"
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value as StoreCategory)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                >
                  {STORE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    void loadCommunitySubmissions();
                    void loadMySubmissions();
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {communityError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                {communityError}
              </div>
            )}

            {(activeTab === 'community' ? communityLoading : myLoading) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 space-y-3 animate-pulse"
                  >
                    <div className="h-3 w-1/3 bg-slate-100 dark:bg-slate-800 rounded" />
                    <div className="h-5 w-2/3 bg-slate-100 dark:bg-slate-800 rounded" />
                    <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded" />
                  </div>
                ))}
              </div>
            ) : filteredSubmissions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
                <p className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                  {activeTab === 'mine'
                    ? 'You haven’t submitted any apps yet'
                    : 'No community submissions match your filter'}
                </p>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Be the first to share a great open-source GitHub repository with the GitiHub community.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('submit')}
                  className="mt-5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Submit an App
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredSubmissions.map((sub) => {
                  const storeApp = submissionToStoreApp(sub);
                  const isSaved = savedSet.has(storeApp.id);
                  const isOwner = Boolean(user && user.uid === sub.submitterUid);
                  return (
                    <article
                      key={sub.repoKey}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-0.5 hover:shadow-sm p-5 flex flex-col justify-between transition-[transform,box-shadow,border-color] duration-200"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              <span className="text-[#1D4ED8] dark:text-[#60A5FA] font-medium truncate">
                                {sub.category}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{sub.language}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectRepo(sub.owner, sub.repo, storeApp)}
                              className="mt-1 text-left font-display text-base font-bold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer block truncate max-w-full"
                            >
                              {sub.name}
                            </button>
                            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {sub.fullName}
                            </p>
                          </div>
                          {sub.avatarUrl && (
                            <img
                              src={sub.avatarUrl}
                              alt=""
                              loading="lazy"
                              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 object-cover shrink-0"
                            />
                          )}
                        </div>

                        <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                          {sub.tagline}
                        </p>

                        {sub.submitterNote && (
                          <p className="mt-2.5 pl-2.5 border-l-2 border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 italic">
                            “{sub.submitterNote}”
                          </p>
                        )}
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3 h-3 text-amber-500" />
                            <span>{formatCompactNumber(sub.stars)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sub.license}</span>
                          </span>
                          <span className="truncate">
                            by {sub.submitterUsername ? `@${sub.submitterUsername}` : sub.submitterName} · {formatRelativeDate(sub.createdAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectRepo(sub.owner, sub.repo, storeApp)}
                              className="px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <span>Inspect</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleSave(storeApp)}
                              aria-label={isSaved ? `Remove ${sub.name} from library` : `Save ${sub.name} to library`}
                              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                isSaved
                                  ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                            >
                              {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                            </button>
                            <a
                              href={`https://github.com/${sub.owner}/${sub.repo}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${sub.fullName} on GitHub`}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>

                          {isOwner && (
                            <div className="flex items-center gap-1">
                              {confirmDeleteKey === sub.repoKey ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deletingKey === sub.repoKey}
                                    onClick={() => void handleDeleteSubmission(sub)}
                                    className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
                                  >
                                    {deletingKey === sub.repoKey ? '...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="px-2 py-1 rounded-md text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditSubmission(sub)}
                                    aria-label={`Edit ${sub.name}`}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(sub.repoKey)}
                                    aria-label={`Withdraw ${sub.name}`}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
