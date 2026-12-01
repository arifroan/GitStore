import { useEffect, useState, type MouseEvent } from 'react';
import {
  Bookmark,
  Compass,
  Flame,
  FolderGit2,
  GitCompareArrows,
  Home,
  LayoutGrid,
  Menu,
  Moon,
  Replace,
  Shield,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { isPlainLeftClick } from '../lib/profileRoutes';

export type HeaderActiveView =
  | 'store'
  | 'trending'
  | 'catalog'
  | 'alternatives'
  | 'rankings'
  | 'detail'
  | 'library'
  | 'profile'
  | 'settings-profile'
  | 'settings-privacy'
  | 'members'
  | 'public-profile';

interface HeaderProps {
  libraryCount: number;
  isSignedIn: boolean;
  activeView: HeaderActiveView;
  onNavigate: (path: string) => void;
  onOpenRepoModal: () => void;
  onOpenCompare: () => void;
  onOpenLibraryDrawer: () => void;
}

const DESKTOP_NAV_ITEMS: Array<{
  label: string;
  path: string;
  matchViews: HeaderActiveView[];
}> = [
  { label: 'Trending', path: '/trending', matchViews: ['trending'] },
  { label: 'Explore', path: '/catalog', matchViews: ['catalog', 'alternatives'] },
  { label: 'Top 100', path: '/rankings', matchViews: ['rankings'] },
  { label: 'Members', path: '/members', matchViews: ['members', 'public-profile'] },
  {
    label: 'Profile',
    path: '/profile',
    matchViews: ['profile', 'settings-profile', 'settings-privacy'],
  },
];

export default function Header({
  libraryCount,
  isSignedIn,
  activeView,
  onNavigate,
  onOpenRepoModal,
  onOpenCompare,
  onOpenLibraryDrawer,
}: HeaderProps) {
  const { isDark, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Close mobile drawer when route changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeView]);

  // Lock body scroll and close on Escape while mobile drawer is open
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

  const mobileDiscoverLinks: Array<{
    label: string;
    path: string;
    icon: typeof Home;
    active: boolean;
  }> = [
    { label: 'Home Storefront', path: '/', icon: Home, active: activeView === 'store' },
    { label: 'Trending', path: '/trending', icon: Flame, active: activeView === 'trending' },
    { label: 'Explore & Categories', path: '/catalog', icon: LayoutGrid, active: activeView === 'catalog' },
    {
      label: 'OSS Alternatives',
      path: '/alternatives',
      icon: Replace,
      active: activeView === 'alternatives',
    },
    { label: 'Top 100 Rankings', path: '/rankings', icon: Trophy, active: activeView === 'rankings' },
  ];

  const mobileAccountLinks: Array<{
    label: string;
    path: string;
    icon: typeof Home;
    active: boolean;
    meta?: string;
  }> = [
    {
      label: 'Library Workspace',
      path: '/library',
      icon: Bookmark,
      active: activeView === 'library',
      meta: libraryCount > 0 ? String(libraryCount) : undefined,
    },
    {
      label: 'Members Directory',
      path: '/members',
      icon: Users,
      active: activeView === 'members' || activeView === 'public-profile',
    },
    {
      label: isSignedIn ? 'Account Dashboard' : 'Profile & Sign In',
      path: '/profile',
      icon: UserIcon,
      active: activeView === 'profile' || activeView === 'settings-profile',
    },
    {
      label: 'Privacy Centre',
      path: '/settings/privacy',
      icon: Shield,
      active: activeView === 'settings-privacy',
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B0E14]/92 backdrop-blur border-b border-slate-200/80 dark:border-slate-800/80 transition-colors">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <a
            href="/"
            onClick={handleLinkClick('/')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#111318] dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            GitiStore/GitiHub
          </a>

          {/* Zone 2: 5 clean single-line text navigation links (Desktop lg+) */}
          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            {DESKTOP_NAV_ITEMS.map((item) => {
              const isActive = item.matchViews.includes(activeView);
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={handleLinkClick(item.path)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`transition-colors whitespace-nowrap shrink-0 underline-offset-4 ${
                    isActive
                      ? 'text-[#111318] dark:text-slate-100 underline decoration-[#1D4ED8] dark:decoration-[#60A5FA]'
                      : 'hover:text-[#111318] dark:hover:text-slate-100 hover:underline decoration-slate-300 dark:decoration-slate-600'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Theme toggle + Primary Library action + Mobile Menu trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-11 h-11 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition-colors shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <a
              href="/library"
              onClick={handleLinkClick('/library')}
              aria-current={activeView === 'library' ? 'page' : undefined}
              className={`px-3.5 sm:px-4 h-11 sm:h-10 inline-flex items-center justify-center text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeView === 'library'
                  ? 'bg-[#1D4ED8] text-white dark:bg-[#2563EB] dark:text-white'
                  : 'text-white bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white'
              }`}
            >
              Library{libraryCount > 0 ? ` (${libraryCount})` : ''}
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="lg:hidden w-11 h-11 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors shrink-0 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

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
            className="relative z-10 w-[86vw] max-w-[320px] h-full bg-white dark:bg-[#0E121B] border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-y-auto"
          >
            <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
              <a
                href="/"
                onClick={handleLinkClick('/')}
                className="font-display text-base font-bold tracking-tight text-[#111318] dark:text-slate-100"
              >
                GitiStore/GitiHub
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

            <div className="p-4 space-y-6 flex-1">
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
                  Workspace & Identity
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
                        {item.meta && (
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {item.meta}
                          </span>
                        )}
                      </a>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                <div className="px-3 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Quick Tools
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
                </div>
              </div>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
