import { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  RefreshCw,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LibraryItem } from '../types/store';
import {
  buildBatchCloneScript,
  formatCompactNumber,
  getSourceZipUrl,
} from '../lib/githubApi';

interface LibraryDrawerProps {
  open: boolean;
  items: LibraryItem[];
  user: User | null;
  githubUsername: string | null;
  syncStatus: 'local' | 'syncing' | 'synced' | 'unverified' | 'error';
  syncError: string | null;
  verificationSent: boolean;
  authLoading: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onSendVerification: () => void;
  onRefreshAuth: () => void;
  onRemove: (fullName: string) => void;
  onClearAll: () => void;
  onInspect: (owner: string, repo: string) => void;
}

export default function LibraryDrawer({
  open,
  items,
  user,
  githubUsername,
  syncStatus,
  syncError,
  verificationSent,
  authLoading,
  onClose,
  onOpenAuth,
  onSignOut,
  onSendVerification,
  onRefreshAuth,
  onRemove,
  onClearAll,
  onInspect,
}: LibraryDrawerProps) {
  const [copiedScript, setCopiedScript] = useState(false);

  if (!open) return null;

  const handleCopyBatchCommands = async () => {
    const script = buildBatchCloneScript(items);
    try {
      await navigator.clipboard.writeText(script);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadBatchScript = () => {
    const script = buildBatchCloneScript(items);
    const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'gitistore-install.sh';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#121620] h-full border-l border-slate-200 dark:border-slate-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="library-drawer-title"
              className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100 truncate"
            >
              {githubUsername ? `@${githubUsername}'s Library` : 'Download Library'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {items.length} {items.length === 1 ? 'repository' : 'repositories'} saved
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account & Cross-Device Cloud Sync Bar */}
        <div className="px-6 py-4 bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800">
          {user ? (
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={githubUsername ? `@${githubUsername}` : user.displayName || 'Account avatar'}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111318] dark:text-slate-100 truncate">
                      {user.displayName || (githubUsername ? `@${githubUsername}` : user.email) || 'Signed-in account'}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {githubUsername && (
                        <>
                          <a
                            href={`https://github.com/${encodeURIComponent(githubUsername)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 truncate"
                          >
                            @{githubUsername}
                          </a>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="truncate">
                        {syncStatus === 'synced'
                          ? 'Synced across devices'
                          : syncStatus === 'syncing'
                            ? 'Syncing with cloud...'
                            : syncStatus === 'unverified'
                              ? 'Verify email to enable cloud sync'
                              : 'Cloud sync error'}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              </div>

              {syncStatus === 'unverified' && (
                <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    disabled={authLoading || verificationSent}
                    onClick={onSendVerification}
                    className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 disabled:opacity-60 cursor-pointer"
                  >
                    {verificationSent ? 'Verification email sent' : 'Send verification email'}
                  </button>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onRefreshAuth}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh status</span>
                  </button>
                </div>
              )}

              {syncError && (
                <p role="alert" className="mt-2.5 text-xs text-red-600 dark:text-red-400 leading-relaxed">
                  {syncError}
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#111318] dark:text-slate-100">
                  <Cloud className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                  <span>Cross-device sync</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sign in with GitHub to sync your saved repos.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3.5 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}
        </div>

        {/* Saved list */}
        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
                Your library is empty
              </p>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                Save any repository from the catalog or live GitHub search to download archives or export a single batch install script.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.fullName} className="py-4 first:pt-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onInspect(item.owner, item.repo);
                        onClose();
                      }}
                      className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate block text-left cursor-pointer"
                    >
                      {item.name}
                    </button>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.fullName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(item.fullName)}
                    aria-label={`Remove ${item.name}`}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{item.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatCompactNumber(item.stars)} stars</span>
                </div>

                <div className="mt-3 flex items-center gap-3 text-xs font-medium">
                  <a
                    href={getSourceZipUrl(item.owner, item.repo, item.defaultBranch)}
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download ZIP</span>
                  </a>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <a
                    href={`https://github.com/${encodeURIComponent(item.owner)}/${encodeURIComponent(item.repo)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 whitespace-nowrap"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer batch actions */}
        {items.length > 0 && (
          <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] space-y-3">
            <button
              type="button"
              onClick={handleDownloadBatchScript}
              className="w-full py-2.5 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Batch Clone Script (.sh)</span>
            </button>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleCopyBatchCommands}
                className="flex-1 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedScript ? 'Copied Script' : 'Copy Shell Script'}</span>
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="py-2 px-3 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                Clear All
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
