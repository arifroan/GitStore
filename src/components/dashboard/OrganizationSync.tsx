import { useState } from 'react';
import { Building2, Plus, RefreshCw, Unlink } from 'lucide-react';
import type { ConnectedOrganization, LibraryCollection } from '../../types/store';
import type { OrgSyncOutcome } from '../LibraryDrawer';
import { formatRelativeDate } from '../../lib/githubApi';

interface OrganizationSyncProps {
  connectedOrganizations: ConnectedOrganization[];
  collections: LibraryCollection[];
  onConnectOrganization: (options: {
    orgInput: string;
    targetCollectionId: string | 'auto';
    includeForks: boolean;
    includeArchived: boolean;
  }) => Promise<OrgSyncOutcome>;
  onSyncOrganization: (org: ConnectedOrganization) => Promise<OrgSyncOutcome>;
  onDisconnectOrganization: (orgId: string) => void;
}

export default function OrganizationSync({
  connectedOrganizations,
  collections,
  onConnectOrganization,
  onSyncOrganization,
  onDisconnectOrganization,
}: OrganizationSyncProps) {
  const [orgFormOpen, setOrgFormOpen] = useState(false);
  const [orgInput, setOrgInput] = useState('');
  const [orgTargetCollectionId, setOrgTargetCollectionId] = useState<string | 'auto'>('auto');
  const [orgIncludeForks, setOrgIncludeForks] = useState(false);
  const [orgIncludeArchived, setOrgIncludeArchived] = useState(false);
  const [orgSubmitting, setOrgSubmitting] = useState(false);
  const [syncingOrgId, setSyncingOrgId] = useState<string | null>(null);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [orgNotice, setOrgNotice] = useState<string | null>(null);
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<string | null>(null);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = orgInput.trim();
    if (!cleaned) {
      setOrgError('Enter a GitHub organization login or URL.');
      return;
    }

    setOrgSubmitting(true);
    setOrgError(null);
    setOrgNotice(null);
    try {
      const outcome = await onConnectOrganization({
        orgInput: cleaned,
        targetCollectionId: orgTargetCollectionId,
        includeForks: orgIncludeForks,
        includeArchived: orgIncludeArchived,
      });
      setOrgInput('');
      setOrgFormOpen(false);
      setOrgNotice(
        `Connected @${outcome.org.login} · imported ${outcome.addedCount} new ${outcome.addedCount === 1 ? 'repository' : 'repositories'} into ${outcome.collectionName}.`
      );
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Could not connect organization.');
    } finally {
      setOrgSubmitting(false);
    }
  };

  const handleSyncOrg = async (org: ConnectedOrganization) => {
    setSyncingOrgId(org.id);
    setOrgError(null);
    setOrgNotice(null);
    try {
      const outcome = await onSyncOrganization(org);
      setOrgNotice(
        outcome.addedCount > 0
          ? `Synced @${outcome.org.login} · imported ${outcome.addedCount} new repositories.`
          : `@${outcome.org.login} is up to date (${outcome.updatedCount} checked).`
      );
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : `Failed to sync @${org.login}.`);
    } finally {
      setSyncingOrgId(null);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            Connected GitHub Organizations
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track public repositories from any GitHub organization and keep them synced into a dedicated collection.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setOrgFormOpen((v) => !v);
            setOrgError(null);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{orgFormOpen ? 'Close Form' : 'Connect Organization'}</span>
        </button>
      </div>

      {/* Connect Form */}
      {orgFormOpen && (
        <form
          onSubmit={(e) => void handleConnect(e)}
          className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131D] space-y-3.5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="dash-org-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                GitHub Organization Login or URL
              </label>
              <input
                id="dash-org-input"
                type="text"
                value={orgInput}
                onChange={(e) => setOrgInput(e.target.value)}
                placeholder="e.g., vercel or https://github.com/vercel"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div>
              <label
                htmlFor="dash-org-collection"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Target Collection
              </label>
              <select
                id="dash-org-collection"
                value={orgTargetCollectionId}
                onChange={(e) => setOrgTargetCollectionId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="auto">Create collection automatically</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={orgIncludeForks}
                onChange={(e) => setOrgIncludeForks(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              <span>Include forked repositories</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={orgIncludeArchived}
                onChange={(e) => setOrgIncludeArchived(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              <span>Include archived repositories</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setOrgFormOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={orgSubmitting}
              className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {orgSubmitting ? 'Connecting…' : 'Connect & Sync'}
            </button>
          </div>
        </form>
      )}

      {/* Alerts */}
      {orgError && (
        <div className="mx-4 sm:mx-5 mt-4 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {orgError}
        </div>
      )}
      {orgNotice && (
        <div className="mx-4 sm:mx-5 mt-4 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {orgNotice}
        </div>
      )}

      {/* Connected List */}
      {connectedOrganizations.length === 0 ? (
        <div className="p-6 text-center">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
            No GitHub organizations connected yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Connect any public GitHub organization to import its open-source repositories into your GitiHub workspace.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {connectedOrganizations.map((org) => {
            const targetCol = collections.find((c) => c.id === org.collectionId);
            const isSyncing = syncingOrgId === org.id;
            return (
              <li
                key={org.id}
                className="px-4 sm:px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {org.avatarUrl ? (
                    <img
                      src={org.avatarUrl}
                      alt={org.name}
                      className="h-10 w-10 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 object-cover"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      <Building2 className="h-5 w-5 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {org.name || org.login}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        @{org.login}
                      </span>
                    </div>
                    {org.description && (
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                        {org.description}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {org.importedCount} imported · {org.publicReposCount} public repos
                      {targetCol ? ` · Collection: ${targetCol.name}` : ''} · Synced{' '}
                      {formatRelativeDate(org.lastSyncedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handleSyncOrg(org)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
                  </button>

                  {confirmDisconnectId === org.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onDisconnectOrganization(org.id);
                          setConfirmDisconnectId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Disconnect
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnectId(null)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnectId(org.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 cursor-pointer"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      <span>Disconnect</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
