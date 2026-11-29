import { Bookmark, Wifi, WifiOff, X } from 'lucide-react';
import type { NetworkToastState } from '../hooks/useNetworkStatus';

interface OfflineStatusBarProps {
  isOffline: boolean;
  onOpenLibrary?: () => void;
}

export function OfflineStatusBar({ isOffline, onOpenLibrary }: OfflineStatusBarProps) {
  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sm:sticky sm:top-16 z-30 border-b border-amber-200/80 dark:border-amber-900/50 bg-amber-50/95 dark:bg-[#19150E]/95 backdrop-blur-sm"
    >
      <div className="max-w-[1280px] mx-auto px-6 py-2 flex items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 min-w-0 text-amber-950 dark:text-amber-200">
          <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <span className="font-semibold whitespace-nowrap shrink-0">Working offline</span>
          <span className="hidden sm:inline text-amber-700/60 dark:text-amber-400/50" aria-hidden="true">
            ·
          </span>
          <span className="truncate text-amber-900/85 dark:text-amber-200/80">
            Live search and repository navigation are paused until your connection returns.
          </span>
        </div>

        {onOpenLibrary && (
          <button
            type="button"
            onClick={onOpenLibrary}
            className="inline-flex items-center gap-1.5 font-medium text-amber-950 dark:text-amber-200 hover:text-amber-700 dark:hover:text-amber-100 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Saved Library</span>
          </button>
        )}
      </div>
    </div>
  );
}

interface NetworkToastProps {
  toast: NetworkToastState | null;
  onDismiss: () => void;
  offsetForBottomBar?: boolean;
}

export function NetworkToast({
  toast,
  onDismiss,
  offsetForBottomBar = false,
}: NetworkToastProps) {
  if (!toast) return null;

  const isOfflineToast = toast.kind === 'offline';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed right-4 sm:right-6 z-[60] w-[calc(100vw-2rem)] sm:w-[360px] transition-all duration-200 motion-reduce:transition-none ${
        offsetForBottomBar ? 'bottom-20 sm:bottom-24' : 'bottom-5'
      }`}
    >
      <div
        className={`rounded-xl border bg-white dark:bg-[#121620] px-4 py-3 shadow-lg shadow-slate-900/10 dark:shadow-black/50 flex items-start gap-3 ${
          isOfflineToast
            ? 'border-amber-200 dark:border-amber-800/70'
            : 'border-emerald-200 dark:border-emerald-800/70'
        }`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
            isOfflineToast
              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
          }`}
          aria-hidden="true"
        >
          {isOfflineToast ? (
            <WifiOff className="w-4 h-4" />
          ) : (
            <Wifi className="w-4 h-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#111318] dark:text-slate-100 leading-tight">
            {toast.title}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-snug">
            {toast.message}
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss network status notification"
          className="w-7 h-7 -mr-1 -mt-0.5 inline-flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
