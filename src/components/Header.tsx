import { useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Compass,
  Flame,
  FolderGit2,
  FolderKanban,
  GitCompareArrows,
  HelpCircle,
  Home,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  LogIn,
  Menu,
  MessageSquareText,
  Moon,
  Plus,
  PlusCircle,
  Replace,
  Rss,
  Search,
  Settings,
  Shield,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { isPlainLeftClick } from '../lib/profileRoutes';
import SpringCounterBadge from './SpringCounterBadge';

export type HeaderActiveView =
  | 'store'
  | 'apps'
  | 'categories'
  | 'category-detail'
  | 'collections'
  | 'collection-detail'
  | 'reviews'
  | 'review-detail'
  | 'trending'
  | 'feed'
  | 'alternatives'
  | 'rankings'
  | 'submit'
  | 'detail'
  | 'members'
  | 'public-profile'
  | 'github-user'
  | 'about'
  | 'contact'
  | 'help'
  | 'privacy'
  | 'terms'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'reset-password'
  | 'dashboard'
  | 'dashboard-profile'
  | 'dashboard-apps'
  | 'dashboard-collections'
  | 'dashboard-reviews'
  | 'dashboard-reputation'
  | 'dashboard-notifications'
  | 'dashboard-activity'
  | 'dashboard-connections'
  | 'settings'
  | 'settings-profile'
  | 'settings-privacy'
  | 'settings-appearance'
  | 'settings-security'
  | 'my-apps'
  | 'my-collections'
  | 'my-reviews'
  | 'my-achievements'
  | 'not-found';

interface HeaderProps {
  libraryCount: number;
  feedSubscriptionCount?: number;
  isSignedIn: boolean;
  pendingAlertsCount?: number;
  activeView: HeaderActiveView;
  isInspectingRepo?: boolean;
  inspectedRepoLabel?: string | null;
  onNavigate: (path: string) => void;
  onPrefetchRoute?: (path: string) => void;
  onOpenQuickSearch?: () => void;
  onOpenShortcuts?: () => void;
  onOpenRepoModal: () => void;
  onOpenCompare: () => void;
  onOpenLibraryDrawer: () => void;
}

const DESKTOP_NAV_ITEMS: Array<{
  label: string;
  path: string;
  matchViews: HeaderActiveView[];
}> = [
  { label: 'Apps', path: '/apps', matchViews: ['apps', 'alternatives'] },
  { label: 'Categories', path: '/categories', matchViews: ['categories', 'category-detail'] },
  { label: 'Trending', path: '/trending', matchViews: ['trending', 'rankings', 'feed'] },
  { label: 'Collections', path: '/collections', matchViews: ['collections', 'collection-detail'] },
  { label: 'Community', path: '/members', matchViews: ['members', 'public-profile', 'reviews', 'review-detail'] },
];

const TABLET_NAV_ITEMS: Array<{
  label: string;
  path: string;
  matchViews: HeaderActiveView[];
}> = [
  { label: 'Apps', path: '/apps', matchViews: ['apps', 'alternatives'] },
  { label: 'Categories', path: '/categories', matchViews: ['categories', 'category-detail'] },
  { label: 'Feed', path: '/feed', matchViews: ['feed'] },
  { label: 'Members', path: '/members', matchViews: ['members', 'public-profile'] },
];

const ACCOUNT_VIEWS: HeaderActiveView[] = [
  'dashboard',
  'dashboard-profile',
  'dashboard-apps',
  'dashboard-collections',
  'dashboard-reviews',
  'dashboard-reputation',
  'dashboard-notifications',
  'dashboard-activity',
  'dashboard-connections',
  'settings',
  'settings-profile',
  'settings-privacy',
  'settings-appearance',
  'settings-security',
  'my-collections',
  'my-reviews',
  'my-achievements',
];

export default function Header({
  libraryCount,
  feedSubscriptionCount = 0,
  isSignedIn,
  pendingAlertsCount = 0,
  activeView,
  isInspectingRepo = false,
  inspectedRepoLabel = null,
  onNavigate,
  onPrefetchRoute,
  onOpenQuickSearch,
  onOpenShortcuts,
  onOpenRepoModal,
  onOpenCompare,
  onOpenLibraryDrawer,
}: HeaderProps) {
  const { isDark, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const shortcutHint =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
      ? '⌘K'
      : 'Ctrl K';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeView, isInspectingRepo]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleLinkClick = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  const isAccountActive = ACCOUNT_VIEWS.includes(activeView);
  const isLibraryActive = activeView === 'my-apps';

  const mobileDiscoverLinks = [
    { label: 'Home Storefront', path: '/', icon: Home, active: activeView === 'store' },
    { label: 'Software Directory', path: '/apps', icon: LayoutGrid, active: activeView === 'apps' },
    {
      label: 'Categories',
      path: '/categories',
      icon: Layers,
      active: activeView === 'categories' || activeView === 'category-detail',
    },
    {
      label: 'Collections',
      path: '/collections',
      icon: FolderKanban,
      active: activeView === 'collections' || activeView === 'collection-detail',
    },
    { label: 'Trending', path: '/trending', icon: Flame, active: activeView === 'trending' },
    {
      label:
        feedSubscriptionCount > 0
          ? `Feed Reader (${feedSubscriptionCount})`
          : 'Feed Reader',
      path: '/feed',
      icon: Rss,
      active: activeView === 'feed',
    },
    {
      label: 'Community Reviews',
      path: '/reviews',
      icon: MessageSquareText,
      active: activeView === 'reviews' || activeView === 'review-detail',
    },
    {
      label: 'OSS Alternatives',
      path: '/alternatives',
      icon: Replace,
      active: activeView === 'alternatives',
    },
    { label: 'Top 100 Rankings', path: '/rankings', icon: Trophy, active: activeView === 'rankings' },
    { label: 'Submit an App', path: '/submit', icon: PlusCircle, active: activeView === 'submit' },
  ];

  const mobileAccountLinks: Array<{
    label: string;
    path: string;
    icon: typeof Home;
    active: boolean;
    count?: number;
  }> = [
    {
      label: 'My Saved Apps',
      path: '/my-apps',
      icon: Bookmark,
      active: activeView === 'my-apps',
      count: libraryCount,
    },
    {
      label: 'Members Directory',
      path: '/members',
      icon: Users,
      active: activeView === 'members' || activeView === 'public-profile',
    },
    {
      label: isSignedIn ? 'Account Dashboard' : 'Sign In / Register',
      path: isSignedIn ? '/dashboard' : '/login',
      icon: isSignedIn ? UserIcon : LogIn,
      active:
        activeView === 'dashboard' ||
        activeView.startsWith('dashboard-') ||
        activeView === 'login' ||
        activeView === 'register',
      count: isSignedIn ? pendingAlertsCount : undefined,
    },
    {
      label: 'Settings Hub',
      path: '/settings',
      icon: Settings,
      active:
        activeView === 'settings' ||
        activeView === 'settings-profile' ||
        activeView === 'settings-appearance' ||
        activeView === 'settings-security',
    },
    {
      label: 'Privacy Centre',
      path: '/settings/privacy',
      icon: Shield,
      active: activeView === 'settings-privacy',
    },
  ];

  const mobileInfoLinks = [
    { label: 'About GitiHub', path: '/about', icon: Info, active: activeView === 'about' },
    { label: 'Help Centre & FAQ', path: '/help', icon: HelpCircle, active: activeView === 'help' },
  ];

  const bottomNavItems = [
    { label: 'Home', path: '/', icon: Home, active: activeView === 'store' },
    {
      label: 'Apps',
      path: '/apps',
      icon: LayoutGrid,
      active: activeView === 'apps' || activeView === 'trending' || activeView === 'rankings',
    },
    {
      label: 'Categories',
      path: '/categories',
      icon: Layers,
      active:
        activeView === 'categories' ||
        activeView === 'category-detail' ||
        activeView === 'collections' ||
        activeView === 'collection-detail',
    },
    {
      label: isSignedIn ? 'Dashboard' : 'Library',
      path: isSignedIn ? '/dashboard' : '/my-apps',
      icon: isSignedIn ? UserIcon : Bookmark,
      active: isSignedIn ? isAccountActive : isLibraryActive,
      badgeCount: isSignedIn ? pendingAlertsCount : libraryCount,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B0E14]/92 backdrop-blur border-b border-slate-200/80 dark:border-slate-800/80 transition-colors">
        <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand wordmark + focused repository context when inspecting a repo */}
          <div className="flex items-center gap-2.5 min-w-0">
            <a
              href="/"
              onClick={handleLinkClick('/')}
              className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#111318] dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              GitiHub
            </a>
            {isInspectingRepo && inspectedRepoLabel && (
              <div className="hidden sm:flex items-center gap-2 min-w-0">
                <span className="text-slate-300 dark:text-slate-700 select-none" aria-hidden="true">
                  /
                </span>
                <span
                  className="font-mono text-xs sm:text-sm text-slate-600 dark:text-slate-300 truncate max-w-[220px] md:max-w-[340px]"
                  title={inspectedRepoLabel}
                >
                  {inspectedRepoLabel}
                </span>
              </div>
            )}
          </div>

          {/* Zone 2: Clean 5-link editorial primary navigation (hidden while inspecting a repo) */}
          {!isInspectingRepo && (
            <>
              <nav
                aria-label="Primary tablet navigation"
                className="hidden md:flex lg:hidden items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-400"
              >
                {TABLET_NAV_ITEMS.map((item) => {
                  const isActive = item.matchViews.includes(activeView);
                  return (
                    <a
                      key={item.path}
                      href={item.path}
                      onClick={handleLinkClick(item.path)}
                      onMouseEnter={() => onPrefetchRoute?.(item.path)}
                      onFocus={() => onPrefetchRoute?.(item.path)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`py-1 transition-colors whitespace-nowrap shrink-0 underline-offset-[6px] ${
                        isActive
                          ? 'text-[#111318] dark:text-slate-100 underline decoration-2 decoration-[#1D4ED8] dark:decoration-[#60A5FA]'
                          : 'hover:text-[#111318] dark:hover:text-slate-100 hover:underline decoration-slate-300 dark:decoration-slate-600'
                      }`}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>

              <nav
                aria-label="Primary"
                className="hidden lg:flex items-center gap-7 xl:gap-8 text-sm font-medium text-slate-600 dark:text-slate-400"
              >
                {DESKTOP_NAV_ITEMS.map((item) => {
                  const isActive = item.matchViews.includes(activeView);
                  return (
                    <a
                      key={item.path}
                      href={item.path}
                      onClick={handleLinkClick(item.path)}
                      onMouseEnter={() => onPrefetchRoute?.(item.path)}
                      onFocus={() => onPrefetchRoute?.(item.path)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`py-1 transition-colors whitespace-nowrap shrink-0 underline-offset-[6px] ${
                        isActive
                          ? 'text-[#111318] dark:text-slate-100 underline decoration-2 decoration-[#1D4ED8] dark:decoration-[#60A5FA]'
                          : 'hover:text-[#111318] dark:hover:text-slate-100 hover:underline decoration-slate-300 dark:decoration-slate-600'
                      }`}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>
            </>
          )}

          {/* Zone 3: Compact utility triggers + single primary action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isInspectingRepo && (
              <a
                href="/apps"
                onClick={handleLinkClick('/apps')}
                className="inline-flex px-3 h-9 sm:h-10 items-center justify-center gap-1.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Directory</span>
              </a>
            )}

            {onOpenQuickSearch && (
              <button
                type="button"
                onClick={onOpenQuickSearch}
                aria-label={`Open quick search (${shortcutHint})`}
                title={`Quick search (${shortcutHint} or /)`}
                className="h-9 w-9 sm:h-10 sm:w-auto sm:px-3 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400 pr-2">
                  Search...
                </span>
                <kbd className="hidden sm:inline font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  {shortcutHint}
                </kbd>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {!isInspectingRepo && (
              <>
                <a
                  href="/submit"
                  onClick={handleLinkClick('/submit')}
                  onMouseEnter={() => onPrefetchRoute?.('/submit')}
                  onFocus={() => onPrefetchRoute?.('/submit')}
                  aria-current={activeView === 'submit' ? 'page' : undefined}
                  title="Submit an open-source app"
                  className={`hidden md:inline-flex px-2.5 h-10 items-center justify-center gap-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'submit'
                      ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-blue-50/70 dark:bg-blue-950/35'
                      : 'text-slate-700 dark:text-slate-200 hover:text-[#111318] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Submit</span>
                </a>

                <a
                  href={isSignedIn ? '/dashboard' : '/login'}
                  onClick={handleLinkClick(isSignedIn ? '/dashboard' : '/login')}
                  onMouseEnter={() => onPrefetchRoute?.(isSignedIn ? '/dashboard' : '/login')}
                  onFocus={() => onPrefetchRoute?.(isSignedIn ? '/dashboard' : '/login')}
                  aria-current={isAccountActive ? 'page' : undefined}
                  className={`hidden sm:inline-flex px-2.5 h-10 items-center justify-center gap-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isAccountActive || activeView === 'login' || activeView === 'register'
                      ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-blue-50/70 dark:bg-blue-950/35'
                      : 'text-slate-700 dark:text-slate-200 hover:text-[#111318] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  {isSignedIn ? (
                    <>
                      <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Dashboard</span>
                      <SpringCounterBadge
                        count={pendingAlertsCount}
                        format={(n) => `(${n > 9 ? '9+' : n})`}
                        title={`${pendingAlertsCount} pending notification or follow request`}
                        className="ml-0.5 font-mono text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums"
                      />
                    </>
                  ) : (
                    <>
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Sign In</span>
                    </>
                  )}
                </a>
              </>
            )}

            <a
              href="/my-apps"
              onClick={handleLinkClick('/my-apps')}
              onMouseEnter={() => onPrefetchRoute?.('/my-apps')}
              onFocus={() => onPrefetchRoute?.('/my-apps')}
              aria-current={isLibraryActive ? 'page' : undefined}
              className={`px-3 sm:px-3.5 h-9 sm:h-10 inline-flex items-center justify-center gap-1 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                isLibraryActive
                  ? 'bg-[#1D4ED8] text-white dark:bg-[#2563EB] dark:text-white'
                  : 'text-white bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white'
              }`}
            >
              <span>Library</span>
              <SpringCounterBadge
                count={libraryCount}
                format={(n) => `(${n})`}
                className="font-mono text-[11px] sm:text-xs font-semibold tabular-nums"
              />
            </a>

            {!isInspectingRepo && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-drawer"
                className="lg:hidden w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors shrink-0 cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <X className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Menu className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Compact Mobile Fixed Bottom Navigation Bar (< 640px, hidden while inspecting a repository) */}
      {!isInspectingRepo && (
        <nav
          aria-label="Mobile quick navigation"
          className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0E121B]/95 backdrop-blur border-t border-slate-200/90 dark:border-slate-800 pb-safe-mobile"
        >
          <div className="grid grid-cols-4 h-12">
            {bottomNavItems.map((item) => {
              const Icon = item.icon;
              const badgeCount = 'badgeCount' in item ? item.badgeCount : 0;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={handleLinkClick(item.path)}
                  aria-current={item.active ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                    item.active
                      ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    {typeof badgeCount === 'number' && (
                      <SpringCounterBadge
                        count={badgeCount}
                        format={(n) => (n > 99 ? '99+' : String(n))}
                        className="absolute -top-1.5 -right-3.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] text-white font-mono text-[9px] font-semibold leading-none tabular-nums"
                      />
                    )}
                  </span>
                  <span className="truncate max-w-full px-1 leading-none">{item.label}</span>
                </a>
              );
            })}
          </div>
        </nav>
      )}

      {/* Responsive Mobile & Tablet Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className="fixed inset-0 z-50 lg:hidden flex justify-end"
        >
          <div
            className="fixed inset-0 bg-[#0B0E14]/55 backdrop-blur-xs"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <nav
            aria-label="Mobile navigation"
            className="relative z-10 w-[86vw] max-w-[330px] h-full bg-white dark:bg-[#0E121B] border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-y-auto"
          >
            <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
              <a
                href="/"
                onClick={handleLinkClick('/')}
                className="font-display text-base font-bold tracking-tight text-[#111318] dark:text-slate-100"
              >
                GitiHub
              </a>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-11 h-11 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 space-y-6 flex-1 pb-20">
              <div>
                <div className="px-3 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Discover
                </div>
                <div className="space-y-1">
                  {mobileDiscoverLinks.map((item) => {
                    const Icon = item.icon;
                    return (
                      <a
                        key={item.path}
                        href={item.path}
                        onClick={handleLinkClick(item.path)}
                        aria-current={item.active ? 'page' : undefined}
                        className={`min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors ${
                          item.active
                            ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </a>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                <div className="px-3 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Account &amp; Workspace
                </div>
                <div className="space-y-1">
                  {mobileAccountLinks.map((item) => {
                    const Icon = item.icon;
                    return (
                      <a
                        key={item.path}
                        href={item.path}
                        onClick={handleLinkClick(item.path)}
                        aria-current={item.active ? 'page' : undefined}
                        className={`min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between gap-3 transition-colors ${
                          item.active
                            ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {typeof item.count === 'number' && (
                          <SpringCounterBadge
                            count={item.count}
                            className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0"
                          />
                        )}
                      </a>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                <div className="px-3 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Quick Tools &amp; Support
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenRepoModal();
                    }}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-3 transition-colors cursor-pointer text-left"
                  >
                    <FolderGit2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Open Any Repo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenCompare();
                    }}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-3 transition-colors cursor-pointer text-left"
                  >
                    <GitCompareArrows className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Compare Repositories</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenLibraryDrawer();
                    }}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-3 transition-colors cursor-pointer text-left"
                  >
                    <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Quick Library Drawer</span>
                  </button>
                  {onOpenShortcuts && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenShortcuts();
                      }}
                      className="w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-3">
                        <Keyboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Keyboard Shortcuts</span>
                      </span>
                      <kbd className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        ?
                      </kbd>
                    </button>
                  )}
                  {mobileInfoLinks.map((item) => {
                    const Icon = item.icon;
                    return (
                      <a
                        key={item.path}
                        href={item.path}
                        onClick={handleLinkClick(item.path)}
                        aria-current={item.active ? 'page' : undefined}
                        className={`min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors ${
                          item.active
                            ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </a>
                    );
                  })}
                </div>
              </div>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
