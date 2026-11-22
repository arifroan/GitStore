import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  GitCompareArrows,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type {
  AiRepoAskMessage,
  AiRepoBriefResponse,
  AiRepoRecommendation,
  StoreApp,
} from '../types/store';
import {
  askAiAboutRepo,
  fetchAiRepoBrief,
  fetchGitHubRepo,
  formatCompactNumber,
  formatRelativeDate,
  getCachedAiRepoBrief,
  mapGitHubRepoToStoreApp,
} from '../lib/githubApi';
import { CATEGORY_COVERS } from '../data/curatedApps';

interface AiRepoBriefPanelProps {
  owner: string;
  repo: string;
  displayName: string;
  comparedSet?: Set<string>;
  onOpenRepo: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onToggleCompare?: (app: StoreApp) => void;
}

const STARTER_QUESTIONS = [
  'How do I install and run this?',
  'What stack and dependencies does it use?',
  'When should I pick an alternative?',
];

function buildStoreAppFromRecommendation(rec: AiRepoRecommendation): StoreApp | null {
  const [recOwner, recRepo] = rec.fullName.split('/');
  if (!recOwner || !recRepo || !rec.verified) return null;
  return {
    id: rec.fullName,
    owner: recOwner,
    repo: recRepo,
    name: rec.name || recRepo,
    tagline: rec.description || rec.reason || 'Open-source repository on GitHub',
    description: rec.description || rec.reason || 'Open-source repository on GitHub.',
    category: 'Developer Tools',
    platforms: ['macos', 'windows', 'linux'],
    language: rec.language || 'Multi-language',
    license: rec.license || 'Open Source',
    stars: rec.stars ?? 0,
    forks: rec.forks ?? 0,
    openIssues: rec.openIssues ?? 0,
    latestVersion: rec.defaultBranch || 'main',
    updatedAt: rec.updatedAt || new Date().toISOString(),
    defaultBranch: rec.defaultBranch || 'main',
    coverImage: CATEGORY_COVERS['Developer Tools'],
    avatarUrl: rec.avatarUrl,
  };
}

