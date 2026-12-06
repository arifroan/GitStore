import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  Eye,
  EyeOff,
  FolderLock,
  Globe,
  Loader2,
  Lock,
  Shield,
  Trash2,
  UserX,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BlockedUserRecord,
  LibraryCollection,
  ProfilePrivacySettings,
  UserDeveloperProfile,
} from '../types/store';
import { isCollectionEffectivelyPublic, normalizePrivacySettings } from '../lib/privacy';
import { formatUserFacingFirestoreError } from '../lib/firebase';

interface PrivacyCentreViewProps {
  user: User | null;
  profile: UserDeveloperProfile;
  collections: LibraryCollection[];
  blockedUsers: BlockedUserRecord[];
  onSavePrivacy: (nextPrivacy: ProfilePrivacySettings) => Promise<void>;
  onExportAccountData: () => void;
  onDeleteAccountData: () => Promise<void>;
  onUnblockUser: (blockedUid: string) => Promise<void>;
  onBack: () => void;
  onOpenEditor: () => void;
  onOpenAuth: () => void;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, disabled, onChange }: ToggleRowProps) {
  return (
    <div className="py-3.5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#111318] dark:text-slate-100">{label}</div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          checked
            ? 'bg-[#1D4ED8] border-[#1D4ED8] dark:bg-[#2563EB] dark:border-[#2563EB]'
            : 'bg-slate-200 border-slate-300 dark:bg-slate-800 dark:border-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-5.5' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export default function PrivacyCentreView({
  user,
  profile,
  collections,
  blockedUsers,
  onSavePrivacy,
  onExportAccountData,
  onDeleteAccountData,
  onUnblockUser,
  onBack,
  onOpenEditor,
  onOpenAuth,
}: PrivacyCentreViewProps) {
  const initialPrivacy = useMemo(
    () => normalizePrivacySettings(profile.privacy, profile.publicProfileEnabled),
    [profile.privacy, profile.publicProfileEnabled]
  );

  const [draft, setDraft] = useState<ProfilePrivacySettings>(initialPrivacy);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [deleteStepOpen, setDeleteStepOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialPrivacy);
  const hasUsername = Boolean(profile.publicProfileSlug);

  const updateField = <K extends keyof ProfilePrivacySettings>(
    key: K,
    value: ProfilePrivacySettings[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const toggleCollectionVis = (colId: string, nextVal: boolean) => {
    setDraft((prev) => ({
      ...prev,
      collectionVisibility: {
        ...prev.collectionVisibility,
        [colId]: nextVal,
      },
    }));
  };

  const handleSave = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (draft.publicProfile && !hasUsername) {
      setStatusMsg({
        kind: 'error',
        text: 'Claim a unique @username in Profile Editor before enabling your public profile.',
      });
      return;
    }

    setSaving(true);
    setStatusMsg(null);
    try {
      await onSavePrivacy(draft);
      setStatusMsg({
        kind: 'success',
        text: draft.publicProfile
          ? 'Privacy controls saved and synced to your public projection. Disabled fields were removed from public storage.'
          : 'Public profile disabled. Your public document and showcase have been removed from public storage.',
      });
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: formatUserFacingFirestoreError(err, 'Unable to save privacy preferences.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    setStatusMsg(null);
    try {
      await onDeleteAccountData();
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: formatUserFacingFirestoreError(err, 'Account deletion failed.'),
      });
      setDeleting(false);
    }
  };

  const exposedCount = useMemo(() => {
    if (!draft.publicProfile) return 0;
    const keys: Array<keyof ProfilePrivacySettings> = [
      'showDisplayName',
      'showAvatar',
      'showBio',
      'showLocation',
      'showExternalLinks',
      'showSavedApps',
      'showCollections',
      'showReviews',
      'showActivityHistory',
      'showAchievements',
      'showFollowLists',
      'showStatistics',
      'directoryListed',
    ];
    return keys.filter((k) => Boolean(draft[k])).length;
  }, [draft]);

  if (!user) {
    return (
      <section className="max-w-[960px] mx-auto px-6 py-12">
        <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
          <h1 className="font-display text-xl font-bold text-[#111318] dark:text-slate-100">
            Sign in to manage Privacy & Data Controls
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            GitiHub uses controlled visibility by default. Sign in to configure every field individually.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account Dashboard</span>
          </button>
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
              Privacy Centre
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Controlled visibility by default. Hidden attributes are omitted from public projections and never exposed to public queries.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenEditor}
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 cursor-pointer"
        >
          Open Profile Editor
        </button>
      </div>

      {statusMsg && (
        <div
          role="alert"
          className={`mt-5 px-4 py-3 rounded-xl border text-xs flex items-start gap-2.5 overflow-hidden ${
            statusMsg.kind === 'success'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {statusMsg.kind === 'success' ? (
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 flex-1 break-words leading-relaxed">{statusMsg.text}</span>
        </div>
      )}

      {/* Visibility Status Strip */}
      <div className="mt-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {draft.publicProfile ? (
            <Globe className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <Lock className="w-5 h-5 text-slate-500 shrink-0" />
          )}
          <div>
            <div className="text-sm font-semibold text-[#111318] dark:text-slate-100">
              {draft.publicProfile
                ? `${draft.accountPrivacy === 'private' ? 'Private Account Active' : 'Public Profile Active'} (${profile.publicProfileSlug ? `/@${profile.publicProfileSlug}` : 'Username needed'})`
                : 'Profile is Hidden'}
            </div>
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {draft.publicProfile
                ? draft.accountPrivacy === 'private'
                  ? 'Approved followers only · Follow requests required'
                  : `${exposedCount} of 13 public visibility options enabled`
                : 'Zero profile fields are published to public collections'}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={saving || !isDirty}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-45"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{saving ? 'Syncing...' : 'Save Privacy Settings'}</span>
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Master & Identity Controls */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
              Public Profile & Identity Fields
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <ToggleRow
                label="Profile Page (/@username)"
                description="Master switch. Turning this off immediately removes your profile page from GitiHub."
                checked={draft.publicProfile}
                onChange={(v) => updateField('publicProfile', v)}
              />
              <ToggleRow
                label="Private Account (Approve Follow Requests)"
                description="When enabled, non-followers only see your name, @handle, bio, and avatar. They must send a follow request that you approve before viewing your showcase, collections, reviews, or activity."
                checked={draft.accountPrivacy === 'private'}
                disabled={!draft.publicProfile}
                onChange={(isPriv) =>
                  updateField('accountPrivacy', isPriv ? 'private' : 'public')
                }
              />
              <ToggleRow
                label="Member Directory Discovery (/members)"
                description="Allow your profile to appear in the GitiHub Member Directory and user search."
                checked={draft.directoryListed}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('directoryListed', v)}
              />
              <ToggleRow
                label="Display Name"
                description="Show your display name publicly. When off, only your @username is displayed."
                checked={draft.showDisplayName}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showDisplayName', v)}
              />
              <ToggleRow
                label="Profile Avatar"
                description="Display your uploaded avatar on your public page and profile cards."
                checked={draft.showAvatar}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showAvatar', v)}
              />
              <ToggleRow
                label="Biography, Headline, Role & Stack"
                description="Show your headline, bio, professional role, and technology skills."
                checked={draft.showBio}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showBio', v)}
              />
              <ToggleRow
                label="Location"
                description="Display your city or region publicly. Private by default."
                checked={draft.showLocation}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showLocation', v)}
              />
              <ToggleRow
                label="External & Social Links"
                description="Display your personal website, GitHub handle, X, LinkedIn, and other external links."
                checked={draft.showExternalLinks}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showExternalLinks', v)}
              />
            </div>
          </div>

          {/* Portfolio, Reviews & Activity Controls */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
              Portfolio, Activity & Community Visibility
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <ToggleRow
                label="Saved & Featured Applications"
                description="Show up to 12 featured/saved repositories in your public Overview showcase."
                checked={draft.showSavedApps}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showSavedApps', v)}
              />
              <ToggleRow
                label="Software Collections (Global Switch)"
                description="Allow individually approved public collections to appear in your Collections section."
                checked={draft.showCollections}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showCollections', v)}
              />
              <ToggleRow
                label="Published Reviews"
                description="Display your repository reviews inside your public profile's Reviews tab."
                checked={draft.showReviews}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showReviews', v)}
              />
              <ToggleRow
                label="Activity History"
                description="Display recent upvotes and contribution activity in your Activity tab. Private by default."
                checked={draft.showActivityHistory}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showActivityHistory', v)}
              />
              <ToggleRow
                label="Earned Achievements"
                description="Show your earned GitiHub curator achievements and membership progression."
                checked={draft.showAchievements}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showAchievements', v)}
              />
              <ToggleRow
                label="Follower & Following Counts"
                description="Display how many members follow you and how many you follow. Private by default."
                checked={draft.showFollowLists}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showFollowLists', v)}
              />
              <ToggleRow
                label="Profile Statistics"
                description="Display aggregate saved apps, collection, review, and upvote counters."
                checked={draft.showStatistics}
                disabled={!draft.publicProfile}
                onChange={(v) => updateField('showStatistics', v)}
              />
            </div>
          </div>

          {/* Individual Per-Collection Visibility */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                  Individual Collection Visibility
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Every collection is private unless explicitly switched to Public below.
                </p>
              </div>
              <FolderLock className="w-4 h-4 text-slate-400 shrink-0" />
            </div>

            {collections.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                No custom collections created yet. Collections created in your Library will appear here with per-collection privacy switches.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/80">
                {collections.map((col) => {
                  const effective = isCollectionEffectivelyPublic(col, draft);
                  const explicit =
                    col.id in draft.collectionVisibility
                      ? Boolean(draft.collectionVisibility[col.id])
                      : Boolean(col.isPublic);
                  return (
                    <div
                      key={col.id}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#111318] dark:text-slate-100 truncate">
                          {col.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {effective ? 'Visible on /@' + (profile.publicProfileSlug || 'handle') : 'Private (only you)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!draft.publicProfile || !draft.showCollections}
                        onClick={() => toggleCollectionVis(col.id, !explicit)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                          explicit && draft.publicProfile && draft.showCollections
                            ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {explicit ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{explicit ? 'Public' : 'Private'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Blocked Users, Data Export & Account Deletion */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Blocked Users */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <UserX className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                Blocked Members ({blockedUsers.length})
              </h2>
            </div>
            {blockedUsers.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                You have not blocked any accounts. Blocking hides a member&apos;s reviews from your view.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {blockedUsers.map((b) => (
                  <div key={b.blockedUid} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#111318] dark:text-slate-100 truncate">
                        {b.blockedDisplayName || b.blockedUsername || b.blockedUid.slice(0, 12)}
                      </div>
                      {b.blockedUsername && (
                        <div className="text-[11px] font-mono text-slate-500">@{b.blockedUsername}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void onUnblockUser(b.blockedUid)}
                      className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer shrink-0"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Data Export */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              Export Account Data
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Download a portable JSON archive containing your profile, privacy configuration, saved software, collections, reviews, reputation ledger, and notifications.
            </p>
            <button
              type="button"
              onClick={onExportAccountData}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Account Archive (.json)</span>
            </button>
          </div>

          {/* Account Deletion */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-rose-200 dark:border-rose-900/60 p-5">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h2 className="font-display text-sm font-semibold">Delete Cloud Data & Account</h2>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Permanently deletes your public profile, saved library, collections, organizations, notifications, follows, and account document, then signs you out.
            </p>

            {!deleteStepOpen ? (
              <button
                type="button"
                onClick={() => setDeleteStepOpen(true)}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Request Account Deletion</span>
              </button>
            ) : (
              <div className="mt-4 space-y-2.5 pt-3 border-t border-rose-100 dark:border-rose-900/40">
                <label className="block text-xs text-slate-600 dark:text-slate-300">
                  Type <span className="font-mono font-semibold text-rose-600">DELETE</span> to permanently erase all cloud data:
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-rose-300 dark:border-rose-800 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteStepOpen(false);
                      setDeleteConfirmText('');
                    }}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                    onClick={() => void handleConfirmDelete()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-45"
                  >
                    {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>Erase Everything</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
