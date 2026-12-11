import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  ArrowUpRight,
  BadgeCheck,
  Clock,
  FolderGit2,
  Loader2,
  Lock,
  Search,
  Star,
  TrendingUp,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AccountPrivacyMode,
  GitHubUserSearchItem,
  LatestReleaseSummary,
  PublicCuratorProfileData,
  RepoVisitRecord,
  StoreApp,
} from '../types/store';
import {
  fetchSearchSuggestions,
  formatCompactNumber,
  formatRelativeDate,
  hasNewReleaseSinceVisit,
  parseRepoInput,
  searchGitHubUsers,
} from '../lib/githubApi';
import { searchGitiHubMembers } from '../lib/firebase';
import { FollowActionButton } from './FollowActionButton';

export type SearchScope = 'all' | 'gitihub' | 'github' | 'repos';

export interface SearchAutocompleteProps {
  value: string;
  onChange: (next: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectRepo: (owner: string, repo: string, initialApp?: StoreApp | null) => void;
  onSelectGitiHubUser?: (username: string) => void;
  onSelectGitHubUser?: (login: string) => void;
  onClear: () => void;
  history: string[];
  onRemoveHistoryItem: (term: string) => void;
  onClearHistory: () => void;
  curatedApps: StoreApp[];
  repoVisits: Record<string, RepoVisitRecord>;
  latestReleases: Record<string, LatestReleaseSummary | null>;
  onCheckRepoReleases?: (slugs: string[]) => void;
  currentUserUid?: string | null;
  myFollowingUids?: Set<string>;
  myFollowerUids?: Set<string>;
  myOutgoingRequestUids?: Set<string>;
  followBusyUid?: string | null;
  onToggleFollowMember?: (target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
  }) => Promise<void> | void;
  onCancelFollowRequest?: (targetUid: string) => Promise<void> | void;
  isOffline?: boolean;
  autoFocus?: boolean;
  defaultOpen?: boolean;
  embedded?: boolean;
  onRequestClose?: () => void;
}

const TRENDING_SEARCHES = [
  'local llm',
  'markdown editor',
  'rust terminal emulator',
  'video editor',
  'self hosted',
  'react framework',
];

const SUGGESTION_PHRASES = [
  'ai coding assistant',
  'ai image generator',
  'android open source apps',
  'api testing client',
  'audio editor',
  'backup tool',
  'browser automation',
  'chat server self hosted',
  'cli file manager',
  'code editor',
  'container runtime',
  'cross platform desktop app',
  'css framework',
  'database gui client',
  'desktop notes app',
  'docker compose templates',
  'docker management ui',
  'drawing whiteboard',
  'electron alternative',
  'ffmpeg gui',
  'file manager',
  'flutter ui kit',
  'game engine open source',
  'git gui client',
  'go web framework',
  'home automation',
  'image editor',
  'image upscaler ai',
  'javascript runtime',
  'json viewer',
  'kubernetes dashboard',
  'linux window manager',
  'local ai chat',
  'local llm',
  'local llm runner',
  'machine learning python',
  'macos productivity apps',
  'markdown editor',
  'markdown note taking',
  'media server self hosted',
  'monitoring dashboard',
  'music player open source',
  'nextjs starter template',
  'note taking app',
  'notion alternative',
  'obsidian alternative',
  'ocr text recognition',
  'package manager',
  'password manager',
  'pdf reader editor',
  'photo gallery self hosted',
  'postgres gui client',
  'postman alternative',
  'proxy server',
  'python data science',
  'python package manager',
  'python web framework',
  'react component library',
  'react framework',
  'react native ui',
  'reverse proxy',
  'rss reader',
  'rust cli tools',
  'rust gui framework',
  'rust terminal emulator',
  'rust web framework',
  'screen recorder',
  'screenshot tool',
  'search engine self hosted',
  'self hosted analytics',
  'self hosted cloud',
  'self hosted photos',
  'shell prompt',
  'speech to text whisper',
  'sql client',
  'sqlite database browser',
  'ssh client',
  'static site generator',
  'system monitor',
  'tailwind ui components',
  'tauri desktop app',
  'terminal emulator',
  'terminal multiplexer',
  'text to speech ai',
  'torrent client',
  'typescript orm',
  'vector database',
  'video downloader',
  'video editor',
  'video editor open source',
  'video player',
  'vpn wireguard',
  'vscode alternative',
  'web scraper',
  'windows utility tools',
  'workflow automation',
];

type SuggestionItem =
  | { id: string; kind: 'direct-repo'; owner: string; repo: string; label: string }
  | { id: string; kind: 'gitihub-user'; member: PublicCuratorProfileData }
  | { id: string; kind: 'github-user'; user: GitHubUserSearchItem }
  | { id: string; kind: 'history'; text: string }
  | { id: string; kind: 'trending'; text: string }
  | { id: string; kind: 'keyword'; text: string }
  | { id: string; kind: 'repo'; app: StoreApp };

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const cleanedQuery = query.trim().replace(/^@+/, '');
  const tokens = cleanedQuery
    .split(/\s+/)
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return <span className="text-[#111318] dark:text-slate-100">{text}</span>;
  }

  const uniqueTokens = Array.from(new Set(tokens)).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${uniqueTokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);

  return (
    <span className="text-slate-600 dark:text-slate-400">
      {parts.map((part, idx) => {
        if (!part) return null;
        const lower = part.toLowerCase();
        const isMatch = uniqueTokens.some((tok) => tok.toLowerCase() === lower);
        return isMatch ? (
          <strong key={idx} className="font-semibold text-[#111318] dark:text-slate-100">
            {part}
          </strong>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        );
      })}
    </span>
  );
}

