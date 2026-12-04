import { useState } from 'react';
import { RefreshCw, Star, Unlink } from 'lucide-react';
import type {
  ConnectedOrganization,
  GitHubStarsSyncConfig,
  LibraryCollection,
  StarsSyncOutcome,
} from '../../types/store';
import type { OrgSyncOutcome } from '../LibraryDrawer';
import { formatRelativeDate } from '../../lib/githubApi';
import OrganizationSync from './OrganizationSync';

interface GitHubConnectionsProps {
  githubUsername: string | null;
  collections: LibraryCollection[];
  connectedOrganizations: ConnectedOrganization[];
  starsSyncConfig: GitHubStarsSyncConfig;
  starsSyncing: boolean;
  starsSyncError: string | null;
  onEnableAutoImportStars: (usernameInput: string) => Promise<StarsSyncOutcome>;
  onDisableAutoImportStars: () => void;
  onSyncGitHubStars: (usernameOverride?: string) => Promise<StarsSyncOutcome>;
  onConnectOrganization: (options: {
    orgInput: string;
    targetCollectionId: string | 'auto';
    includeForks: boolean;
    includeArchived: boolean;
  }) => Promise<OrgSyncOutcome>;
  onSyncOrganization: (org: ConnectedOrganization) => Promise<OrgSyncOutcome>;
  onDisconnectOrganization: (orgId: string) => void;
}

export default function GitHubConnections({
  githubUsername,
  collections,
  connectedOrganizations,
  starsSyncConfig,
  starsSyncing,
  starsSyncError,
  onEnableAutoImportStars,
  onDisableAutoImportStars,
  onSyncGitHubStars,
  onConnectOrganization,
  onSyncOrganization,
  onDisconnectOrganization,
}: GitHubConnectionsProps) {
  const [starsFormOpen, setStarsFormOpen] = useState(false);
  const [starsUsernameInput, setStarsUsernameInput] = useState(
    starsSyncConfig.username || githubUsername || ''
  );
  const [starsNotice, setStarsNotice] = useState<string | null>(null);
  const [starsLocalError, setStarsLocalError] = useState<string | null>(null);

  const handleConnectStars = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = starsUsernameInput.trim().replace(/^@+/, '');
    if (!cleaned) {
      setStarsLocalError('Enter your GitHub username.');
      return;
    }
    setStarsLocalError(null);
    setStarsNotice(null);
    try {
      const outcome = await onEnableAutoImportStars(cleaned);
      setStarsFormOpen(false);
      setStarsNotice(
        `Connected @${outcome.username || cleaned} · imported ${outcome.addedCount} starred ${outcome.addedCount === 1 ? 'repository' : 'repositories'}.`
      );
    } catch (err) {
      setStarsLocalError(err instanceof Error ? err.message : 'Unable to connect GitHub Stars.');
    }
  };

  const handleManualSync = async () => {
    setStarsLocalError(null);
    setStarsNotice(null);
    try {
      const outcome = await onSyncGitHubStars();
      setStarsNotice(
        outcome.addedCount > 0
          ? `Imported ${outcome.addedCount} newly starred ${outcome.addedCount === 1 ? 'repository' : 'repositories'}.`
          : `GitHub Stars are up to date (${outcome.totalFetched} checked).`
      );
    } catch (err) {
      setStarsLocalError(err instanceof Error ? err.message : 'Unable to sync GitHub Stars.');
    }
  };

  return (
    <div className="space-y-5">
      {/* GitHub Stars Auto-Import */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-500" />
              GitHub Stars Synchronization
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automatically mirror public GitHub starred repositories into your saved library without duplicating entries.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold shrink-0 ${
              starsSyncConfig.enabled
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {starsSyncConfig.enabled ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {starsSyncConfig.enabled && starsSyncConfig.username ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131D] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Synced GitHub Account:{' '}
                  <span className="font-mono text-blue-700 dark:text-blue-400">
                    @{starsSyncConfig.username}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {starsSyncConfig.lastSyncedAt
                    ? `Last synced ${formatRelativeDate(starsSyncConfig.lastSyncedAt)}`
                    : 'Not synced yet'}
                </p>
              </div>

              <div className="flex items-center flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  disabled={starsSyncing}
                  onClick={() => void handleManualSync()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${starsSyncing ? 'animate-spin' : ''}`} />
                  <span>{starsSyncing ? 'Syncing…' : 'Sync Stars Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStarsUsernameInput(starsSyncConfig.username || '');
                    setStarsFormOpen((v) => !v);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Change Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDisableAutoImportStars();
                    setStarsNotice('GitHub Stars auto-import disabled.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 cursor-pointer"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  <span>Disable</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Connect your public GitHub username to automatically import starred repositories into a dedicated collection.
              </p>
              {!starsFormOpen && (
                <button
                  type="button"
                  onClick={() => setStarsFormOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  <Star className="h-3.5 w-3.5" />
                  <span>Connect GitHub Stars</span>
                </button>
              )}
            </div>
          )}

          {starsFormOpen && (
            <form
              onSubmit={(e) => void handleConnectStars(e)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0E131D] p-4 flex flex-col sm:flex-row sm:items-end gap-3"
            >
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="dash-stars-username"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  GitHub Username
                </label>
                <input
                  id="dash-stars-username"
                  type="text"
                  value={starsUsernameInput}
                  onChange={(e) => setStarsUsernameInput(e.target.value)}
                  placeholder="octocat"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={starsSyncing}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {starsSyncing ? 'Importing…' : 'Enable & Sync'}
                </button>
                <button
                  type="button"
                  onClick={() => setStarsFormOpen(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {(starsLocalError || starsSyncError) && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {starsLocalError || starsSyncError}
            </div>
          )}
          {starsNotice && (
            <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {starsNotice}
            </div>
          )}
        </div>
      </section>

      {/* Connected GitHub Organizations */}
      <OrganizationSync
        connectedOrganizations={connectedOrganizations}
        collections={collections}
        onConnectOrganization={onConnectOrganization}
        onSyncOrganization={onSyncOrganization}
        onDisconnectOrganization={onDisconnectOrganization}
      />
    </div>
  );
}
