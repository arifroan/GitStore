import { useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FolderOpen,
  List,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { toSafeExternalUrl } from '../lib/githubApi';
import { CODE_TOKEN_CLASSES, tokenizeCodeLines } from '../lib/codeHighlighter';
import SafeMarkdown, {
  estimateMarkdownReadMinutes,
  extractMarkdownHeadings,
  stripMarkdownFormatting,
} from './SafeMarkdown';

interface ReadmeMeta {
  name: string;
  path: string;
  htmlUrl: string;
}

interface ReadmeTabProps {
  owner: string;
  repo: string;
  branch: string;
  markdown: string;
  meta: ReadmeMeta | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenSourceBrowser?: () => void;
}

export default function ReadmeTab({
  owner,
  repo,
  branch,
  markdown,
  meta,
  loading,
  error,
  onRefresh,
  onOpenSourceBrowser,
}: ReadmeTabProps) {
  const [viewMode, setViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [tocOpen, setTocOpen] = useState(false);
  const [tocFilter, setTocFilter] = useState('');
  const [copied, setCopied] = useState(false);
  const topAnchorRef = useRef<HTMLDivElement | null>(null);

  const headings = useMemo(() => extractMarkdownHeadings(markdown), [markdown]);
  const readMinutes = useMemo(() => estimateMarkdownReadMinutes(markdown), [markdown]);

  const wordCount = useMemo(() => {
    if (!markdown) return 0;
    const plain = stripMarkdownFormatting(markdown.replace(/```[\s\S]*?```/g, ' '));
    return plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  }, [markdown]);

  const rawLines = useMemo(() => {
    if (!markdown) return [];
    return markdown.replace(/\r\n/g, '\n').split('\n');
  }, [markdown]);

  const lineCount = rawLines.length;

  const tokenizedRawLines = useMemo(() => {
    if (viewMode !== 'raw' || rawLines.length === 0) return [];
    return tokenizeCodeLines(rawLines, 'markdown');
  }, [viewMode, rawLines]);

  const filteredHeadings = useMemo(() => {
    const q = tocFilter.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter((h) => h.text.toLowerCase().includes(q));
  }, [headings, tocFilter]);

  const safeGitHubUrl = useMemo(() => {
    const candidate =
      meta?.htmlUrl ||
      `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}#readme`;
    return toSafeExternalUrl(candidate);
  }, [meta?.htmlUrl, owner, repo]);

  const handleCopy = async () => {
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div
      ref={topAnchorRef}
      className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Documentation Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <BookOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
            {meta?.path || meta?.name || 'README.md'}
          </span>
          {!loading && markdown && (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              · {headings.length > 0 ? `${headings.length} sections · ` : ''}
              {wordCount.toLocaleString('en-US')} words · {readMinutes} min read
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!loading && markdown && headings.length >= 2 && viewMode === 'rendered' && (
            <button
              type="button"
              onClick={() => setTocOpen((prev) => !prev)}
              aria-expanded={tocOpen}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <List className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Contents</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  tocOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}

          {!loading && markdown && (
            <div
              role="group"
              aria-label="README display mode"
              className="inline-flex items-center p-0.5 rounded-md bg-[#ECEFF4] dark:bg-[#191F2C]"
            >
              <button
                type="button"
                onClick={() => setViewMode('rendered')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'rendered'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                }`}
              >
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span>Rendered</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('raw');
                  setTocOpen(false);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'raw'
                    ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                }`}
              >
                <Code2 className="w-3 h-3" aria-hidden="true" />
                <span>Raw</span>
              </button>
            </div>
          )}

          {!loading && markdown && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh README content"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {safeGitHubUrl && (
            <a
              href={safeGitHubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          )}
        </div>
      </div>

      {/* Collapsible Table of Contents with Quick Search */}
      {tocOpen && viewMode === 'rendered' && headings.length >= 2 && (
        <nav
          aria-label="README table of contents"
          className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#FAFBFC] dark:bg-[#0D1119]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              On this page ({filteredHeadings.length})
            </p>
            {headings.length >= 6 && (
              <div className="relative w-full sm:w-56">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={tocFilter}
                  onChange={(e) => setTocFilter(e.target.value)}
                  placeholder="Filter sections..."
                  aria-label="Filter README sections"
                  className="w-full pl-8 pr-7 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 dark:focus:ring-[#60A5FA]/30"
                />
                {tocFilter && (
                  <button
                    type="button"
                    onClick={() => setTocFilter('')}
                    aria-label="Clear section filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {filteredHeadings.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
              No headings match &ldquo;{tocFilter}&rdquo;.
            </p>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 max-h-60 overflow-y-auto pr-1">
              {filteredHeadings.map((heading) => (
                <li
                  key={heading.slug}
                  className={
                    heading.level === 3
                      ? 'pl-4'
                      : heading.level === 2
                        ? 'pl-1.5'
                        : ''
                  }
                >
                  <a
                    href={`#readme-${heading.slug}`}
                    onClick={(e) => {
                      e.preventDefault();
                      const el = document.getElementById(`readme-${heading.slug}`);
                      if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                      setTocOpen(false);
                    }}
                    className="block py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate transition-colors"
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </nav>
      )}

      {/* Documentation Body */}
      <div className="p-6 sm:p-8">
        {loading ? (
          <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading README">
            <div className="h-7 bg-slate-100 dark:bg-slate-800 rounded w-2/5" />
            <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
            <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-11/12" />
            <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-4/5" />
            <div className="h-36 bg-slate-100 dark:bg-slate-800 rounded-xl w-full mt-6" />
            <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-1/3 mt-6" />
            <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
          </div>
        ) : error ? (
          <div className="py-12 text-center">
            <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              Could not load README documentation
            </p>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {error}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry README</span>
              </button>
              {safeGitHubUrl && (
                <a
                  href={safeGitHubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap"
                >
                  <span>View on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        ) : markdown ? (
          viewMode === 'rendered' ? (
            <article aria-label={`${repo} README documentation`}>
              <SafeMarkdown
                content={markdown}
                owner={owner}
                repo={repo}
                branch={branch}
                idPrefix="readme"
              />
              {lineCount > 45 && (
                <div className="mt-8 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">
                    {lineCount.toLocaleString('en-US')} lines · {meta?.name || 'README.md'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      topAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Back to top</span>
                  </button>
                </div>
              )}
            </article>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0B0E14] overflow-x-auto refined-scrollbar">
              <pre className="py-3.5 font-mono text-[12.5px] sm:text-[13px] leading-6">
                <code className="block">
                  {tokenizedRawLines.map((tokens, idx) => (
                    <div
                      key={idx}
                      className="flex hover:bg-slate-200/35 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <span
                        aria-hidden="true"
                        className="select-none text-right pr-3 pl-3.5 w-12 shrink-0 text-[11px] text-slate-400 dark:text-slate-600 tabular-nums border-r border-slate-200/70 dark:border-slate-800/80"
                      >
                        {idx + 1}
                      </span>
                      <span className="flex-1 min-w-0 pl-3.5 pr-4 whitespace-pre">
                        {tokens.length === 0 ? (
                          <span>&nbsp;</span>
                        ) : (
                          tokens.map((tok, tIdx) => (
                            <span key={tIdx} className={CODE_TOKEN_CLASSES[tok.type]}>
                              {tok.text}
                            </span>
                          ))
                        )}
                      </span>
                    </div>
                  ))}
                </code>
              </pre>
            </div>
          )
        ) : (
          <div className="py-12 text-center">
            <BookOpen className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-3" aria-hidden="true" />
            <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              No README.md found in this repository
            </p>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              This project does not publish a root README file. You can browse its source files or inspect the repository directly on GitHub.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {onOpenSourceBrowser && (
                <button
                  type="button"
                  onClick={onOpenSourceBrowser}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Open Source Browser</span>
                </button>
              )}
              {safeGitHubUrl && (
                <a
                  href={safeGitHubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap"
                >
                  <span>View on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
