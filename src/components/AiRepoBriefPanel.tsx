import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  GitCompareArrows,
  RefreshCw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { AiRepoBriefResponse, StoreApp } from '../types/store';
import {
  fetchAiRepoBrief,
  fetchGitHubRepo,
  formatRelativeDate,
  getCachedAiRepoBrief,
  mapGitHubRepoToStoreApp,
} from '../lib/githubApi';

interface AiRepoBriefPanelProps {
  owner: string;
  repo: string;
  displayName: string;
  comparedSet?: Set<string>;
  onOpenRepo: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onToggleCompare?: (app: StoreApp) => void;
}

export default function AiRepoBriefPanel({
  owner,
  repo,
  displayName,
  comparedSet,
  onOpenRepo,
  onToggleCompare,
}: AiRepoBriefPanelProps) {
  const [data, setData] = useState<AiRepoBriefResponse | null>(() =>
    getCachedAiRepoBrief(owner, repo)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comparingSlug, setComparingSlug] = useState<string | null>(null);

  useEffect(() => {
    const cached = getCachedAiRepoBrief(owner, repo);
    setData(cached);
    setLoading(false);
    setError(null);
    setComparingSlug(null);
  }, [owner, repo]);

  const handleGenerate = async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAiRepoBrief(owner, repo, force);
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate an AI repository brief right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCompareRecommendation = async (fullName: string) => {
    if (!onToggleCompare) return;
    const [recOwner, recRepo] = fullName.split('/');
    if (!recOwner || !recRepo) return;

    setComparingSlug(fullName);
    try {
      const repoRes = await fetchGitHubRepo(recOwner, recRepo);
      onToggleCompare(mapGitHubRepoToStoreApp(repoRes));
    } catch {
      onToggleCompare({
        id: fullName,
        owner: recOwner,
        repo: recRepo,
        name: recRepo,
        tagline: 'Recommended open-source repository',
        description: 'Recommended open-source repository from AI Brief.',
        category: 'Developer Tools',
        platforms: ['macos', 'windows', 'linux'],
        language: 'Multi-language',
        license: 'Open Source',
        stars: 0,
        latestVersion: 'main',
        updatedAt: new Date().toISOString(),
        defaultBranch: 'main',
        coverImage: '',
      });
    } finally {
      setComparingSlug(null);
    }
  };

  // Idle state: sleek editorial invitation strip
  if (!data && !loading && !error) {
    return (
      <section className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>AI Repository Brief</span>
            </div>
            <h2 className="mt-1 font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              Evaluate {displayName} in seconds
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Generate a grounded technical summary of the README, strengths, trade-offs, quickstart guidance, and 3 related repositories to compare.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate(false)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generate AI Brief</span>
          </button>
        </div>
      </section>
    );
  }

  // Loading state: structured skeleton
  if (loading && !data) {
    return (
      <section className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 animate-pulse">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-36 bg-slate-200 dark:bg-slate-800 rounded" />
          </div>
          <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="mt-4 space-y-2">
          <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-4 w-5/6 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
          <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
        </div>
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
          <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
          <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
        </div>
      </section>
    );
  }

  // Error state
  if (error && !data) {
    return (
      <section className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#111318] dark:text-slate-100">
                AI Brief temporarily unavailable
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {error}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      </section>
    );
  }

  if (!data) return null;
  const { brief } = data;

  return (
    <section className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden">
      {/* Header strip */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Repository Brief</span>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span className="font-mono text-slate-700 dark:text-slate-300">
            {brief.maturitySignal}
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {formatRelativeDate(data.generatedAt)}
          </span>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGenerate(true)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing...' : 'Regenerate'}</span>
        </button>
      </div>

      {/* Main Brief Body */}
      <div className="p-6 space-y-5">
        {error && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            {error}
          </div>
        )}

        {/* Executive Summary & Ideal For */}
        <div>
          <p className="text-sm sm:text-[15px] text-[#111318] dark:text-slate-100 leading-relaxed">
            {brief.summary}
          </p>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Best suited for:</span>
            <span>{brief.idealFor}</span>
          </div>
        </div>

        {/* Strengths vs Trade-Offs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Key Strengths
            </h3>
            <ul className="mt-2.5 space-y-2">
              {brief.strengths.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Considerations &amp; Trade-Offs
            </h3>
            <ul className="mt-2.5 space-y-2">
              {brief.tradeOffs.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Quickstart Hint */}
        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-3 flex items-start gap-2.5">
          <Terminal className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <span className="font-semibold text-[#111318] dark:text-slate-100">Quickstart: </span>
            {brief.quickstartHint}
          </div>
        </div>

        {/* Smart Recommendations */}
        {brief.recommendations.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Related Repositories to Explore
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Inspect or add directly to comparison
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {brief.recommendations.map((rec) => {
                const [recOwner, recRepo] = rec.fullName.split('/');
                const isCompared = comparedSet?.has(rec.fullName) ?? false;
                const isComparingThis = comparingSlug === rec.fullName;

                return (
                  <div
                    key={rec.fullName}
                    className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0E121B] p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (recOwner && recRepo) onOpenRepo(recOwner, recRepo);
                        }}
                        className="text-left group block w-full cursor-pointer"
                      >
                        <div className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                          {rec.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {rec.fullName}
                        </div>
                      </button>
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {rec.reason}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          if (recOwner && recRepo) onOpenRepo(recOwner, recRepo);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
                      >
                        <span>Inspect</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>

                      {onToggleCompare && (
                        <button
                          type="button"
                          disabled={isComparingThis}
                          onClick={() => void handleCompareRecommendation(rec.fullName)}
                          className={`inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                            isCompared
                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                          }`}
                        >
                          <GitCompareArrows className="w-3 h-3" />
                          <span>
                            {isComparingThis
                              ? 'Adding...'
                              : isCompared
                                ? 'In Compare'
                                : 'Compare'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
