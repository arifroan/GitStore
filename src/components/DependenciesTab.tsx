import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  Folder,
  Info,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  DependencyGroup,
  GitHubRepoDependenciesResponse,
  ParsedDependencyItem,
  ParsedDependencyManifest,
} from '../types/store';
import { toSafeExternalUrl } from '../lib/githubApi';

interface DependenciesTabProps {
  owner: string;
  repo: string;
  data: GitHubRepoDependenciesResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: (force?: boolean) => void;
  onOpenFilesTab: () => void;
}

type ScopeFilter = 'all' | DependencyGroup | 'attention';

const INITIAL_VISIBLE_ROWS = 60;

const GROUP_LABELS: Record<DependencyGroup, string> = {
  runtime: 'Runtime',
  dev: 'Dev',
  peer: 'Peer',
  optional: 'Optional',
};

const SPEC_STATUS_LABELS: Record<ParsedDependencyItem['specStatus'], string> = {
  exact: 'Exact pin',
  'semver-range': 'Bounded range',
  workspace: 'Workspace ref',
  unpinned: 'Unpinned',
  'broad-range': 'Open upper bound',
  prerelease: 'Pre-release',
  'vcs-url': 'Direct URL / VCS',
  legacy: 'Legacy / deprecated',
};

function renderRiskCell(dep: ParsedDependencyItem) {
  if (dep.riskLevel === 'warning') {
    return (
      <div className="flex items-start gap-1.5 text-xs text-rose-700 dark:text-rose-400">
        <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <span className="font-medium">{SPEC_STATUS_LABELS[dep.specStatus]}</span>
          {dep.riskNote && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
              {dep.riskNote}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (dep.riskLevel === 'caution') {
    return (
      <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <span className="font-medium">{SPEC_STATUS_LABELS[dep.specStatus]}</span>
          {dep.riskNote && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
              {dep.riskNote}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      <span>{SPEC_STATUS_LABELS[dep.specStatus]}</span>
    </div>
  );
}

export default function DependenciesTab({
  owner,
  repo,
  data,
  loading,
  error,
  onRetry,
  onOpenFilesTab,
}: DependenciesTabProps) {
  const [selectedManifestIdx, setSelectedManifestIdx] = useState(0);
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);

  const manifests = data?.manifests ?? [];

  useEffect(() => {
    setSelectedManifestIdx(0);
    setScopeFilter('all');
    setSearchQuery('');
    setShowAllRows(false);
  }, [owner, repo, manifests.length]);

  const activeManifest: ParsedDependencyManifest | null =
    manifests[selectedManifestIdx] ?? manifests[0] ?? null;

  useEffect(() => {
    setScopeFilter('all');
    setSearchQuery('');
    setShowAllRows(false);
  }, [activeManifest?.fileName]);

  const filteredDeps = useMemo(() => {
    if (!activeManifest) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeManifest.dependencies.filter((dep) => {
      if (scopeFilter === 'attention') {
        if (dep.riskLevel === 'ok') return false;
      } else if (scopeFilter !== 'all') {
        if (dep.group !== scopeFilter) return false;
      }
      if (!q) return true;
      return (
        dep.name.toLowerCase().includes(q) ||
        dep.spec.toLowerCase().includes(q) ||
        (dep.riskNote ? dep.riskNote.toLowerCase().includes(q) : false)
      );
    });
  }, [activeManifest, scopeFilter, searchQuery]);

  const visibleDeps = showAllRows
    ? filteredDeps
    : filteredDeps.slice(0, INITIAL_VISIBLE_ROWS);

  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const githubDepGraphUrl = `https://github.com/${safeOwner}/${safeRepo}/network/dependencies`;
  const githubSecurityUrl = `https://github.com/${safeOwner}/${safeRepo}/security`;

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-between gap-3">
          <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-5 space-y-2">
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-6 w-20 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-3 w-36 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
            </div>
          ))}
        </div>
        <div className="p-5 space-y-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-9 rounded bg-slate-100 dark:bg-slate-800/60 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
        <AlertTriangle className="w-7 h-7 text-amber-600 dark:text-amber-400 mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
          Unable to inspect dependency manifests
        </h3>
        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {error}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onRetry(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
          <a
            href={githubDepGraphUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
          >
            GitHub Dependency Graph
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  if (!activeManifest) {
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center">
        <Package className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
          No root package.json or requirements.txt detected
        </h3>
        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
          This repository may use another ecosystem manifest (such as{' '}
          <span className="font-mono">Cargo.toml</span>, <span className="font-mono">go.mod</span>,{' '}
          <span className="font-mono">pyproject.toml</span>, or <span className="font-mono">Gemfile</span>)
          or place manifests inside workspace subdirectories.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onOpenFilesTab}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          >
            <Folder className="w-3.5 h-3.5" />
            Open Source Browser
          </button>
          <a
            href={githubDepGraphUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
          >
            GitHub Dependency Graph
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  const pinnedPct =
    activeManifest.counts.total > 0
      ? Math.round((activeManifest.counts.pinned / activeManifest.counts.total) * 100)
      : 100;
  const safeManifestHtmlUrl = toSafeExternalUrl(activeManifest.htmlUrl);
  const stackHighlights = data?.stackHighlights ?? [];
  const engineEntries = activeManifest.meta.engines
    ? Object.entries(activeManifest.meta.engines)
    : [];

  const filterButtons: { id: ScopeFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: activeManifest.counts.total },
    ...(activeManifest.counts.runtime > 0
      ? [{ id: 'runtime' as const, label: 'Runtime', count: activeManifest.counts.runtime }]
      : []),
    ...(activeManifest.counts.dev > 0
      ? [{ id: 'dev' as const, label: 'Dev', count: activeManifest.counts.dev }]
      : []),
    ...(activeManifest.counts.peer > 0
      ? [{ id: 'peer' as const, label: 'Peer', count: activeManifest.counts.peer }]
      : []),
    ...(activeManifest.counts.optional > 0
      ? [{ id: 'optional' as const, label: 'Optional', count: activeManifest.counts.optional }]
      : []),
    ...(activeManifest.counts.attention > 0
      ? [{ id: 'attention' as const, label: 'Needs Attention', count: activeManifest.counts.attention }]
      : []),
  ];

  const hasWarningSignal = activeManifest.riskSignals.some((s) => s.level === 'warning');

  return (
    <div className="space-y-4">
      {/* Main Manifest Surface */}
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
            {manifests.length > 1 ? (
              <div
                role="tablist"
                aria-label="Dependency manifests"
                className="flex items-center gap-1 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-md"
              >
                {manifests.map((m, idx) => (
                  <button
                    key={m.fileName}
                    type="button"
                    role="tab"
                    aria-selected={idx === selectedManifestIdx}
                    onClick={() => setSelectedManifestIdx(idx)}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      idx === selectedManifestIdx
                        ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                    }`}
                  >
                    {m.fileName} ({m.counts.total})
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="font-mono text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                  {activeManifest.path}
                </span>
              </div>
            )}

            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {activeManifest.ecosystem === 'npm' ? 'npm ecosystem' : 'PyPI ecosystem'}
            </span>

            {activeManifest.meta.packageManager && (
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                · {activeManifest.meta.packageManager}
              </span>
            )}

            {engineEntries.length > 0 && (
              <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                · {engineEntries.map(([k, v]) => `${k} ${v}`).join(' · ')}
              </span>
            )}

            {activeManifest.meta.hasWorkspaces && (
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                · Monorepo workspaces
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onRetry(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Re-fetch manifest from GitHub"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {safeManifestHtmlUrl && (
              <a
                href={safeManifestHtmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                View file
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <a
              href={githubSecurityUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Security Advisories
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Hairline-Divided Tech Stack & Risk Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          {/* Metric 1: Total Dependencies */}
          <div className="px-5 sm:px-6 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Declared Dependencies</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {activeManifest.counts.total}
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {activeManifest.ecosystem === 'npm' ? (
                <>
                  {activeManifest.counts.runtime} runtime · {activeManifest.counts.dev} dev
                  {activeManifest.counts.peer > 0 ? ` · ${activeManifest.counts.peer} peer` : ''}
                  {activeManifest.counts.optional > 0
                    ? ` · ${activeManifest.counts.optional} optional`
                    : ''}
                </>
              ) : (
                <>
                  {activeManifest.counts.runtime} requirement
                  {activeManifest.counts.runtime === 1 ? '' : 's'}
                  {activeManifest.meta.referencedFiles &&
                  activeManifest.meta.referencedFiles.length > 0
                    ? ` · ${activeManifest.meta.referencedFiles.length} linked file${
                        activeManifest.meta.referencedFiles.length === 1 ? '' : 's'
                      }`
                    : ''}
                </>
              )}
            </div>
          </div>

          {/* Metric 2: Version Pinning Hygiene */}
          <div className="px-5 sm:px-6 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Version Pinning</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {pinnedPct}%
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {activeManifest.counts.pinned} of {activeManifest.counts.total} pinned or bounded
            </div>
          </div>

          {/* Metric 3: Spec Hygiene & Legacy Risk Signals */}
          <div className="px-5 sm:px-6 py-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Risk &amp; Hygiene Signals</div>
            {activeManifest.counts.attention === 0 ? (
              <>
                <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>No manifest flags</span>
                </div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  No unpinned specs, VCS URLs, or deprecated packages detected.
                </div>
              </>
            ) : (
              <>
                <div
                  className={`mt-1.5 flex items-center gap-1.5 text-sm font-semibold tabular-nums ${
                    hasWarningSignal
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {hasWarningSignal ? (
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {activeManifest.counts.attention} package
                    {activeManifest.counts.attention === 1 ? '' : 's'} need review
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {activeManifest.riskSignals.map((s) => s.label).join(' · ')}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Detected Key Stack Row (Zero-pill plain text list) */}
        {stackHighlights.length > 0 && (
          <div className="px-5 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
            <span className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
              Detected stack:
            </span>
            <span className="text-[#111318] dark:text-slate-100 leading-relaxed">
              {stackHighlights.map((item, idx) => (
                <span key={item.label}>
                  {idx > 0 && (
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-medium">{item.label}</span>
                  <span className="ml-1 text-slate-500 dark:text-slate-400">({item.category})</span>
                </span>
              ))}
            </span>
          </div>
        )}

        {/* Risk Signals Breakdown (only shown when signals exist) */}
        {activeManifest.riskSignals.length > 0 && (
          <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#FAFBFC] dark:bg-[#0F141F] space-y-2">
            {activeManifest.riskSignals.map((signal) => (
              <div key={signal.id} className="flex items-start gap-2 text-xs">
                {signal.level === 'warning' ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                )}
                <div className="min-w-0 leading-relaxed">
                  <span
                    className={`font-semibold ${
                      signal.level === 'warning'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {signal.label}:
                  </span>{' '}
                  <span className="text-slate-600 dark:text-slate-300">{signal.detail}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Referenced Requirements Files Note */}
        {activeManifest.meta.referencedFiles && activeManifest.meta.referencedFiles.length > 0 && (
          <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Info className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span>
              Includes external requirement files:{' '}
              <span className="font-mono text-[#111318] dark:text-slate-200">
                {activeManifest.meta.referencedFiles.join(', ')}
              </span>
            </span>
          </div>
        )}

        {/* Search & Scope Filter Toolbar */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-lg w-fit max-w-full overflow-x-auto">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setScopeFilter(btn.id);
                  setShowAllRows(false);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  scopeFilter === btn.id
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                }`}
              >
                {btn.label} ({btn.count})
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowAllRows(false);
              }}
              placeholder="Filter packages or versions..."
              aria-label="Filter dependencies"
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#F8F9FB] dark:bg-[#0E121B] border border-slate-200 dark:border-slate-700 rounded-lg text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear dependency filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* High-Density Dependency Table */}
        {filteredDeps.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {activeManifest.counts.total === 0
                ? 'This manifest lists no direct package entries.'
                : 'No dependencies match your current filter.'}
            </p>
            {(searchQuery || scopeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setScopeFilter('all');
                }}
                className="mt-2.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th scope="col" className="py-2.5 pl-5 sm:pl-6 pr-3">
                      Package
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      Version Spec
                    </th>
                    {activeManifest.ecosystem === 'npm' && (
                      <th scope="col" className="py-2.5 px-3">
                        Scope
                      </th>
                    )}
                    <th scope="col" className="py-2.5 px-3">
                      Assessment
                    </th>
                    <th scope="col" className="py-2.5 pl-3 pr-5 sm:pr-6 text-right">
                      Registry
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleDeps.map((dep) => {
                    const safeRegistryUrl = toSafeExternalUrl(dep.registryUrl);
                    return (
                      <tr
                        key={`${dep.group}:${dep.name}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors align-top"
                      >
                        <td className="py-2.5 pl-5 sm:pl-6 pr-3 font-mono text-xs font-medium text-[#111318] dark:text-slate-100 break-all">
                          {dep.name}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap max-w-[220px] truncate" title={dep.spec}>
                          {dep.spec}
                        </td>
                        {activeManifest.ecosystem === 'npm' && (
                          <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {GROUP_LABELS[dep.group]}
                          </td>
                        )}
                        <td className="py-2.5 px-3 min-w-[210px]">{renderRiskCell(dep)}</td>
                        <td className="py-2.5 pl-3 pr-5 sm:pr-6 text-right whitespace-nowrap">
                          {safeRegistryUrl ? (
                            <a
                              href={safeRegistryUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {dep.ecosystem === 'npm' ? 'npm' : 'PyPI'}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination / Truncation Footer */}
            {(filteredDeps.length > INITIAL_VISIBLE_ROWS || activeManifest.truncated) && (
              <div className="px-5 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span className="tabular-nums">
                  Showing {visibleDeps.length} of {filteredDeps.length} matching package
                  {filteredDeps.length === 1 ? '' : 's'}
                  {activeManifest.truncated
                    ? ` (parsed first ${activeManifest.dependencies.length} of ${activeManifest.counts.total})`
                    : ''}
                </span>
                {filteredDeps.length > INITIAL_VISIBLE_ROWS && (
                  <button
                    type="button"
                    onClick={() => setShowAllRows((prev) => !prev)}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {showAllRows
                      ? `Show first ${INITIAL_VISIBLE_ROWS}`
                      : `Show all ${filteredDeps.length} packages`}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Factual Security Footnote */}
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
        Risk indicators analyze declared manifest specifiers and known deprecated packages. For live
        transitive vulnerability alerts and CVE advisories, review{' '}
        <a
          href={githubSecurityUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 dark:text-blue-400 hover:underline"
        >
          GitHub Security
        </a>{' '}
        or the{' '}
        <a
          href={githubDepGraphUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 dark:text-blue-400 hover:underline"
        >
          Dependency Graph
        </a>
        .
      </p>
    </div>
  );
}
