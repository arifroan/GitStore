import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  Check,
  Columns2,
  Copy,
  ExternalLink,
  Folder,
  FolderPlus,
  GitCompareArrows,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CollectionColor, LibraryCollection, StoreApp } from '../types/store';

interface ActiveQuickMenuState {
  app: StoreApp;
  x: number;
  y: number;
  anchorRect?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

export interface StoreQuickActionsContextValue {
  activeMenuAppId: string | null;
  openQuickMenuAtPoint: (app: StoreApp, x: number, y: number) => void;
  openQuickMenuFromElement: (app: StoreApp, element: HTMLElement) => void;
  closeQuickMenu: () => void;
}

interface StoreQuickActionsProviderProps {
  children: ReactNode;
  collections: LibraryCollection[];
  savedSet: Set<string>;
  savedCollectionByRepo: Record<string, string | null>;
  comparedSet: Set<string>;
  compareCount: number;
  onSaveToCollection: (app: StoreApp, collectionId: string | null) => void;
  onCreateCollectionAndAdd: (
    app: StoreApp,
    name: string,
    color?: CollectionColor
  ) => void;
  onRemoveFromLibrary: (app: StoreApp) => void;
  onToggleCompare: (app: StoreApp) => void;
  onOpenInCompare: (app: StoreApp) => void;
}

const StoreQuickActionsContext = createContext<StoreQuickActionsContextValue | null>(
  null
);

const COLLECTION_DOT_CLASSES: Record<CollectionColor, string> = {
  blue: 'bg-blue-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  violet: 'bg-violet-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-500',
};

const QUICK_COLOR_OPTIONS: CollectionColor[] = [
  'blue',
  'emerald',
  'amber',
  'violet',
  'rose',
  'slate',
];

export function useStoreQuickActions(): StoreQuickActionsContextValue | null {
  return useContext(StoreQuickActionsContext);
}

export function StoreQuickActionsProvider({
  children,
  collections,
  savedSet,
  savedCollectionByRepo,
  comparedSet,
  compareCount,
  onSaveToCollection,
  onCreateCollectionAndAdd,
  onRemoveFromLibrary,
  onToggleCompare,
  onOpenInCompare,
}: StoreQuickActionsProviderProps) {
  const [activeMenu, setActiveMenu] = useState<ActiveQuickMenuState | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionColor, setNewCollectionColor] = useState<CollectionColor>('blue');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const closeQuickMenu = useCallback(() => {
    setActiveMenu(null);
    setPosition(null);
    setCreatingCollection(false);
    setNewCollectionName('');
    setNewCollectionColor('blue');
  }, []);

  const openQuickMenuAtPoint = useCallback((app: StoreApp, x: number, y: number) => {
    setCreatingCollection(false);
    setNewCollectionName('');
    setNewCollectionColor('blue');
    setActiveMenu({ app, x, y });
  }, []);

