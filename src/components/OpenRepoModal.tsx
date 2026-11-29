import React, { useState } from 'react';
import { ArrowRight, WifiOff, X } from 'lucide-react';
import { QUICK_LOOKUP_EXAMPLES } from '../data/curatedApps';
import { parseRepoInput } from '../lib/githubApi';

interface OpenRepoModalProps {
  open: boolean;
  onClose: () => void;
  onOpenRepo: (owner: string, repo: string) => void;
  isOffline?: boolean;
  onOfflineBlocked?: (message?: string) => void;
}

export default function OpenRepoModal({
  open,
  onClose,
  onOpenRepo,
  isOffline = false,
  onOfflineBlocked,
}: OpenRepoModalProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) {
      setError('You are currently offline. Reconnect to inspect remote GitHub repositories.');
      onOfflineBlocked?.('Opening remote GitHub repositories is unavailable while offline.');
      return;
    }
    const parsed = parseRepoInput(input);
    if (!parsed) {
      setError('Enter a valid GitHub repository slug (e.g. ollama/ollama) or full GitHub URL.');
      return;
    }
    setError('');
    setInput('');
    onOpenRepo(parsed.owner, parsed.repo);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-repo-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="open-repo-title"
              className="font-display text-xl font-semibold text-[#111318] dark:text-slate-100"
            >
              Open any GitHub repository
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Paste a GitHub repository URL or <span className="font-mono text-xs text-slate-800 dark:text-slate-200">owner/repo</span> to view releases, documentation, source files, and downloads.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isOffline && (
          <div
            role="status"
            className="mt-4 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/35 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <span>Working offline — repository lookup will resume once your connection returns.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5">
          <label htmlFor="repo-lookup-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Repository URL or slug
          </label>
          <div className="flex gap-2">
            <input
              id="repo-lookup-input"
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="https://github.com/zed-industries/zed"
              autoFocus
              className="flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
            <button
              type="submit"
              className={`px-4 py-2.5 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isOffline
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300/80 dark:hover:bg-slate-700'
                  : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white'
              }`}
            >
              <span>Inspect</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Try a public repository</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-mono">
            {QUICK_LOOKUP_EXAMPLES.map((slug) => {
              const [owner, repo] = slug.split('/');
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => {
                    if (isOffline) {
                      onOfflineBlocked?.('Opening remote GitHub repositories is unavailable while offline.');
                      return;
                    }
                    onOpenRepo(owner, repo);
                    onClose();
                  }}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors cursor-pointer"
                >
                  {slug}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
