import { GitCompareArrows, X } from 'lucide-react';
import type { StoreApp } from '../types/store';

interface CompareBarProps {
  repos: StoreApp[];
  onRemove: (index: 0 | 1) => void;
  onClear: () => void;
  onOpenCompare: () => void;
}

export default function CompareBar({
  repos,
  onRemove,
  onClear,
  onOpenCompare,
}: CompareBarProps) {
  if (repos.length === 0) return null;

  const first = repos[0];
  const second = repos[1] ?? null;

  return (
    <div
      role="region"
      aria-label="Repository comparison tray"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-[740px]"
    >
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white/95 dark:bg-[#121620]/95 backdrop-blur-md shadow-lg px-3.5 py-2.5">
        {/* Selected slots */}
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <div className="hidden sm:flex items-center justify-center w-8 h-8 rounded-lg bg-[#1D4ED8]/10 dark:bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0">
            <GitCompareArrows className="w-4 h-4" />
          </div>

          <div className="flex items-center gap-2 min-w-0 flex-1">
            {/* Slot 1 */}
            <div className="flex items-center gap-1.5 min-w-0 max-w-[46%] rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] px-2.5 py-1.5">
              <span className="font-mono text-xs text-[#111318] dark:text-slate-100 truncate">
                {first.owner}/{first.repo}
              </span>
              <button
                type="button"
                onClick={() => onRemove(0)}
                aria-label={`Remove ${first.owner}/${first.repo} from comparison`}
                className="text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
              vs
            </span>

            {/* Slot 2 */}
            {second ? (
              <div className="flex items-center gap-1.5 min-w-0 max-w-[46%] rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] px-2.5 py-1.5">
                <span className="font-mono text-xs text-[#111318] dark:text-slate-100 truncate">
                  {second.owner}/{second.repo}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(1)}
                  aria-label={`Remove ${second.owner}/${second.repo} from comparison`}
                  className="text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Select 1 more repository
              </span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClear}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onOpenCompare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>Compare ({repos.length}/2)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