  const openQuickMenuFromElement = useCallback(
    (app: StoreApp, element: HTMLElement) => {
      if (activeMenu?.app.id === app.id && activeMenu.anchorRect) {
        closeQuickMenu();
        return;
      }
      const rect = element.getBoundingClientRect();
      setCreatingCollection(false);
      setNewCollectionName('');
      setNewCollectionColor('blue');
      setActiveMenu({
        app,
        x: rect.right,
        y: rect.bottom + 6,
        anchorRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        },
      });
    },
    [activeMenu, closeQuickMenu]
  );

  // Measure and clamp floating menu inside viewport bounds
  useLayoutEffect(() => {
    if (!activeMenu || !menuRef.current) return;
    const menuRect = menuRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    let left = activeMenu.anchorRect
      ? activeMenu.anchorRect.right - menuRect.width
      : activeMenu.x;
    let top = activeMenu.anchorRect
      ? activeMenu.anchorRect.bottom + 6
      : activeMenu.y;

    if (left + menuRect.width > vw - margin) {
      left = vw - menuRect.width - margin;
    }
    if (left < margin) {
      left = margin;
    }

    if (top + menuRect.height > vh - margin) {
      if (activeMenu.anchorRect) {
        top = activeMenu.anchorRect.top - menuRect.height - 6;
      } else {
        top = activeMenu.y - menuRect.height;
      }
    }
    if (top < margin) {
      top = margin;
    }

    setPosition({ left, top });
  }, [activeMenu, creatingCollection, collections.length]);

  // Close menu on outside click, Escape, scroll, or window resize
  useEffect(() => {
    if (!activeMenu) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-quick-menu-trigger="true"]')) {
        return;
      }
      if (menuRef.current && target instanceof Node && !menuRef.current.contains(target)) {
        closeQuickMenu();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeQuickMenu();
      }
    };
    const handleScroll = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      closeQuickMenu();
    };
    const handleResize = () => {
      closeQuickMenu();
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [activeMenu, closeQuickMenu]);

  const contextValue = useMemo<StoreQuickActionsContextValue>(
    () => ({
      activeMenuAppId: activeMenu?.app.id ?? null,
      openQuickMenuAtPoint,
      openQuickMenuFromElement,
      closeQuickMenu,
    }),
    [activeMenu?.app.id, openQuickMenuAtPoint, openQuickMenuFromElement, closeQuickMenu]
  );

  const activeApp = activeMenu?.app ?? null;
  const activeFullName = activeApp ? `${activeApp.owner}/${activeApp.repo}` : '';
  const activeIsSaved = activeApp ? savedSet.has(activeFullName) : false;
  const activeCollectionId = activeApp
    ? (savedCollectionByRepo[activeFullName] ?? null)
    : null;
  const activeIsCompared = activeApp ? comparedSet.has(activeApp.id) : false;
  const activeCollectionName = activeCollectionId
    ? collections.find((c) => c.id === activeCollectionId)?.name ?? null
    : null;

  const handleCopyRepoUrl = async () => {
    if (!activeApp) return;
    const url = `https://github.com/${encodeURIComponent(activeApp.owner)}/${encodeURIComponent(activeApp.repo)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Copied link to ${activeFullName}`);
    } catch {
      showToast('Clipboard access blocked');
    }
    closeQuickMenu();
  };

  const handleSubmitNewCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    const trimmed = newCollectionName.trim();
    if (!trimmed) return;
    onCreateCollectionAndAdd(activeApp, trimmed, newCollectionColor);
    showToast(`Added ${activeApp.repo} to "${trimmed}"`);
    closeQuickMenu();
  };

  return (
    <StoreQuickActionsContext.Provider value={contextValue}>
      {children}

      {activeMenu &&
        activeApp &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Quick actions for ${activeFullName}`}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: 'fixed',
              left: position ? `${position.left}px` : `${activeMenu.x}px`,
              top: position ? `${position.top}px` : `${activeMenu.y}px`,
              visibility: position ? 'visible' : 'hidden',
            }}
            className="z-50 w-[268px] rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#141925] shadow-xl text-[#111318] dark:text-slate-100 overflow-hidden"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0F131D] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                  {activeFullName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {activeIsSaved
                    ? activeCollectionName
                      ? `In collection: ${activeCollectionName}`
                      : 'Saved in Library'
                    : 'Quick actions'}
                </div>
              </div>
              <button
                type="button"
                onClick={closeQuickMenu}
                aria-label="Close quick actions menu"
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Section 1: Comparison Tray */}
            <div className="p-1.5 border-b border-slate-100 dark:border-slate-800">
              <div className="px-2 pt-1 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Comparison Tray
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleCompare(activeApp);
                  showToast(
                    activeIsCompared
                      ? `Removed ${activeApp.repo} from comparison tray`
                      : `Added ${activeApp.repo} to comparison tray`
                  );
                  closeQuickMenu();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs text-[#111318] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <GitCompareArrows className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                  <span className="truncate">
                    {activeIsCompared ? 'Remove from Comparison Tray' : 'Add to Comparison Tray'}
                  </span>
                </span>
                {activeIsCompared && (
                  <Check className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenInCompare(activeApp);
                  closeQuickMenu();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-[#111318] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <Columns2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="truncate">
                  {compareCount > 0 && !activeIsCompared
                    ? 'Compare Side-by-Side Now'
                    : 'Open in Comparison View'}
                </span>
              </button>
            </div>

            {/* Section 2: Direct Collection Assignment */}
            <div className="p-1.5 border-b border-slate-100 dark:border-slate-800">
              <div className="px-2 pt-1 pb-1 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Add to Collection</span>
                {collections.length > 0 && (
                  <span className="font-mono tabular-nums">{collections.length}</span>
                )}
              </div>

              <div className="max-h-[168px] overflow-y-auto space-y-0.5">
                {collections.map((col) => {
                  const isAssigned = activeIsSaved && activeCollectionId === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (isAssigned) {
                          onSaveToCollection(activeApp, null);
                          showToast(`Moved ${activeApp.repo} out of "${col.name}"`);
                        } else {
                          onSaveToCollection(activeApp, col.id);
                          showToast(`Added ${activeApp.repo} to "${col.name}"`);
                        }
                        closeQuickMenu();
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                        isAssigned
                          ? 'bg-[#EFF4FF] dark:bg-[#192338] text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                          : 'text-[#111318] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            COLLECTION_DOT_CLASSES[col.color] ?? 'bg-blue-500'
                          }`}
                          aria-hidden="true"
                        />
                        <Folder className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                        <span className="truncate">{col.name}</span>
                      </span>
                      {isAssigned && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}

                {/* Save to general Library (Uncategorized) */}
                {(!activeIsSaved || activeCollectionId !== null) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSaveToCollection(activeApp, null);
                      showToast(
                        activeIsSaved
                          ? `Moved ${activeApp.repo} to Uncategorized Library`
                          : `Saved ${activeApp.repo} to Library`
                      );
                      closeQuickMenu();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                    <span className="truncate">
                      {activeIsSaved ? 'Move to Uncategorized' : 'Save to Library (No Collection)'}
                    </span>
                  </button>
                )}
              </div>

              {/* Inline Create Collection Form */}
              {creatingCollection ? (
                <form
                  onSubmit={handleSubmitNewCollection}
                  className="mt-1.5 p-2 rounded-lg bg-[#F8F9FB] dark:bg-[#0F131D] border border-slate-200 dark:border-slate-700/80 space-y-2"
                >
                  <input
                    type="text"
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    placeholder="Collection name..."
                    maxLength={40}
                    autoFocus
                    className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#141925] border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {QUICK_COLOR_OPTIONS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setNewCollectionColor(color)}
                          aria-label={`Select ${color} collection color`}
                          className={`w-4 h-4 rounded-full ${COLLECTION_DOT_CLASSES[color]} cursor-pointer transition-transform ${
                            newCollectionColor === color
                              ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-slate-100 dark:ring-offset-[#0F131D] scale-110'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingCollection(false);
                          setNewCollectionName('');
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!newCollectionName.trim()}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setCreatingCollection(true)}
                  className="mt-0.5 w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>New collection &amp; add...</span>
                </button>
              )}
            </div>

            {/* Section 3: Utility & Removal */}
            <div className="p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCopyRepoUrl()}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                <span>Copy GitHub URL</span>
              </button>

              <a
                role="menuitem"
                href={`https://github.com/${encodeURIComponent(activeApp.owner)}/${encodeURIComponent(activeApp.repo)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={closeQuickMenu}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                <span>Open on GitHub</span>
              </a>

              {activeIsSaved && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onRemoveFromLibrary(activeApp);
                    showToast(`Removed ${activeApp.repo} from Library`);
                    closeQuickMenu();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Remove from Library</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Subtle Toast Confirmation */}
      {toastMessage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] shadow-lg text-xs font-medium max-w-xs"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-700 shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </div>,
          document.body
        )}
    </StoreQuickActionsContext.Provider>
  );
}
