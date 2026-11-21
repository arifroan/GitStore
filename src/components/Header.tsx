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
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
      <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="font-display text-xl font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 cursor-pointer"
        >
          GitShelf
        </button>

        {/* Zone 2: 5 clean single-line text navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => {
              if (activeView !== 'store') onGoHome();
              else window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="hover:text-[#111318] hover:underline underline-offset-4 decoration-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Discover
          </button>
          <button
            type="button"
            onClick={() => onJumpToSection('catalog')}
            className="hover:text-[#111318] hover:underline underline-offset-4 decoration-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => onJumpToSection('releases')}
            className="hover:text-[#111318] hover:underline underline-offset-4 decoration-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Releases
          </button>
          <button
            type="button"
            onClick={onOpenRepoModal}
            className="hover:text-[#111318] hover:underline underline-offset-4 decoration-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Repo
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="hover:text-[#111318] hover:underline underline-offset-4 decoration-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSignedIn ? 'Account' : 'Sign In'}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenLibrary}
            className="px-4 py-2 text-sm font-medium text-white bg-[#111318] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            Library{libraryCount > 0 ? ` (${libraryCount})` : ''}
          </button>
        </div>
      </div>
    </header>
  );
}
