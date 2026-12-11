import { useEffect, useMemo } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  label: string;
  keys: string[];
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

export default function KeyboardShortcutsModal({
  open,
  onClose,
}: KeyboardShortcutsModalProps) {
  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const modKey = isMac ? '⌘' : 'Ctrl';

  const groups: ShortcutGroup[] = [
    {
      title: 'Search & Command',
      items: [
        { label: 'Open Quick Search & Command Palette', keys: [modKey, 'K'] },
        { label: 'Focus Search Input', keys: ['/'] },
        { label: 'Open Keyboard Shortcuts Guide', keys: ['?'] },
        { label: 'Close Active Modal or Drawer', keys: ['Esc'] },
      ],
    },
    {
      title: 'Quick Navigation',
      items: [
        { label: 'Go to Home Storefront', keys: ['G', 'H'] },
        { label: 'Go to Software Directory', keys: ['G', 'A'] },
        { label: 'Go to Trending Repositories', keys: ['G', 'T'] },
        { label: 'Go to Software Categories', keys: ['G', 'C'] },
        { label: 'Go to Saved Library', keys: ['G', 'L'] },
      ],
    },
    {
      title: 'Browsing & Views',
      items: [
        { label: 'Toggle Grid / Compact List View', keys: ['V'] },
        { label: 'Navigate Autocomplete Suggestions', keys: ['↑', '↓'] },
        { label: 'Open Highlighted Result', keys: ['↵'] },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#10141E] shadow-2xl shadow-slate-950/20 dark:shadow-black/65 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Keyboard
              className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2
                id="keyboard-shortcuts-title"
                className="font-display text-base font-semibold tracking-tight text-[#111318] dark:text-slate-100"
              >
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Navigate GitiHub without lifting your hands from the keyboard
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 max-h-[70vh] overflow-y-auto space-y-5">
          {groups.map((group) => (
            <div key={group.title}>
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                {group.title}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70 border border-slate-200/80 dark:border-slate-800 rounded-lg overflow-hidden">
                {group.items.map((row) => (
                  <div
                    key={row.label}
                    className="px-3.5 py-2.5 bg-white dark:bg-[#121620] flex items-center justify-between gap-4 text-xs sm:text-sm"
                  >
                    <span className="text-slate-700 dark:text-slate-200">
                      {row.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {row.keys.map((key, idx) => (
                        <span key={`${row.label}-${idx}`} className="inline-flex items-center gap-1">
                          {idx > 0 && row.keys[0] === 'G' && (
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">
                              then
                            </span>
                          )}
                          <kbd className="min-w-[24px] px-1.5 py-0.5 text-center font-mono text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#191F2C] text-[#111318] dark:text-slate-200">
                            {key}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Single-key shortcuts pause while typing in inputs</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
