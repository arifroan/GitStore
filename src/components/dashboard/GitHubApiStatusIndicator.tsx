import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { formatRelativeDate } from '../../lib/githubApi';

type StatusIndicatorLevel = 'none' | 'minor' | 'major' | 'critical' | 'maintenance';

interface GitHubApiStatusSnapshot {
  indicator: StatusIndicatorLevel;
  description: string;
  apiComponentStatus: string;
  updatedAt: string | null;
  statusPageUrl: string;
  fetchedAt: string;
}

const POLL_INTERVAL_MS = 60_000;

function formatComponentStatus(raw: string): string {
  switch (raw) {
    case 'operational':
      return 'Operational';
    case 'degraded_performance':
      return 'Degraded Performance';
    case 'partial_outage':
      return 'Partial Outage';
    case 'major_outage':
      return 'Major Outage';
    case 'under_maintenance':
      return 'Under Maintenance';
    default:
      return raw
        .split('_')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
  }
}

async function fetchGitHubApiStatus(signal?: AbortSignal): Promise<GitHubApiStatusSnapshot> {
  // Prefer same-origin server proxy to avoid CORS issues and leverage server caching
  try {
    const proxyRes = await fetch('/api/github/status', {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (proxyRes.ok) {
      const data = (await proxyRes.json()) as GitHubApiStatusSnapshot;
      if (data && typeof data.description === 'string') {
        return data;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // Direct public GitHub Statuspage v2 fallback
  const directRes = await fetch('https://www.githubstatus.com/api/v2/summary.json', {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!directRes.ok) {
    throw new Error(`Status feed returned HTTP ${directRes.status}`);
  }
  const json = (await directRes.json()) as {
    page?: { updated_at?: string; url?: string };
    status?: { indicator?: string; description?: string };
    components?: Array<{ name?: string; status?: string }>;
  };

  const rawIndicator = json.status?.indicator ?? 'none';
  const indicator: StatusIndicatorLevel =
    rawIndicator === 'minor' ||
    rawIndicator === 'major' ||
    rawIndicator === 'critical' ||
    rawIndicator === 'maintenance'
      ? rawIndicator
      : 'none';

  const apiComponent = Array.isArray(json.components)
    ? json.components.find(
        (c) => typeof c.name === 'string' && c.name.toLowerCase().includes('api requests')
      )
    : undefined;

  return {
    indicator,
    description: json.status?.description?.trim() || 'All Systems Operational',
    apiComponentStatus: apiComponent?.status || 'operational',
    updatedAt: json.page?.updated_at ?? null,
    statusPageUrl: json.page?.url || 'https://www.githubstatus.com',
    fetchedAt: new Date().toISOString(),
  };
}

export default function GitHubApiStatusIndicator() {
  const [status, setStatus] = useState<GitHubApiStatusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadStatus = useCallback(async (isManual = false, signal?: AbortSignal) => {
    if (isManual) {
      setRefreshing(true);
    }
    try {
      const next = await fetchGitHubApiStatus(signal);
      setStatus(next);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'Status unavailable');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadStatus(false, controller.signal);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadStatus(false);
      }
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadStatus]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const visualState = (() => {
    if (loading && !status) {
      return {
        dot: 'bg-slate-400 dark:bg-slate-500',
        shortLabel: 'Checking…',
        tone: 'text-slate-600 dark:text-slate-300',
      };
    }
    if (error && !status) {
      return {
        dot: 'bg-slate-400 dark:bg-slate-500',
        shortLabel: 'Unavailable',
        tone: 'text-slate-600 dark:text-slate-400',
      };
    }
    const apiState = status?.apiComponentStatus ?? 'operational';
    const ind = status?.indicator ?? 'none';

    if (apiState === 'major_outage' || ind === 'critical') {
      return {
        dot: 'bg-rose-600 dark:bg-rose-500',
        shortLabel: 'Outage',
        tone: 'text-rose-700 dark:text-rose-400',
      };
    }
    if (
      apiState === 'partial_outage' ||
      apiState === 'degraded_performance' ||
      ind === 'major' ||
      ind === 'minor'
    ) {
      return {
        dot: 'bg-amber-500 dark:bg-amber-400',
        shortLabel: apiState === 'partial_outage' ? 'Partial Outage' : 'Degraded',
        tone: 'text-amber-700 dark:text-amber-400',
      };
    }
    if (apiState === 'under_maintenance' || ind === 'maintenance') {
      return {
        dot: 'bg-blue-600 dark:bg-blue-400',
        shortLabel: 'Maintenance',
        tone: 'text-blue-700 dark:text-blue-400',
      };
    }
    return {
      dot: 'bg-emerald-500 dark:bg-emerald-400',
      shortLabel: 'Operational',
      tone: 'text-emerald-700 dark:text-emerald-400',
    };
  })();

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={
          status
            ? `GitHub API: ${formatComponentStatus(status.apiComponentStatus)} (${status.description})`
            : 'Check GitHub API operational status'
        }
        className="inline-flex items-center gap-2 px-2.5 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#181E2B] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-xs cursor-pointer"
      >
        <span className={`h-2 w-2 rounded-full shrink-0 ${visualState.dot}`} aria-hidden="true" />
        <span className="font-medium text-slate-600 dark:text-slate-300 hidden sm:inline">
          GitHub API:
        </span>
        <span className={`font-semibold whitespace-nowrap ${visualState.tone}`}>
          {visualState.shortLabel}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="GitHub API operational status details"
          className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] z-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] shadow-lg p-3.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <span className="font-display font-semibold text-slate-900 dark:text-white">
              GitHub API Status
            </span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadStatus(true)}
              aria-label="Refresh GitHub API status"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {error && !status ? (
            <p className="mt-2.5 text-slate-600 dark:text-slate-400">
              Could not load live status feed ({error}).
            </p>
          ) : status ? (
            <div className="mt-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">API Requests</span>
                <span className={`inline-flex items-center gap-1.5 font-semibold ${visualState.tone}`}>
                  <span className={`h-2 w-2 rounded-full ${visualState.dot}`} aria-hidden="true" />
                  {formatComponentStatus(status.apiComponentStatus)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Platform</span>
                <span className="font-medium text-slate-800 dark:text-slate-200 text-right truncate">
                  {status.description}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                <span>
                  Checked {formatRelativeDate(status.fetchedAt)}
                </span>
                <a
                  href={status.statusPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-sans font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  <span>Statuspage</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : (
            <p className="mt-2.5 text-slate-500 dark:text-slate-400">
              Checking GitHub status feed…
            </p>
          )}
        </div>
      )}
    </div>
  );
}
