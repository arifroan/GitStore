import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  WrapText,
  X,
} from 'lucide-react';
import type {
  GitHubContentEntry,
  GitHubFilePreview,
  GitHubRepoTreeEntry,
} from '../types/store';
import {
  fetchGitHubContents,
  fetchGitHubFilePreview,
  fetchGitHubRepoTree,
  formatBytes,
  toSafeExternalUrl,
} from '../lib/githubApi';
import {
  CODE_TOKEN_CLASSES,
  detectFileLanguage,
  getKeyFilePriority,
  tokenizeCodeLines,
} from '../lib/codeHighlighter';
import SafeMarkdown from './SafeMarkdown';

interface SourceBrowserTabProps {
  owner: string;
  repo: string;
  branch: string;
  filterTerm?: string;
  onFilterTermChange?: (nextTerm: string) => void;
}

const MAX_RENDERED_LINES = 2500;
const MAX_FILTERED_RESULTS = 120;

interface FilteredTreeMatch {
  entry: GitHubRepoTreeEntry;
  parentDir: string;
  score: number;
}

function sortEntries(list: GitHubContentEntry[]): GitHubContentEntry[] {
  return [...list].sort((a, b) => {
    if (a.type === 'dir' && b.type !== 'dir') return -1;
    if (a.type !== 'dir' && b.type === 'dir') return 1;
    return a.name.localeCompare(b.name);
  });
}

function fuzzySubsequenceScore(text: string, query: string): number {
  let qIdx = 0;
  let firstMatch = -1;
  let lastMatch = -1;
  let consecutiveBonus = 0;
  let prevMatch = -2;

  for (let i = 0; i < text.length && qIdx < query.length; i += 1) {
    if (text[i] === query[qIdx]) {
      if (firstMatch === -1) firstMatch = i;
      if (i === prevMatch + 1) consecutiveBonus += 6;
      if (i === 0 || text[i - 1] === '/' || text[i - 1] === '-' || text[i - 1] === '_' || text[i - 1] === '.') {
        consecutiveBonus += 8;
      }
      prevMatch = i;
      lastMatch = i;
      qIdx += 1;
    }
  }

  if (qIdx !== query.length) return -1;
  const span = Math.max(1, lastMatch - firstMatch + 1);
  return 120 + consecutiveBonus - span * 0.5 - firstMatch * 0.25;
}

function scoreTreeEntry(entry: GitHubRepoTreeEntry, rawQuery: string): number {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return -1;

  const prefersDir = trimmed.endsWith('/');
  const normalized = prefersDir ? trimmed.slice(0, -1).trim() : trimmed;
  if (!normalized) return entry.type === 'dir' ? 100 : -1;

  const pathLower = entry.path.toLowerCase();
  const nameLower = entry.name.toLowerCase();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const typeBoost = prefersDir
    ? entry.type === 'dir'
      ? 45
      : -15
    : entry.type === 'file'
      ? 18
      : 0;

  if (tokens.length > 1) {
    let totalTokenScore = 0;
    for (const token of tokens) {
      const nameIdx = nameLower.indexOf(token);
      if (nameIdx !== -1) {
        totalTokenScore += 180 - nameIdx;
        continue;
      }
      const pathIdx = pathLower.indexOf(token);
      if (pathIdx !== -1) {
        totalTokenScore += 110 - pathIdx * 0.2;
        continue;
      }
      return -1;
    }
    return 420 + totalTokenScore - entry.path.length * 0.15 + typeBoost;
  }

  if (nameLower === normalized) {
    return 1000 - entry.path.length * 0.1 + typeBoost;
  }
  if (nameLower.startsWith(normalized)) {
    return 820 - entry.path.length * 0.15 + typeBoost;
  }
  const nameIdx = nameLower.indexOf(normalized);
  if (nameIdx !== -1) {
    return 680 - nameIdx * 2 - entry.path.length * 0.15 + typeBoost;
  }
  const pathIdx = pathLower.indexOf(normalized);
  if (pathIdx !== -1) {
    return 500 - pathIdx * 0.4 - entry.path.length * 0.15 + typeBoost;
  }

  const nameFuzzy = fuzzySubsequenceScore(nameLower, normalized);
  if (nameFuzzy >= 0) {
    return 280 + nameFuzzy - entry.path.length * 0.15 + typeBoost;
  }
  const pathFuzzy = fuzzySubsequenceScore(pathLower, normalized);
  if (pathFuzzy >= 0) {
    return 140 + pathFuzzy - entry.path.length * 0.15 + typeBoost;
  }

  return -1;
}

