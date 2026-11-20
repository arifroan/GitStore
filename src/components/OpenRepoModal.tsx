import React, { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { QUICK_LOOKUP_EXAMPLES } from '../data/curatedApps';
import { parseRepoInput } from '../lib/githubApi';

interface OpenRepoModalProps {
  open: boolean;
  onClose: () => void;
  onOpenRepo: (owner: string, repo: string) => void;
}

export default function OpenRepoModal({
  open,
  onClose,
  onOpenRepo,
}: OpenRepoModalProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-repo-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-xl border border-slate-200 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="open-repo-title"
              className="font-display text-xl font-semibold text-[#111318]"
            >
              Open any GitHub repository
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Paste a GitHub repository URL or <span className="font-mono text-xs text-slate-800">owner/repo</span> to view releases, documentation, source files, and downloads.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#111318] hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5">
          <label htmlFor="repo-lookup-input" className="block text-xs font-medium text-slate-700 mb-1.5">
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
              className="flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 bg-white text-[#111318] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Inspect</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-red-600">
              {error}
            </p>
          )}
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100">
          <p className="text-xs text-slate-500 mb-2">Try a public repository</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-mono">
            {QUICK_LOOKUP_EXAMPLES.map((slug) => {
              const [owner, repo] = slug.split('/');
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => {
                    onOpenRepo(owner, repo);
                    onClose();
                  }}
                  className="text-slate-600 hover:text-[#1D4ED8] hover:underline underline-offset-2 transition-colors cursor-pointer"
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