function extractInlineCommand(hint: string): string | null {
  const match = hint.match(/`([^`]{2,120})`/);
  return match ? match[1].trim() : null;
}

function renderInlineCodeText(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[#111318] dark:text-slate-100 font-mono text-[11.5px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function formatBriefAsMarkdown(data: AiRepoBriefResponse): string {
  const { brief } = data;
  const lines = [
    `# ${data.owner}/${data.repo} — AI Repository Brief (${brief.maturitySignal})`,
    '',
    brief.summary,
    '',
    `**Best suited for:** ${brief.idealFor}`,
    '',
    '## Key Strengths',
    ...brief.strengths.map((s) => `- ${s}`),
    '',
    '## Considerations & Trade-offs',
    ...brief.tradeOffs.map((t) => `- ${t}`),
    '',
    `**Quickstart:** ${brief.quickstartHint}`,
  ];
  if (brief.recommendations.length > 0) {
    lines.push('', '## Related Repositories');
    for (const rec of brief.recommendations) {
      const stats = rec.verified && typeof rec.stars === 'number' ? ` (${rec.language || 'Repo'} · ${formatCompactNumber(rec.stars)} stars)` : '';
      lines.push(`- **${rec.fullName}**${stats} — ${rec.reason}`);
    }
  }
  return lines.join('\n');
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
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Interactive Repo Q&A state
  const [qaOpen, setQaOpen] = useState(false);
  const [questionInput, setQuestionInput] = useState('');
  const [qaMessages, setQaMessages] = useState<AiRepoAskMessage[]>([]);
  const [qaFollowUps, setQaFollowUps] = useState<string[]>([]);
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  const briefAbortRef = useRef<AbortController | null>(null);
  const askAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    briefAbortRef.current?.abort();
    askAbortRef.current?.abort();

    const cached = getCachedAiRepoBrief(owner, repo);
    setData(cached);
    setLoading(false);
    setError(null);
    setComparingSlug(null);
    setCopiedBrief(false);
    setCopiedCmd(false);
    setQaOpen(false);
    setQuestionInput('');
    setQaMessages([]);
    setQaFollowUps([]);
    setQaLoading(false);
    setQaError(null);

    return () => {
      briefAbortRef.current?.abort();
      askAbortRef.current?.abort();
    };
  }, [owner, repo]);

  const handleGenerate = async (force = false) => {
    briefAbortRef.current?.abort();
    const controller = new AbortController();
    briefAbortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const result = await fetchAiRepoBrief(owner, repo, force, controller.signal);
      if (controller.signal.aborted) return;
      setData(result);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate an AI repository brief right now.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleAskQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || qaLoading) return;

    askAbortRef.current?.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;

    const priorHistory = qaMessages;
    setQaOpen(true);
    setQuestionInput('');
    setQaError(null);
    setQaLoading(true);
    setQaMessages([...priorHistory, { role: 'user', text: trimmed }]);

    try {
      const result = await askAiAboutRepo(
        owner,
        repo,
        trimmed,
        priorHistory,
        controller.signal
      );
      if (controller.signal.aborted) return;
      setQaMessages([
        ...priorHistory,
        { role: 'user', text: trimmed },
        { role: 'assistant', text: result.answer },
      ]);
      setQaFollowUps(result.followUps || []);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      setQaMessages(priorHistory);
      setQuestionInput(trimmed);
      setQaError(
        err instanceof Error ? err.message : 'Unable to answer that question right now.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setQaLoading(false);
      }
    }
  };

  const handleCopyBrief = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(formatBriefAsMarkdown(data));
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const quickstartCommand = useMemo(() => {
    if (!data?.brief.quickstartHint) return null;
    return extractInlineCommand(data.brief.quickstartHint);
  }, [data?.brief.quickstartHint]);

  const handleCopyQuickstart = async () => {
    if (!data) return;
    const textToCopy = quickstartCommand || data.brief.quickstartHint;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCompareRecommendation = async (rec: AiRepoRecommendation) => {
    if (!onToggleCompare) return;
    const [recOwner, recRepo] = rec.fullName.split('/');
    if (!recOwner || !recRepo) return;

    const prebuilt = buildStoreAppFromRecommendation(rec);
    if (prebuilt) {
      onToggleCompare(prebuilt);
      return;
    }

    setComparingSlug(rec.fullName);
    try {
      const repoRes = await fetchGitHubRepo(recOwner, recRepo);
      onToggleCompare(mapGitHubRepoToStoreApp(repoRes));
    } catch {
      onToggleCompare({
        id: rec.fullName,
        owner: recOwner,
        repo: recRepo,
        name: rec.name || recRepo,
        tagline: rec.reason || 'Recommended open-source repository',
        description: rec.reason || 'Recommended open-source repository from AI Brief.',
        category: 'Developer Tools',
        platforms: ['macos', 'windows', 'linux'],
        language: rec.language || 'Multi-language',
        license: rec.license || 'Open Source',
        stars: rec.stars ?? 0,
        latestVersion: 'main',
        updatedAt: new Date().toISOString(),
        defaultBranch: 'main',
        coverImage: CATEGORY_COVERS['Developer Tools'],
      });
    } finally {
      setComparingSlug(null);
    }
  };

  // Idle state: clear invitation to generate brief or ask a direct question
  if (!data && !loading && !error) {
    return (
      <section className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>AI Repository Brief</span>
            </div>
            <h2 className="mt-1 font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              Evaluate {displayName} in seconds
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Generate a grounded technical summary from the README, latest release, strengths, trade-offs, and verified alternatives—or ask a specific question.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleGenerate(false)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Generate AI Brief</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Loading state: structured skeleton matching populated geometry
  if (loading && !data) {
    return (
      <section
        aria-busy="true"
        aria-label="Generating AI Repository Brief"
        className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>Analyzing {displayName} README, languages, and releases...</span>
          </div>
          <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        </div>
        <div className="mt-4 space-y-2 animate-pulse">
          <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-4 w-5/6 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
          <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/80" />
        </div>
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 animate-pulse">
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
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Try Again</span>
          </button>
        </div>
      </section>
    );
  }

  if (!data) return null;
  const { brief } = data;
  const activeFollowUps = qaFollowUps.length > 0 ? qaFollowUps : STARTER_QUESTIONS;

  return (
    <section
      aria-label={`AI Repository Brief for ${displayName}`}
      className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] overflow-hidden"
    >
      {/* Header strip */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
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

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setQaOpen((prev) => !prev)}
            aria-expanded={qaOpen}
            className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              qaOpen
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ask Repo</span>
          </button>

          <span className="text-slate-200 dark:text-slate-800" aria-hidden="true">|</span>

          <button
            type="button"
            onClick={() => void handleCopyBrief()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedBrief ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copiedBrief ? 'Copied' : 'Copy Markdown'}</span>
          </button>

          <span className="text-slate-200 dark:text-slate-800" aria-hidden="true">|</span>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{loading ? 'Refreshing...' : 'Regenerate'}</span>
          </button>
        </div>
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <h3 className="text-xs font-semibold text-[#111318] dark:text-slate-200">
              Key Strengths
            </h3>
            <ul className="mt-2.5 space-y-2">
              {brief.strengths.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#111318] dark:text-slate-200">
              Considerations &amp; Trade-offs
            </h3>
            <ul className="mt-2.5 space-y-2">
              {brief.tradeOffs.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Quickstart Hint */}
        <div className="rounded-lg bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Terminal className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed min-w-0">
              <span className="font-semibold text-[#111318] dark:text-slate-100">Quickstart: </span>
              {renderInlineCodeText(brief.quickstartHint)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyQuickstart()}
            title={quickstartCommand ? `Copy "${quickstartCommand}"` : 'Copy quickstart guidance'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedCmd ? (
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3 h-3" aria-hidden="true" />
            )}
            <span>{copiedCmd ? 'Copied' : quickstartCommand ? 'Copy cmd' : 'Copy'}</span>
          </button>
        </div>

        {/* Interactive Repository Q&A */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-[#111318] dark:text-slate-200">
                Ask about {displayName}
              </h3>
            </div>
            {qaMessages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  askAbortRef.current?.abort();
                  setQaMessages([]);
                  setQaFollowUps([]);
                  setQaError(null);
                  setQaLoading(false);
                }}
                className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                Clear conversation
              </button>
            )}
          </div>

          {/* Starter / follow-up question buttons */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {activeFollowUps.map((promptText) => (
              <button
                key={promptText}
                type="button"
                disabled={qaLoading}
                onClick={() => void handleAskQuestion(promptText)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0E121B] text-xs text-slate-700 dark:text-slate-300 hover:border-[#1D4ED8]/50 dark:hover:border-[#60A5FA]/50 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors disabled:opacity-50 text-left cursor-pointer"
              >
                {promptText}
              </button>
            ))}
          </div>

          {/* Q&A Transcript */}
          {qaMessages.length > 0 && (
            <div className="mt-3 space-y-2.5">
              {qaMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={
                    msg.role === 'user'
                      ? 'rounded-lg bg-[#EEF2FF]/70 dark:bg-[#1A2438] px-3.5 py-2.5 text-xs font-medium text-[#111318] dark:text-slate-100'
                      : 'rounded-lg bg-[#F8F9FB] dark:bg-[#0E121B] px-3.5 py-3 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed'
                  }
                >
                  {msg.role === 'user' ? (
                    <span>Q: {msg.text}</span>
                  ) : (
                    <div className="space-y-1.5 whitespace-pre-line">
                      {renderInlineCodeText(msg.text)}
                    </div>
                  )}
                </div>
              ))}
              {qaLoading && (
                <div className="rounded-lg bg-[#F8F9FB] dark:bg-[#0E121B] px-3.5 py-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                  <span>Checking README and repository metadata...</span>
                </div>
              )}
            </div>
          )}

          {qaError && (
            <div className="mt-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              {qaError}
            </div>
          )}

          {/* Question Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskQuestion(questionInput);
            }}
            className="mt-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              maxLength={400}
              disabled={qaLoading}
              aria-label={`Ask a technical question about ${displayName}`}
              placeholder={`Ask about setup, architecture, license, or alternatives for ${displayName}...`}
              className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E121B] text-xs sm:text-sm text-[#111318] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={qaLoading || !questionInput.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              {qaLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Ask</span>
            </button>
          </form>
        </div>

        {/* Verified Related Repositories */}
        {brief.recommendations.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold text-[#111318] dark:text-slate-200">
                Related Repositories to Explore
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Verified on GitHub · Inspect or compare side-by-side
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {brief.recommendations.map((rec) => {
                const [recOwner, recRepo] = rec.fullName.split('/');
                const isCompared = comparedSet?.has(rec.fullName) ?? false;
                const isComparingThis = comparingSlug === rec.fullName;
                const prebuiltApp = buildStoreAppFromRecommendation(rec);

                return (
                  <div
                    key={rec.fullName}
                    className="rounded-lg bg-[#F8F9FB] dark:bg-[#0E121B] p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (recOwner && recRepo) onOpenRepo(recOwner, recRepo, prebuiltApp);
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

                      {rec.verified && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                          <span className="truncate">{rec.language || 'Multi-language'}</span>
                          {typeof rec.stars === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatCompactNumber(rec.stars)} stars</span>
                            </>
                          )}
                        </div>
                      )}

                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {rec.reason}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          if (recOwner && recRepo) onOpenRepo(recOwner, recRepo, prebuiltApp);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        <span>Inspect</span>
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>

                      {onToggleCompare && (
                        <button
                          type="button"
                          disabled={isComparingThis}
                          onClick={() => void handleCompareRecommendation(rec)}
                          className={`inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            isCompared
                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                          }`}
                        >
                          <GitCompareArrows className="w-3 h-3" aria-hidden="true" />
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