function renderHighlightedText(text: string, rawQuery: string) {
  const cleaned = rawQuery.trim().replace(/\/+$/, '');
  if (!cleaned) return text;

  const lower = text.toLowerCase();
  const tokens = cleaned
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  // Highlight direct substring token matches first
  const ranges: Array<[number, number]> = [];
  for (const token of tokens) {
    let start = 0;
    while (start < lower.length) {
      const idx = lower.indexOf(token, start);
      if (idx === -1) break;
      ranges.push([idx, idx + token.length]);
      start = idx + token.length;
    }
  }

  // Fallback to fuzzy character highlights for single-token queries
  if (ranges.length === 0 && tokens.length === 1) {
    const q = tokens[0];
    let qIdx = 0;
    for (let i = 0; i < lower.length && qIdx < q.length; i += 1) {
      if (lower[i] === q[qIdx]) {
        ranges.push([i, i + 1]);
        qIdx += 1;
      }
    }
    if (qIdx !== q.length) {
      return text;
    }
  }

  if (ranges.length === 0) return text;

  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of ranges) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) {
      last[1] = Math.max(last[1], e);
    } else {
      merged.push([s, e]);
    }
  }

  const parts: Array<{ str: string; hit: boolean }> = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) {
      parts.push({ str: text.slice(cursor, s), hit: false });
    }
    parts.push({ str: text.slice(s, e), hit: true });
    cursor = e;
  }
  if (cursor < text.length) {
    parts.push({ str: text.slice(cursor), hit: false });
  }

  return parts.map((part, idx) =>
    part.hit ? (
      <mark
        key={idx}
        className="bg-[#DBEAFE] dark:bg-[#1D4ED8]/35 text-[#1E3A8A] dark:text-[#93C5FD] rounded-[2px] px-0 font-semibold"
      >
        {part.str}
      </mark>
    ) : (
      <span key={idx}>{part.str}</span>
    )
  );
}

