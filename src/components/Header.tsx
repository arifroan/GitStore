import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

interface HeaderProps {
  libraryCount: number;
  isSignedIn: boolean;
  activeView: 'store' | 'detail';
  onGoHome: () => void;
  onJumpToSection: (sectionId: string) => void;
  onOpenRepoModal: () => void;
  onOpenAuth: () => void;
  onOpenLibrary: () => void;
}

export default function Header({
  libraryCount,
  isSignedIn,
  activeView,
  onGoHome,
  onJumpToSection,
  onOpenRepoModal,
  onOpenAuth,
  onOpenLibrary,
}: HeaderProps) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B0E14]/90 backdrop-blur border-b border-slate-200/80 dark:border-slate-800/80 transition-colors">
      <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="font-display text-xl font-bold tracking-tight text-[#111318] dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          GitiStore/GitiHub
        </button>

        {/* Zone 2: 5 clean single-line text navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400"
        >
          <button
            type="button"
            onClick={() => {
              if (activeView !== 'store') onGoHome();
              else window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="hover:text-[#111318] dark:hover:text-slate-100 hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Discover
          </button>
          <button
            type="button"
            onClick={() => onJumpToSection('catalog')}
            className="hover:text-[#111318] dark:hover:text-slate-100 hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => onJumpToSection('rankings')}
            className="hover:text-[#111318] dark:hover:text-slate-100 hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Top 100
          </button>
          <button
            type="button"
            onClick={onOpenRepoModal}
            className="hover:text-[#111318] dark:hover:text-slate-100 hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Repo
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="hover:text-[#111318] dark:hover:text-slate-100 hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSignedIn ? 'Account' : 'Sign In'}
          </button>
        </nav>

        {/* Zone 3: Theme toggle + Primary Library action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:text-[#111318] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition-colors shrink-0 cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenLibrary}
            className="px-4 py-2 text-sm font-medium text-white bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            Library{libraryCount > 0 ? ` (${libraryCount})` : ''}
          </button>
        </div>
      </div>
    </header>
  );
}
