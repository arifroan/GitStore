import type { MouseEvent } from 'react';
import { isPlainLeftClick } from '../lib/profileRoutes';
import SpringCounterBadge from './SpringCounterBadge';

interface FooterProps {
  libraryCount: number;
  isSignedIn: boolean;
  userDisplayLabel: string | null;
  onNavigate: (path: string) => void;
  onOpenCompare: () => void;
  onOpenRepoModal: () => void;
  onExternalClick: (e: MouseEvent<HTMLAnchorElement>, label: string) => void;
}

export default function Footer({
  libraryCount,
  isSignedIn,
  userDisplayLabel,
  onNavigate,
  onOpenCompare,
  onOpenRepoModal,
  onExternalClick,
}: FooterProps) {
  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <footer className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]">
      <div className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-10 sm:pt-12 pb-24 sm:pb-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-8">
          {/* Column 1: Brand */}
          <div className="space-y-2.5 sm:col-span-2 lg:col-span-1">
            <a
              href="/"
              onClick={handleLink('/')}
              className="inline-block font-display text-base font-bold tracking-tight text-[#111318] dark:text-slate-100"
            >
              GitiHub
            </a>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xs">
              Open-source software discovery and repository storefront powered directly by GitHub
              Releases.
            </p>
          </div>

          {/* Column 2: Discover */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">Discover</h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href="/apps"
                  onClick={handleLink('/apps')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Software Directory
                </a>
              </li>
              <li>
                <a
                  href="/categories"
                  onClick={handleLink('/categories')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Categories
                </a>
              </li>
              <li>
                <a
                  href="/collections"
                  onClick={handleLink('/collections')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Collections
                </a>
              </li>
              <li>
                <a
                  href="/trending"
                  onClick={handleLink('/trending')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Trending Now
                </a>
              </li>
              <li>
                <a
                  href="/feed"
                  onClick={handleLink('/feed')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Trending Feed Reader
                </a>
              </li>
              <li>
                <a
                  href="/alternatives"
                  onClick={handleLink('/alternatives')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  OSS Alternatives
                </a>
              </li>
              <li>
                <a
                  href="/rankings"
                  onClick={handleLink('/rankings')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Top 100 Rankings
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Community */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">Community</h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href="/submit"
                  onClick={handleLink('/submit')}
                  className="inline-block py-0.5 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                >
                  Submit an App
                </a>
              </li>
              <li>
                <a
                  href="/reviews"
                  onClick={handleLink('/reviews')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Community Reviews
                </a>
              </li>
              <li>
                <a
                  href="/members"
                  onClick={handleLink('/members')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Members Directory
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenCompare}
                  className="py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
                >
                  Compare Repositories
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenRepoModal}
                  className="py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
                >
                  Open Any Repo
                </button>
              </li>
              <li>
                <a
                  href="https://github.com/explore"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => onExternalClick(e, 'GitHub Explore')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  GitHub Explore
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Account */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">Account</h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href={isSignedIn ? '/dashboard' : '/login'}
                  onClick={handleLink(isSignedIn ? '/dashboard' : '/login')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  {isSignedIn && userDisplayLabel ? userDisplayLabel : 'Sign In / Dashboard'}
                </a>
              </li>
              <li>
                <a
                  href="/my-apps"
                  onClick={handleLink('/my-apps')}
                  className="inline-flex items-center gap-1 py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors tabular-nums"
                >
                  <span>My Saved Apps</span>
                  <SpringCounterBadge
                    count={libraryCount}
                    hideWhenZero={false}
                    format={(n) => `(${n})`}
                    className="font-mono tabular-nums"
                  />
                </a>
              </li>
              <li>
                <a
                  href="/settings"
                  onClick={handleLink('/settings')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Settings Hub
                </a>
              </li>
              <li>
                <a
                  href="/settings/privacy"
                  onClick={handleLink('/settings/privacy')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Privacy Centre
                </a>
              </li>
              <li>
                <a
                  href="/settings/appearance"
                  onClick={handleLink('/settings/appearance')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Appearance
                </a>
              </li>
            </ul>
          </div>

          {/* Column 5: Company & Legal */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">
              Company &amp; Legal
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href="/about"
                  onClick={handleLink('/about')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  About GitiHub
                </a>
              </li>
              <li>
                <a
                  href="/help"
                  onClick={handleLink('/help')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Help Centre &amp; FAQ
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  onClick={handleLink('/contact')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Contact Support
                </a>
              </li>
              <li>
                <a
                  href="/privacy"
                  onClick={handleLink('/privacy')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Privacy Policy
                </a>
              </li>
              <li>
                <a
                  href="/terms"
                  onClick={handleLink('/terms')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Terms of Service
                </a>
              </li>
              <li>
                <a
                  href="https://adssettings.google.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => onExternalClick(e, 'Google Ads Settings')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Ad Preferences
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            GitiHub is an independent open-source directory and is not affiliated with GitHub, Inc.
          </span>
          <span className="font-mono text-[11px] tabular-nums shrink-0">
            {libraryCount} {libraryCount === 1 ? 'saved repository' : 'saved repositories'} in
            library
          </span>
        </div>
      </div>
    </footer>
  );
}
