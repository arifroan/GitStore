import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search, Users, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { GitHubTopContributor } from '../types/store';
import { toSafeExternalUrl } from '../lib/githubApi';

interface ContributorsModalProps {
  open: boolean;
  owner: string;
  repo: string;
  displayName: string;
  contributors: GitHubTopContributor[];
  totalCount: number | null;
  isApproximate?: boolean;
  contributorsGraphUrl: string;
  onClose: () => void;
}

export default function ContributorsModal({
  open,
  owner,
  repo,
  displayName,
  contributors,
  totalCount,
  isApproximate = false,
  contributorsGraphUrl,
  onClose,
}: ContributorsModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    setSearchQuery('');
    setFailedAvatars({});
  }, [open, owner, repo]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const maxContributions = useMemo(() => {
    let max = 0;
    for (const c of contributors) {
      if (c.contributions > max) max = c.contributions;
    }
    return Math.max(max, 1);
  }, [contributors]);

  const rankedContributors = useMemo(
    () => contributors.map((contributor, index) => ({ contributor, rank: index + 1 })),
    [contributors]
  );

  const filteredContributors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return rankedContributors;
    return rankedContributors.filter(({ contributor }) =>
      contributor.login.toLowerCase().includes(q)
    );
  }, [rankedContributors, searchQuery]);

  const totalLabel =
    typeof totalCount === 'number'
      ? `${totalCount.toLocaleString('en-US')}${isApproximate ? '+' : ''} total`
      : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="contributors-modal-backdrop"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contributors-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={
              prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.97, y: 6 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.98, y: 4 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
            }
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] shadow-xl overflow-hidden max-h-[86vh] flex flex-col"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                  <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Top Contributors</span>
                </div>
                <h2
                  id="contributors-modal-title"
                  className="mt-1 font-display text-lg font-semibold text-[#111318] dark:text-slate-100 truncate"
                >
                  {displayName}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span className="truncate">
                    {owner}/{repo}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Showing top {contributors.length.toLocaleString('en-US')}
                    {totalLabel ? ` of ${totalLabel}` : ''}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close top contributors dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick filter when list has more than 8 contributors */}
            {contributors.length > 8 && (
              <div className="px-5 sm:px-6 py-3 border-b border-slate-100 dark:border-slate-800/80 bg-[#F8F9FB]/70 dark:bg-[#0E121B]/70">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter contributors by username..."
                    aria-label="Filter contributors by username"
                    spellCheck={false}
                    className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear contributor filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Contributors List */}
            <div className="overflow-y-auto flex-1 refined-scrollbar">
              {filteredContributors.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {searchQuery.trim()
                      ? `No contributors matching “${searchQuery.trim()}”`
                      : 'No public contributors available'}
                  </p>
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="mt-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Clear filter
                    </button>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredContributors.map(({ contributor, rank }) => {
                    const safeProfileUrl =
                      toSafeExternalUrl(contributor.htmlUrl) ||
                      `https://github.com/${encodeURIComponent(contributor.login)}`;
                    const safeAvatarUrl = toSafeExternalUrl(contributor.avatarUrl);
                    const showImage = Boolean(safeAvatarUrl && !failedAvatars[contributor.login]);
                    const barWidthPct = Math.max(
                      4,
                      Math.round((contributor.contributions / maxContributions) * 100)
                    );

                    return (
                      <li key={contributor.login}>
                        <a
                          href={safeProfileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex items-center justify-between gap-3 px-5 sm:px-6 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="w-6 text-right font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                              #{rank}
                            </span>

                            <div className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
                              {showImage ? (
                                <img
                                  src={safeAvatarUrl!}
                                  alt={`${contributor.login} avatar`}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  onError={() =>
                                    setFailedAvatars((prev) => ({
                                      ...prev,
                                      [contributor.login]: true,
                                    }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="w-full h-full flex items-center justify-center text-xs font-mono font-semibold uppercase text-slate-600 dark:text-slate-300">
                                  {contributor.login.slice(0, 1)}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="font-mono text-xs sm:text-[13px] font-medium text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                                @{contributor.login}
                              </div>
                              {contributor.contributions > 0 && (
                                <div className="mt-1.5 h-1 w-full max-w-[180px] rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[#1D4ED8]/75 dark:bg-[#60A5FA]/75"
                                    style={{ width: `${barWidthPct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            {contributor.contributions > 0 && (
                              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {contributor.contributions.toLocaleString('en-US')}{' '}
                                <span className="text-slate-400 dark:text-slate-500">
                                  {contributor.contributions === 1 ? 'commit' : 'commits'}
                                </span>
                              </span>
                            )}
                            <ExternalLink
                              className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors shrink-0"
                              aria-hidden="true"
                            />
                          </div>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-[#F8F9FB]/70 dark:bg-[#0E121B]/70 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Ranked by repository commits on GitHub
              </span>
              <a
                href={contributorsGraphUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                <span>View full graph on GitHub</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
