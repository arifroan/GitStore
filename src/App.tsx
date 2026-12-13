import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Flame,
  FolderKanban,
  Layers,
  LayoutGrid,
  MessageSquareText,
  Replace,
  SlidersHorizontal,
  Trophy,
  Users,
} from 'lucide-react';
import {
  CURATED_APPS,
  HERO_SHOWCASE_IMAGE,
  STORE_CATEGORIES,
} from './data/curatedApps';
import {
  fetchGitHubOrgRepos,
  fetchGitHubUserStarredRepos,
  fetchLatestReleasesBatch,
  formatCompactNumber,
  getSourceZipUrl,
  mapGitHubRepoToStoreApp,
  parseGitHubOrgInput,
  parseGitHubUsernameInput,
  parseRepoInput,
  searchGitHubRepos,
} from './lib/githubApi';
import type {
  AccountPrivacyMode,
  BlockedUserRecord,
  CategoryFeedSubscription,
  CollectionColor,
  ConnectedOrganization,
  FollowRequestRecord,
  GitHubStarsSyncConfig,
  LatestReleaseSummary,
  LibraryCollection,
  LibraryItem,
  MemberFollowRecord,
  ModerationReportInput,
  ProfilePrivacySettings,
  ProfileSocialLinks,
  PublicCuratorProfileData,
  RepoVisitRecord,
  SearchFilterOptions,
  StarsSyncOutcome,
  StoreApp,
  StoreCategory,
  TopicHub,
  TrendingSince,
  UserCommunityActivityItem,
  UserDeveloperProfile,
  UserNotification,
} from './types/store';
import Header from './components/Header';
import Footer from './components/Footer';
import PageHeader from './components/PageHeader';
import AppCard from './components/AppCard';
import type { RepoBreadcrumbItem } from './components/RepoDetailView';
import type { ProfileTabId } from './components/ProfileView';
import ViewModeToggle, { type RepoViewMode } from './components/ViewModeToggle';
import TopicHubsStrip from './components/TopicHubsStrip';
import DiscoveryHubSection from './components/DiscoveryHubSection';
import CuratedCatalogSection, {
  INITIAL_CURATED_CATALOG_STATE,
  type CuratedCatalogState,
} from './components/CuratedCatalogSection';
import AdvancedSearchFilters, {
  countActiveSearchFilters,
  EMPTY_SEARCH_FILTERS,
} from './components/AdvancedSearchFilters';
import SearchAutocomplete from './components/SearchAutocomplete';
import CompareBar from './components/CompareBar';
import { NetworkToast, OfflineStatusBar } from './components/NetworkStatusUI';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import {
  parseRepoShareRouteFromSearch,
  parseShareRouteFromSearch,
  sanitizeCuratorSlugInput,
  type ActiveRepoShareRoute,
  type ActiveShareRoute,
  type SharedLibrarySnapshot,
  type SharedRepoFinding,
} from './lib/libraryShare';
import {
  buildDashboardPath,
  buildGitHubUserPath,
  buildLoginRedirectPath,
  buildPublicProfilePath,
  buildRepoPath,
  getDashboardSectionFromRoute,
  isPlainLeftClick,
  isProtectedRoute,
  parseAppRoute,
  pushAppPath,
  type AppRouteView,
} from './lib/profileRoutes';
import {
  CATEGORY_CATALOG,
  getAppsForCategory,
  getCategoryBySlug,
  resolveAppBySlug,
  toCategorySlug,
} from './lib/categories';
import { applyRouteSeo } from './lib/seo';
import ProfileCard, { toMemberCardProfile } from './components/ProfileCard';
import { evaluateReputation } from './lib/reputation';

// Reusable dynamic import loaders so both React.lazy and hover/focus prefetch share identical chunks
const loadCategoriesPage = () => import('./pages/CategoriesPage');
const loadCollectionsPage = () => import('./pages/CollectionsPage');
const loadReviewsPage = () => import('./pages/ReviewsPage');
const loadSubmitAppPage = () => import('./pages/SubmitAppPage');
const loadAuthPages = () => import('./pages/AuthPages');
const loadSettingsPages = () => import('./pages/SettingsPages');
const loadInfoPages = () => import('./pages/InfoPages');
const loadRepoDetailView = () => import('./components/RepoDetailView');
const loadLibraryDrawer = () => import('./components/LibraryDrawer');
const loadLibraryWorkspaceView = () => import('./components/LibraryWorkspaceView');
const loadProfileView = () => import('./components/ProfileView');
const loadPublicCuratorProfileView = () => import('./components/PublicCuratorProfileView');
const loadGitHubUserProfileView = () => import('./components/GitHubUserProfileView');
const loadProfileEditorView = () => import('./components/ProfileEditorView');
const loadPrivacyCentreView = () => import('./components/PrivacyCentreView');
const loadMemberDirectoryView = () => import('./components/MemberDirectoryView');
const loadTopRankingsSection = () => import('./components/TopRankingsSection');
const loadTrendingReposSection = () => import('./components/TrendingReposSection');
const loadTrendingFeedReader = () => import('./components/TrendingFeedReader');
const loadOpenSourceAlternativesSection = () => import('./components/OpenSourceAlternativesSection');
const loadSharedLibraryView = () => import('./components/SharedLibraryView');
const loadQuickSearchModal = () => import('./components/QuickSearchModal');
const loadKeyboardShortcutsModal = () => import('./components/KeyboardShortcutsModal');
const loadOpenRepoModal = () => import('./components/OpenRepoModal');
const loadAuthModal = () => import('./components/AuthModal');
const loadRepoCompareModal = () => import('./components/RepoCompareModal');
const loadStackFinderModal = () => import('./components/StackFinderModal');

const prefetchedRouteKeys = new Set<string>();
function prefetchRouteChunk(path: string): void {
  const normalized = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (prefetchedRouteKeys.has(normalized)) return;

  let loader: (() => Promise<unknown>) | null = null;
  if (normalized === '/submit' || normalized === '/submit-app') loader = loadSubmitAppPage;
  else if (normalized === '/categories' || normalized.startsWith('/categories/')) loader = loadCategoriesPage;
  else if (normalized === '/collections' || normalized.startsWith('/collections/')) loader = loadCollectionsPage;
  else if (normalized === '/reviews' || normalized.startsWith('/reviews/')) loader = loadReviewsPage;
  else if (normalized === '/trending') loader = loadTrendingReposSection;
  else if (normalized === '/feed') loader = loadTrendingFeedReader;
  else if (normalized === '/alternatives') loader = loadOpenSourceAlternativesSection;
  else if (normalized === '/rankings') loader = loadTopRankingsSection;
  else if (normalized === '/members') loader = loadMemberDirectoryView;
  else if (normalized === '/my-apps' || normalized === '/my-collections' || normalized === '/library') loader = loadLibraryWorkspaceView;
  else if (normalized === '/dashboard' || normalized.startsWith('/dashboard/')) loader = loadProfileView;
  else if (normalized === '/login' || normalized === '/register' || normalized === '/forgot-password') loader = loadAuthPages;
  else if (normalized === '/settings' || normalized.startsWith('/settings/')) loader = loadSettingsPages;
  else if (normalized.startsWith('/apps/') || normalized.startsWith('/repo/')) loader = loadRepoDetailView;

  if (loader) {
    prefetchedRouteKeys.add(normalized);
    void loader().catch(() => {
      prefetchedRouteKeys.delete(normalized);
    });
  }
}

const CategoriesPage = lazy(loadCategoriesPage);
const CollectionsPage = lazy(loadCollectionsPage);
const ReviewsPage = lazy(loadReviewsPage);
const SubmitAppPage = lazy(loadSubmitAppPage);
const RepoDetailView = lazy(loadRepoDetailView);
const LibraryDrawer = lazy(loadLibraryDrawer);
const LibraryWorkspaceView = lazy(loadLibraryWorkspaceView);
const ProfileView = lazy(loadProfileView);
const PublicCuratorProfileView = lazy(loadPublicCuratorProfileView);
const GitHubUserProfileView = lazy(() =>
  loadGitHubUserProfileView().then((m) => ({ default: m.GitHubUserProfileView }))
);
const ProfileEditorView = lazy(loadProfileEditorView);
const PrivacyCentreView = lazy(loadPrivacyCentreView);
const MemberDirectoryView = lazy(loadMemberDirectoryView);
const TopRankingsSection = lazy(loadTopRankingsSection);
const TrendingReposSection = lazy(loadTrendingReposSection);
const TrendingFeedReader = lazy(loadTrendingFeedReader);
const OpenSourceAlternativesSection = lazy(loadOpenSourceAlternativesSection);
const SharedLibraryView = lazy(loadSharedLibraryView);
const QuickSearchModal = lazy(loadQuickSearchModal);
const KeyboardShortcutsModal = lazy(loadKeyboardShortcutsModal);
const OpenRepoModal = lazy(loadOpenRepoModal);
const AuthModal = lazy(loadAuthModal);
const RepoCompareModal = lazy(loadRepoCompareModal);
const StackFinderModal = lazy(loadStackFinderModal);
const LoginPage = lazy(() => loadAuthPages().then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => loadAuthPages().then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  loadAuthPages().then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  loadAuthPages().then((m) => ({ default: m.ResetPasswordPage }))
);
const SettingsHubPage = lazy(() =>
  loadSettingsPages().then((m) => ({ default: m.SettingsHubPage }))
);
const AppearanceSettingsPage = lazy(() =>
  loadSettingsPages().then((m) => ({ default: m.AppearanceSettingsPage }))
);
const SecuritySettingsPage = lazy(() =>
  loadSettingsPages().then((m) => ({ default: m.SecuritySettingsPage }))
);
const AboutPage = lazy(() => loadInfoPages().then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => loadInfoPages().then((m) => ({ default: m.ContactPage })));
const HelpPage = lazy(() => loadInfoPages().then((m) => ({ default: m.HelpPage })));
const PrivacyPolicyPage = lazy(() =>
  loadInfoPages().then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsPage = lazy(() => loadInfoPages().then((m) => ({ default: m.TermsPage })));
const NotFoundPage = lazy(() => loadInfoPages().then((m) => ({ default: m.NotFoundPage })));
import {
  buildAccountDataExport,
  DEFAULT_PRIVACY_SETTINGS,
  normalizePrivacySettings,
} from './lib/privacy';
import { triggerFileDownload } from './lib/libraryExport';
import { useFirebaseAuth } from './contexts/FirebaseAuthContext';
import { StoreQuickActionsProvider } from './context/StoreQuickActionsContext';
import {
  approveFollowRequest,
  batchDeleteSavedRepositories,
  batchUpdateSavedRepositoriesCuration,
  blockMemberAccount,
  cancelFollowRequest,
  clearSavedRepositories,
  declineFollowRequest,
  deleteConnectedOrganization,
  deleteFeedSubscription,
  deleteLibraryCollection,
  deleteNotification,
  deleteRepoReview,
  deleteSavedRepository,
  deleteUserAccountData,
  ensureUserProfile,
  fetchDirectoryMembers,
  fetchSharedRepoLink,
  formatUserFacingFirestoreError,
  generateCollectionId,
  markNotificationRead,
  publishPublicCuratorProfile,
  removeFollower,
  sanitizeCollectionColor,
  sanitizeCollectionDescription,
  sanitizeCollectionId,
  sanitizePersonalNote,
  sanitizePersonalTags,
  submitModerationReport,
  subscribeBlockedUsers,
  subscribeFeedSubscriptions,
  subscribeUserCollections,
  subscribeUserCommunityActivity,
  subscribeUserFollowRequests,
  subscribeUserFollows,
  subscribeUserLibrary,
  subscribeUserNotifications,
  subscribeUserOrganizations,
  toggleMemberFollow,
  toggleRepoUpvote,
  toOrgDocId,
  unblockMemberAccount,
  unpublishPublicCuratorProfile,
  updateSavedRepositoryCuration,
  updateUserDeveloperProfile,
  updateUserStarsSyncConfig,
  upsertConnectedOrganization,
  upsertFeedSubscription,
  upsertLibraryCollection,
  upsertSavedRepositoriesBatch,
  upsertSavedRepository,
} from './lib/firebase';

const LIBRARY_STORAGE_KEY = 'gitshelf_library_v1';
const COLLECTIONS_STORAGE_KEY = 'gitshelf_collections_v1';
const CONNECTED_ORGS_STORAGE_KEY = 'gitshelf_connected_orgs_v1';
const STARS_SYNC_STORAGE_KEY = 'gitshelf_stars_sync_v1';
const SEARCH_HISTORY_STORAGE_KEY = 'gitistore_search_history_v1';
const REPO_VISITS_STORAGE_KEY = 'gitistore_repo_visits_v1';
const FEED_SUBSCRIPTIONS_STORAGE_KEY = 'gitihub_feed_subscriptions_v1';
const FEED_READ_KEYS_STORAGE_KEY = 'gitihub_feed_read_keys_v1';
const REPO_VIEW_MODE_STORAGE_KEY = 'gitihub_repo_view_mode';
const MAX_FEED_READ_KEYS = 500;
const MAX_SEARCH_HISTORY = 12;
const MAX_REPO_VISITS = 60;
const MY_STARS_COLLECTION_ID = 'col_my_stars';
const MY_STARS_COLLECTION_NAME = 'My Stars';
const STARS_AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const DEFAULT_STARS_SYNC_CONFIG: GitHubStarsSyncConfig = {
  enabled: false,
  username: null,
  collectionId: null,
  lastSyncedAt: null,
};
const DEFAULT_DEVELOPER_PROFILE: UserDeveloperProfile = {
  displayName: '',
  githubUsername: null,
  photoUrl: null,
  headline: '',
  bio: '',
  role: '',
  location: '',
  websiteUrl: '',
  socialLinks: {},
  preferredStack: [],
  featuredRepoIds: [],
  featuredCollectionIds: [],
  privacy: { ...DEFAULT_PRIVACY_SETTINGS },
  isVerified: false,
  verificationLabel: null,
  publicProfileEnabled: false,
  publicProfileSlug: null,
  createdAt: null,
  updatedAt: null,
};
const ORG_COLLECTION_COLORS: CollectionColor[] = [
  'blue',
  'emerald',
  'violet',
  'amber',
  'rose',
  'slate',
];

function loadLibrary(): LibraryItem[] {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadCollections(): LibraryCollection[] {
  try {
    const raw = localStorage.getItem(COLLECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadConnectedOrgs(): ConnectedOrganization[] {
  try {
    const raw = localStorage.getItem(CONNECTED_ORGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStarsSyncConfig(): GitHubStarsSyncConfig {
  try {
    const raw = localStorage.getItem(STARS_SYNC_STORAGE_KEY);
    if (!raw) return DEFAULT_STARS_SYNC_CONFIG;
    const parsed = JSON.parse(raw) as Partial<GitHubStarsSyncConfig>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_STARS_SYNC_CONFIG;
    return {
      enabled: Boolean(parsed.enabled),
      username: typeof parsed.username === 'string' && parsed.username.trim() ? parsed.username.trim() : null,
      collectionId:
        typeof parsed.collectionId === 'string' && parsed.collectionId.trim()
          ? parsed.collectionId.trim()
          : null,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'string' && parsed.lastSyncedAt.trim()
          ? parsed.lastSyncedAt.trim()
          : null,
    };
  } catch {
    return DEFAULT_STARS_SYNC_CONFIG;
  }
}

function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

function loadRepoVisits(): Record<string, RepoVisitRecord> {
  try {
    const raw = localStorage.getItem(REPO_VISITS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, RepoVisitRecord> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const rec = value as Partial<RepoVisitRecord>;
      if (typeof rec.fullName !== 'string' || typeof rec.lastVisitedAt !== 'string') continue;
      const normalizedKey = key.trim().toLowerCase();
      if (!normalizedKey.includes('/')) continue;
      result[normalizedKey] = {
        fullName: rec.fullName,
        lastVisitedAt: rec.lastVisitedAt,
        lastSeenReleaseTag:
          typeof rec.lastSeenReleaseTag === 'string' ? rec.lastSeenReleaseTag : null,
        lastSeenReleasePublishedAt:
          typeof rec.lastSeenReleasePublishedAt === 'string'
            ? rec.lastSeenReleasePublishedAt
            : null,
      };
    }
    return result;
  } catch {
    return {};
  }
}

interface RepoBrowseOrigin {
  backLabel: string;
  backPath: string;
  preserveSearchMode?: boolean;
  crumbs: Array<{
    label: string;
    path: string;
    preserveSearchMode?: boolean;
    clearSearchOnReturn?: boolean;
  }>;
}

const HERO_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 28,
  mass: 0.78,
};

const SPOTLIGHT_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 27,
  mass: 0.85,
};

const SPOTLIGHT_IMAGE_TRANSITION = {
  opacity: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const },
  scale: { duration: 0.64, ease: [0.22, 1, 0.36, 1] as const },
};

const SPOTLIGHT_HOVER_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 24,
  mass: 0.72,
};

const SPOTLIGHT_TAG_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 30,
  mass: 0.72,
};

const SPOTLIGHT_TAG_GLOW_TRANSITION = {
  duration: 2.4,
  repeat: Infinity,
  ease: 'easeInOut' as const,
};

const HERO_BADGE_LIST_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.14,
    },
  },
};

const HERO_BADGE_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: HERO_SPRING,
  },
};

const HERO_CAPABILITY_LIST_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.2,
    },
  },
};

const HERO_CAPABILITY_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: HERO_SPRING,
  },
};

const SPOTLIGHT_CONTENT_LIST_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.04,
    },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.12 },
  },
};

const SPOTLIGHT_CONTENT_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPOTLIGHT_SPRING,
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.12 },
  },
};

const SEARCH_RESULTS_CARD_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  visible: (index: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring' as const,
      stiffness: 380,
      damping: 26,
      mass: 0.72,
      delay: Math.min(index * 0.04, 0.42),
    },
  }),
};

const SEARCH_RESULTS_ROW_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: (index: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring' as const,
      stiffness: 400,
      damping: 28,
      mass: 0.68,
      delay: Math.min(index * 0.035, 0.36),
    },
  }),
};

