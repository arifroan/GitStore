import type { MouseEvent } from 'react';
import { isPlainLeftClick } from '../lib/profileRoutes';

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
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
          {/* Column 1: Brand */}
          <div className="space-y-2.5">
            <a
              href="/"
              onClick={handleLink('/')}
              className="inline-block font-display text-base font-bold tracking-tight text-[#111318] dark:text-slate-100"
            >
              GitiStore/GitiHub
            </a>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xs">
              Open-source software discovery and repository storefront powered by the GitHub REST API.
            </p>
          </div>

          {/* Column 2: Discover */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">
              Discover
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href="/"
                  onClick={handleLink('/')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Home Storefront
                </a>
              </li>
              <li>
                <a
                  href="/trending"
                  onClick={handleLink('/trending')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Trending Repositories
                </a>
              </li>
              <li>
                <a
                  href="/catalog"
                  onClick={handleLink('/catalog')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Explore & Categories
                </a>
              </li>
              <li>
                <a
                  href="/alternatives"
                  onClick={handleLink('/alternatives')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Open-Source Alternatives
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

          {/* Column 3: Community & Identity */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">
              Community
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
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
                <a
                  href="/profile"
                  onClick={handleLink('/profile')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  {isSignedIn && userDisplayLabel ? userDisplayLabel : 'Account Dashboard'}
                </a>
              </li>
              <li>
                <a
                  href="/settings/profile"
                  onClick={handleLink('/settings/profile')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
                >
                  Profile Editor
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
            </ul>
          </div>

          {/* Column 4: Workspace & Tools */}
          <div>
            <h2 className="text-xs font-semibold text-[#111318] dark:text-slate-100">
              Workspace
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href="/library"
                  onClick={handleLink('/library')}
                  className="inline-block py-0.5 hover:text-[#111318] dark:hover:text-slate-100 transition-colors tabular-nums"
                >
                  Library Workspace ({libraryCount})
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
        </div>

        <div className="mt-8 pt-6 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>GitiStore/GitiHub · Built for open-source software discovery.</span>
          <span className="font-mono text-[11px] tabular-nums">
            {libraryCount} {libraryCount === 1 ? 'saved repository' : 'saved repositories'} in library
          </span>
        </div>
      </div>
    </footer>
  );
}