function scorePhraseMatch(phrase: string, query: string, tokens: string[]): number {
  const lower = phrase.toLowerCase();
  const qLower = query.toLowerCase();

  if (lower === qLower) return 100;
  if (lower.startsWith(qLower)) return 90;

  const words = lower.split(/[\s/_-]+/);
  const allTokensMatch = tokens.every((tok) => lower.includes(tok));
  if (!allTokensMatch) return 0;

  const allTokensPrefixWord = tokens.every((tok) =>
    words.some((w) => w.startsWith(tok))
  );
  if (allTokensPrefixWord) return 75;

  return 55;
}

function resolveVisitedRepoKeyForTerm(
  term: string,
  repoVisits: Record<string, RepoVisitRecord>,
  shortNameIndex: Map<string, string | null>
): string | null {
  const parsed = parseRepoInput(term);
  if (parsed) {
    const key = `${parsed.owner.toLowerCase()}/${parsed.repo.toLowerCase()}`;
    return repoVisits[key] ? key : null;
  }
  const normalized = term.trim().toLowerCase();
  if (!normalized || normalized.includes(' ')) return null;
  return shortNameIndex.get(normalized) ?? null;
}

const EMPTY_UID_SET = new Set<string>();

export default function SearchAutocomplete({
  value,
  onChange,
  onSubmitSearch,
  onSelectRepo,
  onSelectGitiHubUser,
  onSelectGitHubUser,
  onClear,
  history,
  onRemoveHistoryItem,
  onClearHistory,
  curatedApps,
  repoVisits,
  latestReleases,
  onCheckRepoReleases,
  currentUserUid = null,
  myFollowingUids = EMPTY_UID_SET,
  myFollowerUids = EMPTY_UID_SET,
  myOutgoingRequestUids = EMPTY_UID_SET,
  followBusyUid = null,
  onToggleFollowMember,
  onCancelFollowRequest,
  isOffline = false,
  autoFocus = false,
  defaultOpen = false,
  embedded = false,
  onRequestClose,
}: SearchAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [scope, setScope] = useState<SearchScope>('all');

  const [liveRepos, setLiveRepos] = useState<StoreApp[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);

  const [gitihubUsers, setGitihubUsers] = useState<PublicCuratorProfileData[]>([]);
  const [gitihubLoading, setGitihubLoading] = useState(false);

  const [githubUsers, setGithubUsers] = useState<GitHubUserSearchItem[]>([]);
  const [githubUsersLoading, setGithubUsersLoading] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  useEffect(() => {
    if (!autoFocus) return;
    const rafId = window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      if (input.value) {
        input.select();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [autoFocus]);

  const trimmed = value.trim();
  const isHandleMode = trimmed.startsWith('@');
  const effectiveQuery = isHandleMode ? trimmed.slice(1).trim() : trimmed;
  const directRepoRef = useMemo(
    () => (isHandleMode ? null : parseRepoInput(trimmed)),
    [trimmed, isHandleMode]
  );

  // Reset scope to 'all' when query is cleared
  useEffect(() => {
    if (!trimmed) {
      setScope('all');
    }
  }, [trimmed]);

  // Map unambiguous short repo names among visited repos
  const visitedShortNameIndex = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const key of Object.keys(repoVisits)) {
      const slashIdx = key.indexOf('/');
      if (slashIdx <= 0) continue;
      const shortName = key.slice(slashIdx + 1).toLowerCase();
      if (!shortName) continue;
      if (map.has(shortName)) {
        map.set(shortName, null);
      } else {
        map.set(shortName, key);
      }
    }
    return map;
  }, [repoVisits]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Debounced live search: GitiHub Users + GitHub Users + GitHub Repos
  useEffect(() => {
    if (isOffline || !isOpen || effectiveQuery.length === 0) {
      setLiveRepos([]);
      setLiveLoading(false);
      setGitihubUsers([]);
      setGitihubLoading(false);
      setGithubUsers([]);
      setGithubUsersLoading(false);
      return;
    }

    const controller = new AbortController();
    const shouldSearchGitiHub = Boolean(onSelectGitiHubUser);
    const shouldSearchGitHubUsers =
      Boolean(onSelectGitHubUser) && effectiveQuery.length >= 2 && !directRepoRef;
    const shouldSearchRepos =
      effectiveQuery.length >= 2 && !directRepoRef && !isHandleMode;

    if (shouldSearchGitiHub) setGitihubLoading(true);
    else {
      setGitihubUsers([]);
      setGitihubLoading(false);
    }

    if (shouldSearchGitHubUsers) setGithubUsersLoading(true);
    else {
      setGithubUsers([]);
      setGithubUsersLoading(false);
    }

    if (shouldSearchRepos) setLiveLoading(true);
    else {
      setLiveRepos([]);
      setLiveLoading(false);
    }

    const timer = window.setTimeout(() => {
      if (shouldSearchGitiHub) {
        searchGitiHubMembers(effectiveQuery, 6)
          .then((members) => {
            if (!controller.signal.aborted) {
              setGitihubUsers(members);
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setGitihubUsers([]);
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) {
              setGitihubLoading(false);
            }
          });
      }

      if (shouldSearchGitHubUsers) {
        searchGitHubUsers(effectiveQuery, controller.signal, 5)
          .then((users) => {
            if (!controller.signal.aborted) {
              setGithubUsers(users);
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setGithubUsers([]);
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) {
              setGithubUsersLoading(false);
            }
          });
      }

      if (shouldSearchRepos) {
        fetchSearchSuggestions(effectiveQuery, controller.signal)
          .then((results) => {
            if (!controller.signal.aborted) {
              setLiveRepos(results);
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setLiveRepos([]);
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) {
              setLiveLoading(false);
            }
          });
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    effectiveQuery,
    isOpen,
    directRepoRef,
    isHandleMode,
    isOffline,
    onSelectGitiHubUser,
    onSelectGitHubUser,
  ]);

  // Build unified suggestion sections with scoped tabs
  const {
    directItem,
    gitihubItems,
    githubUserItems,
    historyItems,
    keywordItems,
    repoItems,
    flatItems,
    totalRepoCount,
  } = useMemo(() => {
    const tokens = effectiveQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);

    // Case 1: Empty input -> Recent history + Trending suggestions
    if (trimmed.length === 0) {
      const recent: SuggestionItem[] = history.slice(0, 8).map((term) => ({
        id: `history:${term.toLowerCase()}`,
        kind: 'history',
        text: term,
      }));
      const recentSet = new Set(history.map((h) => h.toLowerCase()));
      const trendingLimit = recent.length >= 6 ? 0 : Math.max(4, 6 - recent.length);
      const trending: SuggestionItem[] = TRENDING_SEARCHES.filter(
        (term) => !recentSet.has(term.toLowerCase())
      )
        .slice(0, trendingLimit)
        .map((term) => ({
          id: `trending:${term}`,
          kind: 'trending',
          text: term,
        }));

      return {
        directItem: null as SuggestionItem | null,
        gitihubItems: [] as SuggestionItem[],
        githubUserItems: [] as SuggestionItem[],
        historyItems: recent,
        keywordItems: trending,
        repoItems: [] as SuggestionItem[],
        flatItems: [...recent, ...trending],
        totalRepoCount: 0,
      };
    }

    const direct: SuggestionItem | null = directRepoRef
      ? {
          id: `direct:${directRepoRef.owner}/${directRepoRef.repo}`,
          kind: 'direct-repo',
          owner: directRepoRef.owner,
          repo: directRepoRef.repo,
          label: `${directRepoRef.owner}/${directRepoRef.repo}`,
        }
      : null;

    const memberCap = scope === 'gitihub' ? 8 : isHandleMode ? 5 : 4;
    const matchedGitiHub: SuggestionItem[] = gitihubUsers
      .slice(0, memberCap)
      .map((member) => ({
        id: `gitihub:${member.slug}`,
        kind: 'gitihub-user',
        member,
      }));

    const ghUserCap = scope === 'github' ? 8 : isHandleMode ? 5 : 3;
    const matchedGitHubUsers: SuggestionItem[] = githubUsers
      .slice(0, ghUserCap)
      .map((user) => ({
        id: `github-user:${user.login.toLowerCase()}`,
        kind: 'github-user',
        user,
      }));

    const matchedHistory: SuggestionItem[] =
      tokens.length === 0
        ? []
        : history
            .map((term) => ({
              term,
              score: scorePhraseMatch(term, effectiveQuery, tokens),
            }))
            .filter((entry) => entry.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map((entry) => ({
              id: `history:${entry.term.toLowerCase()}`,
              kind: 'history',
              text: entry.term,
            }));

    const seenQueries = new Set<string>(
      matchedHistory.map((item) => (item.kind === 'history' ? item.text.toLowerCase() : ''))
    );

    const candidatePhrases = new Set<string>(SUGGESTION_PHRASES);
    for (const app of curatedApps) {
      candidatePhrases.add(app.name.toLowerCase());
      candidatePhrases.add(`${app.name.toLowerCase()} ${app.language.toLowerCase()}`);
      candidatePhrases.add(app.category.toLowerCase());
    }
    for (const repo of liveRepos) {
      if (repo.name.length >= 2) {
        candidatePhrases.add(repo.name.toLowerCase());
      }
      if (repo.language && repo.language !== 'Multi-language') {
        candidatePhrases.add(`${repo.name.toLowerCase()} ${repo.language.toLowerCase()}`);
      }
    }

    const matchedKeywords: SuggestionItem[] =
      isHandleMode || tokens.length === 0
        ? []
        : Array.from(candidatePhrases)
            .filter((phrase) => !seenQueries.has(phrase.toLowerCase()))
            .map((phrase) => ({
              phrase,
              score: scorePhraseMatch(phrase, effectiveQuery, tokens),
            }))
            .filter((entry) => entry.score > 0)
            .sort((a, b) => b.score - a.score || a.phrase.length - b.phrase.length)
            .slice(0, 4)
            .map((entry) => {
              seenQueries.add(entry.phrase.toLowerCase());
              return {
                id: `keyword:${entry.phrase}`,
                kind: 'keyword',
                text: entry.phrase,
              };
            });

    // Matching repositories: instant curated matches + live GitHub matches
    const repoMap = new Map<string, StoreApp>();
    if (tokens.length > 0 && !isHandleMode) {
      for (const app of curatedApps) {
        const haystack = `${app.name} ${app.owner}/${app.repo} ${app.tagline} ${app.language} ${app.category}`.toLowerCase();
        if (tokens.every((tok) => haystack.includes(tok))) {
          repoMap.set(app.id.toLowerCase(), app);
        }
      }
      for (const app of liveRepos) {
        const key = app.id.toLowerCase();
        if (!repoMap.has(key)) {
          repoMap.set(key, app);
        }
      }
    }

    const repoCap = scope === 'repos' ? 8 : 5;
    const matchedRepos: SuggestionItem[] = Array.from(repoMap.values())
      .slice(0, repoCap)
      .map((app) => ({
        id: `repo:${app.id}`,
        kind: 'repo',
        app,
      }));

    // Apply scope filter
    const visibleDirect = scope === 'all' || scope === 'repos' ? direct : null;
    const visibleGitiHub = scope === 'all' || scope === 'gitihub' ? matchedGitiHub : [];
    const visibleGitHubUsers = scope === 'all' || scope === 'github' ? matchedGitHubUsers : [];
    const visibleHistory = scope === 'all' || scope === 'repos' ? matchedHistory : [];
    const visibleKeywords = scope === 'all' || scope === 'repos' ? matchedKeywords : [];
    const visibleRepos = scope === 'all' || scope === 'repos' ? matchedRepos : [];

    const all: SuggestionItem[] = isHandleMode
      ? [
          ...visibleGitiHub,
          ...visibleGitHubUsers,
          ...(visibleDirect ? [visibleDirect] : []),
          ...visibleRepos,
        ]
      : [
          ...(visibleDirect ? [visibleDirect] : []),
          ...visibleGitiHub,
          ...visibleGitHubUsers,
          ...visibleHistory,
          ...visibleKeywords,
          ...visibleRepos,
        ];

    return {
      directItem: visibleDirect,
      gitihubItems: visibleGitiHub,
      githubUserItems: visibleGitHubUsers,
      historyItems: visibleHistory,
      keywordItems: visibleKeywords,
      repoItems: visibleRepos,
      flatItems: all,
      totalRepoCount: repoMap.size + (direct ? 1 : 0),
    };
  }, [
    trimmed,
    effectiveQuery,
    isHandleMode,
    directRepoRef,
    history,
    curatedApps,
    liveRepos,
    gitihubUsers,
    githubUsers,
    scope,
  ]);

  // Reset active highlight when list changes
  useEffect(() => {
    setActiveIndex(-1);
  }, [trimmed, scope, history.length, liveRepos.length, gitihubUsers.length, githubUsers.length]);

  // Check latest releases on demand for visited repos
  useEffect(() => {
    if (isOffline || !onCheckRepoReleases) return;
    const candidates: string[] = [];

    if (directRepoRef) {
      const key = `${directRepoRef.owner.toLowerCase()}/${directRepoRef.repo.toLowerCase()}`;
      if (repoVisits[key] && !(key in latestReleases)) {
        candidates.push(`${directRepoRef.owner}/${directRepoRef.repo}`);
      }
    }

    if (isOpen) {
      for (const item of repoItems) {
        if (item.kind !== 'repo') continue;
        const key = `${item.app.owner.toLowerCase()}/${item.app.repo.toLowerCase()}`;
        if (repoVisits[key] && !(key in latestReleases)) {
          candidates.push(`${item.app.owner}/${item.app.repo}`);
        }
      }
    }

    if (candidates.length > 0) {
      onCheckRepoReleases(candidates);
    }
  }, [directRepoRef, isOpen, repoItems, repoVisits, latestReleases, onCheckRepoReleases, isOffline]);

  const getNewReleaseForKey = (repoKey: string | null): LatestReleaseSummary | null => {
    if (!repoKey) return null;
    const visit = repoVisits[repoKey];
    const latest = latestReleases[repoKey];
    return hasNewReleaseSinceVisit(visit, latest) ? (latest ?? null) : null;
  };

  const historyNewReleaseMap = useMemo(() => {
    const updates = new Map<string, { repoKey: string; release: LatestReleaseSummary }>();
    for (const term of history) {
      const repoKey = resolveVisitedRepoKeyForTerm(term, repoVisits, visitedShortNameIndex);
      if (!repoKey) continue;
      const latest = latestReleases[repoKey];
      if (hasNewReleaseSinceVisit(repoVisits[repoKey], latest) && latest) {
        updates.set(term.toLowerCase(), { repoKey, release: latest });
      }
    }
    return updates;
  }, [history, repoVisits, visitedShortNameIndex, latestReleases]);

  const directRepoNewRelease = useMemo(() => {
    if (!directRepoRef) return null;
    const key = `${directRepoRef.owner.toLowerCase()}/${directRepoRef.repo.toLowerCase()}`;
    return getNewReleaseForKey(key);
  }, [directRepoRef, repoVisits, latestReleases]);

  const uniqueHistoryNewReleasesCount = useMemo(() => {
    const repoKeys = new Set<string>();
    for (const entry of historyNewReleaseMap.values()) {
      repoKeys.add(entry.repoKey);
    }
    return repoKeys.size;
  }, [historyNewReleaseMap]);

  const inputHasNewReleaseDot = Boolean(directRepoNewRelease) || uniqueHistoryNewReleasesCount > 0;
  const inputIndicatorTitle =
    directRepoNewRelease && directRepoRef
      ? `New release ${directRepoNewRelease.tagName} for ${directRepoRef.owner}/${directRepoRef.repo} since your last visit`
      : uniqueHistoryNewReleasesCount === 1
        ? '1 recently searched repository has a new release since your last visit'
        : `${uniqueHistoryNewReleasesCount} recently searched repositories have new releases since your last visit`;

  const executeItem = (item: SuggestionItem) => {
    setIsOpen(false);
    setActiveIndex(-1);

    if (item.kind === 'direct-repo') {
      onChange(item.label);
      onSubmitSearch(item.label);
      return;
    }

    if (item.kind === 'gitihub-user') {
      onSelectGitiHubUser?.(item.member.slug);
      return;
    }

    if (item.kind === 'github-user') {
      onSelectGitHubUser?.(item.user.login);
      return;
    }

    if (item.kind === 'repo') {
      onSelectRepo(item.app.owner, item.app.repo, item.app);
      return;
    }

    onChange(item.text);
    onSubmitSearch(item.text);
  };

  const handleFillQuery = (text: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onChange(text);
    setIsOpen(true);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }

    if (e.key === 'Escape') {
      if (embedded && onRequestClose) {
        e.preventDefault();
        onRequestClose();
        return;
      }
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (e.key === 'Tab') {
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (flatItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && activeIndex < flatItems.length) {
      e.preventDefault();
      executeItem(flatItems[activeIndex]);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsOpen(false);
    setActiveIndex(-1);

    // If user typed @username and pressed Enter directly, jump to matching GitiHub profile
    if (isHandleMode && effectiveQuery.length >= 2 && onSelectGitiHubUser) {
      const exactMember = gitihubUsers.find(
        (m) => m.slug.toLowerCase() === effectiveQuery.toLowerCase()
      );
      if (exactMember) {
        onSelectGitiHubUser(exactMember.slug);
        return;
      }
      if (gitihubUsers.length > 0 && scope !== 'github') {
        onSelectGitiHubUser(gitihubUsers[0].slug);
        return;
      }
      if (githubUsers.length > 0 && onSelectGitHubUser) {
        onSelectGitHubUser(githubUsers[0].login);
        return;
      }
    }

    onSubmitSearch(isHandleMode ? effectiveQuery : value);
  };

  const anyLoading = liveLoading || gitihubLoading || githubUsersLoading;
  const hasSocialSearch = Boolean(onSelectGitiHubUser || onSelectGitHubUser);
  const showDropdown =
    isOpen &&
    (flatItems.length > 0 ||
      (trimmed.length >= 1 && (anyLoading || hasSocialSearch)));

  const getIndexOf = (id: string) => flatItems.findIndex((i) => i.id === id);

  const scopeTabs: { id: SearchScope; label: string; count?: number }[] = [
    { id: 'all', label: 'All' },
    ...(onSelectGitiHubUser
      ? [{ id: 'gitihub' as const, label: 'GitiHub Users', count: gitihubUsers.length }]
      : []),
    ...(onSelectGitHubUser
      ? [{ id: 'github' as const, label: 'GitHub Users', count: githubUsers.length }]
      : []),
    { id: 'repos', label: 'Repos', count: totalRepoCount },
  ];

  return (
    <div ref={containerRef} className={embedded ? 'w-full relative' : 'mt-7 max-w-xl relative'}>
      <form onSubmit={handleFormSubmit}>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <span
              className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none inline-flex items-center justify-center"
              aria-hidden="true"
            >
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500" />
              {inputHasNewReleaseDot && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0E121B]" />
              )}
            </span>
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showDropdown}
              aria-controls={listboxId}
              aria-activedescendant={
                activeIndex >= 0 && flatItems[activeIndex]
                  ? `${listboxId}-opt-${activeIndex}`
                  : undefined
              }
              value={value}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                onChange(e.target.value);
                setIsOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search repos, @GitiHub users, GitHub devs, or owner/repo..."
              aria-label={
                inputHasNewReleaseDot
                  ? `Search repositories, GitiHub users, or GitHub users. ${inputIndicatorTitle}`
                  : 'Search repositories, GitiHub users, or GitHub users'
              }
              title={inputHasNewReleaseDot ? inputIndicatorTitle : undefined}
              autoComplete="off"
              spellCheck={false}
              data-hero-search-input={!embedded ? 'true' : undefined}
              className="w-full pl-10 pr-10 py-3 text-sm rounded-lg border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs transition-[border-color,box-shadow] duration-150 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D4ED8]/10 dark:focus:ring-[#60A5FA]/15 focus:outline-none"
            />
            {value ? (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  inputRef.current?.focus();
                  setIsOpen(true);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : !embedded ? (
              <kbd
                aria-hidden="true"
                title="Press / to focus search"
                className="hidden sm:inline-flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2 min-w-[22px] h-5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#191F2C] font-mono text-[11px] text-slate-400 dark:text-slate-500 pointer-events-none"
              >
                /
              </kbd>
            ) : null}
          </div>
          <button
            type="submit"
            title={
              isOffline
                ? 'Working offline — live search requires an internet connection'
                : undefined
            }
            className={`px-5 py-3 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isOffline
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300/80 dark:hover:bg-slate-700'
                : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white'
            }`}
          >
            {isOffline && <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />}
            <span>{isOffline ? 'Offline' : 'Search'}</span>
          </button>
        </div>
      </form>

      {/* Unified Premium Autocomplete Popover */}
      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Search suggestions"
          className={
            embedded
              ? 'mt-3 border-t border-slate-100 dark:border-slate-800/80 bg-white dark:bg-[#10141E] overflow-hidden'
              : 'absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] shadow-lg shadow-slate-900/10 dark:shadow-black/50 overflow-hidden'
          }
        >
          {/* Scoped Filter Bar (shown while typing) */}
          {trimmed.length > 0 && hasSocialSearch && (
            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0D111A] flex items-center gap-1 overflow-x-auto">
              {scopeTabs.map((tab) => {
                const active = scope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setScope(tab.id);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-[#111318] dark:bg-[#2563EB] text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {typeof tab.count === 'number' && tab.count > 0 && (
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          active ? 'text-white/80' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
              {isHandleMode && (
                <span className="ml-auto text-[10px] font-mono text-blue-600 dark:text-blue-400 shrink-0 pl-2">
                  @handle search
                </span>
              )}
            </div>
          )}

          <div
            className={
              embedded
                ? 'max-h-[52vh] overflow-y-auto py-1.5 refined-scrollbar'
                : 'max-h-[440px] overflow-y-auto py-1.5 refined-scrollbar'
            }
          >
            {/* Direct Repository Shortcut */}
            {directItem && directItem.kind === 'direct-repo' && (() => {
              const idx = getIndexOf(directItem.id);
              const isActive = idx === activeIndex;
              return (
                <div className="border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-1">
                  <button
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      executeItem(directItem);
                    }}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-sm transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#F1F5FD] dark:bg-[#1D2840]'
                        : 'hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="relative shrink-0 inline-flex">
                        <FolderGit2 className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                        {directRepoNewRelease && (
                          <span
                            className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#121620]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <span className="truncate">
                        <span className="text-slate-500 dark:text-slate-400">Open repository </span>
                        <span className="font-mono font-semibold text-[#111318] dark:text-slate-100">
                          {directItem.label}
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      {directRepoNewRelease && (
                        <span
                          title={`New release ${directRepoNewRelease.tagName} published ${formatRelativeDate(directRepoNewRelease.publishedAt)} since your last visit`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                          <span>{directRepoNewRelease.tagName}</span>
                        </span>
                      )}
                      <ArrowUpRight className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* GitiHub Users Section (Followable!) */}
            {(scope === 'all' || scope === 'gitihub') &&
              Boolean(onSelectGitiHubUser) &&
              (gitihubItems.length > 0 ||
                (effectiveQuery.length >= 1 && gitihubLoading) ||
                (scope === 'gitihub' && effectiveQuery.length >= 1 && !gitihubLoading)) && (
                <div className="pb-1.5 mb-1 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="px-3.5 pt-1.5 pb-1 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <Users className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                      <span>GitiHub Users</span>
                    </span>
                    {gitihubLoading && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Searching...</span>
                      </span>
                    )}
                  </div>

                  {gitihubItems.length === 0 && !gitihubLoading && scope === 'gitihub' ? (
                    <div className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No GitiHub users found for &ldquo;{effectiveQuery}&rdquo;
                    </div>
                  ) : (
                    gitihubItems.map((item) => {
                      if (item.kind !== 'gitihub-user') return null;
                      const { member } = item;
                      const idx = getIndexOf(item.id);
                      const isActive = idx === activeIndex;
                      const isSelf = Boolean(currentUserUid && currentUserUid === member.ownerUid);
                      const isFollowing = myFollowingUids.has(member.ownerUid);
                      const followsYou = myFollowerUids.has(member.ownerUid);
                      const isRequested = myOutgoingRequestUids.has(member.ownerUid);
                      const initials = member.displayName.slice(0, 2).toUpperCase();

                      return (
                        <div
                          key={item.id}
                          id={`${listboxId}-opt-${idx}`}
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            executeItem(item);
                          }}
                          className={`px-3.5 py-2 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#F1F5FD] dark:bg-[#1D2840]'
                              : 'hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {member.avatarUrl ? (
                              <img
                                src={member.avatarUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 object-cover shrink-0 bg-white dark:bg-[#0E121B]"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                                {initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-semibold text-[#111318] dark:text-slate-100 truncate">
                                  <HighlightedText text={member.displayName} query={effectiveQuery} />
                                </span>
                                {member.isVerified && (
                                  <BadgeCheck
                                    className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                                    aria-label="Verified GitiHub member"
                                  />
                                )}
                                {member.accountPrivacy === 'private' && (
                                  <Lock
                                    className="w-3 h-3 text-slate-400 shrink-0"
                                    aria-label="Private account"
                                  />
                                )}
                                {followsYou && !isSelf && (
                                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded shrink-0">
                                    Follows you
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                                <span className="font-mono text-[11px]">
                                  @<HighlightedText text={member.slug} query={effectiveQuery} />
                                </span>
                                {(member.followersCount ?? 0) > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums text-[11px]">
                                      {formatCompactNumber(member.followersCount ?? 0)}{' '}
                                      {member.followersCount === 1 ? 'follower' : 'followers'}
                                    </span>
                                  </>
                                )}
                                {member.headline && (
                                  <>
                                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                                    <span className="hidden sm:inline truncate text-[11px]">
                                      {member.headline}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {onToggleFollowMember && !isSelf && (
                            <div
                              className="shrink-0"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                              }}
                            >
                              <FollowActionButton
                                size="xs"
                                isFollowing={isFollowing}
                                isRequested={isRequested}
                                followsYou={followsYou}
                                targetAccountPrivacy={member.accountPrivacy}
                                busy={followBusyUid === member.ownerUid}
                                onFollowToggle={(e) => {
                                  e.stopPropagation();
                                  void onToggleFollowMember({
                                    targetUid: member.ownerUid,
                                    targetUsername: member.slug,
                                    targetDisplayName: member.displayName,
                                    targetAvatarUrl: member.avatarUrl,
                                    targetAccountPrivacy: member.accountPrivacy,
                                  });
                                }}
                                onCancelRequest={
                                  onCancelFollowRequest
                                    ? (e) => {
                                        e.stopPropagation();
                                        void onCancelFollowRequest(member.ownerUid);
                                      }
                                    : undefined
                                }
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

            {/* GitHub Users Section — STRICTLY VIEW-ONLY, NO FOLLOW BUTTON */}
            {(scope === 'all' || scope === 'github') &&
              Boolean(onSelectGitHubUser) &&
              (githubUserItems.length > 0 ||
                (effectiveQuery.length >= 2 && githubUsersLoading) ||
                (scope === 'github' && effectiveQuery.length >= 2 && !githubUsersLoading)) && (
                <div className="pb-1.5 mb-1 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="px-3.5 pt-1.5 pb-1 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                      <span>GitHub Users</span>
                      <span className="font-normal text-slate-400 dark:text-slate-500">
                        · View only
                      </span>
                    </span>
                    {githubUsersLoading && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Searching GitHub...</span>
                      </span>
                    )}
                  </div>

                  {githubUserItems.length === 0 && !githubUsersLoading && scope === 'github' ? (
                    <div className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No GitHub developers found for &ldquo;{effectiveQuery}&rdquo;
                    </div>
                  ) : (
                    githubUserItems.map((item) => {
                      if (item.kind !== 'github-user') return null;
                      const { user } = item;
                      const idx = getIndexOf(item.id);
                      const isActive = idx === activeIndex;

                      return (
                        <button
                          key={item.id}
                          id={`${listboxId}-opt-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            executeItem(item);
                          }}
                          className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#F1F5FD] dark:bg-[#1D2840]'
                              : 'hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B]'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0 flex-1">
                            {user.avatarUrl ? (
                              <img
                                src={user.avatarUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 object-cover shrink-0 bg-white dark:bg-[#0E121B]"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-semibold text-slate-500 shrink-0">
                                {user.login.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-mono truncate">
                                <HighlightedText text={user.login} query={effectiveQuery} />
                              </span>
                              <span className="block text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                GitHub {user.type} · Public repositories
                              </span>
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
                            <span>View</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

            {/* Recent Searches (History) */}
            {historyItems.length > 0 && (
              <div>
                <div className="px-3.5 pt-1.5 pb-1 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    <span>{trimmed ? 'From your search history' : 'Recent searches'}</span>
                    {uniqueHistoryNewReleasesCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                        <span>
                          {uniqueHistoryNewReleasesCount === 1
                            ? '1 new release'
                            : `${uniqueHistoryNewReleasesCount} new releases`}
                        </span>
                      </span>
                    )}
                  </span>
                  {!trimmed && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onClearHistory();
                      }}
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {historyItems.map((item) => {
                  if (item.kind !== 'history') return null;
                  const idx = getIndexOf(item.id);
                  const isActive = idx === activeIndex;
                  const newReleaseEntry = historyNewReleaseMap.get(item.text.toLowerCase());
                  const releaseTooltip = newReleaseEntry
                    ? `New release ${newReleaseEntry.release.tagName} for ${repoVisits[newReleaseEntry.repoKey]?.fullName ?? newReleaseEntry.repoKey} (${formatRelativeDate(newReleaseEntry.release.publishedAt)}) since your last visit`
                    : undefined;
                  return (
                    <div
                      key={item.id}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        executeItem(item);
                      }}
                      className={`px-3.5 py-2 flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F1F5FD] dark:bg-[#1D2840]'
                          : 'hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="relative shrink-0 inline-flex" title={releaseTooltip}>
                          <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                          {newReleaseEntry && (
                            <span
                              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#121620]"
                              aria-label={releaseTooltip}
                            />
                          )}
                        </span>
                        <span className="truncate">
                          <HighlightedText text={item.text} query={trimmed} />
                        </span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {newReleaseEntry && (
                          <span
                            title={releaseTooltip}
                            className="inline-flex items-center gap-1.5 text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400 mr-1"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                            <span className="max-w-[90px] truncate">{newReleaseEntry.release.tagName}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onMouseDown={(e) => handleFillQuery(item.text, e)}
                          title={`Fill "${item.text}" into search box`}
                          aria-label={`Fill "${item.text}" into search box`}
                          className="p-1 rounded text-slate-400 dark:text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                        >
                          <ArrowUpLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onRemoveHistoryItem(item.text);
                          }}
                          title="Remove from search history"
                          aria-label={`Remove "${item.text}" from search history`}
                          className="p-1 rounded text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Word-Matching Suggestions OR Trending Searches */}
            {keywordItems.length > 0 && (
              <div className={historyItems.length > 0 ? 'mt-1 pt-1 border-t border-slate-100 dark:border-slate-800' : ''}>
                {!trimmed && (
                  <div className="px-3.5 pt-1.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    Trending searches
                  </div>
                )}
                {keywordItems.map((item) => {
                  if (item.kind !== 'keyword' && item.kind !== 'trending') return null;
                  const idx = getIndexOf(item.id);
                  const isActive = idx === activeIndex;
                  return (
                    <div
                      key={item.id}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        executeItem(item);
                      }}
                      className={`px-3.5 py-2 flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F1F5FD] dark:bg-[#1D2840]'
                          : 'hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0 flex-1">
                        {item.kind === 'trending' ? (
                          <TrendingUp className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                        ) : (
                          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                        )}
                        <span className="truncate">
                          <HighlightedText text={item.text} query={trimmed} />
                        </span>
                      </span>

                      <button
                        type="button"
                        onMouseDown={(e) => handleFillQuery(item.text, e)}
                        title={`Use "${item.text}"`}
                        aria-label={`Fill "${item.text}" into search box`}
                        className="p-1 rounded text-slate-400 dark:text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors shrink-0 cursor-pointer"
                      >
                        <ArrowUpLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Matching Repositories (Curated + Live GitHub Autocomplete) */}
            {(scope === 'all' || scope === 'repos') &&
              (repoItems.length > 0 || (effectiveQuery.length >= 2 && liveLoading)) && (
                <div
                  className={
                    historyItems.length > 0 || keywordItems.length > 0
                      ? 'mt-1 pt-1 border-t border-slate-100 dark:border-slate-800'
                      : ''
                  }
                >
                  <div className="px-3.5 pt-1.5 pb-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      Matching repositories
                    </span>
                    {liveLoading && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Finding live repos...</span>
                      </span>
                    )}
                  </div>

                  {repoItems.map((item) => {
                    if (item.kind !== 'repo') return null;
                    const idx = getIndexOf(item.id);
                    const isActive = idx === activeIndex;
                    const { app } = item;
                    const repoKey = `${app.owner.toLowerCase()}/${app.repo.toLowerCase()}`;
                    const repoNewRelease = getNewReleaseForKey(repoKey);
                    return (
                      <button
                        key={item.id}
                        id={`${listboxId}-opt-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          executeItem(item);
                        }}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#F1F5FD] dark:bg-[#1D2840]'
                            : 'hover:bg-[#F8F9FB] dark:hover:bg-[#181E2B]'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="relative shrink-0 inline-flex">
                            {app.avatarUrl ? (
                              <img
                                src={app.avatarUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded border border-slate-200 dark:border-slate-700 object-cover shrink-0 bg-white dark:bg-[#0E121B]"
                              />
                            ) : (
                              <FolderGit2 className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                            )}
                            {repoNewRelease && (
                              <span
                                title={`New release ${repoNewRelease.tagName} published ${formatRelativeDate(repoNewRelease.publishedAt)} since your last visit`}
                                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#121620]"
                                aria-label={`New release ${repoNewRelease.tagName} since your last visit`}
                              />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm truncate">
                              <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                                {app.owner}/
                              </span>
                              <HighlightedText text={app.repo} query={trimmed} />
                            </span>
                            <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                              {app.tagline}
                            </span>
                          </span>
                        </span>

                        <span className="flex items-center gap-2.5 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {repoNewRelease && (
                            <span
                              title={`New release ${repoNewRelease.tagName} published ${formatRelativeDate(repoNewRelease.publishedAt)} since your last visit`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                              <span className="max-w-[76px] truncate">{repoNewRelease.tagName}</span>
                            </span>
                          )}
                          <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
                            {app.language}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                            {formatCompactNumber(app.stars)}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

            {/* Empty state when typing in 'all' or 'repos' with zero matches after loading */}
            {trimmed.length >= 2 &&
              !anyLoading &&
              flatItems.length === 0 &&
              scope !== 'gitihub' &&
              scope !== 'github' && (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Press <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">Enter</span> to search GitHub for &ldquo;{trimmed}&rdquo;
                </div>
              )}
          </div>

          {isOffline && (
            <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-amber-50/70 dark:bg-amber-950/30 flex items-center gap-2 text-[11px] text-amber-900 dark:text-amber-200">
              <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span>Working offline — live GitHub and user search are paused.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