export default function App() {
  const prefersReducedMotion = useReducedMotion();

  // Navigation & Selected Repo State (hydrated from /apps/:owner/:repo, /repo/:owner/:repo, or /apps/:slug)
  const [selectedRepo, setSelectedRepo] = useState<{
    owner: string;
    repo: string;
    initialApp?: StoreApp | null;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsed = parseAppRoute(window.location.pathname, window.location.search);
    if (parsed.kind === 'repo') {
      const matched =
        CURATED_APPS.find(
          (a) =>
            a.owner.toLowerCase() === parsed.owner.toLowerCase() &&
            a.repo.toLowerCase() === parsed.repo.toLowerCase()
        ) ?? null;
      return { owner: parsed.owner, repo: parsed.repo, initialApp: matched };
    }
    if (parsed.kind === 'app-slug') {
      const matched = resolveAppBySlug(parsed.slug);
      if (matched) {
        return { owner: matched.owner, repo: matched.repo, initialApp: matched };
      }
    }
    return null;
  });

  const [repoBrowseOrigin, setRepoBrowseOrigin] = useState<RepoBrowseOrigin | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsed = parseAppRoute(window.location.pathname, window.location.search);
    let matched: StoreApp | null = null;
    if (parsed.kind === 'repo') {
      matched =
        CURATED_APPS.find(
          (a) =>
            a.owner.toLowerCase() === parsed.owner.toLowerCase() &&
            a.repo.toLowerCase() === parsed.repo.toLowerCase()
        ) ?? null;
    } else if (parsed.kind === 'app-slug') {
      matched = resolveAppBySlug(parsed.slug);
    } else {
      return null;
    }
    if (matched?.category) {
      const slug = toCategorySlug(matched.category);
      return {
        backLabel: matched.category,
        backPath: `/categories/${slug}`,
        crumbs: [
          { label: 'Home', path: '/' },
          { label: 'Categories', path: '/categories' },
          { label: matched.category, path: `/categories/${slug}` },
        ],
      };
    }
    return {
      backLabel: 'Directory',
      backPath: '/apps',
      crumbs: [
        { label: 'Home', path: '/' },
        { label: 'Directory', path: '/apps' },
      ],
    };
  });

  // Storefront Curated Catalog Filter & Pagination State
  const [catalogState, setCatalogState] = useState<CuratedCatalogState>(
    INITIAL_CURATED_CATALOG_STATE
  );

  // Live GitHub Search, Advanced Filters & Topic Hubs State
  const [searchInput, setSearchInput] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(loadSearchHistory);
  const [repoVisits, setRepoVisits] = useState<Record<string, RepoVisitRecord>>(loadRepoVisits);
  const [latestReleases, setLatestReleases] = useState<
    Record<string, LatestReleaseSummary | null>
  >({});
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [searchFilters, setSearchFilters] = useState<SearchFilterOptions>(EMPTY_SEARCH_FILTERS);
  const [heroFiltersOpen, setHeroFiltersOpen] = useState(false);
  const [appsHubsOpen, setAppsHubsOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [activeHub, setActiveHub] = useState<TopicHub | null>(null);
  const [searchModeActive, setSearchModeActive] = useState(false);
  const [searchSort, setSearchSort] = useState<'stars' | 'updated' | 'best-match'>('stars');
  const [searchResults, setSearchResults] = useState<StoreApp[]>([]);
  const [searchTotalCount, setSearchTotalCount] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Real-time browser offline/online status and toast notifications
  const {
    isOffline,
    checkIsOffline,
    networkToast,
    notifyOfflineBlocked,
    dismissNetworkToast,
  } = useNetworkStatus();

  // Firebase Auth & Sync State
  const {
    user,
    githubUsername,
    authReady,
    authLoading,
    verificationSent,
    setSyncedGitHubUsername,
    signOutUser,
    sendVerification,
    refreshAuthUser,
  } = useFirebaseAuth();

  // Saved Library, Custom Collections, Connected GitHub Orgs, Stars Auto-Import & Modals
  const [library, setLibrary] = useState<LibraryItem[]>(loadLibrary);
  const [collections, setCollections] = useState<LibraryCollection[]>(loadCollections);
  const [connectedOrgs, setConnectedOrgs] = useState<ConnectedOrganization[]>(loadConnectedOrgs);
  const [starsSyncConfig, setStarsSyncConfig] = useState<GitHubStarsSyncConfig>(loadStarsSyncConfig);
  const [starsSyncing, setStarsSyncing] = useState(false);
  const [starsSyncError, setStarsSyncError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<
    'local' | 'syncing' | 'synced' | 'unverified' | 'error'
  >('local');
  const [syncError, setRawSyncError] = useState<string | null>(null);
  const [cloudSyncRetryNonce, setCloudSyncRetryNonce] = useState(0);
  const cloudAutoRetryCountRef = useRef(0);
  const setSyncError = useCallback((next: string | null) => {
    setRawSyncError(next ? formatUserFacingFirestoreError(next) : null);
  }, []);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [openRepoModalOpen, setOpenRepoModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeRoute, setActiveRoute] = useState<AppRouteView>(() => {
    if (typeof window === 'undefined') return { kind: 'store' };
    const parsed = parseAppRoute(window.location.pathname, window.location.search);
    if (parsed.kind === 'app-slug') {
      const matched = resolveAppBySlug(parsed.slug);
      if (matched) {
        return { kind: 'repo', owner: matched.owner, repo: matched.repo };
      }
      return { kind: 'not-found', path: window.location.pathname };
    }
    return parsed;
  });
  const [featuredCurators, setFeaturedCurators] = useState<PublicCuratorProfileData[]>([]);
  const [userProfile, setUserProfile] = useState<UserDeveloperProfile>(DEFAULT_DEVELOPER_PROFILE);
  const [communityActivity, setCommunityActivity] = useState<UserCommunityActivityItem[]>([]);
  const [followingRecords, setFollowingRecords] = useState<MemberFollowRecord[]>([]);
  const [followerRecords, setFollowerRecords] = useState<MemberFollowRecord[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [incomingFollowRequests, setIncomingFollowRequests] = useState<FollowRequestRecord[]>([]);
  const [outgoingFollowRequests, setOutgoingFollowRequests] = useState<FollowRequestRecord[]>([]);
  const [followBusyUid, setFollowBusyUid] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserRecord[]>([]);
  const [feedSubscriptions, setFeedSubscriptions] = useState<CategoryFeedSubscription[]>(() => {
    try {
      const raw = localStorage.getItem(FEED_SUBSCRIPTIONS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is CategoryFeedSubscription =>
          Boolean(item && typeof item.categorySlug === 'string' && typeof item.categoryName === 'string')
      );
    } catch {
      return [];
    }
  });
  const [feedReadKeys, setFeedReadKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FEED_READ_KEYS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((k): k is string => typeof k === 'string').slice(0, MAX_FEED_READ_KEYS)
        : [];
    } catch {
      return [];
    }
  });

  const [repoViewMode, setRepoViewMode] = useState<RepoViewMode>(() => {
    try {
      const saved = localStorage.getItem(REPO_VIEW_MODE_STORAGE_KEY);
      return saved === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [isSpotlightHovered, setIsSpotlightHovered] = useState(false);

  const handleChangeRepoViewMode = useCallback((next: RepoViewMode) => {
    setRepoViewMode(next);
    try {
      localStorage.setItem(REPO_VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const libraryRef = useRef<LibraryItem[]>(library);
  const collectionsRef = useRef<LibraryCollection[]>(collections);
  const feedSubscriptionsRef = useRef<CategoryFeedSubscription[]>(feedSubscriptions);
  const starsSyncConfigRef = useRef<GitHubStarsSyncConfig>(starsSyncConfig);
  const starsSyncInFlightRef = useRef(false);
  const lastAutoStarsAttemptRef = useRef<string | null>(null);

  useEffect(() => {
    feedSubscriptionsRef.current = feedSubscriptions;
  }, [feedSubscriptions]);

  useEffect(() => {
    try {
      localStorage.setItem(
        FEED_READ_KEYS_STORAGE_KEY,
        JSON.stringify(feedReadKeys.slice(0, MAX_FEED_READ_KEYS))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [feedReadKeys]);

  const feedReadRepoKeySet = useMemo(() => new Set(feedReadKeys), [feedReadKeys]);
  const subscribedCategorySlugs = useMemo(
    () => new Set(feedSubscriptions.map((sub) => sub.categorySlug)),
    [feedSubscriptions]
  );

  useEffect(() => {
    libraryRef.current = library;
  }, [library]);

  useEffect(() => {
    collectionsRef.current = collections;
  }, [collections]);

  useEffect(() => {
    starsSyncConfigRef.current = starsSyncConfig;
  }, [starsSyncConfig]);

  // Side-by-Side Repository Comparison State (max 2 repositories)
  const [compareList, setCompareList] = useState<StoreApp[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  // Interactive Stack Finder Modal State
  const [stackFinderOpen, setStackFinderOpen] = useState(false);

  // Public Shared Library Collection Route (?share=... or ?collection=...)
  const [activeShareRoute, setActiveShareRoute] = useState<ActiveShareRoute>(() =>
    typeof window !== 'undefined' ? parseShareRouteFromSearch(window.location.search) : null
  );

  // Public Shared Single-Repository Finding Route (?r=<shareId> or ?repo=<owner>/<repo>)
  const [activeRepoShareRoute, setActiveRepoShareRoute] = useState<ActiveRepoShareRoute>(() =>
    typeof window !== 'undefined' ? parseRepoShareRouteFromSearch(window.location.search) : null
  );
  const [sharedRepoFinding, setSharedRepoFinding] = useState<SharedRepoFinding | null>(null);
  const [sharedRepoLoading, setSharedRepoLoading] = useState(false);
  const [sharedRepoError, setSharedRepoError] = useState<string | null>(null);

  // Public Member Profile slug derived from activeRoute
  const activeCuratorSlug =
    activeRoute.kind === 'public-profile' ? activeRoute.username : null;

  useEffect(() => {
    const handlePopState = () => {
      setActiveShareRoute(parseShareRouteFromSearch(window.location.search));
      setActiveRepoShareRoute(parseRepoShareRouteFromSearch(window.location.search));
      const parsed = parseAppRoute(window.location.pathname, window.location.search);
      if (parsed.kind === 'repo') {
        const matched =
          CURATED_APPS.find(
            (a) =>
              a.owner.toLowerCase() === parsed.owner.toLowerCase() &&
              a.repo.toLowerCase() === parsed.repo.toLowerCase()
          ) ?? null;
        setSelectedRepo({ owner: parsed.owner, repo: parsed.repo, initialApp: matched });
        setActiveRoute(parsed);
        return;
      }
      if (parsed.kind === 'app-slug') {
        const matched = resolveAppBySlug(parsed.slug);
        if (matched) {
          setSelectedRepo({ owner: matched.owner, repo: matched.repo, initialApp: matched });
          setActiveRoute({ kind: 'repo', owner: matched.owner, repo: matched.repo });
        } else {
          setSelectedRepo(null);
          setActiveRoute({ kind: 'not-found', path: window.location.pathname });
        }
        return;
      }
      setSelectedRepo(null);
      setRepoBrowseOrigin(null);
      setActiveRoute(parsed);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);


  // Load up to 3 real public curators for the homepage Featured Curators section
  useEffect(() => {
    if (activeRoute.kind !== 'store' || featuredCurators.length > 0 || isOffline) return;
    let cancelled = false;
    fetchDirectoryMembers(3)
      .then((list) => {
        if (!cancelled && list.length > 0) {
          setFeaturedCurators(list.slice(0, 3));
        }
      })
      .catch(() => {
        // Non-blocking: storefront simply omits curator preview if none available
      });
    return () => {
      cancelled = true;
    };
  }, [activeRoute.kind, featuredCurators.length, isOffline]);

  // Redirect unauthenticated visitors away from protected account routes
  useEffect(() => {
    if (!authReady || user || selectedRepo || activeShareRoute || activeRepoShareRoute) return;
    if (!isProtectedRoute(activeRoute)) return;
    const currentPath =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/dashboard';
    const loginPath = buildLoginRedirectPath(currentPath);
    pushAppPath(loginPath, true);
    const parsedLogin = parseAppRoute(loginPath.split('?')[0], loginPath.includes('?') ? `?${loginPath.split('?')[1]}` : '');
    setActiveRoute(parsedLogin);
  }, [authReady, user, activeRoute, selectedRepo, activeShareRoute, activeRepoShareRoute]);

  // Synchronize document title, meta description, canonical URL, OG/Twitter tags & JSON-LD
  useEffect(() => {
    const effectiveRoute: AppRouteView = selectedRepo
      ? { kind: 'repo', owner: selectedRepo.owner, repo: selectedRepo.repo }
      : activeRoute;
    applyRouteSeo(effectiveRoute);
  }, [selectedRepo, activeRoute]);

  useEffect(() => {
    if (!activeRepoShareRoute) {
      setSharedRepoLoading(false);
      setSharedRepoError(null);
      return;
    }

    let cancelled = false;

    const openFromFinding = (finding: SharedRepoFinding) => {
      const curatedMatch =
        CURATED_APPS.find(
          (a) =>
            a.owner.toLowerCase() === finding.owner.toLowerCase() &&
            a.repo.toLowerCase() === finding.repo.toLowerCase()
        ) ?? null;

      const validCategories: ReadonlySet<StoreApp['category']> = new Set([
        'Developer Tools',
        'Desktop Apps',
        'AI & Local ML',
        'Creative & Media',
        'CLI & Systems',
        'Self-Hosted',
        'Web & UI Frameworks',
        'Databases & Backend',
        'Security & Privacy',
        'DevOps & Cloud',
        'Mobile & Cross-Platform',
        'Game Dev & 3D Graphics',
        'Data Science & Engineering',
        'Automation & AI Agents',
      ]);
      const safeCategory: StoreApp['category'] = validCategories.has(
        finding.category as StoreApp['category']
      )
        ? (finding.category as StoreApp['category'])
        : 'Developer Tools';

      const fallbackInitialApp: StoreApp | null =
        curatedMatch ??
        (finding.source === 'cloud'
          ? {
              id: finding.fullName,
              owner: finding.owner,
              repo: finding.repo,
              name: finding.name || finding.repo,
              tagline: finding.description || '',
              description: finding.description || '',
              category: safeCategory,
              platforms: ['macos', 'windows', 'linux'],
              language: finding.language || 'Multi-language',
              license: 'Open Source',
              stars: finding.stars || 0,
              forks: 0,
              latestVersion: finding.defaultBranch || 'main',
              updatedAt: finding.createdAt,
              defaultBranch: finding.defaultBranch || 'main',
              coverImage: '',
            }
          : null);

      setSharedRepoFinding(finding);
      setSharedRepoError(null);
      setSharedRepoLoading(false);
      setSelectedRepo({
        owner: finding.owner,
        repo: finding.repo,
        initialApp: fallbackInitialApp,
      });
    };

    if (activeRepoShareRoute.kind === 'url') {
      openFromFinding(activeRepoShareRoute.finding);
      return;
    }

    setSharedRepoLoading(true);
    setSharedRepoError(null);

    void fetchSharedRepoLink(activeRepoShareRoute.shareId)
      .then((finding) => {
        if (cancelled) return;
        if (!finding) {
          setSharedRepoLoading(false);
          setSharedRepoError(
            'This shared repository link could not be found or may have been removed.'
          );
          return;
        }
        openFromFinding(finding);
      })
      .catch(() => {
        if (cancelled) return;
        setSharedRepoLoading(false);
        setSharedRepoError(
          'Unable to load this shared repository link right now. Please try again shortly.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [activeRepoShareRoute]);

  const canSyncCloud = Boolean(authReady && user && user.emailVerified);

  // Persist guest library, collections & connected orgs to localStorage when signed out
  useEffect(() => {
    if (!canSyncCloud) {
      try {
        localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(library));
      } catch {
        // Storage quota or restricted iframe
      }
    }
  }, [library, canSyncCloud]);

  useEffect(() => {
    if (!canSyncCloud) {
      try {
        localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(collections));
      } catch {
        // Storage quota or restricted iframe
      }
    }
  }, [collections, canSyncCloud]);

  useEffect(() => {
    if (!canSyncCloud) {
      try {
        localStorage.setItem(CONNECTED_ORGS_STORAGE_KEY, JSON.stringify(connectedOrgs));
      } catch {
        // Storage quota or restricted iframe
      }
    }
  }, [connectedOrgs, canSyncCloud]);

  useEffect(() => {
    if (!canSyncCloud) {
      try {
        localStorage.setItem(STARS_SYNC_STORAGE_KEY, JSON.stringify(starsSyncConfig));
      } catch {
        // Storage quota or restricted iframe
      }
    }
  }, [starsSyncConfig, canSyncCloud]);

  // Persist search history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(searchHistory));
    } catch {
      // Storage quota or restricted iframe
    }
  }, [searchHistory]);

  // Persist repository detail-page visit records to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(REPO_VISITS_STORAGE_KEY, JSON.stringify(repoVisits));
    } catch {
      // Storage quota or restricted iframe
    }
  }, [repoVisits]);

  const recordRepoVisit = useCallback(
    (fullName: string, latestRelease?: LatestReleaseSummary | null) => {
      const normalizedKey = fullName.trim().toLowerCase();
      if (!normalizedKey.includes('/')) return;
      const nowIso = new Date().toISOString();

      setRepoVisits((prev) => {
        const existing = prev[normalizedKey];
        const nextRecord: RepoVisitRecord = {
          fullName: fullName.trim(),
          lastVisitedAt: nowIso,
          lastSeenReleaseTag:
            latestRelease !== undefined
              ? latestRelease?.tagName ?? null
              : existing?.lastSeenReleaseTag ?? null,
          lastSeenReleasePublishedAt:
            latestRelease !== undefined
              ? latestRelease?.publishedAt ?? null
              : existing?.lastSeenReleasePublishedAt ?? null,
        };

        const merged: Record<string, RepoVisitRecord> = {
          ...prev,
          [normalizedKey]: nextRecord,
        };

        const entries = Object.entries(merged);
        if (entries.length <= MAX_REPO_VISITS) {
          return merged;
        }
        // Keep the most recently visited repositories
        entries.sort(
          (a, b) => Date.parse(b[1].lastVisitedAt) - Date.parse(a[1].lastVisitedAt)
        );
        return Object.fromEntries(entries.slice(0, MAX_REPO_VISITS));
      });

      if (latestRelease !== undefined) {
        setLatestReleases((prev) => ({
          ...prev,
          [normalizedKey]: latestRelease,
        }));
      }
    },
    []
  );

  const checkRepoReleases = useCallback(
    async (slugs: string[], signal?: AbortSignal) => {
      if (slugs.length === 0 || checkIsOffline()) return;
      try {
        const batch = await fetchLatestReleasesBatch(slugs, signal);
        if (signal?.aborted) return;
        if (Object.keys(batch).length > 0) {
          setLatestReleases((prev) => ({ ...prev, ...batch }));
        }
      } catch {
        // Ignore abort or transient network errors; indicator simply remains off
      }
    },
    [checkIsOffline]
  );

  // Automatically check latest releases for visited repos referenced in recent search history
  useEffect(() => {
    const shortNameIndex = new Map<string, string | null>();
    for (const key of Object.keys(repoVisits)) {
      const slashIdx = key.indexOf('/');
      if (slashIdx <= 0) continue;
      const shortName = key.slice(slashIdx + 1).toLowerCase();
      if (!shortName) continue;
      if (shortNameIndex.has(shortName)) {
        shortNameIndex.set(shortName, null);
      } else {
        shortNameIndex.set(shortName, key);
      }
    }

    const reposToCheck: string[] = [];
    const seen = new Set<string>();
    for (const term of searchHistory) {
      const parsed = parseRepoInput(term);
      let key: string | null = null;
      if (parsed) {
        const candidate = `${parsed.owner.toLowerCase()}/${parsed.repo.toLowerCase()}`;
        if (repoVisits[candidate]) key = candidate;
      } else {
        const normalized = term.trim().toLowerCase();
        if (normalized && !normalized.includes(' ')) {
          key = shortNameIndex.get(normalized) ?? null;
        }
      }
      if (key && !seen.has(key)) {
        seen.add(key);
        reposToCheck.push(repoVisits[key]?.fullName ?? key);
      }
    }

    if (reposToCheck.length === 0) return;
    const controller = new AbortController();
    void checkRepoReleases(reposToCheck, controller.signal);
    return () => controller.abort();
  }, [searchHistory, repoVisits, checkRepoReleases]);

  const recordSearchHistory = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [
        clean,
        ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      ];
      return next.slice(0, MAX_SEARCH_HISTORY);
    });
  };

  const handleRemoveSearchHistoryItem = (term: string) => {
    setSearchHistory((prev) =>
      prev.filter((item) => item.toLowerCase() !== term.toLowerCase())
    );
  };

  const handleClearSearchHistory = () => {
    setSearchHistory([]);
  };

  // Synchronize saved library & custom collections with Firestore when signed in
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      setSyncStatus('local');
      setSyncError(null);
      setLibrary(loadLibrary());
      setCollections(loadCollections());
      setConnectedOrgs(loadConnectedOrgs());
      setStarsSyncConfig(loadStarsSyncConfig());
      setUserProfile(DEFAULT_DEVELOPER_PROFILE);
      setCommunityActivity([]);
      setFollowingRecords([]);
      setFollowerRecords([]);
      setFollowersCount(0);
      setIncomingFollowRequests([]);
      setOutgoingFollowRequests([]);
      setNotifications([]);
      setBlockedUsers([]);
      try {
        const raw = localStorage.getItem(FEED_SUBSCRIPTIONS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        setFeedSubscriptions(
          Array.isArray(parsed)
            ? parsed.filter(
                (item): item is CategoryFeedSubscription =>
                  Boolean(
                    item &&
                      typeof item.categorySlug === 'string' &&
                      typeof item.categoryName === 'string'
                  )
              )
            : []
        );
      } catch {
        setFeedSubscriptions([]);
      }
      return;
    }

    if (!user.emailVerified) {
      setSyncStatus('unverified');
      setSyncError(null);
      setUserProfile({
        ...DEFAULT_DEVELOPER_PROFILE,
        displayName: user.displayName || githubUsername || '',
        githubUsername,
        photoUrl: user.photoURL,
      });
      setCommunityActivity([]);
      setFollowingRecords([]);
      setFollowerRecords([]);
      setFollowersCount(0);
      setIncomingFollowRequests([]);
      setOutgoingFollowRequests([]);
      setNotifications([]);
      setBlockedUsers([]);
      return;
    }

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribeLibrary: (() => void) | null = null;
    let unsubscribeCollections: (() => void) | null = null;
    let unsubscribeOrgs: (() => void) | null = null;
    let unsubscribeActivity: (() => void) | null = null;
    let unsubscribeFollows: (() => void) | null = null;
    let unsubscribeFollowRequests: (() => void) | null = null;
    let unsubscribeNotifications: (() => void) | null = null;
    let unsubscribeBlocked: (() => void) | null = null;
    let unsubscribeFeedSubs: (() => void) | null = null;

    setSyncStatus('syncing');
    setSyncError(null);

    const formatFriendlySyncError = (err: unknown): string =>
      formatUserFacingFirestoreError(err, 'Unable to sync library with cloud.');

    async function initCloudSync() {
      if (!user) return;
      try {
        // Ensure Master Gate parent /users/{uid} exists before reading/writing subcollections
        const profile = await ensureUserProfile(user, githubUsername);
        if (cancelled) return;
        setUserProfile(profile.profile);
        if (profile.githubUsername && profile.githubUsername !== githubUsername) {
          setSyncedGitHubUsername(profile.githubUsername);
        }

        // Hydrate or migrate optional GitHub Stars auto-import settings (non-blocking)
        const localStarsSync = loadStarsSyncConfig();
        if (profile.starsSync) {
          setStarsSyncConfig(profile.starsSync);
          try {
            localStorage.removeItem(STARS_SYNC_STORAGE_KEY);
          } catch {
            // Ignore storage clear errors
          }
        } else if (localStarsSync.enabled || localStarsSync.username) {
          setStarsSyncConfig(localStarsSync);
          try {
            await updateUserStarsSyncConfig(user, {
              enabled: localStarsSync.enabled,
              username: localStarsSync.username,
              collectionId: localStarsSync.collectionId,
            });
            localStorage.removeItem(STARS_SYNC_STORAGE_KEY);
          } catch {
            // Non-blocking: continue attaching live cloud subscriptions
          }
        } else {
          setStarsSyncConfig(DEFAULT_STARS_SYNC_CONFIG);
        }

        // Merge any locally created collections into Firestore once on sign-in (isolated per item)
        const localCols = loadCollections();
        if (localCols.length > 0) {
          const colResults = await Promise.allSettled(
            localCols.map((col) =>
              upsertLibraryCollection(user, {
                id: col.id,
                name: col.name,
                color: col.color,
                description: col.description,
              })
            )
          );
          if (colResults.some((r) => r.status === 'fulfilled')) {
            try {
              localStorage.removeItem(COLLECTIONS_STORAGE_KEY);
            } catch {
              // Ignore storage clear errors
            }
          }
        }
        if (cancelled) return;

        // Merge any locally connected GitHub organizations into Firestore once on sign-in (isolated per item)
        const localOrgs = loadConnectedOrgs();
        if (localOrgs.length > 0) {
          const orgResults = await Promise.allSettled(
            localOrgs.map((org) =>
              upsertConnectedOrganization(user, {
                login: org.login,
                name: org.name,
                avatarUrl: org.avatarUrl,
                description: org.description,
                collectionId: org.collectionId,
                publicReposCount: org.publicReposCount,
                importedCount: org.importedCount,
                includeForks: org.includeForks,
                includeArchived: org.includeArchived,
              })
            )
          );
          if (orgResults.some((r) => r.status === 'fulfilled')) {
            try {
              localStorage.removeItem(CONNECTED_ORGS_STORAGE_KEY);
            } catch {
              // Ignore storage clear errors
            }
          }
        }
        if (cancelled) return;

        // Merge any locally saved repositories (including collections, notes & tags) into Firestore (isolated per item)
        const localItems = loadLibrary();
        if (localItems.length > 0) {
          const itemResults = await Promise.allSettled(
            localItems.map((item) => upsertSavedRepository(user, item))
          );
          if (itemResults.some((r) => r.status === 'fulfilled')) {
            try {
              localStorage.removeItem(LIBRARY_STORAGE_KEY);
            } catch {
              // Ignore storage clear errors
            }
          }
        }
        if (cancelled) return;

        unsubscribeCollections = subscribeUserCollections(
          user,
          (remoteCols) => {
            if (!cancelled) {
              setCollections(remoteCols);
            }
          },
          (err) => {
            if (!cancelled) {
              setSyncStatus('error');
              setSyncError(formatFriendlySyncError(err));
            }
          }
        );

        unsubscribeOrgs = subscribeUserOrganizations(
          user,
          (remoteOrgs) => {
            if (!cancelled) {
              setConnectedOrgs(remoteOrgs);
            }
          },
          (err) => {
            if (!cancelled) {
              setSyncStatus('error');
              setSyncError(formatFriendlySyncError(err));
            }
          }
        );

        unsubscribeLibrary = subscribeUserLibrary(
          user,
          (remoteItems) => {
            if (!cancelled) {
              cloudAutoRetryCountRef.current = 0;
              setLibrary(remoteItems);
              setSyncStatus('synced');
              setSyncError(null);
            }
          },
          (err) => {
            if (!cancelled) {
              setSyncStatus('error');
              setSyncError(formatFriendlySyncError(err));
            }
          }
        );

        unsubscribeActivity = subscribeUserCommunityActivity(
          user,
          (remoteActivity) => {
            if (!cancelled) {
              setCommunityActivity(remoteActivity);
            }
          },
          () => {
            // Non-blocking: activity log degrades silently if temporarily unavailable
          }
        );

        unsubscribeFollows = subscribeUserFollows(user, ({ following, followers }) => {
          if (!cancelled) {
            setFollowingRecords(following);
            setFollowerRecords(followers);
            setFollowersCount(followers.length);
          }
        });

        unsubscribeFollowRequests = subscribeUserFollowRequests(user, ({ incoming, outgoing }) => {
          if (!cancelled) {
            setIncomingFollowRequests(incoming);
            setOutgoingFollowRequests(outgoing);
          }
        });

        unsubscribeNotifications = subscribeUserNotifications(user, (list) => {
          if (!cancelled) {
            setNotifications(list);
          }
        });

        unsubscribeBlocked = subscribeBlockedUsers(user, (list) => {
          if (!cancelled) {
            setBlockedUsers(list);
          }
        });

        let migratedGuestFeeds = false;
        unsubscribeFeedSubs = subscribeFeedSubscriptions(
          user,
          (remoteSubs) => {
            if (cancelled) return;
            if (remoteSubs.length === 0 && !migratedGuestFeeds) {
              migratedGuestFeeds = true;
              const guestSubs = feedSubscriptionsRef.current;
              if (guestSubs.length > 0) {
                void Promise.allSettled(
                  guestSubs.map((sub) =>
                    upsertFeedSubscription(user, {
                      categorySlug: sub.categorySlug,
                      categoryName: sub.categoryName,
                      since: sub.since,
                    })
                  )
                ).then(() => {
                  try {
                    localStorage.removeItem(FEED_SUBSCRIPTIONS_STORAGE_KEY);
                  } catch {
                    // Ignore storage errors
                  }
                });
                return;
              }
            }
            setFeedSubscriptions(remoteSubs);
          },
          () => {
            // Non-blocking: feed reader remains usable if sync is temporarily unavailable
          }
        );
      } catch (err) {
        if (!cancelled) {
          initFailed = true;
          setSyncStatus('error');
          setSyncError(formatFriendlySyncError(err));
          const rawMsg = err instanceof Error ? err.message : String(err ?? '');
          const isTransientNetworkError =
            /client is offline|unavailable|network|failed to fetch/i.test(rawMsg);
          if (
            isTransientNetworkError &&
            (typeof navigator === 'undefined' || navigator.onLine !== false) &&
            cloudAutoRetryCountRef.current < 2
          ) {
            cloudAutoRetryCountRef.current += 1;
            retryTimer = setTimeout(() => {
              if (!cancelled) {
                setCloudSyncRetryNonce((n) => n + 1);
              }
            }, 3500);
          }
        }
      }
    }

    let initFailed = false;
    const handleOnlineReconnect = () => {
      if (!cancelled && initFailed) {
        cloudAutoRetryCountRef.current = 0;
        setCloudSyncRetryNonce((n) => n + 1);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnlineReconnect);
    }

    void initCloudSync();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnlineReconnect);
      }
      if (unsubscribeLibrary) unsubscribeLibrary();
      if (unsubscribeCollections) unsubscribeCollections();
      if (unsubscribeOrgs) unsubscribeOrgs();
      if (unsubscribeActivity) unsubscribeActivity();
      if (unsubscribeFollows) unsubscribeFollows();
      if (unsubscribeFollowRequests) unsubscribeFollowRequests();
      if (unsubscribeNotifications) unsubscribeNotifications();
      if (unsubscribeBlocked) unsubscribeBlocked();
      if (unsubscribeFeedSubs) unsubscribeFeedSubs();
    };
  }, [authReady, user, cloudSyncRetryNonce]);

  const persistGuestFeedSubscriptions = useCallback((next: CategoryFeedSubscription[]) => {
    try {
      localStorage.setItem(FEED_SUBSCRIPTIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleToggleFeedSubscription = useCallback(
    (
      categorySlug: string,
      categoryName: Exclude<StoreCategory, 'All Apps'>,
      since: TrendingSince = 'daily'
    ) => {
      const normalizedSlug = categorySlug.trim().toLowerCase();
      const exists = feedSubscriptionsRef.current.some(
        (sub) => sub.categorySlug === normalizedSlug
      );

      if (exists) {
        const next = feedSubscriptionsRef.current.filter(
          (sub) => sub.categorySlug !== normalizedSlug
        );
        setFeedSubscriptions(next);
        if (user && user.emailVerified) {
          void deleteFeedSubscription(user, normalizedSlug).catch(() => {
            // Keep optimistic state; next snapshot reconciles
          });
        } else {
          persistGuestFeedSubscriptions(next);
        }
      } else {
        const nowIso = new Date().toISOString();
        const created: CategoryFeedSubscription = {
          categorySlug: normalizedSlug,
          categoryName,
          since,
          lastReadAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const next = [...feedSubscriptionsRef.current, created];
        setFeedSubscriptions(next);
        if (user && user.emailVerified) {
          void upsertFeedSubscription(user, {
            categorySlug: normalizedSlug,
            categoryName,
            since,
          }).catch(() => {
            // Next snapshot reconciles
          });
        } else {
          persistGuestFeedSubscriptions(next);
        }
      }
    },
    [persistGuestFeedSubscriptions, user]
  );

  const handleSubscribeManyFeedCategories = useCallback(
    (
      categories: Array<{ slug: string; name: Exclude<StoreCategory, 'All Apps'> }>,
      since: TrendingSince = 'daily'
    ) => {
      const existingSet = new Set(
        feedSubscriptionsRef.current.map((sub) => sub.categorySlug)
      );
      const nowIso = new Date().toISOString();
      const additions: CategoryFeedSubscription[] = [];
      for (const cat of categories) {
        const slug = cat.slug.trim().toLowerCase();
        if (!slug || existingSet.has(slug)) continue;
        existingSet.add(slug);
        additions.push({
          categorySlug: slug,
          categoryName: cat.name,
          since,
          lastReadAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      if (additions.length === 0) return;
      const next = [...feedSubscriptionsRef.current, ...additions];
      setFeedSubscriptions(next);

      if (user && user.emailVerified) {
        void Promise.allSettled(
          additions.map((sub) =>
            upsertFeedSubscription(user, {
              categorySlug: sub.categorySlug,
              categoryName: sub.categoryName,
              since: sub.since,
            })
          )
        );
      } else {
        persistGuestFeedSubscriptions(next);
      }
    },
    [persistGuestFeedSubscriptions, user]
  );

  const handleMarkFeedItemRead = useCallback((repoKey: string, read: boolean) => {
    const normalized = repoKey.trim().toLowerCase();
    if (!normalized) return;
    setFeedReadKeys((prev) => {
      const filtered = prev.filter((k) => k !== normalized);
      if (read) {
        return [normalized, ...filtered].slice(0, MAX_FEED_READ_KEYS);
      }
      return filtered;
    });
  }, []);

  const handleMarkManyFeedItemsRead = useCallback(
    (repoKeys: string[], categorySlug?: string | null) => {
      const normalized = repoKeys.map((k) => k.trim().toLowerCase()).filter(Boolean);
      if (normalized.length > 0) {
        setFeedReadKeys((prev) => {
          const added = new Set(normalized);
          const remaining = prev.filter((k) => !added.has(k));
          return [...normalized, ...remaining].slice(0, MAX_FEED_READ_KEYS);
        });
      }
      if (user && user.emailVerified) {
        const targets = categorySlug
          ? feedSubscriptionsRef.current.filter((s) => s.categorySlug === categorySlug)
          : feedSubscriptionsRef.current;
        void Promise.allSettled(
          targets.map((sub) =>
            upsertFeedSubscription(user, {
              categorySlug: sub.categorySlug,
              categoryName: sub.categoryName,
              since: sub.since,
              markReadNow: true,
            })
          )
        );
      }
    },
    [user]
  );

  const savedSet = useMemo(() => new Set(library.map((item) => item.fullName)), [library]);
  const followingUids = useMemo(
    () => new Set(followingRecords.map((f) => f.targetUid)),
    [followingRecords]
  );
  const followerUids = useMemo(
    () => new Set(followerRecords.map((f) => f.followerUid)),
    [followerRecords]
  );
  const outgoingRequestUids = useMemo(
    () => new Set(outgoingFollowRequests.map((r) => r.targetUid)),
    [outgoingFollowRequests]
  );
  const pendingAlertsCount = useMemo(
    () => notifications.filter((n) => !n.read).length + incomingFollowRequests.length,
    [notifications, incomingFollowRequests.length]
  );
  const blockedUids = useMemo(
    () => new Set(blockedUsers.map((b) => b.blockedUid)),
    [blockedUsers]
  );
  const userReputation = useMemo(
    () =>
      evaluateReputation({
        profile: userProfile,
        library,
        collections,
        communityActivity,
        followersCount,
      }),
    [userProfile, library, collections, communityActivity, followersCount]
  );
  const savedCollectionByRepo = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const item of library) {
      map[item.fullName] = item.collectionId ?? null;
    }
    return map;
  }, [library]);
  const comparedSet = useMemo(() => new Set(compareList.map((item) => item.id)), [compareList]);

  const handleToggleCompare = (app: StoreApp) => {
    setCompareList((prev) => {
      const exists = prev.some((item) => item.id.toLowerCase() === app.id.toLowerCase());
      if (exists) {
        return prev.filter((item) => item.id.toLowerCase() !== app.id.toLowerCase());
      }
      if (prev.length < 2) {
        return [...prev, app];
      }
      // Replace second slot smoothly when 2 repositories are already selected
      return [prev[0], app];
    });
  };

  const handleOpenInCompare = (app: StoreApp) => {
    setCompareList((prev) => {
      const exists = prev.some((item) => item.id.toLowerCase() === app.id.toLowerCase());
      if (exists) return prev;
      if (prev.length < 2) return [...prev, app];
      return [prev[0], app];
    });
    setCompareModalOpen(true);
  };

  const handleReplaceCompareSlot = (index: 0 | 1, app: StoreApp) => {
    setCompareList((prev) => {
      const next = [...prev];
      if (index === 0) {
        next[0] = app;
      } else if (next.length === 0) {
        next.push(app);
      } else {
        next[1] = app;
      }
      return next.slice(0, 2);
    });
  };

  const handleRemoveCompareSlot = (index: 0 | 1) => {
    setCompareList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSwapCompare = () => {
    setCompareList((prev) => (prev.length === 2 ? [prev[1], prev[0]] : prev));
  };

  const handleClearCompare = () => {
    setCompareList([]);
  };

  const handleToggleSave = (app: StoreApp) => {
    const fullName = `${app.owner}/${app.repo}`;
    const alreadySaved = library.some((i) => i.fullName === fullName);

    if (alreadySaved) {
      setLibrary((prev) => prev.filter((i) => i.fullName !== fullName));
      if (canSyncCloud && user) {
        void deleteSavedRepository(user, app.owner, app.repo).catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to remove item from cloud.');
        });
      }
      return;
    }

    const next: LibraryItem = {
      fullName,
      owner: app.owner,
      repo: app.repo,
      name: app.name,
      description: app.description,
      category: app.category,
      language: app.language,
      stars: app.stars,
      defaultBranch: app.defaultBranch,
      installCommand: app.installHint?.command,
      savedAt: new Date().toISOString(),
    };

    setLibrary((prev) => [next, ...prev]);
    if (canSyncCloud && user) {
      void ensureUserProfile(user, githubUsername)
        .then(() => upsertSavedRepository(user, next))
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to save item to cloud.');
        });
    }
  };

  const handleRemoveLibraryItem = (fullName: string) => {
    const target = library.find((item) => item.fullName === fullName);
    setLibrary((prev) => prev.filter((item) => item.fullName !== fullName));
    if (canSyncCloud && user && target) {
      void deleteSavedRepository(user, target.owner, target.repo).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to remove item from cloud.');
      });
    }
  };

  const handleClearLibrary = () => {
    const snapshot = [...library];
    setLibrary([]);
    if (canSyncCloud && user && snapshot.length > 0) {
      void clearSavedRepositories(user, snapshot).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to clear cloud library.');
      });
    }
  };

  const handleCreateCollection = (
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => {
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) return;
    const safeColor = sanitizeCollectionColor(color);
    const safeDesc = sanitizeCollectionDescription(description);
    const safePublic = Boolean(isPublic);
    const nowIso = new Date().toISOString();
    const newCol: LibraryCollection = {
      id: generateCollectionId(cleanName),
      name: cleanName,
      color: safeColor,
      description: safeDesc,
      isPublic: safePublic,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setCollections((prev) => [...prev, newCol]);
    if (canSyncCloud && user) {
      void ensureUserProfile(user, githubUsername)
        .then(() =>
          upsertLibraryCollection(user, {
            id: newCol.id,
            name: newCol.name,
            color: newCol.color,
            description: safeDesc,
            isPublic: safePublic,
          })
        )
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to create collection in cloud.');
        });
    }
  };

  const handleUpdateCollection = (
    id: string,
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => {
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) return;
    const safeColor = sanitizeCollectionColor(color);
    const safeDesc =
      description !== undefined ? sanitizeCollectionDescription(description) : undefined;
    const nowIso = new Date().toISOString();

    setCollections((prev) =>
      prev.map((col) =>
        col.id === id
          ? {
              ...col,
              name: cleanName,
              color: safeColor,
              description: safeDesc !== undefined ? safeDesc : col.description,
              isPublic: typeof isPublic === 'boolean' ? isPublic : col.isPublic,
              updatedAt: nowIso,
            }
          : col
      )
    );
    if (canSyncCloud && user) {
      void upsertLibraryCollection(user, {
        id,
        name: cleanName,
        color: safeColor,
        description: safeDesc,
        isPublic,
      }).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to update collection in cloud.');
      });
    }
  };

  const handleDeleteCollection = (id: string) => {
    const affected = library.filter((item) => item.collectionId === id);
    setCollections((prev) => prev.filter((col) => col.id !== id));
    setLibrary((prev) =>
      prev.map((item) => (item.collectionId === id ? { ...item, collectionId: null } : item))
    );
    if (canSyncCloud && user) {
      void deleteLibraryCollection(user, id, affected).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to delete collection in cloud.');
      });
    }
  };

  const handleUpdateItemCuration = (
    fullName: string,
    patch: {
      collectionId?: string | null;
      note?: string;
      tags?: string[];
      pinned?: boolean;
      wishlisted?: boolean;
    }
  ) => {
    const target = library.find((item) => item.fullName === fullName);
    if (!target) return;

    const sanitizedPatch: Partial<LibraryItem> = {};
    if ('collectionId' in patch) {
      sanitizedPatch.collectionId = sanitizeCollectionId(patch.collectionId);
    }
    if ('note' in patch) {
      sanitizedPatch.note = sanitizePersonalNote(patch.note);
    }
    if ('tags' in patch) {
      sanitizedPatch.tags = sanitizePersonalTags(patch.tags);
    }
    if (typeof patch.pinned === 'boolean') {
      sanitizedPatch.pinned = patch.pinned;
    }
    if (typeof patch.wishlisted === 'boolean') {
      sanitizedPatch.wishlisted = patch.wishlisted;
    }

    setLibrary((prev) =>
      prev.map((item) => (item.fullName === fullName ? { ...item, ...sanitizedPatch } : item))
    );

    if (canSyncCloud && user) {
      void updateSavedRepositoryCuration(user, target.owner, target.repo, patch).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to save note or collection change.');
      });
    }
  };

  const handleBulkMoveToCollection = (fullNames: string[], collectionId: string | null) => {
    if (fullNames.length === 0) return;
    const targetSet = new Set(fullNames);
    const safeColId = sanitizeCollectionId(collectionId);
    const matched = library.filter((item) => targetSet.has(item.fullName));
    if (matched.length === 0) return;

    setLibrary((prev) =>
      prev.map((item) =>
        targetSet.has(item.fullName) ? { ...item, collectionId: safeColId } : item
      )
    );
    if (canSyncCloud && user) {
      void batchUpdateSavedRepositoriesCuration(
        user,
        matched.map((item) => ({
          owner: item.owner,
          repo: item.repo,
          patch: { collectionId: safeColId },
        }))
      ).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to move selected repositories.');
      });
    }
  };

  const handleBulkAddTag = (fullNames: string[], rawTag: string) => {
    const cleanTag = rawTag.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!cleanTag || fullNames.length === 0) return;
    const targetSet = new Set(fullNames);
    const updates: Array<{ owner: string; repo: string; patch: { tags: string[] } }> = [];

    setLibrary((prev) =>
      prev.map((item) => {
        if (!targetSet.has(item.fullName)) return item;
        const existing = item.tags ?? [];
        if (
          existing.length >= 5 ||
          existing.some((t) => t.toLowerCase() === cleanTag.toLowerCase())
        ) {
          return item;
        }
        const nextTags = sanitizePersonalTags([...existing, cleanTag]);
        updates.push({ owner: item.owner, repo: item.repo, patch: { tags: nextTags } });
        return { ...item, tags: nextTags };
      })
    );

    if (canSyncCloud && user && updates.length > 0) {
      void batchUpdateSavedRepositoriesCuration(user, updates).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to tag selected repositories.');
      });
    }
  };

  const handleBulkTogglePin = (fullNames: string[], pinned: boolean) => {
    if (fullNames.length === 0) return;
    const targetSet = new Set(fullNames);
    const matched = library.filter((item) => targetSet.has(item.fullName));
    if (matched.length === 0) return;

    setLibrary((prev) =>
      prev.map((item) => (targetSet.has(item.fullName) ? { ...item, pinned } : item))
    );
    if (canSyncCloud && user) {
      void batchUpdateSavedRepositoriesCuration(
        user,
        matched.map((item) => ({
          owner: item.owner,
          repo: item.repo,
          patch: { pinned },
        }))
      ).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to update pinned repositories.');
      });
    }
  };

  const handleBulkRemove = (fullNames: string[]) => {
    if (fullNames.length === 0) return;
    const targetSet = new Set(fullNames);
    const matched = library.filter((item) => targetSet.has(item.fullName));
    if (matched.length === 0) return;

    setLibrary((prev) => prev.filter((item) => !targetSet.has(item.fullName)));
    if (canSyncCloud && user) {
      void batchDeleteSavedRepositories(
        user,
        matched.map((item) => ({ owner: item.owner, repo: item.repo }))
      ).catch((err) => {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to remove selected repositories.');
      });
    }
  };

  const syncPublicProjectionIfEnabled = async (
    nextProfile: UserDeveloperProfile,
    nextPrivacy?: ProfilePrivacySettings,
    options?: { skipUserDocSync?: boolean }
  ) => {
    if (!canSyncCloud || !user) return null;
    const effectivePrivacy = normalizePrivacySettings(
      nextPrivacy ?? nextProfile.privacy,
      nextProfile.publicProfileEnabled
    );
    const slug = nextProfile.publicProfileSlug;

    if (!effectivePrivacy.publicProfile || !slug) {
      if (userProfile.publicProfileSlug) {
        await unpublishPublicCuratorProfile(user, userProfile.publicProfileSlug);
      }
      return null;
    }

    const reviewsCount = communityActivity.filter((a) => a.kind === 'review').length;
    const upvotesCount = communityActivity.filter((a) => a.kind === 'upvote').length;

    const result = await publishPublicCuratorProfile(user, {
      slug,
      previousSlug: userProfile.publicProfileSlug,
      profile: {
        ...nextProfile,
        privacy: effectivePrivacy,
        publicProfileEnabled: true,
        publicProfileSlug: slug,
      },
      showcaseItems: library,
      collections,
      communityActivity,
      followersCount,
      followingCount: followingRecords.length,
      skipUserDocSync: options?.skipUserDocSync,
      stats: {
        savedReposCount: library.length,
        collectionsCount: collections.length,
        reviewsCount,
        upvotesCount,
      },
    });
    if (result.renamed && result.usernameChangedAt) {
      setUserProfile((prev) => ({
        ...prev,
        publicProfileSlug: result.slug,
        usernameChangedAt: result.usernameChangedAt,
      }));
    }
    return result;
  };

  const handleSaveUserProfile = async (patch: {
    displayName: string;
    githubUsername: string | null;
    role: string;
    location: string;
    websiteUrl: string;
    bio: string;
    preferredStack: string[];
  }) => {
    if (!canSyncCloud || !user) {
      throw new Error('Sign in with a verified account to save your profile.');
    }
    await ensureUserProfile(user, patch.githubUsername ?? githubUsername);
    await updateUserDeveloperProfile(user, patch);
    const nextProfile: UserDeveloperProfile = {
      ...userProfile,
      displayName: patch.displayName,
      githubUsername: patch.githubUsername,
      role: patch.role,
      location: patch.location,
      websiteUrl: patch.websiteUrl,
      bio: patch.bio,
      preferredStack: patch.preferredStack,
      updatedAt: new Date().toISOString(),
    };
    setUserProfile(nextProfile);
    if (patch.githubUsername) {
      setSyncedGitHubUsername(patch.githubUsername);
    }
    if (nextProfile.publicProfileEnabled && nextProfile.publicProfileSlug) {
      await syncPublicProjectionIfEnabled(nextProfile, undefined, { skipUserDocSync: true });
    }
  };

  const handleSaveFullProfile = async (patch: {
    displayName: string;
    username: string | null;
    accountPrivacy: AccountPrivacyMode;
    photoUrl: string | null;
    headline: string;
    bio: string;
    location: string;
    role: string;
    preferredStack: string[];
    websiteUrl: string;
    githubUsername: string | null;
    socialLinks: ProfileSocialLinks;
    featuredRepoIds: string[];
    featuredCollectionIds: string[];
  }) => {
    if (!canSyncCloud || !user) {
      throw new Error('Sign in with a verified account to edit your profile.');
    }
    const shouldPublish = Boolean(
      patch.username && (userProfile.publicProfileEnabled || patch.username !== userProfile.publicProfileSlug)
    );
    const nextPrivacy: ProfilePrivacySettings = {
      ...normalizePrivacySettings(userProfile.privacy, shouldPublish || userProfile.publicProfileEnabled),
      publicProfile: shouldPublish || userProfile.publicProfileEnabled,
      accountPrivacy: patch.accountPrivacy,
    };

    const nextProfileDraft: UserDeveloperProfile = {
      ...userProfile,
      displayName: patch.displayName,
      githubUsername: patch.githubUsername,
      photoUrl: patch.photoUrl,
      headline: patch.headline,
      bio: patch.bio,
      location: patch.location,
      role: patch.role,
      preferredStack: patch.preferredStack,
      websiteUrl: patch.websiteUrl,
      socialLinks: patch.socialLinks,
      featuredRepoIds: patch.featuredRepoIds,
      featuredCollectionIds: patch.featuredCollectionIds,
      publicProfileSlug: patch.username,
      publicProfileEnabled: nextPrivacy.publicProfile && Boolean(patch.username),
      privacy: nextPrivacy,
      updatedAt: new Date().toISOString(),
    };

    const isChangingHandle = Boolean(
      patch.username && patch.username !== userProfile.publicProfileSlug
    );
    const editableUserPatch = {
      displayName: patch.displayName,
      githubUsername: patch.githubUsername,
      photoUrl: patch.photoUrl,
      headline: patch.headline,
      bio: patch.bio,
      location: patch.location,
      role: patch.role,
      preferredStack: patch.preferredStack,
      websiteUrl: patch.websiteUrl,
      socialLinks: patch.socialLinks,
      featuredRepoIds: patch.featuredRepoIds,
      featuredCollectionIds: patch.featuredCollectionIds,
      publicProfileEnabled: nextProfileDraft.publicProfileEnabled,
      privacy: nextPrivacy,
      accountPrivacy: patch.accountPrivacy,
    };

    let publishResult: { slug: string; renamed: boolean; usernameChangedAt: string | null } | null = null;
    let userSaveResult: { renamed: boolean; usernameChangedAt: string | null } | null = null;

    if (isChangingHandle && nextProfileDraft.publicProfileEnabled && nextProfileDraft.publicProfileSlug) {
      // Claiming or renaming a @username: validate & claim handle + publish first, then write /users/{uid} once cleanly
      publishResult = await syncPublicProjectionIfEnabled(nextProfileDraft, nextPrivacy, {
        skipUserDocSync: true,
      });
      userSaveResult = await updateUserDeveloperProfile(user, {
        ...editableUserPatch,
        publicProfileSlug: publishResult?.slug ?? patch.username,
      });
    } else {
      // Single clean full-doc write to /users/{uid}, then clean full-doc publish to /publicProfiles/{slug}
      userSaveResult = await updateUserDeveloperProfile(user, {
        ...editableUserPatch,
        ...(patch.username ? { publicProfileSlug: patch.username } : {}),
      });
      if (nextProfileDraft.publicProfileEnabled && nextProfileDraft.publicProfileSlug) {
        publishResult = await syncPublicProjectionIfEnabled(nextProfileDraft, nextPrivacy, {
          skipUserDocSync: true,
        });
      }
    }

    const resolvedChangedAt =
      (publishResult?.renamed && publishResult.usernameChangedAt) ||
      (userSaveResult?.renamed && userSaveResult.usernameChangedAt) ||
      userProfile.usernameChangedAt ||
      null;
    const resolvedSlug = publishResult?.slug ?? patch.username;

    setUserProfile({
      ...nextProfileDraft,
      publicProfileSlug: resolvedSlug,
      usernameChangedAt: resolvedChangedAt,
    });
    if (patch.githubUsername) {
      setSyncedGitHubUsername(patch.githubUsername);
    }
  };

  const handleSavePrivacySettings = async (nextPrivacy: ProfilePrivacySettings) => {
    if (!canSyncCloud || !user) {
      throw new Error('Sign in with a verified account to update privacy settings.');
    }
    const effectiveSlug =
      userProfile.publicProfileSlug ||
      sanitizeCuratorSlugInput(userProfile.githubUsername || githubUsername || '') ||
      null;
    if (nextPrivacy.publicProfile && !effectiveSlug) {
      throw new Error('Choose a unique @username in Profile Editor before making your profile discoverable.');
    }

    await ensureUserProfile(user, userProfile.githubUsername ?? githubUsername);
    await updateUserDeveloperProfile(user, {
      privacy: nextPrivacy,
      publicProfileEnabled: nextPrivacy.publicProfile,
      publicProfileSlug: effectiveSlug,
    });

    const nextProfile: UserDeveloperProfile = {
      ...userProfile,
      privacy: nextPrivacy,
      publicProfileEnabled: nextPrivacy.publicProfile,
      publicProfileSlug: effectiveSlug,
      updatedAt: new Date().toISOString(),
    };
    setUserProfile(nextProfile);
    await syncPublicProjectionIfEnabled(nextProfile, nextPrivacy);
  };

  const handleExportAccountData = () => {
    const jsonPayload = buildAccountDataExport({
      uid: user?.uid || 'local-session',
      email: user?.email || null,
      profile: userProfile,
      privacy: normalizePrivacySettings(userProfile.privacy, userProfile.publicProfileEnabled),
      library,
      collections,
      communityActivity,
      reputation: userReputation,
      notifications,
      blockedUsers,
    });
    const filename = `gitihub-account-export-${new Date().toISOString().slice(0, 10)}.json`;
    triggerFileDownload(jsonPayload, filename, 'application/json;charset=utf-8');
  };

  const handleDeleteAccountData = async () => {
    if (!canSyncCloud || !user) {
      throw new Error('Sign in with a verified account to delete cloud data.');
    }
    await deleteUserAccountData(user, userProfile.publicProfileSlug);
    setLibrary([]);
    setCollections([]);
    setConnectedOrgs([]);
    setCommunityActivity([]);
    setFollowingRecords([]);
    setFollowerRecords([]);
    setFollowersCount(0);
    setIncomingFollowRequests([]);
    setOutgoingFollowRequests([]);
    setNotifications([]);
    setBlockedUsers([]);
    setUserProfile(DEFAULT_DEVELOPER_PROFILE);
    await signOutUser();
    setActiveRoute({ kind: 'store' });
    pushAppPath('/');
  };

  const handlePublishPublicProfile = async (slug: string): Promise<string> => {
    if (!canSyncCloud || !user) {
      throw new Error('Sign in with a verified account to publish your public showcase.');
    }
    const reviewsCount = communityActivity.filter((a) => a.kind === 'review').length;
    const upvotesCount = communityActivity.filter((a) => a.kind === 'upvote').length;
    const nextPrivacy: ProfilePrivacySettings = {
      ...normalizePrivacySettings(userProfile.privacy, true),
      publicProfile: true,
    };

    await ensureUserProfile(user, userProfile.githubUsername ?? githubUsername);

    const { slug: publishedSlug, renamed, usernameChangedAt } = await publishPublicCuratorProfile(
      user,
      {
        slug,
        previousSlug: userProfile.publicProfileSlug,
        profile: {
          ...userProfile,
          displayName: userProfile.displayName || user.displayName || githubUsername || 'Curator',
          githubUsername: userProfile.githubUsername ?? githubUsername,
          photoUrl: userProfile.photoUrl ?? user.photoURL,
          privacy: nextPrivacy,
        },
        showcaseItems: library,
        collections,
        communityActivity,
        followersCount,
        followingCount: followingRecords.length,
        stats: {
          savedReposCount: library.length,
          collectionsCount: collections.length,
          reviewsCount,
          upvotesCount,
        },
      }
    );

    setUserProfile((prev) => ({
      ...prev,
      privacy: nextPrivacy,
      publicProfileEnabled: true,
      publicProfileSlug: publishedSlug,
      usernameChangedAt: renamed && usernameChangedAt ? usernameChangedAt : prev.usernameChangedAt,
      updatedAt: new Date().toISOString(),
    }));
    return publishedSlug;
  };

  const handleUnpublishPublicProfile = async () => {
    if (!canSyncCloud || !user) return;
    await unpublishPublicCuratorProfile(user, userProfile.publicProfileSlug);
    setUserProfile((prev) => ({
      ...prev,
      privacy: {
        ...normalizePrivacySettings(prev.privacy, false),
        publicProfile: false,
      },
      publicProfileEnabled: false,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleToggleFollowMember = async (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!target.targetUid || target.targetUid === user.uid) return;
    setFollowBusyUid(target.targetUid);
    try {
      const currentlyFollowing = followingUids.has(target.targetUid);
      await toggleMemberFollow(
        user,
        {
          targetUid: target.targetUid,
          targetUsername: target.targetUsername,
          targetDisplayName: target.targetDisplayName,
          targetAvatarUrl: target.targetAvatarUrl ?? null,
          targetAccountPrivacy: target.targetAccountPrivacy ?? 'public',
          followerUsername: userProfile.publicProfileSlug,
          followerDisplayName:
            userProfile.displayName || user.displayName || githubUsername || 'Community Member',
          followerAvatarUrl: userProfile.photoUrl ?? user.photoURL ?? null,
        },
        currentlyFollowing
      );
    } finally {
      setFollowBusyUid(null);
    }
  };

  const handleCancelFollowRequest = async (targetUid: string) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setFollowBusyUid(targetUid);
    try {
      await cancelFollowRequest(user, targetUid);
    } finally {
      setFollowBusyUid(null);
    }
  };

  const handleApproveFollowRequest = async (request: FollowRequestRecord) => {
    if (!user || !user.emailVerified) return;
    await approveFollowRequest(user, request, {
      slug: userProfile.publicProfileSlug || githubUsername || null,
      displayName: userProfile.displayName || user.displayName || 'Developer',
      avatarUrl: userProfile.photoUrl ?? user.photoURL ?? null,
    });
  };

  const handleDeclineFollowRequest = async (requesterUid: string) => {
    if (!user || !user.emailVerified) return;
    await declineFollowRequest(user, requesterUid);
  };

  const handleRemoveFollower = async (follower: MemberFollowRecord) => {
    if (!user || !user.emailVerified) return;
    await removeFollower(user, follower);
  };

  const handleBlockMember = async (target: {
    ownerUid: string;
    slug?: string;
    displayName?: string;
  }) => {
    if (!canSyncCloud || !user) {
      setAuthModalOpen(true);
      return;
    }
    await blockMemberAccount(user, {
      blockedUid: target.ownerUid,
      blockedUsername: target.slug,
      blockedDisplayName: target.displayName,
    });
  };

  const handleUnblockMember = async (blockedUid: string) => {
    if (!canSyncCloud || !user) return;
    await unblockMemberAccount(user, blockedUid);
  };

  const handleSubmitModerationReport = async (input: ModerationReportInput) => {
    if (!canSyncCloud || !user) {
      setAuthModalOpen(true);
      throw new Error('Sign in with a verified account to submit a moderation report.');
    }
    await submitModerationReport(user, input);
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    if (!canSyncCloud || !user) return;
    await markNotificationRead(user, notificationId);
  };

  const handleDeleteNotification = async (notificationId: string) => {
    if (!canSyncCloud || !user) return;
    await deleteNotification(user, notificationId);
  };

  const handleRemoveCommunityUpvote = async (owner: string, repo: string) => {
    if (!canSyncCloud || !user) return;
    await toggleRepoUpvote(user, owner, repo, true);
  };

  const handleDeleteCommunityReview = async (owner: string, repo: string) => {
    if (!canSyncCloud || !user) return;
    await deleteRepoReview(user, owner, repo);
  };

  const handleSaveToCollection = (app: StoreApp, collectionId: string | null) => {
    const fullName = `${app.owner}/${app.repo}`;
    const safeCollectionId = sanitizeCollectionId(collectionId);
    const alreadySaved = library.some((item) => item.fullName === fullName);

    if (alreadySaved) {
      handleUpdateItemCuration(fullName, { collectionId: safeCollectionId });
      return;
    }

    const next: LibraryItem = {
      fullName,
      owner: app.owner,
      repo: app.repo,
      name: app.name,
      description: app.description,
      category: app.category,
      language: app.language,
      stars: app.stars,
      defaultBranch: app.defaultBranch,
      installCommand: app.installHint?.command,
      collectionId: safeCollectionId,
      savedAt: new Date().toISOString(),
    };

    setLibrary((prev) => [next, ...prev]);
    if (canSyncCloud && user) {
      void ensureUserProfile(user, githubUsername)
        .then(() => upsertSavedRepository(user, next))
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to save item to cloud.');
        });
    }
  };

  const handleCreateCollectionAndAdd = (
    app: StoreApp,
    name: string,
    color: CollectionColor = 'blue'
  ) => {
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) return;
    const safeColor = sanitizeCollectionColor(color);
    const nowIso = new Date().toISOString();
    const newCol: LibraryCollection = {
      id: generateCollectionId(cleanName),
      name: cleanName,
      color: safeColor,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setCollections((prev) => [...prev, newCol]);
    if (canSyncCloud && user) {
      void ensureUserProfile(user, githubUsername)
        .then(() =>
          upsertLibraryCollection(user, {
            id: newCol.id,
            name: newCol.name,
            color: newCol.color,
          })
        )
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to create collection in cloud.');
        });
    }

    handleSaveToCollection(app, newCol.id);
  };

  const syncOrganizationIntoLibrary = async (options: {
    login: string;
    targetCollectionId: string | 'auto';
    includeForks: boolean;
    includeArchived: boolean;
    refresh?: boolean;
  }): Promise<{
    org: ConnectedOrganization;
    collectionName: string;
    addedCount: number;
    updatedCount: number;
    truncated: boolean;
  }> => {
    const response = await fetchGitHubOrgRepos(options.login, {
      includeForks: options.includeForks,
      includeArchived: options.includeArchived,
      refresh: options.refresh,
      limit: 100,
    });

    const nowIso = new Date().toISOString();
    const orgId = toOrgDocId(response.org.login);
    const existingOrg = connectedOrgs.find((o) => o.id === orgId) ?? null;

    // Resolve or create target collection for the organization
    let resolvedCollection: LibraryCollection | null = null;
    if (options.targetCollectionId !== 'auto') {
      resolvedCollection =
        collections.find((c) => c.id === options.targetCollectionId) ?? null;
    }
    if (!resolvedCollection && existingOrg) {
      resolvedCollection =
        collections.find((c) => c.id === existingOrg.collectionId) ?? null;
    }
    if (!resolvedCollection) {
      const desiredName = response.org.name.trim().slice(0, 40) || response.org.login.slice(0, 40);
      resolvedCollection =
        collections.find((c) => c.name.toLowerCase() === desiredName.toLowerCase()) ?? null;
      if (!resolvedCollection) {
        const pickedColor =
          ORG_COLLECTION_COLORS[collections.length % ORG_COLLECTION_COLORS.length];
        resolvedCollection = {
          id: generateCollectionId(desiredName),
          name: desiredName,
          color: pickedColor,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setCollections((prev) => [...prev, resolvedCollection!]);
      }
    }

    const linkedCollectionId = resolvedCollection.id;
    const linkedCollectionName = resolvedCollection.name;

    // Merge organization repositories into library while preserving personal notes & tags
    const existingByLower = new Map(
      library.map((item) => [item.fullName.toLowerCase(), item])
    );

    let addedCount = 0;
    let updatedCount = 0;
    const cloudUpsertQueue: LibraryItem[] = [];
    const mergedNewItems: LibraryItem[] = [];
    const updatedMap = new Map<string, LibraryItem>();

    for (const repo of response.repos) {
      const lowerKey = repo.fullName.toLowerCase();
      const existing = existingByLower.get(lowerKey);
      if (existing) {
        updatedCount += 1;
        const refreshedLocal: LibraryItem = {
          ...existing,
          name: repo.name || existing.name,
          description: repo.description || existing.description,
          language: repo.language || existing.language,
          stars: repo.stars,
          defaultBranch: repo.defaultBranch || existing.defaultBranch,
          collectionId: linkedCollectionId,
        };
        updatedMap.set(lowerKey, refreshedLocal);
        // Omit note/tags on cloud upsert payload so existing Firestore curation is preserved
        cloudUpsertQueue.push({
          fullName: refreshedLocal.fullName,
          owner: refreshedLocal.owner,
          repo: refreshedLocal.repo,
          name: refreshedLocal.name,
          description: refreshedLocal.description,
          category: refreshedLocal.category,
          language: refreshedLocal.language,
          stars: refreshedLocal.stars,
          defaultBranch: refreshedLocal.defaultBranch,
          installCommand: refreshedLocal.installCommand,
          collectionId: linkedCollectionId,
          savedAt: refreshedLocal.savedAt,
        });
      } else {
        addedCount += 1;
        const createdItem: LibraryItem = {
          fullName: repo.fullName,
          owner: repo.owner,
          repo: repo.repo,
          name: repo.name,
          description: repo.description,
          category: 'Developer Tools',
          language: repo.language || 'Multi-language',
          stars: repo.stars,
          defaultBranch: repo.defaultBranch || 'main',
          collectionId: linkedCollectionId,
          savedAt: nowIso,
        };
        mergedNewItems.push(createdItem);
        cloudUpsertQueue.push(createdItem);
      }
    }

    setLibrary((prev) => {
      const updatedExisting = prev.map(
        (item) => updatedMap.get(item.fullName.toLowerCase()) ?? item
      );
      return [...mergedNewItems, ...updatedExisting];
    });

    const nextOrg: ConnectedOrganization = {
      id: orgId,
      login: response.org.login,
      name: response.org.name,
      avatarUrl: response.org.avatarUrl ?? undefined,
      description: response.org.description || undefined,
      collectionId: linkedCollectionId,
      publicReposCount: response.org.publicRepos,
      importedCount: response.repos.length,
      includeForks: options.includeForks,
      includeArchived: options.includeArchived,
      lastSyncedAt: nowIso,
      createdAt: existingOrg?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    setConnectedOrgs((prev) => {
      const rest = prev.filter((o) => o.id !== orgId);
      return [nextOrg, ...rest];
    });

    if (canSyncCloud && user) {
      void ensureUserProfile(user, githubUsername)
        .then(async () => {
          await upsertLibraryCollection(user, {
            id: resolvedCollection!.id,
            name: resolvedCollection!.name,
            color: resolvedCollection!.color,
          });
          await upsertConnectedOrganization(user, {
            login: nextOrg.login,
            name: nextOrg.name,
            avatarUrl: nextOrg.avatarUrl,
            description: nextOrg.description,
            collectionId: nextOrg.collectionId,
            publicReposCount: nextOrg.publicReposCount,
            importedCount: nextOrg.importedCount,
            includeForks: nextOrg.includeForks,
            includeArchived: nextOrg.includeArchived,
          });
          await upsertSavedRepositoriesBatch(user, cloudUpsertQueue);
        })
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Failed to sync organization repositories to cloud.'
          );
        });
    }

    return {
      org: nextOrg,
      collectionName: linkedCollectionName,
      addedCount,
      updatedCount,
      truncated: response.truncated,
    };
  };

  const handleConnectOrganization = async (options: {
    orgInput: string;
    targetCollectionId: string | 'auto';
    includeForks: boolean;
    includeArchived: boolean;
  }) => {
    const parsedLogin = parseGitHubOrgInput(options.orgInput);
    if (!parsedLogin) {
      throw new Error(
        'Enter a valid GitHub organization handle or URL (for example, vercel or github.com/supabase).'
      );
    }
    return syncOrganizationIntoLibrary({
      login: parsedLogin,
      targetCollectionId: options.targetCollectionId,
      includeForks: options.includeForks,
      includeArchived: options.includeArchived,
      refresh: false,
    });
  };

  const handleSyncOrganization = async (org: ConnectedOrganization) => {
    return syncOrganizationIntoLibrary({
      login: org.login,
      targetCollectionId: org.collectionId,
      includeForks: org.includeForks,
      includeArchived: org.includeArchived,
      refresh: true,
    });
  };

  const handleDisconnectOrganization = (orgId: string) => {
    setConnectedOrgs((prev) => prev.filter((org) => org.id !== orgId));
    if (canSyncCloud && user) {
      void deleteConnectedOrganization(user, orgId).catch((err) => {
        setSyncStatus('error');
        setSyncError(
          err instanceof Error
            ? err.message
            : 'Failed to disconnect organization from cloud.'
        );
      });
    }
  };

  const syncGitHubStarsIntoLibrary = useCallback(
    async (options: {
      usernameInput: string;
      refresh?: boolean;
      enableAutoImport?: boolean;
    }): Promise<StarsSyncOutcome> => {
      const parsedUsername = parseGitHubUsernameInput(options.usernameInput);
      if (!parsedUsername) {
        throw new Error(
          'Enter a valid GitHub username or profile URL (for example, torvalds or github.com/sindresorhus).'
        );
      }

      if (starsSyncInFlightRef.current) {
        throw new Error('A GitHub Stars sync is already in progress.');
      }

      starsSyncInFlightRef.current = true;
      setStarsSyncing(true);
      setStarsSyncError(null);

      try {
        const response = await fetchGitHubUserStarredRepos(parsedUsername, {
          refresh: options.refresh,
          limit: 100,
        });

        const nowIso = new Date().toISOString();
        const currentCollections = collectionsRef.current;
        const currentLibrary = libraryRef.current;
        const currentConfig = starsSyncConfigRef.current;

        // Resolve or create the dedicated "My Stars" collection
        let myStarsCollection: LibraryCollection | null = null;
        if (currentConfig.collectionId) {
          myStarsCollection =
            currentCollections.find((c) => c.id === currentConfig.collectionId) ?? null;
        }
        if (!myStarsCollection) {
          myStarsCollection =
            currentCollections.find(
              (c) =>
                c.id === MY_STARS_COLLECTION_ID ||
                c.name.trim().toLowerCase() === MY_STARS_COLLECTION_NAME.toLowerCase()
            ) ?? null;
        }

        let createdCollection = false;
        if (!myStarsCollection) {
          createdCollection = true;
          myStarsCollection = {
            id: MY_STARS_COLLECTION_ID,
            name: MY_STARS_COLLECTION_NAME,
            color: 'amber',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          setCollections((prev) => {
            if (prev.some((c) => c.id === myStarsCollection!.id)) return prev;
            return [...prev, myStarsCollection!];
          });
        }

        const targetCollectionId = myStarsCollection.id;
        const existingByLower = new Map(
          currentLibrary.map((item) => [item.fullName.toLowerCase(), item])
        );

        let addedCount = 0;
        let updatedCount = 0;
        const cloudUpsertQueue: LibraryItem[] = [];
        const mergedNewItems: LibraryItem[] = [];
        const updatedMap = new Map<string, LibraryItem>();

        for (const repo of response.repos) {
          const lowerKey = repo.fullName.toLowerCase();
          const existing = existingByLower.get(lowerKey);
          if (existing) {
            updatedCount += 1;
            // Preserve custom collection if user already moved this repo elsewhere;
            // assign to "My Stars" if it was uncategorized.
            const nextCollectionId = existing.collectionId || targetCollectionId;
            const refreshedLocal: LibraryItem = {
              ...existing,
              name: repo.name || existing.name,
              description: repo.description || existing.description,
              language: repo.language || existing.language,
              stars: repo.stars,
              defaultBranch: repo.defaultBranch || existing.defaultBranch,
              collectionId: nextCollectionId,
            };
            updatedMap.set(lowerKey, refreshedLocal);
            cloudUpsertQueue.push({
              fullName: refreshedLocal.fullName,
              owner: refreshedLocal.owner,
              repo: refreshedLocal.repo,
              name: refreshedLocal.name,
              description: refreshedLocal.description,
              category: refreshedLocal.category,
              language: refreshedLocal.language,
              stars: refreshedLocal.stars,
              defaultBranch: refreshedLocal.defaultBranch,
              installCommand: refreshedLocal.installCommand,
              collectionId: nextCollectionId,
              savedAt: refreshedLocal.savedAt,
            });
          } else {
            addedCount += 1;
            const createdItem: LibraryItem = {
              fullName: repo.fullName,
              owner: repo.owner,
              repo: repo.repo,
              name: repo.name,
              description: repo.description || 'Starred repository on GitHub.',
              category: 'Developer Tools',
              language: repo.language || 'Multi-language',
              stars: repo.stars,
              defaultBranch: repo.defaultBranch || 'main',
              collectionId: targetCollectionId,
              savedAt: nowIso,
            };
            mergedNewItems.push(createdItem);
            cloudUpsertQueue.push(createdItem);
          }
        }

        if (mergedNewItems.length > 0 || updatedMap.size > 0) {
          setLibrary((prev) => {
            const updatedExisting = prev.map(
              (item) => updatedMap.get(item.fullName.toLowerCase()) ?? item
            );
            return [...mergedNewItems, ...updatedExisting];
          });
        }

        const nextEnabled =
          typeof options.enableAutoImport === 'boolean'
            ? options.enableAutoImport
            : currentConfig.enabled;
        const nextConfig: GitHubStarsSyncConfig = {
          enabled: nextEnabled,
          username: response.user.login,
          collectionId: targetCollectionId,
          lastSyncedAt: nowIso,
        };
        setStarsSyncConfig(nextConfig);

        if (canSyncCloud && user) {
          void ensureUserProfile(user, githubUsername)
            .then(async () => {
              if (createdCollection || !currentCollections.some((c) => c.id === targetCollectionId)) {
                await upsertLibraryCollection(user, {
                  id: myStarsCollection!.id,
                  name: myStarsCollection!.name,
                  color: myStarsCollection!.color,
                });
              }
              await updateUserStarsSyncConfig(user, {
                enabled: nextEnabled,
                username: response.user.login,
                collectionId: targetCollectionId,
                markSyncedNow: true,
              });
              if (cloudUpsertQueue.length > 0) {
                await upsertSavedRepositoriesBatch(user, cloudUpsertQueue);
              }
            })
            .catch((err) => {
              setSyncStatus('error');
              setSyncError(
                err instanceof Error
                  ? err.message
                  : 'Failed to sync GitHub starred repositories to cloud.'
              );
            });
        }

        return {
          username: response.user.login,
          collectionId: targetCollectionId,
          collectionName: myStarsCollection.name,
          addedCount,
          updatedCount,
          totalFetched: response.totalReturned,
          truncated: response.truncated,
        };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to import GitHub starred repositories right now.';
        setStarsSyncError(message);
        throw err;
      } finally {
        starsSyncInFlightRef.current = false;
        setStarsSyncing(false);
      }
    },
    [canSyncCloud, user, githubUsername]
  );

  const handleEnableAutoImportStars = useCallback(
    async (usernameInput: string): Promise<StarsSyncOutcome> => {
      return syncGitHubStarsIntoLibrary({
        usernameInput,
        refresh: false,
        enableAutoImport: true,
      });
    },
    [syncGitHubStarsIntoLibrary]
  );

  const handleSyncGitHubStars = useCallback(
    async (usernameOverride?: string): Promise<StarsSyncOutcome> => {
      const targetUsername =
        usernameOverride ?? starsSyncConfigRef.current.username ?? githubUsername ?? '';
      return syncGitHubStarsIntoLibrary({
        usernameInput: targetUsername,
        refresh: true,
      });
    },
    [syncGitHubStarsIntoLibrary, githubUsername]
  );

  const handleDisableAutoImportStars = useCallback(() => {
    setStarsSyncError(null);
    setStarsSyncConfig((prev) => ({
      ...prev,
      enabled: false,
    }));
    if (canSyncCloud && user) {
      void updateUserStarsSyncConfig(user, { enabled: false }).catch((err) => {
        setSyncStatus('error');
        setSyncError(
          err instanceof Error
            ? err.message
            : 'Failed to update GitHub Stars auto-import setting.'
        );
      });
    }
  }, [canSyncCloud, user]);

  // Automatic background sync when GitHub Stars auto-import is enabled
  useEffect(() => {
    if (isOffline) return;
    if (!authReady) return;
    if (canSyncCloud && syncStatus !== 'synced') return;
    if (!starsSyncConfig.enabled || !starsSyncConfig.username) return;
    if (starsSyncInFlightRef.current) return;

    const lastSyncedMs = starsSyncConfig.lastSyncedAt
      ? Date.parse(starsSyncConfig.lastSyncedAt)
      : Number.NaN;
    const isFresh =
      Number.isFinite(lastSyncedMs) &&
      Date.now() - lastSyncedMs < STARS_AUTO_SYNC_INTERVAL_MS;
    if (isFresh) return;

    const attemptBucket = Math.floor(Date.now() / STARS_AUTO_SYNC_INTERVAL_MS);
    const attemptKey = `${starsSyncConfig.username.toLowerCase()}::${attemptBucket}::${libraryOpen ? 'open' : 'bg'}`;
    if (lastAutoStarsAttemptRef.current === attemptKey) return;
    lastAutoStarsAttemptRef.current = attemptKey;

    void syncGitHubStarsIntoLibrary({
      usernameInput: starsSyncConfig.username,
      refresh: false,
      enableAutoImport: true,
    }).catch(() => {
      // Error state is already recorded in starsSyncError for display inside LibraryDrawer
    });
  }, [
    isOffline,
    authReady,
    canSyncCloud,
    syncStatus,
    starsSyncConfig.enabled,
    starsSyncConfig.username,
    starsSyncConfig.lastSyncedAt,
    libraryOpen,
    syncGitHubStarsIntoLibrary,
  ]);

  const handleOpenRepoModal = () => {
    if (checkIsOffline()) {
      notifyOfflineBlocked('Opening remote GitHub repositories is paused while offline.');
      return;
    }
    setOpenRepoModalOpen(true);
  };

  const buildFallbackBrowseOrigin = (matched: StoreApp | null): RepoBrowseOrigin => {
    if (matched?.category) {
      const slug = toCategorySlug(matched.category);
      return {
        backLabel: matched.category,
        backPath: `/categories/${slug}`,
        crumbs: [
          { label: 'Home', path: '/' },
          { label: 'Categories', path: '/categories' },
          { label: matched.category, path: `/categories/${slug}` },
        ],
      };
    }
    return {
      backLabel: 'Directory',
      backPath: '/apps',
      crumbs: [
        { label: 'Home', path: '/' },
        { label: 'Directory', path: '/apps' },
      ],
    };
  };

  const openRepository = (owner: string, repo: string, initialApp?: StoreApp | null) => {
    if (checkIsOffline()) {
      notifyOfflineBlocked(
        'Repository navigation is paused while offline. Your saved library remains accessible.'
      );
      return;
    }
    const matched =
      initialApp ??
      CURATED_APPS.find(
        (a) =>
          a.owner.toLowerCase() === owner.toLowerCase() &&
          a.repo.toLowerCase() === repo.toLowerCase()
      ) ??
      null;

    // Capture the parent category, search, or page context when entering repo inspection
    if (selectedRepo === null) {
      if (activeRoute.kind === 'apps' && searchModeActive) {
        if (activeHub) {
          setRepoBrowseOrigin({
            backLabel: activeHub.title,
            backPath: '/apps',
            preserveSearchMode: true,
            crumbs: [
              { label: 'Home', path: '/' },
              { label: 'Directory', path: '/apps', clearSearchOnReturn: true },
              { label: activeHub.title, path: '/apps', preserveSearchMode: true },
            ],
          });
        } else if (activeSearchQuery.trim()) {
          const queryLabel = `Search: “${activeSearchQuery.trim()}”`;
          setRepoBrowseOrigin({
            backLabel: queryLabel,
            backPath: '/apps',
            preserveSearchMode: true,
            crumbs: [
              { label: 'Home', path: '/' },
              { label: 'Directory', path: '/apps', clearSearchOnReturn: true },
              { label: queryLabel, path: '/apps', preserveSearchMode: true },
            ],
          });
        } else {
          setRepoBrowseOrigin({
            backLabel: 'Filtered Search',
            backPath: '/apps',
            preserveSearchMode: true,
            crumbs: [
              { label: 'Home', path: '/' },
              { label: 'Directory', path: '/apps', clearSearchOnReturn: true },
              { label: 'Filtered Search', path: '/apps', preserveSearchMode: true },
            ],
          });
        }
      } else if (activeRoute.kind === 'apps') {
        if (catalogState.category !== 'All Apps') {
          setRepoBrowseOrigin({
            backLabel: catalogState.category,
            backPath: '/apps',
            preserveSearchMode: true,
            crumbs: [
              { label: 'Home', path: '/' },
              { label: 'Directory', path: '/apps', clearSearchOnReturn: true },
              { label: catalogState.category, path: '/apps', preserveSearchMode: true },
            ],
          });
        } else if (matched?.category) {
          const slug = toCategorySlug(matched.category);
          setRepoBrowseOrigin({
            backLabel: 'Directory',
            backPath: '/apps',
            crumbs: [
              { label: 'Home', path: '/' },
              { label: 'Directory', path: '/apps' },
              { label: matched.category, path: `/categories/${slug}` },
            ],
          });
        } else {
          setRepoBrowseOrigin({
            backLabel: 'Directory',
            backPath: '/apps',
            crumbs: [
              { label: 'Home', path: '/' },
              { label: 'Directory', path: '/apps' },
            ],
          });
        }
      } else if (activeRoute.kind === 'category-detail') {
        const catMeta = getCategoryBySlug(activeRoute.slug);
        const catLabel = catMeta?.name ?? activeRoute.slug;
        setRepoBrowseOrigin({
          backLabel: catLabel,
          backPath: `/categories/${activeRoute.slug}`,
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Categories', path: '/categories' },
            { label: catLabel, path: `/categories/${activeRoute.slug}` },
          ],
        });
      } else if (activeRoute.kind === 'categories') {
        setRepoBrowseOrigin({
          backLabel: 'Categories',
          backPath: '/categories',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Categories', path: '/categories' },
          ],
        });
      } else if (activeRoute.kind === 'collection-detail') {
        const collectionLabel = activeRoute.slug
          .replace(/-/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        setRepoBrowseOrigin({
          backLabel: collectionLabel,
          backPath: `/collections/${activeRoute.slug}`,
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Collections', path: '/collections' },
            { label: collectionLabel, path: `/collections/${activeRoute.slug}` },
          ],
        });
      } else if (activeRoute.kind === 'collections') {
        setRepoBrowseOrigin({
          backLabel: 'Collections',
          backPath: '/collections',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Collections', path: '/collections' },
          ],
        });
      } else if (activeRoute.kind === 'trending') {
        setRepoBrowseOrigin({
          backLabel: 'Trending',
          backPath: '/trending',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Trending', path: '/trending' },
          ],
        });
      } else if (activeRoute.kind === 'feed') {
        setRepoBrowseOrigin({
          backLabel: 'Feed Reader',
          backPath: '/feed',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Feed Reader', path: '/feed' },
          ],
        });
      } else if (activeRoute.kind === 'alternatives') {
        setRepoBrowseOrigin({
          backLabel: 'OSS Alternatives',
          backPath: '/alternatives',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'OSS Alternatives', path: '/alternatives' },
          ],
        });
      } else if (activeRoute.kind === 'rankings') {
        setRepoBrowseOrigin({
          backLabel: 'Rankings',
          backPath: '/rankings',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Rankings', path: '/rankings' },
          ],
        });
      } else if (activeRoute.kind === 'submit') {
        setRepoBrowseOrigin({
          backLabel: 'Submit App',
          backPath: '/submit',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Submit App', path: '/submit' },
          ],
        });
      } else if (activeRoute.kind === 'reviews' || activeRoute.kind === 'review-detail') {
        setRepoBrowseOrigin({
          backLabel: 'Reviews',
          backPath: '/reviews',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Reviews', path: '/reviews' },
          ],
        });
      } else if (activeRoute.kind === 'public-profile') {
        const handle = `@${activeRoute.username}`;
        setRepoBrowseOrigin({
          backLabel: handle,
          backPath: `/u/${activeRoute.username}`,
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'Members', path: '/members' },
            { label: handle, path: `/u/${activeRoute.username}` },
          ],
        });
      } else if (activeRoute.kind === 'my-apps') {
        setRepoBrowseOrigin({
          backLabel: 'My Apps',
          backPath: '/my-apps',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'My Apps', path: '/my-apps' },
          ],
        });
      } else if (activeRoute.kind === 'my-collections') {
        setRepoBrowseOrigin({
          backLabel: 'My Collections',
          backPath: '/my-collections',
          crumbs: [
            { label: 'Home', path: '/' },
            { label: 'My Collections', path: '/my-collections' },
          ],
        });
      } else if (getDashboardSectionFromRoute(activeRoute) !== null) {
        const dashSection = getDashboardSectionFromRoute(activeRoute)!;
        const dashPath = buildDashboardPath(dashSection);
        const sectionLabels: Record<typeof dashSection, string> = {
          overview: 'Dashboard',
          profile: 'Profile',
          apps: 'Saved Software',
          collections: 'Collections',
          reviews: 'Reviews',
          reputation: 'Reputation',
          notifications: 'Notifications',
          activity: 'Activity',
          connections: 'GitHub Connections',
        };
        const label = sectionLabels[dashSection];
        setRepoBrowseOrigin({
          backLabel: dashSection === 'overview' ? 'Dashboard' : `Dashboard · ${label}`,
          backPath: dashPath,
          crumbs:
            dashSection === 'overview'
              ? [
                  { label: 'Home', path: '/' },
                  { label: 'Dashboard', path: '/dashboard' },
                ]
              : [
                  { label: 'Home', path: '/' },
                  { label: 'Dashboard', path: '/dashboard' },
                  { label, path: dashPath },
                ],
        });
      } else {
        setRepoBrowseOrigin(buildFallbackBrowseOrigin(matched));
      }
    } else if (!repoBrowseOrigin) {
      setRepoBrowseOrigin(buildFallbackBrowseOrigin(matched));
    }

    recordRepoVisit(`${owner}/${repo}`);
    setQuickSearchOpen(false);
    setAppsHubsOpen(false);
    setHeroFiltersOpen(false);
    setStackFinderOpen(false);
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setSelectedRepo({ owner, repo, initialApp: matched });
    setActiveRoute({ kind: 'repo', owner, repo });
    pushAppPath(buildRepoPath(owner, repo));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Run live GitHub search with optional structured filters
  const runGitHubSearch = async (
    query: string,
    sort: 'stars' | 'updated' | 'best-match' = searchSort,
    page = 1,
    saveToHistory = true,
    filtersOverride?: SearchFilterOptions,
    hubOverride?: TopicHub | null
  ) => {
    const trimmed = query.trim();
    const effectiveFilters = filtersOverride ?? searchFilters;
    const hasFilters = countActiveSearchFilters(effectiveFilters) > 0;

    if (!trimmed && !hasFilters) {
      setSearchModeActive(false);
      setActiveSearchQuery('');
      setActiveHub(null);
      setSearchResults([]);
      setSearchError(null);
      return;
    }

    if (checkIsOffline()) {
      notifyOfflineBlocked(
        'Live GitHub search is unavailable while offline. Reconnect to search repositories.'
      );
      return;
    }

    if (trimmed && saveToHistory) {
      recordSearchHistory(trimmed);
    }

    // If the user pasted a direct GitHub URL or owner/repo slug (and no filters), open it right away
    if (trimmed && !hasFilters && !hubOverride) {
      const directRepo = parseRepoInput(trimmed);
      if (directRepo) {
        openRepository(directRepo.owner, directRepo.repo);
        return;
      }
    }

    setSearchModeActive(true);
    setActiveSearchQuery(trimmed);
    if (hubOverride !== undefined) {
      setActiveHub(hubOverride);
    }
    setSearchPage(page);
    setSearchLoading(true);
    setSearchError(null);

    try {
      const response = await searchGitHubRepos(trimmed, sort, page, effectiveFilters);
      const mapped = (response.items || []).map(mapGitHubRepoToStoreApp);
      setSearchResults(mapped);
      setSearchTotalCount(response.total_count || mapped.length);
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? err.message
          : 'GitHub search failed. Try again in a moment.'
      );
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleExecuteSearch = (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    const hasFilters = countActiveSearchFilters(searchFilters) > 0;
    if ((trimmed || hasFilters) && checkIsOffline()) {
      notifyOfflineBlocked(
        'Live GitHub search is unavailable while offline. Reconnect to search repositories.'
      );
      return;
    }
    setSearchInput(rawQuery);
    setActiveHub(null);
    setQuickSearchOpen(false);
    setAppsHubsOpen(false);
    void runGitHubSearch(rawQuery, searchSort, 1, true, searchFilters, null);
    if ((trimmed || hasFilters) && !parseRepoInput(rawQuery)) {
      if (activeRoute.kind !== 'apps') {
        setSelectedRepo(null);
        setActiveShareRoute(null);
        setActiveRepoShareRoute(null);
        setActiveRoute({ kind: 'apps' });
        pushAppPath('/apps');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleApplyFilters = (nextFilters: SearchFilterOptions) => {
    const queryToUse = searchModeActive ? activeSearchQuery : searchInput;
    const hasFilters = countActiveSearchFilters(nextFilters) > 0;
    if ((queryToUse.trim() || hasFilters) && checkIsOffline()) {
      notifyOfflineBlocked(
        'Applying live GitHub search filters requires an internet connection.'
      );
      return;
    }
    setSearchFilters(nextFilters);
    setAppsHubsOpen(false);
    if (queryToUse.trim() || hasFilters) {
      void runGitHubSearch(queryToUse, searchSort, 1, false, nextFilters, activeHub);
      if (activeRoute.kind !== 'apps') {
        setSelectedRepo(null);
        setActiveShareRoute(null);
        setActiveRepoShareRoute(null);
        setActiveRoute({ kind: 'apps' });
        pushAppPath('/apps');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (searchModeActive) {
      clearSearch();
    }
  };

  const handleResetFilters = () => {
    if (activeSearchQuery.trim() && checkIsOffline()) {
      notifyOfflineBlocked(
        'Refreshing live search results requires an internet connection.'
      );
      return;
    }
    setSearchFilters(EMPTY_SEARCH_FILTERS);
    setActiveHub(null);
    if (activeSearchQuery.trim()) {
      void runGitHubSearch(activeSearchQuery, searchSort, 1, false, EMPTY_SEARCH_FILTERS, null);
    } else if (searchModeActive) {
      clearSearch();
    }
  };

  const handleSelectTopicHub = (hub: TopicHub) => {
    if (checkIsOffline()) {
      notifyOfflineBlocked(
        'Browsing live GitHub topic hubs is unavailable while offline.'
      );
      return;
    }
    const nextFilters: SearchFilterOptions = {
      language: hub.filters?.language ?? '',
      license: hub.filters?.license ?? '',
      minStars: hub.filters?.minStars ?? 0,
    };
    setSearchInput(hub.query);
    setSearchFilters(nextFilters);
    setActiveHub(hub);
    setAppsHubsOpen(false);
    setSearchSort('stars');
    void runGitHubSearch(hub.query, 'stars', 1, false, nextFilters, hub);
    setSelectedRepo(null);
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setActiveRoute({ kind: 'apps' });
    pushAppPath('/apps');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectSuggestedRepo = (
    owner: string,
    repo: string,
    initialApp?: StoreApp | null
  ) => {
    if (checkIsOffline()) {
      notifyOfflineBlocked(
        'Repository navigation is paused while offline. Your saved library remains accessible.'
      );
      return;
    }
    recordSearchHistory(`${owner}/${repo}`);
    openRepository(owner, repo, initialApp);
  };

  const clearSearch = () => {
    setSearchInput('');
    setActiveSearchQuery('');
    setSearchFilters(EMPTY_SEARCH_FILTERS);
    setActiveHub(null);
    setSearchModeActive(false);
    setSearchResults([]);
    setSearchError(null);
  };

  const clearShareUrlParams = useCallback(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const shareKeys = ['share', 'collection', 'r', 'repo', 'tab', 'finding', 'curator'];
    let changed = false;
    for (const key of shareKeys) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  const handleCloseSharedRoute = useCallback(() => {
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setSharedRepoFinding(null);
    setSharedRepoError(null);
    setActiveRoute({ kind: 'store' });
    clearShareUrlParams();
    pushAppPath('/');
  }, [clearShareUrlParams]);

  const handlePreviewSharedRoute = useCallback(
    (route: ActiveShareRoute, shareUrl: string) => {
      if (!route) return;
      if (checkIsOffline()) {
        notifyOfflineBlocked('Navigating to shared collections requires an internet connection.');
        return;
      }
      setSelectedRepo(null);
      setActiveRoute({ kind: 'store' });
      setActiveShareRoute(route);
      try {
        const parsed = new URL(shareUrl);
        window.history.pushState({}, '', `${parsed.pathname}${parsed.search}`);
      } catch {
        // Ignore history push failure in restricted contexts
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [checkIsOffline, notifyOfflineBlocked]
  );

  const handleOpenSharedRepoShareId = useCallback(
    (shareId: string, shareUrl: string) => {
      if (checkIsOffline()) {
        notifyOfflineBlocked('Opening shared repository links requires an internet connection.');
        return;
      }
      setActiveShareRoute(null);
      setActiveRoute({ kind: 'store' });
      setActiveRepoShareRoute({ kind: 'cloud', shareId });
      try {
        const parsed = new URL(shareUrl);
        window.history.pushState({}, '', `${parsed.pathname}${parsed.search}`);
      } catch {
        // Ignore history push failure in restricted contexts
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [checkIsOffline, notifyOfflineBlocked]
  );

  const handleOpenPublicProfile = useCallback(
    (slug: string) => {
      if (checkIsOffline()) {
        notifyOfflineBlocked('Opening public member profiles requires an internet connection.');
        return;
      }
      setSelectedRepo(null);
      setActiveShareRoute(null);
      setActiveRepoShareRoute(null);
      setSharedRepoFinding(null);
      setSharedRepoError(null);
      setActiveRoute({ kind: 'public-profile', username: slug });
      pushAppPath(buildPublicProfilePath(slug));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [checkIsOffline, notifyOfflineBlocked]
  );

  const handleOpenGitHubUser = useCallback(
    (login: string) => {
      if (checkIsOffline()) {
        notifyOfflineBlocked('Viewing GitHub developer profiles requires an internet connection.');
        return;
      }
      setSelectedRepo(null);
      setActiveShareRoute(null);
      setActiveRepoShareRoute(null);
      setSharedRepoFinding(null);
      setSharedRepoError(null);
      setActiveRoute({ kind: 'github-user', login });
      pushAppPath(buildGitHubUserPath(login));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [checkIsOffline, notifyOfflineBlocked]
  );

  const handleOpenLibraryWorkspace = useCallback(() => {
    setSelectedRepo(null);
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setSharedRepoFinding(null);
    setSharedRepoError(null);
    clearShareUrlParams();
    setActiveRoute({ kind: 'my-apps' });
    pushAppPath('/my-apps');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [clearShareUrlParams]);

  const handleOpenProfileWorkspace = useCallback(
    (tab?: ProfileTabId) => {
      setSelectedRepo(null);
      setActiveShareRoute(null);
      setActiveRepoShareRoute(null);
      setSharedRepoFinding(null);
      setSharedRepoError(null);
      clearShareUrlParams();

      const targetPath =
        tab === 'profile'
          ? '/dashboard/profile'
          : tab === 'reputation'
            ? '/dashboard/reputation'
            : tab === 'notifications'
              ? '/dashboard/notifications'
              : tab === 'activity'
                ? '/dashboard/activity'
                : tab === 'sync'
                  ? '/dashboard/connections'
                  : '/dashboard';

      setActiveRoute(parseAppRoute(targetPath));
      pushAppPath(targetPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [clearShareUrlParams]
  );

  const handleOpenProfileEditor = useCallback(() => {
    setSelectedRepo(null);
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setSharedRepoFinding(null);
    setSharedRepoError(null);
    clearShareUrlParams();
    setActiveRoute({ kind: 'settings-profile' });
    pushAppPath('/settings/profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [clearShareUrlParams]);

  const handleOpenPrivacyCentre = useCallback(() => {
    setSelectedRepo(null);
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setSharedRepoFinding(null);
    setSharedRepoError(null);
    clearShareUrlParams();
    setActiveRoute({ kind: 'settings-privacy' });
    pushAppPath('/settings/privacy');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [clearShareUrlParams]);

  const handleOpenMemberDirectory = useCallback(() => {
    if (checkIsOffline()) {
      notifyOfflineBlocked('Browsing the member directory requires an internet connection.');
      return;
    }
    setSelectedRepo(null);
    setActiveShareRoute(null);
    setActiveRepoShareRoute(null);
    setSharedRepoFinding(null);
    setSharedRepoError(null);
    clearShareUrlParams();
    setActiveRoute({ kind: 'members' });
    pushAppPath('/members');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [checkIsOffline, notifyOfflineBlocked, clearShareUrlParams]);

  const handleImportSharedCollection = useCallback(
    (snapshot: SharedLibrarySnapshot): { collectionName: string; addedCount: number } => {
      const nowIso = new Date().toISOString();
      const desiredName = snapshot.title.trim().slice(0, 40) || 'Shared Collection';
      let targetCollection =
        collections.find((c) => c.name.toLowerCase() === desiredName.toLowerCase()) ?? null;

      if (!targetCollection) {
        targetCollection = {
          id: generateCollectionId(desiredName),
          name: desiredName,
          color: sanitizeCollectionColor(snapshot.color),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setCollections((prev) => [...prev, targetCollection!]);
        if (canSyncCloud && user) {
          void upsertLibraryCollection(user, targetCollection).catch((err) => {
            setSyncStatus('error');
            setSyncError(err instanceof Error ? err.message : 'Failed to sync imported collection.');
          });
        }
      }

      const targetCollectionId = targetCollection.id;
      const existingLower = new Set(library.map((item) => item.fullName.toLowerCase()));
      const newItems: LibraryItem[] = [];

      for (const sharedItem of snapshot.items) {
        const lower = sharedItem.fullName.toLowerCase();
        if (existingLower.has(lower)) continue;
        existingLower.add(lower);
        newItems.push({
          fullName: sharedItem.fullName,
          owner: sharedItem.owner,
          repo: sharedItem.repo,
          name: sharedItem.name || sharedItem.repo,
          description: sharedItem.description || 'Open-source repository on GitHub.',
          category: sharedItem.category || 'Developer Tools',
          language: sharedItem.language || 'Multi-language',
          stars: sharedItem.stars || 0,
          defaultBranch: sharedItem.defaultBranch || 'main',
          collectionId: targetCollectionId,
          note: sharedItem.note,
          tags: sharedItem.tags,
          savedAt: nowIso,
        });
      }

      if (newItems.length > 0) {
        setLibrary((prev) => [...newItems, ...prev]);
        if (canSyncCloud && user) {
          void upsertSavedRepositoriesBatch(user, newItems).catch((err) => {
            setSyncStatus('error');
            setSyncError(err instanceof Error ? err.message : 'Failed to sync imported repositories.');
          });
        }
      }

      return {
        collectionName: targetCollection.name,
        addedCount: newItems.length,
      };
    },
    [collections, library, canSyncCloud, user]
  );

  const handleSaveBundleToCollection = useCallback(
    (
      title: string,
      color: CollectionColor,
      bundleApps: StoreApp[]
    ): { collectionName: string; addedCount: number } => {
      const nowIso = new Date().toISOString();
      const desiredName = title.trim().slice(0, 40) || 'Starter Stack';
      let targetCollection =
        collections.find((c) => c.name.toLowerCase() === desiredName.toLowerCase()) ?? null;

      if (!targetCollection) {
        targetCollection = {
          id: generateCollectionId(desiredName),
          name: desiredName,
          color: sanitizeCollectionColor(color),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setCollections((prev) => [...prev, targetCollection!]);
        if (canSyncCloud && user) {
          void upsertLibraryCollection(user, targetCollection).catch((err) => {
            setSyncStatus('error');
            setSyncError(err instanceof Error ? err.message : 'Failed to sync starter stack.');
          });
        }
      }

      const targetCollectionId = targetCollection.id;
      const existingLower = new Set(library.map((item) => item.fullName.toLowerCase()));
      const newItems: LibraryItem[] = [];

      for (const app of bundleApps) {
        const lower = app.id.toLowerCase();
        if (existingLower.has(lower)) continue;
        existingLower.add(lower);
        newItems.push({
          fullName: app.id,
          owner: app.owner,
          repo: app.repo,
          name: app.name || app.repo,
          description: app.description || app.tagline || 'Open-source repository on GitHub.',
          category: app.category || 'Developer Tools',
          language: app.language || 'Multi-language',
          stars: app.stars || 0,
          defaultBranch: app.defaultBranch || 'main',
          installCommand: app.installHint?.command,
          collectionId: targetCollectionId,
          savedAt: nowIso,
        });
      }

      if (newItems.length > 0) {
        setLibrary((prev) => [...newItems, ...prev]);
        if (canSyncCloud && user) {
          void upsertSavedRepositoriesBatch(user, newItems).catch((err) => {
            setSyncStatus('error');
            setSyncError(err instanceof Error ? err.message : 'Failed to sync saved stack items.');
          });
        }
      }

      return {
        collectionName: targetCollection.name,
        addedCount: newItems.length,
      };
    },
    [collections, library, canSyncCloud, user]
  );

  const navigateToPath = useCallback(
    (rawPath: string) => {
      const [pathnamePart, searchPart] = rawPath.split('?');
      const parsed = parseAppRoute(pathnamePart || '/', searchPart ? `?${searchPart}` : '');
      setLibraryOpen(false);
      setQuickSearchOpen(false);
      setAppsHubsOpen(false);
      setActiveShareRoute(null);
      setActiveRepoShareRoute(null);
      setSharedRepoFinding(null);
      setSharedRepoError(null);
      clearShareUrlParams();

      if (parsed.kind === 'repo') {
        openRepository(parsed.owner, parsed.repo);
        return;
      }

      if (parsed.kind === 'app-slug') {
        const matched = resolveAppBySlug(parsed.slug);
        if (matched) {
          openRepository(matched.owner, matched.repo, matched);
          return;
        }
        setSelectedRepo(null);
        setActiveRoute({ kind: 'not-found', path: pathnamePart || rawPath });
        pushAppPath(rawPath);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setSelectedRepo(null);
      setActiveRoute(parsed);

      pushAppPath(rawPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [clearShareUrlParams]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K, /, ?, V (view toggle), and G-navigation chords
  const gChordTimerRef = useRef<number | null>(null);
  const gChordActiveRef = useRef(false);

  useEffect(() => {
    const resetGChord = () => {
      gChordActiveRef.current = false;
      if (gChordTimerRef.current !== null) {
        window.clearTimeout(gChordTimerRef.current);
        gChordTimerRef.current = null;
      }
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        resetGChord();
        setShortcutsModalOpen(false);
        setQuickSearchOpen((prev) => {
          const next = !prev;
          if (next) {
            setLibraryOpen(false);
            setOpenRepoModalOpen(false);
            setStackFinderOpen(false);
          }
          return next;
        });
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);

      if (isTypingTarget) return;

      const hasBlockingModal =
        authModalOpen ||
        openRepoModalOpen ||
        compareModalOpen ||
        stackFinderOpen ||
        libraryOpen;

      if (e.key === '?' && !hasBlockingModal) {
        e.preventDefault();
        resetGChord();
        setQuickSearchOpen(false);
        setShortcutsModalOpen((prev) => !prev);
        return;
      }

      if (hasBlockingModal || quickSearchOpen || shortcutsModalOpen) return;

      const lower = e.key.toLowerCase();

      if (gChordActiveRef.current) {
        resetGChord();
        if (lower === 'h') {
          e.preventDefault();
          navigateToPath('/');
          return;
        }
        if (lower === 'a') {
          e.preventDefault();
          navigateToPath('/apps');
          return;
        }
        if (lower === 't') {
          e.preventDefault();
          navigateToPath('/trending');
          return;
        }
        if (lower === 'c') {
          e.preventDefault();
          navigateToPath('/categories');
          return;
        }
        if (lower === 'l') {
          e.preventDefault();
          navigateToPath('/my-apps');
          return;
        }
      }

      if (e.key === '/') {
        e.preventDefault();
        const heroInput = document.querySelector<HTMLInputElement>(
          '[data-hero-search-input="true"]'
        );
        if (heroInput && heroInput.offsetParent !== null) {
          heroInput.focus();
          heroInput.select();
        } else {
          setQuickSearchOpen(true);
        }
        return;
      }

      if (lower === 'v') {
        e.preventDefault();
        handleChangeRepoViewMode(repoViewMode === 'grid' ? 'list' : 'grid');
        return;
      }

      if (lower === 'g') {
        gChordActiveRef.current = true;
        if (gChordTimerRef.current !== null) {
          window.clearTimeout(gChordTimerRef.current);
        }
        gChordTimerRef.current = window.setTimeout(() => {
          gChordActiveRef.current = false;
          gChordTimerRef.current = null;
        }, 800);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      resetGChord();
    };
  }, [
    authModalOpen,
    compareModalOpen,
    handleChangeRepoViewMode,
    libraryOpen,
    navigateToPath,
    openRepoModalOpen,
    quickSearchOpen,
    repoViewMode,
    shortcutsModalOpen,
    stackFinderOpen,
  ]);

  // Featured flagship apps for Hero Spotlight switcher
  const spotlightApps = useMemo(() => {
    const featured = CURATED_APPS.filter((a) => a.featured).slice(0, 3);
    return featured.length > 0 ? featured : CURATED_APPS.slice(0, 3);
  }, []);
  const safeSpotlightIndex = spotlightIndex % Math.max(spotlightApps.length, 1);
  const spotlightApp = spotlightApps[safeSpotlightIndex] ?? CURATED_APPS[0];

  const pageLoadingFallback = (
    <div
      role="status"
      aria-label="Loading view"
      className="min-h-[60vh] bg-[#F8F9FB] dark:bg-[#0B0E14]"
    >
      <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0E121B]">
        <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-3 animate-pulse">
          <div className="h-3 w-24 rounded bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-7 w-64 sm:w-80 rounded bg-slate-200/90 dark:bg-slate-800" />
          <div className="h-4 w-full max-w-lg rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>
      </div>
      <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div
            key={idx}
            className="h-44 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 space-y-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-32 rounded bg-slate-200/80 dark:bg-slate-800" />
                <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
            <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800/70" />
          </div>
        ))}
      </div>
    </div>
  );

  // Route guard: when inspecting a repository, explicitly hide all non-core discovery/storefront UI
  const isInspectingRepo = selectedRepo !== null;
  const showNonCoreDiscoveryUI = !isInspectingRepo;

  const headerActiveView =
    isInspectingRepo || activeShareRoute || activeRepoShareRoute
      ? 'detail'
      : activeRoute.kind === 'repo' || activeRoute.kind === 'app-slug'
        ? 'detail'
        : activeRoute.kind;

  return (
    <StoreQuickActionsProvider
      collections={collections}
      savedSet={savedSet}
      savedCollectionByRepo={savedCollectionByRepo}
      comparedSet={comparedSet}
      compareCount={compareList.length}
      onSaveToCollection={handleSaveToCollection}
      onCreateCollectionAndAdd={handleCreateCollectionAndAdd}
      onRemoveFromLibrary={(app) => handleRemoveLibraryItem(`${app.owner}/${app.repo}`)}
      onToggleCompare={handleToggleCompare}
      onOpenInCompare={handleOpenInCompare}
    >
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#F8F9FB] dark:bg-[#0B0E14] text-[#111318] dark:text-slate-100 pb-12 sm:pb-0 transition-colors">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#111318] focus:text-white focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>

      <Header
        libraryCount={library.length}
        feedSubscriptionCount={feedSubscriptions.length}
        pendingAlertsCount={pendingAlertsCount}
        isSignedIn={Boolean(user)}
        activeView={headerActiveView}
        isInspectingRepo={isInspectingRepo}
        inspectedRepoLabel={selectedRepo ? `${selectedRepo.owner}/${selectedRepo.repo}` : null}
        onNavigate={navigateToPath}
        onPrefetchRoute={prefetchRouteChunk}
        onOpenQuickSearch={() => setQuickSearchOpen(true)}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        onOpenRepoModal={handleOpenRepoModal}
        onOpenCompare={() => setCompareModalOpen(true)}
        onOpenLibraryDrawer={() => setLibraryOpen(true)}
      />

      <OfflineStatusBar
        isOffline={isOffline}
        onOpenLibrary={() => navigateToPath('/my-apps')}
      />

      <main id="main-content" className="flex-1">
        {isInspectingRepo && selectedRepo ? (
          (() => {
            const effectiveOrigin =
              repoBrowseOrigin ?? buildFallbackBrowseOrigin(selectedRepo.initialApp ?? null);
            const returnToContext = (
              targetPath: string,
              options?: { preserveSearchMode?: boolean; clearSearchOnReturn?: boolean }
            ) => {
              setSelectedRepo(null);
              setActiveRepoShareRoute(null);
              setSharedRepoFinding(null);
              setSharedRepoError(null);
              clearShareUrlParams();

              if (options?.clearSearchOnReturn) {
                clearSearch();
                setCatalogState(INITIAL_CURATED_CATALOG_STATE);
                setActiveRoute({ kind: 'apps' });
                pushAppPath('/apps');
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
              }

              if (options?.preserveSearchMode) {
                setActiveRoute({ kind: 'apps' });
                pushAppPath('/apps');
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
              }

              navigateToPath(targetPath);
            };

            const repoBreadcrumbs: RepoBreadcrumbItem[] = effectiveOrigin.crumbs.map((crumb) => ({
              label: crumb.label,
              href: crumb.path,
              onClick: () =>
                returnToContext(crumb.path, {
                  preserveSearchMode: crumb.preserveSearchMode,
                  clearSearchOnReturn: crumb.clearSearchOnReturn,
                }),
            }));

            return (
              <Suspense fallback={pageLoadingFallback}>
                <RepoDetailView
                  owner={selectedRepo.owner}
                  repo={selectedRepo.repo}
                  initialApp={selectedRepo.initialApp}
                  breadcrumbs={repoBreadcrumbs}
                  backLabel={effectiveOrigin.backLabel}
                  isSaved={savedSet.has(`${selectedRepo.owner}/${selectedRepo.repo}`)}
                  savedItem={
                    library.find(
                      (i) => i.fullName === `${selectedRepo.owner}/${selectedRepo.repo}`
                    ) ?? null
                  }
                  collections={collections}
                  isCompared={comparedSet.has(`${selectedRepo.owner}/${selectedRepo.repo}`)}
                  comparedSet={comparedSet}
                  user={user}
                  githubUsername={githubUsername}
                  currentUsername={userProfile.publicProfileSlug}
                  currentPhotoUrl={userProfile.photoUrl ?? user?.photoURL ?? null}
                  currentMembershipLevel={userReputation.level}
                  blockedUids={blockedUids}
                  sharedFinding={sharedRepoFinding}
                  onDismissSharedFinding={() => {
                    setSharedRepoFinding(null);
                    setActiveRepoShareRoute(null);
                    clearShareUrlParams();
                  }}
                  onOpenAuth={() => (user ? setLibraryOpen(true) : setAuthModalOpen(true))}
                  onOpenMemberProfile={handleOpenPublicProfile}
                  onBlockAuthor={(authorUid, authorName, authorUsername) =>
                    handleBlockMember({
                      ownerUid: authorUid,
                      displayName: authorName,
                      slug: authorUsername,
                    })
                  }
                  onReportReview={handleSubmitModerationReport}
                  onBack={() =>
                    returnToContext(effectiveOrigin.backPath, {
                      preserveSearchMode: effectiveOrigin.preserveSearchMode,
                    })
                  }
                  onSelectRepo={(nextOwner, nextRepo, nextInitialApp) => {
                    setSharedRepoFinding(null);
                    setActiveRepoShareRoute(null);
                    clearShareUrlParams();
                    openRepository(nextOwner, nextRepo, nextInitialApp);
                  }}
                  onToggleSave={handleToggleSave}
                  onUpdateItemCuration={handleUpdateItemCuration}
                  onToggleCompare={handleToggleCompare}
                  onOpenCompare={() => setCompareModalOpen(true)}
                  onReleaseSnapshot={recordRepoVisit}
                />
              </Suspense>
            );
          })()
        ) : sharedRepoLoading ? (
          <div className="max-w-xl mx-auto px-6 py-20 text-center">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10">
              <div className="mx-auto w-8 h-8 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-[#1D4ED8] dark:border-t-[#60A5FA] animate-spin" />
              <h1 className="mt-4 font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                Loading shared repository
              </h1>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Fetching curated finding details...
              </p>
            </div>
          </div>
        ) : sharedRepoError ? (
          <div className="max-w-xl mx-auto px-6 py-20 text-center">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10">
              <h1 className="font-display text-xl font-semibold text-[#111318] dark:text-slate-100">
                Shared link unavailable
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {sharedRepoError}
              </p>
              <button
                type="button"
                onClick={handleCloseSharedRoute}
                className="mt-6 px-4 py-2 text-sm font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors cursor-pointer"
              >
                Explore Storefront
              </button>
            </div>
          </div>
        ) : activeShareRoute ? (
          <Suspense fallback={pageLoadingFallback}>
            <SharedLibraryView
              route={activeShareRoute}
              savedSet={savedSet}
              onBack={handleCloseSharedRoute}
              onInspectRepo={(owner, repo, initialApp) => openRepository(owner, repo, initialApp)}
              onToggleSave={handleToggleSave}
              onImportCollection={handleImportSharedCollection}
            />
          </Suspense>
        ) : activeCuratorSlug ? (
          <Suspense fallback={pageLoadingFallback}>
            <PublicCuratorProfileView
              slug={activeCuratorSlug}
              currentUser={user}
              savedFullNames={savedSet}
              followingUids={followingUids}
              followerUids={followerUids}
              outgoingRequestUids={outgoingRequestUids}
              myFollowingList={followingRecords}
              myFollowersList={followerRecords}
              myOutgoingRequests={outgoingFollowRequests}
              preferredStack={userProfile.preferredStack}
              blockedUids={blockedUids}
              onBackToStore={handleCloseSharedRoute}
              onOpenMembers={handleOpenMemberDirectory}
              onOpenProfile={handleOpenPublicProfile}
              onInspectRepo={(owner, repo) => openRepository(owner, repo)}
              onToggleSave={handleToggleSave}
              onToggleFollow={handleToggleFollowMember}
              onCancelFollowRequest={handleCancelFollowRequest}
              onRemoveFollower={handleRemoveFollower}
              onBlockMember={(profile) =>
                handleBlockMember({
                  ownerUid: profile.ownerUid,
                  slug: profile.slug,
                  displayName: profile.displayName,
                })
              }
              onReportMember={handleSubmitModerationReport}
              onEditOwnProfile={handleOpenProfileEditor}
            />
          </Suspense>
        ) : activeRoute.kind === 'github-user' ? (
          <Suspense fallback={pageLoadingFallback}>
            <GitHubUserProfileView
              login={activeRoute.login}
              onBack={() => navigateToPath('/')}
              onOpenRepo={(app) => openRepository(app.owner, app.repo, app)}
            />
          </Suspense>
        ) : isProtectedRoute(activeRoute) && (!authReady || !user) ? (
          pageLoadingFallback
        ) : activeRoute.kind === 'categories' || activeRoute.kind === 'category-detail' ? (
          <Suspense fallback={pageLoadingFallback}>
            <CategoriesPage
              slug={activeRoute.kind === 'category-detail' ? activeRoute.slug : undefined}
              savedSet={savedSet}
              comparedSet={comparedSet}
              subscribedCategorySlugs={subscribedCategorySlugs}
              onToggleSubscribeCategory={(catSlug, catName) =>
                handleToggleFeedSubscription(catSlug, catName)
              }
              onNavigate={navigateToPath}
              onSelectApp={(selected) =>
                openRepository(selected.owner, selected.repo, selected)
              }
              onToggleSave={handleToggleSave}
              onToggleCompare={handleToggleCompare}
            />
          </Suspense>
        ) : activeRoute.kind === 'collections' || activeRoute.kind === 'collection-detail' ? (
          <Suspense fallback={pageLoadingFallback}>
            <CollectionsPage
              slug={activeRoute.kind === 'collection-detail' ? activeRoute.slug : undefined}
              savedSet={savedSet}
              onNavigate={navigateToPath}
              onSelectRepo={(owner, repo, initialApp) =>
                openRepository(owner, repo, initialApp)
              }
              onToggleSave={handleToggleSave}
              onSaveBundleToCollection={(title, bundleApps) => {
                handleSaveBundleToCollection(title, 'blue', bundleApps);
              }}
            />
          </Suspense>
        ) : activeRoute.kind === 'reviews' || activeRoute.kind === 'review-detail' ? (
          <Suspense fallback={pageLoadingFallback}>
            <ReviewsPage
              reviewId={activeRoute.kind === 'review-detail' ? activeRoute.id : undefined}
              currentUserReviews={communityActivity.filter((item) => item.kind === 'review')}
              currentUserDisplayName={userProfile.displayName || user?.displayName || undefined}
              currentUsername={userProfile.publicProfileSlug}
              onNavigate={navigateToPath}
              onOpenRepo={(owner, repo) => openRepository(owner, repo)}
            />
          </Suspense>
        ) : activeRoute.kind === 'login' ? (
          <Suspense fallback={pageLoadingFallback}>
            <LoginPage onNavigate={navigateToPath} redirectTo={activeRoute.redirectTo} />
          </Suspense>
        ) : activeRoute.kind === 'register' ? (
          <Suspense fallback={pageLoadingFallback}>
            <RegisterPage onNavigate={navigateToPath} redirectTo={activeRoute.redirectTo} />
          </Suspense>
        ) : activeRoute.kind === 'forgot-password' ? (
          <Suspense fallback={pageLoadingFallback}>
            <ForgotPasswordPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'reset-password' ? (
          <Suspense fallback={pageLoadingFallback}>
            <ResetPasswordPage oobCode={activeRoute.oobCode} onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'about' ? (
          <Suspense fallback={pageLoadingFallback}>
            <AboutPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'contact' ? (
          <Suspense fallback={pageLoadingFallback}>
            <ContactPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'help' ? (
          <Suspense fallback={pageLoadingFallback}>
            <HelpPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'privacy' ? (
          <Suspense fallback={pageLoadingFallback}>
            <PrivacyPolicyPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'terms' ? (
          <Suspense fallback={pageLoadingFallback}>
            <TermsPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'not-found' ? (
          <Suspense fallback={pageLoadingFallback}>
            <NotFoundPage
              path={activeRoute.path}
              onNavigate={navigateToPath}
              onSearch={handleExecuteSearch}
            />
          </Suspense>
        ) : activeRoute.kind === 'settings' && user ? (
          <Suspense fallback={pageLoadingFallback}>
            <SettingsHubPage
              user={user}
              publicProfileEnabled={userProfile.publicProfileEnabled}
              publicProfileSlug={userProfile.publicProfileSlug}
              libraryCount={library.length}
              collectionsCount={collections.length}
              onNavigate={navigateToPath}
            />
          </Suspense>
        ) : activeRoute.kind === 'settings-appearance' ? (
          <Suspense fallback={pageLoadingFallback}>
            <AppearanceSettingsPage onNavigate={navigateToPath} />
          </Suspense>
        ) : activeRoute.kind === 'settings-security' && user ? (
          <Suspense fallback={pageLoadingFallback}>
            <SecuritySettingsPage
              user={user}
              authLoading={authLoading}
              verificationSent={verificationSent}
              onSendVerification={sendVerification}
              onRefreshAuthUser={refreshAuthUser}
              onExportAccountData={handleExportAccountData}
              onSignOut={signOutUser}
              onDeleteAccountData={handleDeleteAccountData}
              onNavigate={navigateToPath}
            />
          </Suspense>
        ) : activeRoute.kind === 'my-apps' || activeRoute.kind === 'my-collections' ? (
          <Suspense fallback={pageLoadingFallback}>
            <LibraryWorkspaceView
              items={library}
              collections={collections}
              curatedApps={CURATED_APPS}
              repoVisits={repoVisits}
              user={user}
              githubUsername={githubUsername}
              onGoStorefront={() => navigateToPath('/')}
              onOpenProfile={() => handleOpenProfileWorkspace('profile')}
              onInspect={(owner, repo) => openRepository(owner, repo)}
              onRemove={handleRemoveLibraryItem}
              onCreateCollection={handleCreateCollection}
              onUpdateCollection={handleUpdateCollection}
              onDeleteCollection={handleDeleteCollection}
              onUpdateItemCuration={handleUpdateItemCuration}
              onBulkMoveToCollection={handleBulkMoveToCollection}
              onBulkAddTag={handleBulkAddTag}
              onBulkTogglePin={handleBulkTogglePin}
              onBulkRemove={handleBulkRemove}
              onPreviewSharedRoute={handlePreviewSharedRoute}
            />
          </Suspense>
        ) : activeRoute.kind === 'settings-profile' ? (
          <Suspense fallback={pageLoadingFallback}>
            <ProfileEditorView
              user={user}
              profile={userProfile}
              library={library}
              collections={collections}
              reputation={userReputation}
              onSaveProfile={handleSaveFullProfile}
              onBack={() => navigateToPath('/settings')}
              onOpenPrivacy={handleOpenPrivacyCentre}
              onOpenAuth={() => navigateToPath('/login')}
            />
          </Suspense>
        ) : activeRoute.kind === 'settings-privacy' ? (
          <Suspense fallback={pageLoadingFallback}>
            <PrivacyCentreView
              user={user}
              profile={userProfile}
              collections={collections}
              blockedUsers={blockedUsers}
              onSavePrivacy={handleSavePrivacySettings}
              onExportAccountData={handleExportAccountData}
              onDeleteAccountData={handleDeleteAccountData}
              onUnblockUser={handleUnblockMember}
              onBack={() => navigateToPath('/settings')}
              onOpenEditor={handleOpenProfileEditor}
              onOpenAuth={() => navigateToPath('/login')}
            />
          </Suspense>
        ) : activeRoute.kind === 'members' ? (
          <Suspense fallback={pageLoadingFallback}>
            <MemberDirectoryView
              currentUser={user}
              followingUids={followingUids}
              followerUids={followerUids}
              outgoingRequestUids={outgoingRequestUids}
              myFollowingList={followingRecords}
              myFollowersList={followerRecords}
              myOutgoingRequests={outgoingFollowRequests}
              preferredStack={userProfile.preferredStack}
              blockedUids={blockedUids}
              onBackToStore={() => navigateToPath('/')}
              onOpenProfile={handleOpenPublicProfile}
              onInspectRepo={(owner, repo) => openRepository(owner, repo)}
              onToggleFollow={handleToggleFollowMember}
              onCancelFollowRequest={handleCancelFollowRequest}
              onOpenPrivacySettings={handleOpenPrivacyCentre}
            />
          </Suspense>
        ) : getDashboardSectionFromRoute(activeRoute) !== null ? (
          <Suspense fallback={pageLoadingFallback}>
            <ProfileView
              activeSection={getDashboardSectionFromRoute(activeRoute)!}
              user={user}
              githubUsername={githubUsername}
              userProfile={userProfile}
              syncStatus={syncStatus}
              syncError={syncError}
              verificationSent={verificationSent}
              authLoading={authLoading}
              items={library}
              collections={collections}
              connectedOrganizations={connectedOrgs}
              starsSyncConfig={starsSyncConfig}
              starsSyncing={starsSyncing}
              starsSyncError={starsSyncError}
              communityActivity={communityActivity}
              reputation={userReputation}
              notifications={notifications}
              followersCount={followersCount}
              followingCount={followingRecords.length}
              myFollowingList={followingRecords}
              myFollowersList={followerRecords}
              incomingFollowRequests={incomingFollowRequests}
              outgoingFollowRequests={outgoingFollowRequests}
              followBusyUid={followBusyUid}
              onToggleFollowMember={handleToggleFollowMember}
              onCancelFollowRequest={handleCancelFollowRequest}
              onApproveFollowRequest={handleApproveFollowRequest}
              onDeclineFollowRequest={handleDeclineFollowRequest}
              onRemoveFollower={handleRemoveFollower}
              onNavigate={navigateToPath}
              onGoStorefront={() => navigateToPath('/')}
              onOpenLibraryWorkspace={handleOpenLibraryWorkspace}
              onOpenProfileEditor={handleOpenProfileEditor}
              onOpenPrivacyCentre={handleOpenPrivacyCentre}
              onOpenMemberDirectory={handleOpenMemberDirectory}
              onMarkNotificationRead={handleMarkNotificationRead}
              onDeleteNotification={handleDeleteNotification}
              onOpenAuth={() => navigateToPath('/login')}
              onSignOut={() => void signOutUser()}
              onSendVerification={() => void sendVerification()}
              onRefreshAuth={() => void refreshAuthUser()}
              onSaveProfile={handleSaveUserProfile}
              onPublishPublicProfile={handlePublishPublicProfile}
              onUnpublishPublicProfile={handleUnpublishPublicProfile}
              onPreviewPublicProfile={handleOpenPublicProfile}
              onPreviewSharedRoute={handlePreviewSharedRoute}
              onOpenSharedRepoShareId={handleOpenSharedRepoShareId}
              onInspectRepo={(owner, repo) => openRepository(owner, repo)}
              onRemoveLibraryItem={handleRemoveLibraryItem}
              onUpdateItemCuration={handleUpdateItemCuration}
              onCreateCollection={handleCreateCollection}
              onUpdateCollection={handleUpdateCollection}
              onDeleteCollection={handleDeleteCollection}
              onRemoveUpvote={handleRemoveCommunityUpvote}
              onDeleteReview={handleDeleteCommunityReview}
              onConnectOrganization={handleConnectOrganization}
              onSyncOrganization={handleSyncOrganization}
              onDisconnectOrganization={handleDisconnectOrganization}
              onEnableAutoImportStars={handleEnableAutoImportStars}
              onDisableAutoImportStars={handleDisableAutoImportStars}
              onSyncGitHubStars={handleSyncGitHubStars}
            />
          </Suspense>
        ) : activeRoute.kind === 'trending' ? (
          <>
            <PageHeader
              sectionLabel="Trending"
              title="Trending on GitHub"
              description="Live daily, weekly, and monthly breakout repositories across every major programming language."
              onGoHome={() => navigateToPath('/')}
              actions={
                <>
                  <a
                    href="/feed"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      navigateToPath('/feed');
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#1D4ED8]/40 dark:border-[#60A5FA]/40 bg-blue-50/60 dark:bg-blue-950/30 text-[#1D4ED8] dark:text-[#60A5FA] hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] transition-colors whitespace-nowrap"
                  >
                    {feedSubscriptions.length > 0
                      ? `Feed Reader (${feedSubscriptions.length})`
                      : 'Subscribe to Category Feeds'}
                  </a>
                  <a
                    href="/rankings"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      navigateToPath('/rankings');
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap"
                  >
                    Top 100 Rankings
                  </a>
                  <a
                    href="/catalog"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      navigateToPath('/catalog');
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap"
                  >
                    Explore Catalog
                  </a>
                </>
              }
            />
            <Suspense fallback={pageLoadingFallback}>
              <TrendingReposSection
                savedSet={savedSet}
                comparedSet={comparedSet}
                viewMode={repoViewMode}
                onChangeViewMode={handleChangeRepoViewMode}
                onSelectRepo={(selected) =>
                  openRepository(selected.owner, selected.repo, selected)
                }
                onToggleSave={handleToggleSave}
                onToggleCompare={handleToggleCompare}
              />
            </Suspense>
          </>
        ) : activeRoute.kind === 'feed' ? (
          <Suspense fallback={pageLoadingFallback}>
            <TrendingFeedReader
              subscriptions={feedSubscriptions}
              readRepoKeys={feedReadRepoKeySet}
              isSignedIn={Boolean(user)}
              savedSet={savedSet}
              comparedSet={comparedSet}
              onNavigate={navigateToPath}
              onSelectRepo={(selected) =>
                openRepository(selected.owner, selected.repo, selected)
              }
              onToggleSave={handleToggleSave}
              onToggleCompare={handleToggleCompare}
              onToggleSubscribe={handleToggleFeedSubscription}
              onSubscribeMany={handleSubscribeManyFeedCategories}
              onMarkItemRead={handleMarkFeedItemRead}
              onMarkManyRead={handleMarkManyFeedItemsRead}
            />
          </Suspense>
        ) : activeRoute.kind === 'alternatives' ? (
          <>
            <PageHeader
              sectionLabel="OSS Alternatives"
              title="Open-Source Alternatives"
              description="Switch from proprietary SaaS and desktop suites to vetted, self-hostable open-source replacements."
              onGoHome={() => navigateToPath('/')}
              actions={
                <a
                  href="/apps"
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    navigateToPath('/apps');
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap"
                >
                  Browse Full Directory
                </a>
              }
            />
            <Suspense fallback={pageLoadingFallback}>
              <OpenSourceAlternativesSection
                apps={CURATED_APPS}
                savedSet={savedSet}
                savedCollectionByRepo={savedCollectionByRepo}
                collections={collections}
                comparedSet={comparedSet}
                onSelectApp={(selected) =>
                  openRepository(selected.owner, selected.repo, selected)
                }
                onToggleSave={handleToggleSave}
                onToggleCompare={handleToggleCompare}
                onSaveBundleToCollection={handleSaveBundleToCollection}
              />
            </Suspense>
          </>
        ) : activeRoute.kind === 'rankings' ? (
          <>
            <PageHeader
              sectionLabel="Top 100"
              title="Top 100 GitHub Rankings"
              description="Live leaderboards of the 100 most starred and 100 most forked public repositories across GitHub."
              onGoHome={() => navigateToPath('/')}
              actions={
                <button
                  type="button"
                  onClick={handleOpenRepoModal}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  Open Any Repo
                </button>
              }
            />
            <Suspense fallback={pageLoadingFallback}>
              <TopRankingsSection
                savedSet={savedSet}
                comparedSet={comparedSet}
                onSelectApp={(selected) =>
                  openRepository(selected.owner, selected.repo, selected)
                }
                onToggleSave={handleToggleSave}
                onToggleCompare={handleToggleCompare}
                onOpenRepoModal={handleOpenRepoModal}
              />
            </Suspense>
          </>
        ) : activeRoute.kind === 'submit' ? (
          <Suspense fallback={pageLoadingFallback}>
            <SubmitAppPage
              user={user}
              submitterDisplayName={
                userProfile.displayName || user?.displayName || githubUsername || 'Community Curator'
              }
              submitterUsername={userProfile.publicProfileSlug || githubUsername || null}
              savedSet={savedSet}
              isOffline={isOffline}
              onNavigate={navigateToPath}
              onOpenAuth={() => setAuthModalOpen(true)}
              onSelectRepo={(owner, repo, initialApp) => openRepository(owner, repo, initialApp)}
              onToggleSave={handleToggleSave}
            />
          </Suspense>
        ) : activeRoute.kind === 'apps' ? (
          <>
            <PageHeader
              sectionLabel={
                searchModeActive
                  ? activeHub
                    ? activeHub.title
                    : 'Search Results'
                  : 'Software Directory'
              }
              title={
                searchModeActive
                  ? activeHub
                    ? activeHub.title
                    : activeSearchQuery
                      ? `Search: “${activeSearchQuery}”`
                      : 'Filtered GitHub Repositories'
                  : 'Explore Open-Source Software'
              }
              description={
                searchModeActive
                  ? activeHub
                    ? activeHub.subtitle
                    : 'Live results from public GitHub repositories matching your query and filters.'
                  : 'Search every public repository on GitHub or filter our curated catalog by category, language, license, and install method.'
              }
              onGoHome={() => navigateToPath('/')}
              actions={
                <>
                  <button
                    type="button"
                    aria-expanded={appsHubsOpen}
                    onClick={() => setAppsHubsOpen((prev) => !prev)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                      appsHubsOpen
                        ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-blue-50/70 dark:bg-blue-950/35 text-[#1D4ED8] dark:text-[#60A5FA]'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{appsHubsOpen ? 'Hide Topic Hubs' : 'Topic Hubs'}</span>
                  </button>
                  <a
                    href="/alternatives"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      navigateToPath('/alternatives');
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap"
                  >
                    OSS Alternatives
                  </a>
                  <button
                    type="button"
                    onClick={() => setStackFinderOpen(true)}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Stack Finder
                  </button>
                </>
              }
            >
              <div className="max-w-3xl">
                <SearchAutocomplete
                  value={searchInput}
                  onChange={setSearchInput}
                  onSubmitSearch={handleExecuteSearch}
                  onSelectRepo={handleSelectSuggestedRepo}
                  onSelectGitiHubUser={handleOpenPublicProfile}
                  onSelectGitHubUser={handleOpenGitHubUser}
                  onClear={clearSearch}
                  history={searchHistory}
                  onRemoveHistoryItem={handleRemoveSearchHistoryItem}
                  onClearHistory={handleClearSearchHistory}
                  curatedApps={CURATED_APPS}
                  repoVisits={repoVisits}
                  latestReleases={latestReleases}
                  onCheckRepoReleases={checkRepoReleases}
                  currentUserUid={user?.uid ?? null}
                  myFollowingUids={followingUids}
                  myFollowerUids={followerUids}
                  myOutgoingRequestUids={outgoingRequestUids}
                  followBusyUid={followBusyUid}
                  onToggleFollowMember={handleToggleFollowMember}
                  onCancelFollowRequest={handleCancelFollowRequest}
                  isOffline={isOffline}
                />
              </div>
            </PageHeader>

            {showNonCoreDiscoveryUI && appsHubsOpen && (
              <TopicHubsStrip
                variant="panel"
                activeHubId={activeHub?.id ?? null}
                onSelectHub={handleSelectTopicHub}
                onOpenStackFinder={() => {
                  setAppsHubsOpen(false);
                  setStackFinderOpen(true);
                }}
                onClose={() => setAppsHubsOpen(false)}
              />
            )}

            <section id="catalog" className="bg-white dark:bg-[#0E121B]">
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
                {searchModeActive ? (
                  <>
                    {/* Live Search / Topic Hub Header & Controls */}
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                      <div>
                        <div className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                          {activeHub ? 'Curated Stack Hub' : 'Live GitHub Search'}
                        </div>
                        <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
                          {activeHub
                            ? activeHub.title
                            : activeSearchQuery
                              ? `Results for “${activeSearchQuery}”`
                              : 'Filtered GitHub Repositories'}
                        </h2>
                        {activeHub && (
                          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                            {activeHub.subtitle}
                          </p>
                        )}
                        {!searchLoading && !searchError && (
                          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                            {searchTotalCount.toLocaleString('en-US')} matching repositories on GitHub
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg max-w-full overflow-x-auto">
                          {(
                            [
                              { id: 'stars', label: 'Most Stars' },
                              { id: 'updated', label: 'Recently Updated' },
                              { id: 'best-match', label: 'Best Match' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                if (checkIsOffline()) {
                                  notifyOfflineBlocked(
                                    'Sorting live GitHub search results requires an internet connection.'
                                  );
                                  return;
                                }
                                setSearchSort(opt.id);
                                void runGitHubSearch(
                                  activeSearchQuery,
                                  opt.id,
                                  1,
                                  false,
                                  searchFilters,
                                  activeHub
                                );
                              }}
                              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                searchSort === opt.id
                                  ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <ViewModeToggle
                          value={repoViewMode}
                          onChange={handleChangeRepoViewMode}
                          ariaLabel="Search results view mode"
                        />

                        <button
                          type="button"
                          onClick={clearSearch}
                          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Back to Curated Catalog
                        </button>
                      </div>
                    </div>

                    {/* Persistent inline Advanced Filters tray on search results */}
                    <AdvancedSearchFilters
                      variant="results"
                      filters={searchFilters}
                      onChange={setSearchFilters}
                      onApply={handleApplyFilters}
                      onReset={handleResetFilters}
                    />

                    {searchLoading ? (
                      repoViewMode === 'list' ? (
                        <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden">
                          {Array.from({ length: 6 }).map((_, idx) => (
                            <div
                              key={idx}
                              className="px-4 py-3.5 flex items-center justify-between gap-4 animate-pulse"
                            >
                              <div className="flex-1 space-y-2">
                                <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-1/3" />
                                <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-2/3" />
                              </div>
                              <div className="hidden sm:block h-4 bg-slate-100 dark:bg-slate-800 rounded w-24" />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                          {Array.from({ length: 6 }).map((_, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden animate-pulse"
                            >
                              <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800" />
                              <div className="p-5 space-y-3">
                                <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/2" />
                                <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-2/3" />
                                <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    ) : searchError ? (
                      <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 sm:p-10 text-center">
                        <p className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                          Search temporarily unavailable
                        </p>
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                          {searchError}
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={() => runGitHubSearch(activeSearchQuery, searchSort, searchPage)}
                            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors cursor-pointer"
                          >
                            Retry Search
                          </button>
                          <button
                            type="button"
                            onClick={clearSearch}
                            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                          >
                            Browse Curated Apps
                          </button>
                        </div>
                      </div>
                    ) : searchResults.length === 0 ? (
                      <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 sm:p-10 text-center">
                        <p className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                          No repositories found
                        </p>
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                          Try a broader keyword or open a repository directly by its owner/repo slug.
                        </p>
                        <button
                          type="button"
                          onClick={clearSearch}
                          className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors cursor-pointer"
                        >
                          Reset Search
                        </button>
                      </div>
                    ) : (
                      <>
                        <motion.div
                          key={`${repoViewMode}-${searchSort}-${searchPage}-${activeHub?.id ?? 'search'}-${activeSearchQuery}-${searchResults
                            .slice(0, 3)
                            .map((r) => r.id)
                            .join(',')}`}
                          initial={prefersReducedMotion ? false : 'hidden'}
                          animate="visible"
                          className={
                            repoViewMode === 'list'
                              ? 'mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden'
                              : 'mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
                          }
                        >
                          {searchResults.map((app, index) => (
                            <motion.div
                              key={app.id}
                              custom={index}
                              variants={
                                repoViewMode === 'list'
                                  ? SEARCH_RESULTS_ROW_VARIANTS
                                  : SEARCH_RESULTS_CARD_VARIANTS
                              }
                              className={
                                repoViewMode === 'list'
                                  ? 'will-change-transform'
                                  : 'flex [&>*]:w-full will-change-transform'
                              }
                            >
                              <AppCard
                                app={app}
                                layout={repoViewMode}
                                isSaved={savedSet.has(app.id)}
                                isCompared={comparedSet.has(app.id)}
                                showLicenseChip
                                activeLicenseFilter={searchFilters.license}
                                onFilterByLicense={(licenseKey) => {
                                  const nextLicense =
                                    searchFilters.license.toLowerCase() ===
                                    licenseKey.toLowerCase()
                                      ? ''
                                      : licenseKey;
                                  handleApplyFilters({
                                    ...searchFilters,
                                    license: nextLicense,
                                  });
                                }}
                                onSelect={(selected) =>
                                  openRepository(selected.owner, selected.repo, selected)
                                }
                                onToggleSave={handleToggleSave}
                                onToggleCompare={handleToggleCompare}
                              />
                            </motion.div>
                          ))}
                        </motion.div>

                        {/* Clean Pagination */}
                        <div className="mt-10 flex items-center justify-center gap-3">
                          <button
                            type="button"
                            disabled={searchPage <= 1 || searchLoading}
                            onClick={() =>
                              void runGitHubSearch(
                                activeSearchQuery,
                                searchSort,
                                searchPage - 1,
                                false,
                                searchFilters,
                                activeHub
                              )
                            }
                            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            Previous Page
                          </button>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            Page {searchPage}
                          </span>
                          <button
                            type="button"
                            disabled={searchResults.length < 12 || searchLoading}
                            onClick={() =>
                              void runGitHubSearch(
                                activeSearchQuery,
                                searchSort,
                                searchPage + 1,
                                false,
                                searchFilters,
                                activeHub
                              )
                            }
                            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            Next Page
                          </button>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <CuratedCatalogSection
                    apps={CURATED_APPS}
                    state={catalogState}
                    onChangeState={(next) => {
                      setAppsHubsOpen(false);
                      setCatalogState(next);
                    }}
                    viewMode={repoViewMode}
                    onChangeViewMode={handleChangeRepoViewMode}
                    savedSet={savedSet}
                    comparedSet={comparedSet}
                    compareCount={compareList.length}
                    onSelectApp={(selected) =>
                      openRepository(selected.owner, selected.repo, selected)
                    }
                    onToggleSave={handleToggleSave}
                    onToggleCompare={handleToggleCompare}
                    onOpenCompare={() => setCompareModalOpen(true)}
                    onOpenSubmit={() => navigateToPath('/submit')}
                    onSearchLiveGitHub={handleExecuteSearch}
                  />
                )}
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Home Page Section 1: Storefront Hero (Balanced 2-column editorial split) */}
            <section className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0E121B]">
              <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-9 sm:py-12 lg:py-14">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                  {/* Left: Editorial Headline + Live GitHub Search & Repo URL Bar */}
                  <div className="relative z-10 lg:col-span-7 flex flex-col justify-center py-1">
                    <div>
                      <motion.div
                        initial={prefersReducedMotion ? false : 'hidden'}
                        animate="visible"
                        variants={{
                          hidden: { opacity: 0 },
                          visible: {
                            opacity: 1,
                            transition: { staggerChildren: 0.06 },
                          },
                        }}
                      >
                        <motion.p
                          variants={{
                            hidden: { opacity: 0, y: 8, scale: 0.97 },
                            visible: { opacity: 1, y: 0, scale: 1, transition: HERO_SPRING },
                          }}
                          className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1D4ED8] dark:text-[#60A5FA]"
                        >
                          Open-Source Software Directory
                        </motion.p>
                        <motion.h1
                          variants={{
                            hidden: { opacity: 0, y: 12 },
                            visible: { opacity: 1, y: 0, transition: HERO_SPRING },
                          }}
                          className="mt-3 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.06] tracking-tight text-[#111318] dark:text-slate-100 text-balance max-w-2xl"
                        >
                          Open-source software, ready to install.
                        </motion.h1>
                        <motion.p
                          variants={{
                            hidden: { opacity: 0, y: 10 },
                            visible: { opacity: 1, y: 0, transition: HERO_SPRING },
                          }}
                          className="mt-4 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl"
                        >
                          Search every public repository on GitHub, inspect documentation, source trees, and release builds, and organize installs across custom collections.
                        </motion.p>
                      </motion.div>

                      <motion.div
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...HERO_SPRING, delay: 0.1 }}
                      >
                        {/* Unified Live Search with History & Word Suggestions */}
                        <SearchAutocomplete
                          value={searchInput}
                          onChange={setSearchInput}
                          onSubmitSearch={handleExecuteSearch}
                          onSelectRepo={handleSelectSuggestedRepo}
                          onSelectGitiHubUser={handleOpenPublicProfile}
                          onSelectGitHubUser={handleOpenGitHubUser}
                          onClear={clearSearch}
                          history={searchHistory}
                          onRemoveHistoryItem={handleRemoveSearchHistoryItem}
                          onClearHistory={handleClearSearchHistory}
                          curatedApps={CURATED_APPS}
                          repoVisits={repoVisits}
                          latestReleases={latestReleases}
                          onCheckRepoReleases={checkRepoReleases}
                          currentUserUid={user?.uid ?? null}
                          myFollowingUids={followingUids}
                          myFollowerUids={followerUids}
                          myOutgoingRequestUids={outgoingRequestUids}
                          followBusyUid={followBusyUid}
                          onToggleFollowMember={handleToggleFollowMember}
                          onCancelFollowRequest={handleCancelFollowRequest}
                          isOffline={isOffline}
                        />

                        {/* Quick-search links + Advanced Filters drawer toggle (staggered spring badges) */}
                        <motion.div
                          initial={prefersReducedMotion ? false : 'hidden'}
                          animate="visible"
                          variants={HERO_BADGE_LIST_VARIANTS}
                          className="mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400"
                        >
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                            <motion.span variants={HERO_BADGE_ITEM_VARIANTS}>Popular:</motion.span>
                            {['markdown editor', 'local llm', 'terminal emulator', 'video editor'].map(
                              (term, idx) => (
                                <motion.span
                                  key={term}
                                  variants={HERO_BADGE_ITEM_VARIANTS}
                                  className="inline-flex items-center gap-2.5"
                                >
                                  {idx > 0 && <span aria-hidden="true">·</span>}
                                  <button
                                    type="button"
                                    onClick={() => handleExecuteSearch(term)}
                                    className="text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors cursor-pointer"
                                  >
                                    {term}
                                  </button>
                                </motion.span>
                              )
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-4">
                            <motion.a
                              variants={HERO_BADGE_ITEM_VARIANTS}
                              whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                              transition={HERO_SPRING}
                              href="/alternatives"
                              onClick={(e) => {
                                if (!isPlainLeftClick(e)) return;
                                e.preventDefault();
                                navigateToPath('/alternatives');
                              }}
                              className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors whitespace-nowrap"
                            >
                              <Replace className="w-3.5 h-3.5" />
                              <span>OSS Alternatives</span>
                            </motion.a>

                            <motion.button
                              variants={HERO_BADGE_ITEM_VARIANTS}
                              whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                              transition={HERO_SPRING}
                              type="button"
                              onClick={() => setStackFinderOpen(true)}
                              className="inline-flex items-center gap-1.5 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Compass className="w-3.5 h-3.5" />
                              <span>Stack Finder</span>
                            </motion.button>

                            <motion.button
                              variants={HERO_BADGE_ITEM_VARIANTS}
                              whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                              transition={HERO_SPRING}
                              type="button"
                              aria-expanded={heroFiltersOpen}
                              onClick={() => setHeroFiltersOpen((prev) => !prev)}
                              className={`inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                heroFiltersOpen || countActiveSearchFilters(searchFilters) > 0
                                  ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]'
                              }`}
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>
                                Advanced Filters
                                {countActiveSearchFilters(searchFilters) > 0
                                  ? ` (${countActiveSearchFilters(searchFilters)})`
                                  : ''}
                              </span>
                            </motion.button>
                          </div>
                        </motion.div>

                        {heroFiltersOpen && (
                          <AdvancedSearchFilters
                            variant="hero"
                            filters={searchFilters}
                            onChange={setSearchFilters}
                            onApply={handleApplyFilters}
                            onReset={handleResetFilters}
                          />
                        )}
                      </motion.div>
                    </div>
                  </div>

                  {/* Right: Featured Release Spotlight Showcase with Multi-Pick Switcher */}
                  <div className="lg:col-span-5 flex">
                    <motion.div
                      initial={
                        prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.975 }
                      }
                      animate={{
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        transition: prefersReducedMotion
                          ? { duration: 0 }
                          : { ...SPOTLIGHT_SPRING, delay: 0.1 },
                      }}
                      whileHover={
                        prefersReducedMotion
                          ? undefined
                          : {
                              y: -4,
                              boxShadow:
                                '0 20px 40px -14px rgba(29, 78, 216, 0.24), 0 0 24px -4px rgba(59, 130, 246, 0.28)',
                            }
                      }
                      onHoverStart={() => setIsSpotlightHovered(true)}
                      onHoverEnd={() => setIsSpotlightHovered(false)}
                      transition={
                        prefersReducedMotion ? { duration: 0 } : SPOTLIGHT_HOVER_SPRING
                      }
                      className={`relative w-full min-h-[290px] sm:min-h-[330px] lg:min-h-[360px] lg:h-full rounded-xl overflow-hidden border bg-[#ECEFF4] dark:bg-[#191F2C] group transition-colors duration-200 will-change-transform ${
                        isSpotlightHovered && !prefersReducedMotion
                          ? 'border-[#3B82F6]/55 dark:border-[#60A5FA]/60'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <motion.div
                        aria-hidden="true"
                        initial={false}
                        animate={{
                          opacity: isSpotlightHovered && !prefersReducedMotion ? 1 : 0,
                        }}
                        transition={
                          prefersReducedMotion ? { duration: 0 } : SPOTLIGHT_HOVER_SPRING
                        }
                        className="pointer-events-none absolute inset-0 z-20 rounded-xl ring-1 ring-inset ring-[#3B82F6]/50 dark:ring-[#60A5FA]/55 shadow-[inset_0_0_24px_rgba(59,130,246,0.2)] dark:shadow-[inset_0_0_26px_rgba(96,165,250,0.24)]"
                      />
                      <div className="absolute inset-0 z-0 overflow-hidden transition-transform duration-500 ease-out group-hover:scale-[1.02] will-change-transform">
                        <AnimatePresence initial={false}>
                          <motion.img
                            key={spotlightApp.id}
                            src={
                              safeSpotlightIndex === 0
                                ? HERO_SHOWCASE_IMAGE
                                : spotlightApp.coverImage || HERO_SHOWCASE_IMAGE
                            }
                            alt={`${spotlightApp.name} featured open-source showcase`}
                            referrerPolicy="no-referrer"
                            initial={
                              prefersReducedMotion ? false : { opacity: 0, scale: 1.09 }
                            }
                            animate={{ opacity: 1, scale: 1 }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, scale: 0.96 }
                            }
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : SPOTLIGHT_IMAGE_TRANSITION
                            }
                            className="absolute inset-0 w-full h-full object-cover will-change-transform"
                          />
                        </AnimatePresence>
                      </div>
                      <div
                        className="absolute inset-0 z-[1] bg-gradient-to-t from-[#0D1017]/95 via-[#0D1017]/40 to-[#0D1017]/20 pointer-events-none"
                        aria-hidden="true"
                      />

                      {spotlightApps.length > 1 && (
                        <motion.div
                          initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ ...HERO_SPRING, delay: 0.18 }}
                          className="absolute top-3.5 inset-x-3.5 z-10 flex items-center justify-between gap-2"
                        >
                          {/* Interactive Spotlight Tags with active pulsing neon border glow */}
                          <div
                            role="tablist"
                            aria-label="Featured spotlight apps"
                            className="flex items-center gap-1.5 min-w-0 flex-wrap"
                          >
                            {spotlightApps.map((app, idx) => {
                              const isActive = idx === safeSpotlightIndex;
                              return (
                                <motion.button
                                  key={app.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={isActive}
                                  aria-label={`Show ${app.name} in spotlight`}
                                  whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                                  whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                                  transition={SPOTLIGHT_TAG_SPRING}
                                  onClick={() => setSpotlightIndex(idx)}
                                  className={`relative px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] focus-visible:ring-offset-1 focus-visible:ring-offset-[#0D1017] ${
                                    isActive
                                      ? 'bg-[#0B1220]/80 text-white backdrop-blur-sm border border-[#38BDF8]/80'
                                      : 'bg-black/45 hover:bg-black/65 text-white/75 hover:text-white backdrop-blur-xs border border-white/15'
                                  }`}
                                >
                                  {isActive && (
                                    <>
                                      <motion.span
                                        aria-hidden="true"
                                        layoutId="hero-spotlight-active-tag-ring"
                                        transition={
                                          prefersReducedMotion
                                            ? { duration: 0 }
                                            : SPOTLIGHT_TAG_SPRING
                                        }
                                        className="pointer-events-none absolute -inset-[1px] rounded-[7px] border border-[#38BDF8]/85 shadow-[0_0_8px_rgba(56,189,248,0.45)]"
                                      />
                                      <motion.span
                                        aria-hidden="true"
                                        initial={
                                          prefersReducedMotion
                                            ? { opacity: 0.78 }
                                            : { opacity: 0.35, scale: 0.99 }
                                        }
                                        animate={
                                          prefersReducedMotion
                                            ? { opacity: 0.78 }
                                            : {
                                                opacity: [0.35, 0.95, 0.35],
                                                scale: [0.99, 1.02, 0.99],
                                              }
                                        }
                                        transition={
                                          prefersReducedMotion
                                            ? { duration: 0 }
                                            : SPOTLIGHT_TAG_GLOW_TRANSITION
                                        }
                                        className="pointer-events-none absolute -inset-[1.5px] rounded-[8px] border border-[#67E8F9]/90 shadow-[0_0_12px_rgba(56,189,248,0.75),0_0_22px_rgba(59,130,246,0.42),inset_0_0_8px_rgba(103,232,249,0.28)] will-change-transform"
                                      />
                                    </>
                                  )}
                                  <span className="relative z-10">{app.name}</span>
                                </motion.button>
                              );
                            })}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="hidden sm:inline-flex font-mono text-[11px] text-white/85 tabular-nums px-2 py-1 rounded-md bg-black/45 backdrop-blur-xs whitespace-nowrap">
                              0{safeSpotlightIndex + 1} / 0{spotlightApps.length}
                            </span>
                            <motion.button
                              type="button"
                              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                              transition={HERO_SPRING}
                              onClick={() =>
                                setSpotlightIndex(
                                  (prev) =>
                                    (prev - 1 + spotlightApps.length) % spotlightApps.length
                                )
                              }
                              aria-label="Previous spotlight app"
                              className="w-7 h-7 rounded-md bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            </motion.button>
                            <motion.button
                              type="button"
                              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                              transition={HERO_SPRING}
                              onClick={() =>
                                setSpotlightIndex((prev) => (prev + 1) % spotlightApps.length)
                              }
                              aria-label="Next spotlight app"
                              className="w-7 h-7 rounded-md bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </motion.button>
                          </div>
                        </motion.div>
                      )}

                      <div className="absolute inset-x-0 bottom-0 z-10 p-5 sm:p-6 text-white">
                        <AnimatePresence mode="wait">
                          <motion.div
                            key={spotlightApp.id}
                            initial={prefersReducedMotion ? false : 'hidden'}
                            animate="visible"
                            exit={prefersReducedMotion ? undefined : 'exit'}
                            variants={SPOTLIGHT_CONTENT_LIST_VARIANTS}
                          >
                            <motion.div
                              variants={SPOTLIGHT_CONTENT_ITEM_VARIANTS}
                              className="flex flex-wrap items-center gap-2 text-xs text-white/80 font-mono tabular-nums"
                            >
                              <span>Editor’s Spotlight</span>
                              <span aria-hidden="true">·</span>
                              <span>{spotlightApp.language}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatCompactNumber(spotlightApp.stars)} stars</span>
                            </motion.div>
                            <motion.h2
                              variants={SPOTLIGHT_CONTENT_ITEM_VARIANTS}
                              className="mt-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight"
                            >
                              {spotlightApp.name}
                            </motion.h2>
                            <motion.p
                              variants={SPOTLIGHT_CONTENT_ITEM_VARIANTS}
                              className="mt-1 text-xs sm:text-sm text-white/85 leading-relaxed line-clamp-2"
                            >
                              {spotlightApp.tagline}
                            </motion.p>
                            <motion.div
                              variants={SPOTLIGHT_CONTENT_ITEM_VARIANTS}
                              className="mt-4 flex flex-wrap items-center gap-2.5 sm:gap-3"
                            >
                              <motion.button
                                type="button"
                                whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                                transition={HERO_SPRING}
                                onClick={() =>
                                  openRepository(spotlightApp.owner, spotlightApp.repo, spotlightApp)
                                }
                                className="px-4 py-2 rounded-lg bg-white text-[#111318] hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <span>Inspect Release</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </motion.button>
                              <motion.a
                                whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                                transition={HERO_SPRING}
                                href={getSourceZipUrl(
                                  spotlightApp.owner,
                                  spotlightApp.repo,
                                  spotlightApp.defaultBranch
                                )}
                                rel="noopener noreferrer"
                                onClick={(e) => {
                                  if (checkIsOffline()) {
                                    e.preventDefault();
                                    notifyOfflineBlocked(
                                      'Downloading source archives requires an internet connection.'
                                    );
                                  }
                                }}
                                className="px-3.5 py-2 rounded-lg border border-white/30 bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Source ZIP</span>
                              </motion.a>
                            </motion.div>
                          </motion.div>
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  </div>
                </div>

                {/* Compact developer capability strip: flush surface, straight hairline dividers, staggered spring badges */}
                <motion.div
                  initial={prefersReducedMotion ? false : 'hidden'}
                  animate="visible"
                  variants={HERO_CAPABILITY_LIST_VARIANTS}
                  className="mt-6 sm:mt-8 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80"
                >
                  {[
                    {
                      href: '/apps',
                      title: `${CURATED_APPS.length.toLocaleString('en-US')}+ Curated`,
                      spec: `${STORE_CATEGORIES.length - 1} domains`,
                      description: 'Verified repos & one-click CLI installs',
                      icon: Layers,
                    },
                    {
                      href: '/categories',
                      title: 'Direct Builds',
                      spec: 'ZIP · TAR · gh',
                      description: 'Official release binaries & source archives',
                      icon: Download,
                    },
                    {
                      href: '/trending',
                      title: 'Live GitHub API',
                      spec: 'Grades · Radar',
                      description: 'Real-time health, velocity & changelogs',
                      icon: Activity,
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <motion.a
                        key={item.title}
                        variants={HERO_CAPABILITY_ITEM_VARIANTS}
                        whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
                        href={item.href}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          navigateToPath(item.href);
                        }}
                        className="group py-3 md:py-3.5 md:px-5 first:pt-3.5 last:pb-0 md:first:pl-0 md:last:pr-0 md:first:pt-3.5 md:last:pb-3.5 flex items-center gap-3.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA]"
                      >
                        <div className="w-8 h-8 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#141925] group-hover:border-[#1D4ED8]/40 dark:group-hover:border-[#60A5FA]/40 group-hover:scale-105 flex items-center justify-center shrink-0 transition-[border-color,transform] duration-200">
                          <Icon
                            className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]"
                            aria-hidden="true"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="font-display text-sm sm:text-[15px] font-bold tracking-tight text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] tabular-nums transition-colors duration-200">
                              {item.title}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                              {item.spec}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                            {item.description}
                          </p>
                        </div>

                        <ArrowUpRight
                          className="w-4 h-4 text-slate-400 dark:text-slate-600 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-[color,transform] duration-200 shrink-0"
                          aria-hidden="true"
                        />
                      </motion.a>
                    );
                  })}
                </motion.div>
              </div>
            </section>

            {/* Home Page Section 2: Curated Tech Stack & Topic Hubs */}
            {showNonCoreDiscoveryUI && (
              <TopicHubsStrip
                variant="section"
                activeHubId={activeHub?.id ?? null}
                onSelectHub={handleSelectTopicHub}
                onOpenStackFinder={() => setStackFinderOpen(true)}
              />
            )}

            {/* Home Page Section 3: Browse Software Categories */}
            <section className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0E121B]">
              <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-12 sm:py-14">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1D4ED8] dark:text-[#60A5FA]">
                      01 · Software Domains
                    </p>
                    <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
                      Browse Software Categories
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Explore verified open-source applications across {CATEGORY_CATALOG.length} dedicated engineering domains.
                    </p>
                  </div>
                  <a
                    href="/categories"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      navigateToPath('/categories');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>View all {CATEGORY_CATALOG.length} categories</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {CATEGORY_CATALOG.slice(0, 8).map((cat) => {
                    const count = getAppsForCategory(cat.name).length;
                    return (
                      <a
                        key={cat.slug}
                        href={`/categories/${cat.slug}`}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          navigateToPath(`/categories/${cat.slug}`);
                        }}
                        className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] hover:border-[#1D4ED8]/50 dark:hover:border-[#60A5FA]/50 hover:-translate-y-0.5 hover:shadow-sm p-4 flex flex-col justify-between transition-[transform,box-shadow,border-color] duration-200"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {count} {count === 1 ? 'app' : 'apps'}
                            </span>
                            <Layers
                              className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors shrink-0"
                              aria-hidden="true"
                            />
                          </div>
                          <h3 className="mt-2 font-display text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                            {cat.name}
                          </h3>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                            {cat.shortSummary}
                          </p>
                        </div>
                      </a>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Home Page Section 4: Dedicated Destination Pages Directory */}
            <section className="border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]">
              <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-12 sm:py-14">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1D4ED8] dark:text-[#60A5FA]">
                      02 · Storefront Destinations
                    </p>
                    <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
                      Explore Storefront Sections
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Jump directly into dedicated pages for software discovery, curated stacks, developer reviews, and global rankings.
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    {
                      path: '/apps',
                      title: 'Software Directory',
                      meta: `${CURATED_APPS.length}+ curated apps`,
                      description: 'Filter verified open-source apps by category, language, license, or run live GitHub search.',
                      icon: LayoutGrid,
                    },
                    {
                      path: '/collections',
                      title: 'Curated Collections',
                      meta: 'Stacks & workflows',
                      description: 'Explore ready-to-save developer stacks and public collections curated by community members.',
                      icon: FolderKanban,
                    },
                    {
                      path: '/reviews',
                      title: 'Community Reviews',
                      meta: 'Hands-on evaluations',
                      description: 'Read developer reviews, use-case notes, and ratings on production open-source tools.',
                      icon: MessageSquareText,
                    },
                    {
                      path: '/trending',
                      title: 'Trending Now',
                      meta: 'Daily · Weekly · Monthly',
                      description: 'Track fast-rising repositories gaining stars across GitHub right now.',
                      icon: Flame,
                    },
                    {
                      path: '/alternatives',
                      title: 'OSS Alternatives',
                      meta: 'Self-hostable & open',
                      description: 'Compare open-source replacements for popular commercial software suites.',
                      icon: Replace,
                    },
                    {
                      path: '/rankings',
                      title: 'Top 100 Rankings',
                      meta: 'Most starred & forked',
                      description: 'Explore the top 100 repositories on GitHub with live filterable leaderboards.',
                      icon: Trophy,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <a
                        key={card.path}
                        href={card.path}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          navigateToPath(card.path);
                        }}
                        className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-0.5 hover:shadow-sm p-5 flex flex-col justify-between transition-[transform,box-shadow,border-color] duration-200"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                            <span>{card.meta}</span>
                            <Icon
                              className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors shrink-0"
                              aria-hidden="true"
                            />
                          </div>
                          <h3 className="mt-2.5 font-display text-base font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                            {card.title}
                          </h3>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {card.description}
                          </p>
                        </div>
                        <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                          <span>Open page</span>
                          <ArrowRight
                            className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </a>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Home Page Section 5: Curated Discovery Hub (Starter Stacks, Release Radar, Spotlights) */}
            {showNonCoreDiscoveryUI && (
              <DiscoveryHubSection
                apps={CURATED_APPS}
                savedSet={savedSet}
                onSelectApp={(selected) =>
                  openRepository(selected.owner, selected.repo, selected)
                }
                onToggleSave={handleToggleSave}
                onSaveBundleToCollection={handleSaveBundleToCollection}
                onOpenStackFinder={() => setStackFinderOpen(true)}
              />
            )}

            {/* Home Page Section 6: Featured Community Curators (real public Firestore profiles only) */}
            {showNonCoreDiscoveryUI && featuredCurators.length > 0 && (
              <section className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]">
                <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-12 sm:py-14">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100 flex items-center gap-2.5">
                        <Users className="w-6 h-6 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                        Featured Community Curators
                      </h2>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Developers sharing public software collections, reviews, and curated stacks on GitiHub.
                      </p>
                    </div>
                    <a
                      href="/members"
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        navigateToPath('/members');
                      }}
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Browse all members</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {featuredCurators.map((member) => {
                      const isSelf = Boolean(user && user.uid === member.ownerUid);
                      return (
                        <ProfileCard
                          key={member.slug}
                          variant="detailed"
                          profile={toMemberCardProfile(member)}
                          canFollow={!isSelf && Boolean(member.ownerUid)}
                          isFollowing={followingUids.has(member.ownerUid)}
                          isRequested={outgoingRequestUids.has(member.ownerUid)}
                          followsYou={followerUids.has(member.ownerUid)}
                          accountPrivacy={member.accountPrivacy}
                          followBusy={followBusyUid === member.ownerUid}
                          onOpenProfile={handleOpenPublicProfile}
                          onInspectRepo={(owner, repo) => openRepository(owner, repo)}
                          onToggleFollow={() =>
                            void handleToggleFollowMember({
                              targetUid: member.ownerUid,
                              targetUsername: member.slug,
                              targetDisplayName: member.displayName,
                              targetAvatarUrl: member.avatarUrl,
                              targetAccountPrivacy: member.accountPrivacy,
                            })
                          }
                          onCancelRequest={() => void handleCancelFollowRequest(member.ownerUid)}
                        />
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <Footer
        libraryCount={library.length}
        isSignedIn={Boolean(user)}
        userDisplayLabel={
          user
            ? githubUsername
              ? `@${githubUsername}`
              : user.displayName || 'Account Dashboard'
            : null
        }
        onNavigate={navigateToPath}
        onOpenCompare={() => setCompareModalOpen(true)}
        onOpenRepoModal={handleOpenRepoModal}
        onExternalClick={(e, label) => {
          if (checkIsOffline()) {
            e.preventDefault();
            notifyOfflineBlocked(
              `External navigation to ${label} is unavailable while offline.`
            );
          }
        }}
      />

      {/* Slide-over Quick Library Drawer (lazy-loaded on first open) */}
      {libraryOpen && (
        <Suspense fallback={null}>
          <LibraryDrawer
            open={libraryOpen}
            items={library}
            collections={collections}
            connectedOrganizations={connectedOrgs}
            starsSyncConfig={starsSyncConfig}
            starsSyncing={starsSyncing}
            starsSyncError={starsSyncError}
            user={user}
            githubUsername={githubUsername}
            syncStatus={syncStatus}
            syncError={syncError}
            verificationSent={verificationSent}
            authLoading={authLoading}
            onClose={() => setLibraryOpen(false)}
            onOpenFullLibrary={handleOpenLibraryWorkspace}
            onOpenProfile={handleOpenProfileWorkspace}
            onOpenAuth={() => {
              setLibraryOpen(false);
              setAuthModalOpen(true);
            }}
            onSignOut={() => void signOutUser()}
            onSendVerification={() => void sendVerification()}
            onRefreshAuth={() => void refreshAuthUser()}
            onRemove={handleRemoveLibraryItem}
            onClearAll={handleClearLibrary}
            onInspect={(owner, repo) => openRepository(owner, repo)}
            onCreateCollection={handleCreateCollection}
            onUpdateCollection={handleUpdateCollection}
            onDeleteCollection={handleDeleteCollection}
            onUpdateItemCuration={handleUpdateItemCuration}
            onSyncGitHubStars={handleSyncGitHubStars}
            onPreviewSharedRoute={handlePreviewSharedRoute}
          />
        </Suspense>
      )}

      {/* Global Quick Search Modal (Command+K / Control+K) */}
      {quickSearchOpen && (
        <Suspense fallback={null}>
          <QuickSearchModal
            open={quickSearchOpen}
            onClose={() => setQuickSearchOpen(false)}
            value={searchInput}
            onChange={setSearchInput}
            onSubmitSearch={handleExecuteSearch}
            onSelectRepo={handleSelectSuggestedRepo}
            onSelectGitiHubUser={handleOpenPublicProfile}
            onSelectGitHubUser={handleOpenGitHubUser}
            onNavigate={navigateToPath}
            onOpenCompare={() => setCompareModalOpen(true)}
            onOpenShortcuts={() => setShortcutsModalOpen(true)}
            onClear={clearSearch}
            history={searchHistory}
            onRemoveHistoryItem={handleRemoveSearchHistoryItem}
            onClearHistory={handleClearSearchHistory}
            curatedApps={CURATED_APPS}
            repoVisits={repoVisits}
            latestReleases={latestReleases}
            onCheckRepoReleases={checkRepoReleases}
            currentUserUid={user?.uid ?? null}
            myFollowingUids={followingUids}
            myFollowerUids={followerUids}
            myOutgoingRequestUids={outgoingRequestUids}
            followBusyUid={followBusyUid}
            onToggleFollowMember={handleToggleFollowMember}
            onCancelFollowRequest={handleCancelFollowRequest}
            isOffline={isOffline}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Reference Modal (?) */}
      {shortcutsModalOpen && (
        <Suspense fallback={null}>
          <KeyboardShortcutsModal
            open={shortcutsModalOpen}
            onClose={() => setShortcutsModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Open Any Repo Modal */}
      {openRepoModalOpen && (
        <Suspense fallback={null}>
          <OpenRepoModal
            open={openRepoModalOpen}
            onClose={() => setOpenRepoModalOpen(false)}
            onOpenRepo={(owner, repo) => openRepository(owner, repo)}
            isOffline={isOffline}
            onOfflineBlocked={notifyOfflineBlocked}
          />
        </Suspense>
      )}

      {/* Firebase Authentication Modal (GitHub & Google) */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalOpen}
            localItemCount={user ? 0 : library.length}
            onClose={() => setAuthModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Floating Comparison Selection Tray (hidden while inspecting a repository) */}
      {showNonCoreDiscoveryUI && !compareModalOpen && (
        <CompareBar
          repos={compareList}
          onRemove={handleRemoveCompareSlot}
          onClear={handleClearCompare}
          onOpenCompare={() => setCompareModalOpen(true)}
        />
      )}

      {/* Side-by-Side Repository Comparison Modal */}
      {compareModalOpen && (
        <Suspense fallback={null}>
          <RepoCompareModal
            open={compareModalOpen}
            repos={compareList}
            curatedApps={CURATED_APPS}
            onClose={() => setCompareModalOpen(false)}
            onReplaceSlot={handleReplaceCompareSlot}
            onRemoveSlot={handleRemoveCompareSlot}
            onSwap={handleSwapCompare}
            onInspect={(owner, repo, initialApp) => openRepository(owner, repo, initialApp)}
          />
        </Suspense>
      )}

      {/* Interactive 4-Step Stack Finder Wizard (hidden while inspecting a repository) */}
      {showNonCoreDiscoveryUI && stackFinderOpen && (
        <Suspense fallback={null}>
          <StackFinderModal
            open={stackFinderOpen}
            apps={CURATED_APPS}
            onClose={() => setStackFinderOpen(false)}
            onSelectApp={(selected) => openRepository(selected.owner, selected.repo, selected)}
            onSaveBundleToCollection={handleSaveBundleToCollection}
          />
        </Suspense>
      )}

      {/* Subtle Offline / Reconnect Toast Notification */}
      <NetworkToast
        toast={networkToast}
        onDismiss={dismissNetworkToast}
        offsetForBottomBar={showNonCoreDiscoveryUI && !compareModalOpen && compareList.length > 0}
      />
    </div>
    </StoreQuickActionsProvider>
  );
}
