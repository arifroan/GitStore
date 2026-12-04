import { useState, type MouseEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Bookmark,
  CheckCircle2,
  Download,
  FolderKanban,
  KeyRound,
  LogOut,
  MailCheck,
  MessageSquareText,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  UserCog,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import PageHeader from '../components/PageHeader';
import { useTheme, type ThemePreference } from '../contexts/ThemeContext';
import { isPlainLeftClick } from '../lib/profileRoutes';

interface SettingsNavProps {
  onNavigate: (path: string) => void;
  activeSection: 'hub' | 'appearance' | 'security';
}

function SettingsSubNav({ onNavigate, activeSection }: SettingsNavProps) {
  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const tabs = [
    { label: 'Overview', path: '/settings', active: activeSection === 'hub' },
    { label: 'Profile', path: '/settings/profile', active: false },
    { label: 'Privacy Centre', path: '/settings/privacy', active: false },
    { label: 'Appearance', path: '/settings/appearance', active: activeSection === 'appearance' },
    { label: 'Security & Data', path: '/settings/security', active: activeSection === 'security' },
  ];

  return (
    <nav
      aria-label="Settings sections"
      className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-6 border-b border-slate-200/80 dark:border-slate-800/80"
    >
      {tabs.map((tab) => (
        <a
          key={tab.path}
          href={tab.path}
          onClick={handleLink(tab.path)}
          aria-current={tab.active ? 'page' : undefined}
          className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
            tab.active
              ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#0B0E14]'
              : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
          }`}
        >
          {tab.label}
        </a>
      ))}
    </nav>
  );
}

export function SettingsHubPage({
  user,
  publicProfileEnabled,
  publicProfileSlug,
  libraryCount,
  collectionsCount,
  onNavigate,
}: {
  user: User;
  publicProfileEnabled: boolean;
  publicProfileSlug: string | null;
  libraryCount: number;
  collectionsCount: number;
  onNavigate: (path: string) => void;
}) {
  const { preference, theme } = useTheme();

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const cards = [
    {
      title: 'Profile Identity',
      description:
        'Update display name, unique @username handle, avatar, cover banner, headline, skills, and featured software.',
      meta: publicProfileSlug ? `@${publicProfileSlug}` : 'Handle not set',
      path: '/settings/profile',
      icon: UserCog,
    },
    {
      title: 'Privacy Centre',
      description:
        'Control visibility for your public profile, bio, location, links, collections, reviews, achievements, and statistics.',
      meta: publicProfileEnabled ? 'Public profile active' : 'Private by default',
      path: '/settings/privacy',
      icon: Shield,
    },
    {
      title: 'Appearance & Theme',
      description:
        'Switch between Light, Dark, and automatic System theme synchronization across all pages.',
      meta: `Preference: ${preference} (${theme})`,
      path: '/settings/appearance',
      icon: Palette,
    },
    {
      title: 'Security & Data Export',
      description:
        'Inspect connected sign-in providers, verify email status, download a JSON backup, or delete account data.',
      meta: user.emailVerified ? 'Email verified' : 'Verification pending',
      path: '/settings/security',
      icon: KeyRound,
    },
  ];

  const workspaceShortcuts = [
    { label: 'Saved Software', meta: `${libraryCount} saved`, path: '/dashboard/apps', icon: Bookmark },
    {
      label: 'Collections',
      meta: `${collectionsCount} lists`,
      path: '/dashboard/collections',
      icon: FolderKanban,
    },
    { label: 'Reviews', meta: 'Published feedback', path: '/dashboard/reviews', icon: MessageSquareText },
    { label: 'Reputation & Badges', meta: 'Reputation ledger', path: '/dashboard/reputation', icon: Award },
  ];

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <PageHeader
        eyebrow="Account Settings"
        title="Settings & Preferences"
        description="Manage your GitiHub developer profile, granular privacy controls, appearance, and account security."
        breadcrumbs={[{ label: 'Dashboard', path: '/dashboard' }, { label: 'Settings' }]}
        onNavigate={onNavigate}
      />

      <SettingsSubNav onNavigate={onNavigate} activeSection="hub" />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <a
              key={card.path}
              href={card.path}
              onClick={handleLink(card.path)}
              className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5 sm:p-6 hover:border-[#1D4ED8]/60 dark:hover:border-[#60A5FA]/60 transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-center text-[#1D4ED8] dark:text-[#60A5FA]">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {card.meta}
                  </span>
                </div>
                <h2 className="mt-4 font-display text-lg font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                  {card.title}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {card.description}
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                Open {card.title}
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </a>
          );
        })}
      </div>

      <div className="mt-8 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
          Personal Workspace Shortcuts
        </h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {workspaceShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={handleLink(item.path)}
                className="min-h-[48px] rounded-lg border border-slate-200/80 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] px-3.5 py-3 flex items-center justify-between gap-2 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span className="text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                    {item.label}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  {item.meta}
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function AppearanceSettingsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { preference, theme, setPreference } = useTheme();

  const options: Array<{
    value: ThemePreference;
    title: string;
    description: string;
    icon: typeof Sun;
    previewBg: string;
    previewCard: string;
  }> = [
    {
      value: 'light',
      title: 'Light',
      description: 'Crisp high-contrast porcelain canvas designed for bright daylight reading.',
      icon: Sun,
      previewBg: 'bg-[#F8F9FB]',
      previewCard: 'bg-white border-slate-200',
    },
    {
      value: 'dark',
      title: 'Dark',
      description: 'Low-glare obsidian workspace tuned for long developer evaluation sessions.',
      icon: Moon,
      previewBg: 'bg-[#0B0E14]',
      previewCard: 'bg-[#121620] border-slate-700',
    },
    {
      value: 'system',
      title: 'System',
      description: 'Automatically follows your operating system appearance preference.',
      icon: Monitor,
      previewBg: 'bg-gradient-to-r from-[#F8F9FB] via-[#F8F9FB] to-[#0B0E14]',
      previewCard: 'bg-white/90 border-slate-300',
    },
  ];

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <PageHeader
        eyebrow="Settings · Appearance"
        title="Appearance & Theme"
        description="Customize how GitiHub renders on your device. Changes apply immediately and persist across sessions."
        breadcrumbs={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Settings', path: '/settings' },
          { label: 'Appearance' },
        ]}
        onNavigate={onNavigate}
      />

      <SettingsSubNav onNavigate={onNavigate} activeSection="appearance" />

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
              Color Mode
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Active rendered theme: <span className="font-mono font-semibold">{theme}</span>
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {options.map((opt) => {
            const Icon = opt.icon;
            const selected = preference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPreference(opt.value)}
                aria-pressed={selected}
                className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                  selected
                    ? 'border-[#1D4ED8] dark:border-[#60A5FA] ring-2 ring-[#1D4ED8]/20 dark:ring-[#60A5FA]/20 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className={`h-20 rounded-lg border border-slate-200/80 dark:border-slate-800 p-3 flex items-end ${opt.previewBg}`}
                >
                  <div className={`w-full h-9 rounded-md border px-2.5 flex items-center justify-between ${opt.previewCard}`}>
                    <span className="w-16 h-2 rounded bg-slate-400/50" />
                    <span className="w-6 h-2 rounded bg-[#1D4ED8]/70" />
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-slate-100">
                    <Icon className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                    {opt.title}
                  </span>
                  {selected && (
                    <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function SecuritySettingsPage({
  user,
  authLoading,
  verificationSent,
  onSendVerification,
  onRefreshAuthUser,
  onExportAccountData,
  onSignOut,
  onDeleteAccountData,
  onNavigate,
}: {
  user: User;
  authLoading: boolean;
  verificationSent: boolean;
  onSendVerification: () => Promise<void>;
  onRefreshAuthUser: () => Promise<void>;
  onExportAccountData: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccountData: () => Promise<void>;
  onNavigate: (path: string) => void;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);

  const providers = user.providerData
    .map((p) => p.providerId)
    .filter((id): id is string => Boolean(id));

  const handleExport = () => {
    onExportAccountData();
    setExportSuccess(true);
    window.setTimeout(() => setExportSuccess(false), 3000);
  };

  const handleDelete = async () => {
    if (confirmText.trim() !== 'DELETE') return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteAccountData();
      onNavigate('/');
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to delete account data right now.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <PageHeader
        eyebrow="Settings · Security & Data"
        title="Account Security & Data Portability"
        description="Review your connected authentication providers, verify your email, export your data, or permanently delete your account records."
        breadcrumbs={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Settings', path: '/settings' },
          { label: 'Security' },
        ]}
        onNavigate={onNavigate}
      />

      <SettingsSubNav onNavigate={onNavigate} activeSection="security" />

      <div className="space-y-6">
        {/* Authentication & Providers */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5 sm:p-7">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Session & Authentication
          </h2>
          <dl className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400">Account Email</dt>
              <dd className="mt-1 text-sm font-medium text-[#111318] dark:text-slate-100 break-all">
                {user.email || 'Managed by OAuth provider'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400">Connected Providers</dt>
              <dd className="mt-1 font-mono text-xs text-[#111318] dark:text-slate-100">
                {providers.length > 0 ? providers.join(', ') : 'firebase'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400">Email Verification</dt>
              <dd className="mt-1 text-sm font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-1.5">
                {user.emailVerified ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Verified
                  </>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400">Unverified</span>
                )}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {!user.emailVerified && (
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void onSendVerification()}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs sm:text-sm font-medium hover:bg-[#1E40AF] inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <MailCheck className="w-4 h-4" />
                {verificationSent ? 'Verification Email Sent' : 'Send Verification Email'}
              </button>
            )}
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void onRefreshAuthUser()}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151A26] text-xs sm:text-sm font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1C2232] inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh Session
            </button>
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void onSignOut().then(() => onNavigate('/'))}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151A26] text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Data Export */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
              Export Account Data (JSON)
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Download a complete machine-readable snapshot of your profile metadata, privacy
              preferences, saved repositories, tags, notes, collections, and contribution history.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {exportSuccess ? 'Export Downloaded' : 'Download JSON Export'}
          </button>
        </div>

        {/* Danger Zone */}
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/15 p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h2 className="font-display text-lg font-semibold text-rose-900 dark:text-rose-200">
                Delete Account & Cloud Data
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-rose-800/90 dark:text-rose-300/90 leading-relaxed max-w-2xl">
                Permanently deletes your GitiHub developer profile, public handle, saved library,
                custom collections, and cloud workspace records. This action cannot be undone.
              </p>

              {deleteError && (
                <p className="mt-3 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {deleteError}
                </p>
              )}

              <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-md">
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder='Type "DELETE" to confirm'
                  aria-label='Type DELETE to confirm account deletion'
                  className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                />
                <button
                  type="button"
                  disabled={deleting || confirmText.trim() !== 'DELETE'}
                  onClick={() => void handleDelete()}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                  {deleting ? 'Deleting...' : 'Delete Account'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