function isAllowedImageHost(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'raw.githubusercontent.com' ||
      host === 'github.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

export default function SourceBrowserTab({
  owner,
  repo,
  branch,
  filterTerm,
  onFilterTermChange,
}: SourceBrowserTabProps) {
  const prefersReducedMotion = useReducedMotion();
  const [dirMap, setDirMap] = useState<Record<string, GitHubContentEntry[]>>({});
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [loadingDirs, setLoadingDirs] = useState<Record<string, boolean>>({});
  const [rootLoading, setRootLoading] = useState(true);
  const [rootError, setRootError] = useState<string | null>(null);
  const [uncontrolledTreeFilter, setUncontrolledTreeFilter] = useState('');
  const isFilterControlled = filterTerm !== undefined;
  const treeFilter = isFilterControlled ? filterTerm : uncontrolledTreeFilter;
  const setTreeFilter = useCallback(
    (nextValue: string) => {
      if (!isFilterControlled) {
        setUncontrolledTreeFilter(nextValue);
      }
      onFilterTermChange?.(nextValue);
    },
    [isFilterControlled, onFilterTermChange]
  );
  const deferredTreeFilter = useDeferredValue(treeFilter);
  const [filterKind, setFilterKind] = useState<'all' | 'file' | 'dir'>('all');
  const [filterFocused, setFilterFocused] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);

  // Full recursive repository tree index for fast cross-folder filtering on large repos
  const [fullTreeEntries, setFullTreeEntries] = useState<GitHubRepoTreeEntry[] | null>(null);
  const [fullTreeTotalCount, setFullTreeTotalCount] = useState<number>(0);
  const [fullTreeTruncated, setFullTreeTruncated] = useState(false);
  const [fullTreeLoading, setFullTreeLoading] = useState(false);

  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<GitHubFilePreview | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [copiedFile, setCopiedFile] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [mdViewMode, setMdViewMode] = useState<'preview' | 'code'>('preview');
  const [codeSearchOpen, setCodeSearchOpen] = useState(false);
  const [codeSearchQuery, setCodeSearchQuery] = useState('');
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const repoKeyRef = useRef('');
  const fileRequestIdRef = useRef(0);
  const autoOpenedRef = useRef(false);
  const fullTreeLoadedRef = useRef(false);
  const fullTreeInFlightRef = useRef(false);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const activeMatchButtonRef = useRef<HTMLButtonElement | null>(null);

  const openFileByPath = useCallback(
    async (
      filePath: string,
      fallbackMeta?: { name: string; size: number; html_url: string; download_url: string | null },
      force = false
    ) => {
      const requestId = ++fileRequestIdRef.current;
      setSelectedFilePath(filePath);
      setFileLoading(true);
      setFileError(null);
      setCopiedFile(false);
      setImageLoadFailed(false);
      setCodeSearchQuery('');

      const langInfo = detectFileLanguage(filePath);
      if (langInfo.isMarkdown) {
        setMdViewMode('preview');
      }

      try {
        const preview = await fetchGitHubFilePreview(owner, repo, filePath, {
          branch,
          force,
        });
        if (fileRequestIdRef.current !== requestId) return;
        setSelectedFile(preview);
      } catch (err) {
        if (fileRequestIdRef.current !== requestId) return;
        if (fallbackMeta) {
          setSelectedFile({
            name: fallbackMeta.name,
            path: filePath,
            size: fallbackMeta.size,
            content: '',
            truncated: false,
            binary: false,
            html_url: fallbackMeta.html_url,
            download_url: fallbackMeta.download_url,
          });
        }
        setFileError(
          err instanceof Error ? err.message : 'Unable to load file content.'
        );
      } finally {
        if (fileRequestIdRef.current === requestId) {
          setFileLoading(false);
        }
      }
    },
    [owner, repo, branch]
  );

  const loadDirectory = useCallback(
    async (dirPath: string, force = false) => {
      const currentRepoKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
      if (dirPath === '') {
        setRootLoading(true);
        setRootError(null);
      } else {
        setLoadingDirs((prev) => ({ ...prev, [dirPath]: true }));
      }

      try {
        const rawList = await fetchGitHubContents(owner, repo, dirPath, {
          branch,
          force,
        });
        if (repoKeyRef.current !== currentRepoKey) return;
        const sorted = sortEntries(rawList);
        setDirMap((prev) => ({ ...prev, [dirPath]: sorted }));

        // On first root load, auto-open the highest-priority key file so the viewer is immediately populated
        if (dirPath === '' && !autoOpenedRef.current) {
          autoOpenedRef.current = true;
          const rootKeyFiles = sorted
            .filter((entry) => entry.type === 'file')
            .map((entry) => ({ entry, priority: getKeyFilePriority(entry.name) }))
            .filter(
              (item): item is { entry: GitHubContentEntry; priority: number } =>
                item.priority !== null
            )
            .sort((a, b) => a.priority - b.priority);

          const initialTarget =
            rootKeyFiles[0]?.entry ??
            sorted.find((entry) => entry.type === 'file' && entry.size <= 200 * 1024);

          if (initialTarget) {
            void openFileByPath(initialTarget.path, {
              name: initialTarget.name,
              size: initialTarget.size,
              html_url: initialTarget.html_url,
              download_url: initialTarget.download_url,
            });
          }
        }
      } catch (err) {
        if (repoKeyRef.current !== currentRepoKey) return;
        if (dirPath === '') {
          setRootError(
            err instanceof Error ? err.message : 'Unable to load repository directory.'
          );
        }
      } finally {
        if (repoKeyRef.current === currentRepoKey) {
          if (dirPath === '') {
            setRootLoading(false);
          } else {
            setLoadingDirs((prev) => ({ ...prev, [dirPath]: false }));
          }
        }
      }
    },
    [owner, repo, branch, openFileByPath]
  );

  const ensureFullTreeIndex = useCallback(
    async (force = false) => {
      const currentRepoKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
      if (!force && (fullTreeLoadedRef.current || fullTreeInFlightRef.current)) {
        return;
      }
      fullTreeInFlightRef.current = true;
      setFullTreeLoading(true);
      try {
        const res = await fetchGitHubRepoTree(owner, repo, { branch, force });
        if (repoKeyRef.current !== currentRepoKey) return;
        fullTreeLoadedRef.current = true;
        setFullTreeEntries(res.entries);
        setFullTreeTotalCount(res.totalCount);
        setFullTreeTruncated(res.truncated);
      } catch {
        // Gracefully fall back to filtering currently loaded directories
      } finally {
        if (repoKeyRef.current === currentRepoKey) {
          fullTreeInFlightRef.current = false;
          setFullTreeLoading(false);
        }
      }
    },
    [owner, repo, branch]
  );

  // Reset and load root directory (plus background recursive tree index) when repository changes
  useEffect(() => {
    const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
    repoKeyRef.current = key;
    fileRequestIdRef.current += 1;
    autoOpenedRef.current = false;
    fullTreeLoadedRef.current = false;
    fullTreeInFlightRef.current = false;

    setDirMap({});
    setExpandedDirs({});
    setLoadingDirs({});
    setRootError(null);
    if (!isFilterControlled) {
      setUncontrolledTreeFilter('');
    }
    setFilterKind('all');
    setActiveMatchIndex(0);
    setFullTreeEntries(null);
    setFullTreeTotalCount(0);
    setFullTreeTruncated(false);
    setFullTreeLoading(false);
    setSelectedFilePath(null);
    setSelectedFile(null);
    setFileError(null);
    setFileLoading(false);
    setCodeSearchOpen(false);
    setCodeSearchQuery('');

    void loadDirectory('', false);
    void ensureFullTreeIndex(false);
  }, [owner, repo, isFilterControlled, loadDirectory, ensureFullTreeIndex]);

  // Press "/" to quickly focus the file tree filter when not typing in an input
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!filterInputRef.current) return;
      e.preventDefault();
      filterInputRef.current.focus();
      filterInputRef.current.select();
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const handleToggleFolder = useCallback(
    (dirPath: string) => {
      const nextExpanded = !expandedDirs[dirPath];
      setExpandedDirs((prev) => ({ ...prev, [dirPath]: nextExpanded }));
      if (nextExpanded && !dirMap[dirPath] && !loadingDirs[dirPath]) {
        void loadDirectory(dirPath, false);
      }
    },
    [expandedDirs, dirMap, loadingDirs, loadDirectory]
  );

  const revealDirectoryPath = useCallback(
    (dirPath: string) => {
      const segments = dirPath.split('/').filter(Boolean);
      const nextExpanded: Record<string, boolean> = {};
      const pathsToLoad: string[] = [];
      for (let i = 0; i < segments.length; i += 1) {
        const prefix = segments.slice(0, i + 1).join('/');
        nextExpanded[prefix] = true;
        if (!dirMap[prefix] && !loadingDirs[prefix]) {
          pathsToLoad.push(prefix);
        }
      }
      setExpandedDirs((prev) => ({ ...prev, ...nextExpanded }));
      for (const p of pathsToLoad) {
        void loadDirectory(p, false);
      }
    },
    [dirMap, loadingDirs, loadDirectory]
  );

  const handleRefreshAll = useCallback(() => {
    void loadDirectory('', true);
    void ensureFullTreeIndex(true);
    if (selectedFilePath) {
      void openFileByPath(selectedFilePath, undefined, true);
    }
  }, [loadDirectory, ensureFullTreeIndex, openFileByPath, selectedFilePath]);

  const rootEntries = dirMap[''] ?? [];

  const keyFiles = useMemo(() => {
    return rootEntries
      .filter((entry) => entry.type === 'file')
      .map((entry) => ({ entry, priority: getKeyFilePriority(entry.name) }))
      .filter(
        (item): item is { entry: GitHubContentEntry; priority: number } =>
          item.priority !== null
      )
      .sort((a, b) => a.priority - b.priority)
      .slice(0, 7)
      .map((item) => item.entry);
  }, [rootEntries]);

  // Flatten visible tree rows for standard browsable tree view
  const visibleTreeRows = useMemo(() => {
    const rows: { entry: GitHubContentEntry; depth: number }[] = [];

    const visit = (dirPath: string, depth: number) => {
      const items = dirMap[dirPath] ?? [];
      for (const entry of items) {
        rows.push({ entry, depth });
        if (entry.type === 'dir' && expandedDirs[entry.path]) {
          visit(entry.path, depth + 1);
        }
      }
    };

    visit('', 0);
    return rows;
  }, [dirMap, expandedDirs]);

  // Fast ranked search across the full recursive repository tree (with instant fallback to loaded dirMap)
  const { filteredMatches, totalFilteredCount } = useMemo(() => {
    const query = deferredTreeFilter.trim();
    if (!query) {
      return { filteredMatches: [] as FilteredTreeMatch[], totalFilteredCount: 0 };
    }

    const sourceEntries: GitHubRepoTreeEntry[] =
      fullTreeEntries ??
      Object.values(dirMap)
        .flat()
        .map((entry) => ({
          path: entry.path,
          name: entry.name,
          type: entry.type === 'dir' ? 'dir' : 'file',
          size: entry.size,
        }));

    const scored: FilteredTreeMatch[] = [];
    for (const entry of sourceEntries) {
      if (filterKind === 'file' && entry.type !== 'file') continue;
      if (filterKind === 'dir' && entry.type !== 'dir') continue;
      const score = scoreTreeEntry(entry, query);
      if (score >= 0) {
        const lastSlash = entry.path.lastIndexOf('/');
        scored.push({
          entry,
          parentDir: lastSlash > 0 ? entry.path.slice(0, lastSlash) : '',
          score,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));
    return {
      filteredMatches: scored.slice(0, MAX_FILTERED_RESULTS),
      totalFilteredCount: scored.length,
    };
  }, [deferredTreeFilter, filterKind, fullTreeEntries, dirMap]);

  const hasExpandedDirs = useMemo(
    () => Object.values(expandedDirs).some(Boolean),
    [expandedDirs]
  );

  const isFiltering = treeFilter.trim().length > 0;

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [deferredTreeFilter, filterKind]);

  useEffect(() => {
    if (!isFiltering) return;
    activeMatchButtonRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeMatchIndex, isFiltering]);

  const handleSelectFilteredEntry = useCallback(
    (entry: GitHubRepoTreeEntry) => {
      if (entry.type === 'dir') {
        revealDirectoryPath(entry.path);
        setTreeFilter('');
        return;
      }

      const lastSlash = entry.path.lastIndexOf('/');
      if (lastSlash > 0) {
        revealDirectoryPath(entry.path.slice(0, lastSlash));
      }

      const encodedPath = entry.path.split('/').map(encodeURIComponent).join('/');
      const encodedRef = branch.split('/').map(encodeURIComponent).join('/');
      void openFileByPath(entry.path, {
        name: entry.name,
        size: entry.size,
        html_url: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${encodedRef}/${encodedPath}`,
        download_url: null,
      });
    },
    [branch, openFileByPath, owner, repo, revealDirectoryPath]
  );

  const selectedLangInfo = useMemo(
    () => (selectedFilePath ? detectFileLanguage(selectedFilePath) : null),
    [selectedFilePath]
  );

  const fileLines = useMemo(() => {
    if (!selectedFile?.content) return [];
    return selectedFile.content.replace(/\r\n/g, '\n').split('\n');
  }, [selectedFile?.content]);

  const renderedLines = useMemo(
    () => fileLines.slice(0, MAX_RENDERED_LINES),
    [fileLines]
  );

  const tokenizedLines = useMemo(
    () => tokenizeCodeLines(renderedLines, selectedLangInfo?.id || 'text'),
    [renderedLines, selectedLangInfo?.id]
  );

  const matchingLineCount = useMemo(() => {
    const q = codeSearchQuery.trim().toLowerCase();
    if (!q) return 0;
    let count = 0;
    for (const line of renderedLines) {
      if (line.toLowerCase().includes(q)) count += 1;
    }
    return count;
  }, [renderedLines, codeSearchQuery]);

  const handleCopyFileContent = useCallback(async () => {
    if (!selectedFile?.content) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopiedFile(true);
      window.setTimeout(() => setCopiedFile(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  }, [selectedFile?.content]);

  const breadcrumbs = useMemo(() => {
    if (!selectedFilePath) return [];
    return selectedFilePath.split('/').filter(Boolean);
  }, [selectedFilePath]);

  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
  const githubTreeUrl = `https://github.com/${safeOwner}/${safeRepo}/tree/${encodedBranch}`;

  const safeSelectedHtmlUrl = toSafeExternalUrl(
    selectedFile?.html_url ||
      (selectedFilePath
        ? `https://github.com/${safeOwner}/${safeRepo}/blob/${encodedBranch}/${selectedFilePath
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`
        : null)
  );
  const safeSelectedRawUrl = toSafeExternalUrl(selectedFile?.download_url);
  const canRenderRasterImage = Boolean(
    selectedLangInfo?.isRasterImage &&
      safeSelectedRawUrl &&
      isAllowedImageHost(safeSelectedRawUrl) &&
      !imageLoadFailed
  );

  const folderCount = rootEntries.filter((e) => e.type === 'dir').length;
  const fileCount = rootEntries.filter((e) => e.type === 'file').length;

  return (
    <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Top Contextual Breadcrumb & Branch Bar */}
      <div className="px-5 py-3 bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto text-xs font-mono">
          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 shrink-0 mr-1">
            <GitBranch className="w-3.5 h-3.5" />
            <span>{branch}</span>
          </span>
          <span className="text-slate-300 dark:text-slate-700 shrink-0" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedFilePath(null);
              setSelectedFile(null);
              setFileError(null);
            }}
            className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer font-medium"
          >
            {repo}
          </button>
          {breadcrumbs.map((segment, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            const folderPath = breadcrumbs.slice(0, idx + 1).join('/');
            return (
              <span
                key={folderPath}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                {isLast ? (
                  <span className="text-[#111318] dark:text-slate-100 font-medium">
                    {segment}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedDirs((prev) => ({ ...prev, [folderPath]: true }));
                      if (!dirMap[folderPath]) {
                        void loadDirectory(folderPath, false);
                      }
                    }}
                    className="text-slate-600 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    {segment}
                  </button>
                )}
              </span>
            );
          })}
          {!rootLoading && rootEntries.length > 0 && (
            <span className="hidden sm:inline font-sans text-slate-500 dark:text-slate-400 ml-2 tabular-nums whitespace-nowrap shrink-0">
              · {folderCount} folder{folderCount === 1 ? '' : 's'} · {fileCount} file
              {fileCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={rootLoading}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rootLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <a
            href={safeSelectedHtmlUrl || githubTreeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            <span>Open on GitHub</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Key Files Quick-Access Strip */}
      {keyFiles.length > 0 && (
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Key files:
          </span>
          <div className="flex items-center gap-1">
            {keyFiles.map((file) => {
              const isActive = selectedFilePath === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() =>
                    void openFileByPath(file.path, {
                      name: file.name,
                      size: file.size,
                      html_url: file.html_url,
                      download_url: file.download_url,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md font-mono text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#EFF4FF] dark:bg-[#192338] text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {file.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Split-Pane Explorer & Code Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Left Pane: Interactive Directory Tree */}
        <aside
          aria-label="Repository directory tree"
          className="flex flex-col bg-[#FAFBFD] dark:bg-[#0F131C] lg:min-h-[540px] lg:max-h-[680px]"
        >
          {/* Quick-Filter Input */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={filterInputRef}
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={treeFilter}
                onFocus={() => {
                  setFilterFocused(true);
                  void ensureFullTreeIndex(false);
                }}
                onBlur={() => setFilterFocused(false)}
                onChange={(e) => {
                  setTreeFilter(e.target.value);
                  if (!fullTreeLoadedRef.current) {
                    void ensureFullTreeIndex(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (treeFilter) {
                      e.preventDefault();
                      setTreeFilter('');
                      setFilterKind('all');
                    } else {
                      e.currentTarget.blur();
                    }
                    return;
                  }
                  if (!isFiltering || filteredMatches.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveMatchIndex((prev) => (prev + 1) % filteredMatches.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveMatchIndex(
                      (prev) => (prev - 1 + filteredMatches.length) % filteredMatches.length
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const picked = filteredMatches[activeMatchIndex] ?? filteredMatches[0];
                    if (picked) {
                      handleSelectFilteredEntry(picked.entry);
                    }
                  }
                }}
                placeholder="Quick filter files & paths..."
                aria-label="Quick filter repository files and paths"
                className="w-full pl-8 pr-8 py-1.5 text-xs bg-white dark:bg-[#121620] border border-slate-200 dark:border-slate-700 rounded-md text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
              />
              {treeFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setTreeFilter('');
                    setFilterKind('all');
                    filterInputRef.current?.focus();
                  }}
                  aria-label="Clear file filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : !filterFocused ? (
                <kbd
                  aria-hidden="true"
                  className="hidden sm:inline-flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded pointer-events-none"
                >
                  /
                </kbd>
              ) : null}
            </div>

            {isFiltering && (
              <div
                role="group"
                aria-label="Filter entry type"
                className="flex items-center gap-1 pt-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'file', label: 'Files' },
                    { id: 'dir', label: 'Folders' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilterKind(opt.id)}
                    aria-pressed={filterKind === opt.id}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      filterKind === opt.id
                        ? 'bg-[#EFF4FF] dark:bg-[#192338] text-[#1D4ED8] dark:text-[#60A5FA]'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {(isFiltering ||
              fullTreeLoading ||
              hasExpandedDirs ||
              (fullTreeEntries && fullTreeEntries.length > 0)) && (
              <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate tabular-nums">
                  {fullTreeLoading && (
                    <Loader2 className="w-3 h-3 animate-spin text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                  )}
                  {isFiltering ? (
                    <span className="truncate">
                      {totalFilteredCount === 0
                        ? fullTreeLoading
                          ? 'Searching full tree…'
                          : 'No matching entries'
                        : totalFilteredCount > MAX_FILTERED_RESULTS
                          ? `Top ${MAX_FILTERED_RESULTS} of ${totalFilteredCount.toLocaleString('en-US')} matches`
                          : `${totalFilteredCount.toLocaleString('en-US')} match${totalFilteredCount === 1 ? '' : 'es'}`}
                    </span>
                  ) : fullTreeLoading ? (
                    <span>Indexing repository tree…</span>
                  ) : (
                    <span className="truncate">
                      {fullTreeEntries?.length.toLocaleString('en-US')} paths indexed
                      {fullTreeTruncated && fullTreeTotalCount > (fullTreeEntries?.length ?? 0)
                        ? ` (of ${fullTreeTotalCount.toLocaleString('en-US')})`
                        : ''}
                    </span>
                  )}
                </span>
                {isFiltering ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTreeFilter('');
                      setFilterKind('all');
                    }}
                    className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium shrink-0 cursor-pointer"
                  >
                    Clear
                  </button>
                ) : hasExpandedDirs ? (
                  <button
                    type="button"
                    onClick={() => setExpandedDirs({})}
                    className="text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200 hover:underline font-medium shrink-0 cursor-pointer"
                  >
                    Collapse all
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {/* Tree Rows / Fast Filtered Results */}
          <div className="flex-1 overflow-y-auto refined-scrollbar max-h-[340px] lg:max-h-none py-1.5">
            {rootLoading && !isFiltering ? (
              <div className="px-3 py-2 space-y-2">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <div
                    key={i}
                    className="h-7 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse"
                  />
                ))}
              </div>
            ) : rootError && !fullTreeEntries ? (
              <div className="p-5 text-center">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 mx-auto mb-2" />
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {rootError}
                </p>
                <button
                  type="button"
                  onClick={() => void loadDirectory('', true)}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            ) : isFiltering ? (
              filteredMatches.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {fullTreeLoading
                      ? 'Scanning nested directories…'
                      : `No files or folders match “${treeFilter.trim()}”.`}
                  </p>
                  {!fullTreeLoading && (
                    <button
                      type="button"
                      onClick={() => {
                        setTreeFilter('');
                        filterInputRef.current?.focus();
                      }}
                      className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Reset filter
                    </button>
                  )}
                </div>
              ) : (
                <ul
                  key={`filtered:${filterKind}:${deferredTreeFilter.trim().toLowerCase()}`}
                  role="listbox"
                  aria-label="Filtered repository files"
                >
                  {filteredMatches.map(({ entry, parentDir }, idx) => {
                    const isDir = entry.type === 'dir';
                    const isSelectedFile = !isDir && selectedFilePath === entry.path;
                    const isKeyboardActive = idx === activeMatchIndex;
                    const entryLang = !isDir ? detectFileLanguage(entry.name) : null;

                    return (
                      <motion.li
                        key={entry.path}
                        role="option"
                        aria-selected={isSelectedFile || isKeyboardActive}
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : {
                                duration: 0.16,
                                delay: Math.min(idx, 16) * 0.016,
                                ease: [0.22, 1, 0.36, 1],
                              }
                        }
                      >
                        <button
                          ref={isKeyboardActive ? activeMatchButtonRef : undefined}
                          type="button"
                          onMouseEnter={() => setActiveMatchIndex(idx)}
                          onClick={() => handleSelectFilteredEntry(entry)}
                          className={`w-full px-3 py-1.5 flex items-start justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isSelectedFile
                              ? 'bg-[#EFF4FF] dark:bg-[#192338] text-[#1D4ED8] dark:text-[#60A5FA]'
                              : isKeyboardActive
                                ? 'bg-slate-100/95 dark:bg-slate-800/75 text-[#111318] dark:text-slate-100'
                                : 'text-[#111318] dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span className="flex items-start gap-2 min-w-0 flex-1">
                            <span className="mt-0.5 shrink-0">
                              {isDir ? (
                                <Folder className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                              ) : entryLang?.isRasterImage ? (
                                <ImageIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              ) : entryLang?.isMarkdown ? (
                                <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              ) : (
                                <FileCode2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-mono text-xs truncate font-medium">
                                {renderHighlightedText(entry.name, deferredTreeFilter)}
                              </span>
                              {parentDir && (
                                <span className="block font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                  {renderHighlightedText(parentDir, deferredTreeFilter)}
                                </span>
                              )}
                            </span>
                          </span>
                          {!isDir && entry.size > 0 && (
                            <span className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0 mt-0.5">
                              {formatBytes(entry.size)}
                            </span>
                          )}
                        </button>
                      </motion.li>
                    );
                  })}
                </ul>
              )
            ) : visibleTreeRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                This directory is empty.
              </div>
            ) : (
              <ul role="tree" aria-label="Repository files">
                {visibleTreeRows.map(({ entry, depth }, idx) => {
                  const isDir = entry.type === 'dir';
                  const isExpanded = Boolean(expandedDirs[entry.path]);
                  const isDirLoading = Boolean(loadingDirs[entry.path]);
                  const isActive = !isDir && selectedFilePath === entry.path;
                  const entryLang = !isDir ? detectFileLanguage(entry.name) : null;

                  return (
                    <motion.li
                      key={entry.path}
                      role="treeitem"
                      aria-expanded={isDir ? isExpanded : undefined}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : {
                              duration: 0.16,
                              delay: Math.min(idx, 18) * 0.016,
                              ease: [0.22, 1, 0.36, 1],
                            }
                      }
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isDir) {
                            handleToggleFolder(entry.path);
                          } else {
                            void openFileByPath(entry.path, {
                              name: entry.name,
                              size: entry.size,
                              html_url: entry.html_url,
                              download_url: entry.download_url,
                            });
                          }
                        }}
                        style={{ paddingLeft: `${12 + depth * 14}px` }}
                        className={`w-full pr-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#EFF4FF] dark:bg-[#192338] text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                            : 'text-[#111318] dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {isDir ? (
                            isDirLoading ? (
                              <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin shrink-0" />
                            ) : isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )
                          ) : (
                            <span className="w-3.5 shrink-0" aria-hidden="true" />
                          )}

                          {isDir ? (
                            isExpanded ? (
                              <FolderOpen className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                            ) : (
                              <Folder className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                            )
                          ) : entryLang?.isRasterImage ? (
                            <ImageIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                          ) : entryLang?.isMarkdown ? (
                            <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                          ) : (
                            <FileCode2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                          )}

                          <span className="font-mono text-xs truncate">{entry.name}</span>
                        </span>

                        {!isDir && entry.size > 0 && (
                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                            {formatBytes(entry.size)}
                          </span>
                        )}
                      </button>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Right Pane: In-App File Content Viewer */}
        <section
          aria-label="File content viewer"
          className="flex flex-col min-w-0 bg-white dark:bg-[#121620] lg:min-h-[540px] lg:max-h-[680px]"
        >
          {selectedFilePath ? (
            <>
              {/* File Toolbar */}
              <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-xs">
                  <span className="font-mono font-semibold text-[#111318] dark:text-slate-100 truncate">
                    {selectedFile?.name || selectedFilePath.split('/').pop()}
                  </span>
                  {selectedLangInfo && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {selectedLangInfo.label}
                      </span>
                    </>
                  )}
                  {selectedFile && !selectedFile.binary && !selectedFile.truncated && fileLines.length > 0 && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {fileLines.length.toLocaleString('en-US')} lines
                      </span>
                    </>
                  )}
                  {selectedFile && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatBytes(selectedFile.size)}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {selectedLangInfo?.isMarkdown && selectedFile?.content && (
                    <div className="flex items-center gap-0.5 p-0.5 bg-[#ECEFF4] dark:bg-[#191F2C] rounded-md">
                      <button
                        type="button"
                        onClick={() => setMdViewMode('preview')}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          mdViewMode === 'preview'
                            ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => setMdViewMode('code')}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          mdViewMode === 'code'
                            ? 'bg-white dark:bg-[#242C3D] text-[#111318] dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                        }`}
                      >
                        Code
                      </button>
                    </div>
                  )}

                  {selectedFile?.content &&
                    (!selectedLangInfo?.isMarkdown || mdViewMode === 'code') && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setCodeSearchOpen((prev) => !prev);
                            if (codeSearchOpen) setCodeSearchQuery('');
                          }}
                          className={`inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            codeSearchOpen
                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                          }`}
                          title="Search within file"
                        >
                          <Search className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Find</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setWrapLines((prev) => !prev)}
                          className={`inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            wrapLines
                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
                          }`}
                          title="Toggle line wrapping"
                        >
                          <WrapText className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Wrap</span>
                        </button>
                      </>
                    )}

                  {selectedFile?.content && (
                    <button
                      type="button"
                      onClick={handleCopyFileContent}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedFile ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedFile ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}

                  {safeSelectedRawUrl && (
                    <a
                      href={safeSelectedRawUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Raw</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Optional In-File Search Bar */}
              {codeSearchOpen &&
                selectedFile?.content &&
                (!selectedLangInfo?.isMarkdown || mdViewMode === 'code') && (
                  <div className="px-4 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={codeSearchQuery}
                        onChange={(e) => setCodeSearchQuery(e.target.value)}
                        placeholder="Highlight lines matching text..."
                        aria-label="Search inside file"
                        autoFocus
                        className="w-full pl-8 pr-7 py-1 text-xs bg-[#F8F9FB] dark:bg-[#0E121B] border border-slate-200 dark:border-slate-700 rounded-md text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      />
                      {codeSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setCodeSearchQuery('')}
                          aria-label="Clear search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {codeSearchQuery.trim()
                        ? `${matchingLineCount} matching line${matchingLineCount === 1 ? '' : 's'}`
                        : 'Type to highlight'}
                    </span>
                  </div>
                )}

              {/* File Body */}
              <div className="flex-1 overflow-auto refined-scrollbar bg-[#FAFBFD] dark:bg-[#0B0E14]">
                {fileLoading ? (
                  <div className="p-6 space-y-2.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                      <div
                        key={i}
                        className="h-4 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse"
                        style={{ width: `${55 + ((i * 19) % 40)}%` }}
                      />
                    ))}
                  </div>
                ) : fileError && !selectedFile?.content ? (
                  <div className="p-8 text-center">
                    <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                      Could not load file preview
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      {fileError}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void openFileByPath(selectedFilePath, undefined, true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] hover:opacity-90 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                      {safeSelectedHtmlUrl && (
                        <a
                          href={safeSelectedHtmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span>View on GitHub</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ) : canRenderRasterImage && safeSelectedRawUrl ? (
                  <div className="p-8 flex flex-col items-center justify-center min-h-[320px]">
                    <img
                      src={safeSelectedRawUrl}
                      alt={selectedFile?.name || selectedFilePath}
                      referrerPolicy="no-referrer"
                      onError={() => setImageLoadFailed(true)}
                      className="max-w-full max-h-[460px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] object-contain"
                    />
                    <p className="mt-3 text-xs font-mono text-slate-500 dark:text-slate-400">
                      {selectedFilePath}
                    </p>
                  </div>
                ) : selectedFile?.binary || selectedFile?.truncated ? (
                  <div className="p-10 text-center">
                    <FileCode2 className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto mb-3" />
                    <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                      {selectedFile.binary
                        ? 'Binary file preview is not supported inline.'
                        : 'This file exceeds the 200 KB inline preview limit.'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {selectedFile.path} · {formatBytes(selectedFile.size)}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      {safeSelectedRawUrl && (
                        <a
                          href={safeSelectedRawUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:opacity-90 transition-opacity"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Open Raw File</span>
                        </a>
                      )}
                      {safeSelectedHtmlUrl && (
                        <a
                          href={safeSelectedHtmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-[#111318] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        >
                          <span>View on GitHub</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ) : selectedLangInfo?.isMarkdown && mdViewMode === 'preview' && selectedFile?.content ? (
                  <div className="p-6 sm:p-8 bg-white dark:bg-[#121620] min-h-full">
                    <SafeMarkdown
                      content={selectedFile.content}
                      owner={owner}
                      repo={repo}
                      branch={branch}
                      idPrefix={`source-${selectedFile.path.replace(/[^a-zA-Z0-9]/g, '-')}`}
                    />
                  </div>
                ) : (
                  <div className="py-3 font-mono text-[12.5px] leading-6">
                    <table className="w-full border-collapse">
                      <tbody>
                        {renderedLines.map((line, idx) => {
                          const tokens = tokenizedLines[idx] ?? [];
                          const isMatch =
                            codeSearchQuery.trim().length > 0 &&
                            line.toLowerCase().includes(codeSearchQuery.trim().toLowerCase());
                          return (
                            <tr
                              key={idx}
                              className={
                                isMatch
                                  ? 'bg-amber-100/70 dark:bg-amber-500/15'
                                  : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/35'
                              }
                            >
                              <td
                                aria-hidden="true"
                                className="select-none text-right align-top pl-4 pr-3 text-[11px] text-slate-400 dark:text-slate-600 tabular-nums w-12 shrink-0 border-r border-slate-200/70 dark:border-slate-800/80"
                              >
                                {idx + 1}
                              </td>
                              <td
                                className={`pl-4 pr-5 align-top ${
                                  wrapLines
                                    ? 'whitespace-pre-wrap break-all'
                                    : 'whitespace-pre'
                                }`}
                              >
                                {tokens.length === 0 ? (
                                  <span>&nbsp;</span>
                                ) : (
                                  tokens.map((tok, tIdx) => (
                                    <span key={tIdx} className={CODE_TOKEN_CLASSES[tok.type]}>
                                      {tok.text}
                                    </span>
                                  ))
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {fileLines.length > MAX_RENDERED_LINES && (
                      <div className="px-5 py-3 mt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-sans text-slate-600 dark:text-slate-400 flex items-center justify-between gap-3">
                        <span className="tabular-nums">
                          Showing first {MAX_RENDERED_LINES.toLocaleString('en-US')} of{' '}
                          {fileLines.length.toLocaleString('en-US')} lines.
                        </span>
                        {safeSelectedRawUrl && (
                          <a
                            href={safeSelectedRawUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            Open full raw file
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Directory Launchpad when no file is selected */
            <div className="p-8 flex flex-col items-center justify-center text-center min-h-[380px]">
              <FileCode2 className="w-8 h-8 text-slate-400 dark:text-slate-500 mb-3" />
              <h3 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
                Select a file to inspect its source
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 max-w-sm leading-relaxed">
                Expand directories in the file tree on the left or pick one of the key repository
                files below to read it directly inside the app.
              </p>
              {keyFiles.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 max-w-md">
                  {keyFiles.map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() =>
                        void openFileByPath(file.path, {
                          name: file.name,
                          size: file.size,
                          html_url: file.html_url,
                          download_url: file.download_url,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-mono text-[#111318] dark:text-slate-100 hover:border-blue-400 dark:hover:border-blue-500 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{file.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
