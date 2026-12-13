import { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  Compass,
  GitCompareArrows,
  Package,
  RefreshCw,
  Star,
} from 'lucide-react';
import type { GitHubSimilarReposResponse, SimilarRepoItem, StoreApp } from '../types/store';
import {
  fetchGitHubSimilarRepos,
  formatCompactNumber,
  formatRelativeDate,
  mapSimilarRepoToStoreApp,
} from '../lib/githubApi';

interface SimilarReposSectionProps {
  owner: string;
  repo: string;
  languageColors: Record<string, string>;
  comparedSet?: Set<string>;
  onSelectRepo?: (owner: string, repo: string, initialApp?: StoreApp) => void;
  onToggleCompare?: (app: StoreApp) => void;
}

const SIMILAR_CARD_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 24,
  mass: 0.72,
};

export default function SimilarReposSection({
  owner,
  repo,
  languageColors,
  comparedSet,
  onSelectRepo,
  onToggleCompare,
}: SimilarReposSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [data, setData] = useState<GitHubSimilarReposResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reset selected topic when navigating to a new repository
  useEffect(() => {
    setSelectedTopic(null);
  }, [owner, repo]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchGitHubSimilarRepos(owner, repo, { topic: selectedTopic, limit: 6 })
      .then((res) => {
        if (!cancelled) {
          setData(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load similar repositories right now.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [owner, repo, selectedTopic]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchGitHubSimilarRepos(owner, repo, { topic: selectedTopic, limit: 6, force: true })
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load similar repositories right now.'
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [owner, repo, selectedTopic]);

  const handleOpenSimilar = (item: SimilarRepoItem) => {
    if (!onSelectRepo) return;
    onSelectRepo(item.owner, item.repo, mapSimilarRepoToStoreApp(item));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const sourceTopics = data?.sourceTopics ?? [];
  const items = data?.items ?? [];

  return (
    <section
      aria-labelledby="similar-repos-heading"
      className="mt-12 pt-10 border-t border-slate-200 dark:border-slate-800"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            <h2
              id="similar-repos-heading"
              className="font-display text-lg font-semibold tracking-tight text-[#111318] dark:text-slate-100"
            >
              Similar Repositories
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {data?.strategy === 'language-fallback'
              ? `Related open-source tools discovered by primary language and keywords.`
              : selectedTopic
                ? `Alternatives tagged with GitHub topic #${selectedTopic}.`
                : data && data.activeTopics.length > 0
                  ? `Related tools sharing GitHub topics ${data.activeTopics.map((t) => `#${t}`).join(' and ')}.`
                  : 'Discover related open-source alternatives via GitHub topic tags.'}
          </p>
        </div>

        {/* Interactive GitHub Topic Filter Controls */}
        {sourceTopics.length > 0 && (
          <div
            role="group"
            aria-label="Filter similar repositories by GitHub topic"
            className="flex items-center gap-1.5 flex-wrap"
          >
            <button
              type="button"
              onClick={() => setSelectedTopic(null)}
              aria-pressed={selectedTopic === null}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedTopic === null
                  ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              Best match
            </button>
            {sourceTopics.slice(0, 6).map((topic) => {
              const active = selectedTopic === topic;
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setSelectedTopic(active ? null : topic)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  #{topic}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Content Grid */}
      <div className="mt-6">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 space-y-3 animate-pulse"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-2/3 rounded bg-slate-100 dark:bg-slate-800" />
                    <div className="h-3 w-1/3 rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800 pt-2" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
            <p className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              Could not load similar repositories
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {error}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
            <p className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              No closely matched alternatives found
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {selectedTopic
                ? `Try clearing the #${selectedTopic} topic filter to see broader matches.`
                : 'This repository has unique or minimal topic metadata on GitHub.'}
            </p>
            {selectedTopic && (
              <button
                type="button"
                onClick={() => setSelectedTopic(null)}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Show all matched topics</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => {
              const slugKey = item.fullName.toLowerCase();
              const isItemCompared = Boolean(
                comparedSet &&
                  (comparedSet.has(item.fullName) ||
                    Array.from(comparedSet).some((id) => id.toLowerCase() === slugKey))
              );
              const langColor = languageColors[item.language] || '#64748B';
              const displayTopics =
                item.sharedTopics.length > 0 ? item.sharedTopics : item.topics.slice(0, 3);

              return (
                <motion.article
                  key={item.fullName}
                  initial={false}
                  animate={{ scale: 1, y: 0, boxShadow: '0 1px 2px 0 rgba(15, 23, 42, 0.04)' }}
                  whileHover={
                    prefersReducedMotion
                      ? undefined
                      : {
                          scale: 1.02,
                          y: -5,
                          boxShadow:
                            '0 22px 40px -14px rgba(15, 23, 42, 0.2), 0 10px 20px -10px rgba(29, 78, 216, 0.18), 0 0 0 1px rgba(59, 130, 246, 0.24)',
                        }
                  }
                  whileTap={
                    prefersReducedMotion
                      ? undefined
                      : {
                          scale: 0.992,
                          y: -2,
                        }
                  }
                  transition={prefersReducedMotion ? { duration: 0 } : SIMILAR_CARD_SPRING}
                  className="group relative hover:z-10 flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] hover:border-[#3B82F6]/45 dark:hover:border-[#60A5FA]/50 transition-colors p-5 will-change-transform"
                >
                  <div>
                    {/* Repo Identity Row */}
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenSimilar(item)}
                        className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                      >
                        {item.avatarUrl ? (
                          <img
                            src={item.avatarUrl}
                            alt={`${item.owner} avatar`}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 object-cover bg-[#F8F9FB] dark:bg-[#0E121B] shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-center text-slate-500 shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {item.owner}
                          </div>
                          <div className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate flex items-center gap-1">
                            <span className="truncate">{item.repo}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                          </div>
                        </div>
                      </button>

                      {onToggleCompare && (
                        <button
                          type="button"
                          onClick={() => onToggleCompare(mapSimilarRepoToStoreApp(item))}
                          aria-pressed={isItemCompared}
                          title={
                            isItemCompared
                              ? 'Remove from repository comparison'
                              : 'Compare with this repository'
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isItemCompared
                              ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          {isItemCompared ? (
                            <Check className="w-3 h-3 shrink-0" />
                          ) : (
                            <GitCompareArrows className="w-3 h-3 shrink-0" />
                          )}
                          <span>{isItemCompared ? 'Comparing' : 'Compare'}</span>
                        </button>
                      )}
                    </div>

                    {/* Description */}
                    <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                      {item.description}
                    </p>

                    {/* Matched Topics (quiet unboxed monospace row) */}
                    {displayTopics.length > 0 && (
                      <div className="mt-3 flex items-center gap-1.5 flex-wrap text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {displayTopics.slice(0, 3).map((topic, tIdx) => (
                          <span key={topic} className="inline-flex items-center gap-1.5">
                            {tIdx > 0 && (
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                ·
                              </span>
                            )}
                            <span
                              className={
                                item.sharedTopics.includes(topic)
                                  ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                                  : ''
                              }
                            >
                              #{topic}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quiet Metadata Footer */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: langColor }}
                        />
                        <span className="truncate">{item.language}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#111318] dark:text-slate-200 shrink-0">
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                        <span>{formatCompactNumber(item.stars)}</span>
                      </span>
                    </div>

                    <span className="font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                      {formatRelativeDate(item.updatedAt)}
                    </span>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
