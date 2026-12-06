import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { UserDeveloperProfile } from '../../types/store';
import {
  checkPublicProfileSlugAvailable,
  findAvailableUsernameSuggestions,
} from '../../lib/firebase';
import { sanitizeCuratorSlugInput } from '../../lib/libraryShare';
import {
  buildPublicProfileAbsoluteUrl,
  getUsernameCooldownStatus,
  validateUsername,
} from '../../lib/profileRoutes';
import { toSafeExternalUrl } from '../../lib/githubApi';

const SUGGESTED_STACK = [
  'TypeScript',
  'Rust',
  'Python',
  'Go',
  'React',
  'Next.js',
  'Docker',
  'PostgreSQL',
];

interface ProfileManagementProps {
  user: User;
  githubUsername: string | null;
  userProfile: UserDeveloperProfile;
  canCloudWrite: boolean;
  onSaveProfile: (patch: {
    displayName: string;
    githubUsername: string | null;
    role: string;
    location: string;
    websiteUrl: string;
    bio: string;
    preferredStack: string[];
  }) => Promise<void>;
  onPublishPublicProfile: (slug: string) => Promise<string>;
  onUnpublishPublicProfile: () => Promise<void>;
  onPreviewPublicProfile: (slug: string) => void;
  onOpenProfileEditor: () => void;
  onOpenPrivacyCentre: () => void;
}

export default function ProfileManagement({
  user,
  githubUsername,
  userProfile,
  canCloudWrite,
  onSaveProfile,
  onPublishPublicProfile,
  onUnpublishPublicProfile,
  onPreviewPublicProfile,
  onOpenProfileEditor,
  onOpenPrivacyCentre,
}: ProfileManagementProps) {
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [role, setRole] = useState(userProfile.role);
  const [ghInput, setGhInput] = useState(userProfile.githubUsername ?? githubUsername ?? '');
  const [location, setLocation] = useState(userProfile.location);
  const [websiteUrl, setWebsiteUrl] = useState(userProfile.websiteUrl);
  const [bio, setBio] = useState(userProfile.bio);
  const [preferredStack, setPreferredStack] = useState<string[]>(userProfile.preferredStack);
  const [stackDraft, setStackDraft] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedNotice, setProfileSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(userProfile.displayName);
    setRole(userProfile.role);
    setGhInput(userProfile.githubUsername ?? githubUsername ?? '');
    setLocation(userProfile.location);
    setWebsiteUrl(userProfile.websiteUrl);
    setBio(userProfile.bio);
    setPreferredStack(userProfile.preferredStack);
  }, [userProfile, githubUsername]);

  const suggestedSlug = useMemo(() => {
    if (userProfile.publicProfileSlug) return userProfile.publicProfileSlug;
    const base = userProfile.githubUsername || githubUsername || userProfile.displayName || '';
    const sanitized = sanitizeCuratorSlugInput(base);
    return sanitized.length >= 3 ? sanitized : '';
  }, [userProfile.publicProfileSlug, userProfile.githubUsername, userProfile.displayName, githubUsername]);

  const [slugInput, setSlugInput] = useState(suggestedSlug);
  const [slugCheckState, setSlugCheckState] = useState<
    'idle' | 'checking' | 'available' | 'owned' | 'taken' | 'invalid'
  >('idle');
  const [slugValidationReason, setSlugValidationReason] = useState<string | null>(null);
  const [handleSuggestions, setHandleSuggestions] = useState<string[]>([]);
  const [publishingPublic, setPublishingPublic] = useState(false);
  const [unpublishingPublic, setUnpublishingPublic] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicNotice, setPublicNotice] = useState<string | null>(null);
  const [copiedProfileUrl, setCopiedProfileUrl] = useState(false);

  const cooldown = useMemo(
    () => getUsernameCooldownStatus(userProfile.usernameChangedAt),
    [userProfile.usernameChangedAt]
  );
  const isAttemptingRename = Boolean(
    userProfile.publicProfileSlug &&
      slugInput &&
      slugInput !== userProfile.publicProfileSlug
  );
  const renameLocked = Boolean(
    userProfile.publicProfileSlug && cooldown.locked && isAttemptingRename
  );

  useEffect(() => {
    if (userProfile.publicProfileSlug) {
      setSlugInput(userProfile.publicProfileSlug);
    } else if (!slugInput && suggestedSlug) {
      setSlugInput(suggestedSlug);
    }
  }, [userProfile.publicProfileSlug, suggestedSlug]);

  const handleAddStackTag = (raw: string) => {
    const clean = raw.trim().slice(0, 28);
    if (!clean) return;
    setPreferredStack((prev) => {
      if (prev.length >= 12) return prev;
      if (prev.some((t) => t.toLowerCase() === clean.toLowerCase())) return prev;
      return [...prev, clean];
    });
    setStackDraft('');
  };

  const handleRemoveStackTag = (tag: string) => {
    setPreferredStack((prev) => prev.filter((t) => t !== tag));
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSavedNotice(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setProfileError('Display name is required.');
      return;
    }

    const trimmedWebsite = websiteUrl.trim();
    if (trimmedWebsite && !toSafeExternalUrl(trimmedWebsite)) {
      setProfileError('Website URL must start with https:// or http://');
      return;
    }

    const normalizedGh = ghInput.trim().replace(/^@+/, '');
    if (normalizedGh && !/^[a-zA-Z0-9-]{1,39}$/.test(normalizedGh)) {
      setProfileError('GitHub username may only contain letters, numbers, and hyphens.');
      return;
    }

    setProfileSaving(true);
    try {
      await onSaveProfile({
        displayName: trimmedName,
        githubUsername: normalizedGh || null,
        role: role.trim(),
        location: location.trim(),
        websiteUrl: trimmedWebsite,
        bio: bio.trim(),
        preferredStack,
      });
      setProfileSavedNotice(
        canCloudWrite
          ? 'Profile saved and synced to cloud.'
          : 'Profile saved locally. Verify your email to sync across devices.'
      );
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCheckSlug = async () => {
    const cleaned = sanitizeCuratorSlugInput(slugInput);
    setSlugInput(cleaned);
    setPublicError(null);
    setPublicNotice(null);
    setHandleSuggestions([]);

    const validation = validateUsername(cleaned, {
      allowLegacyHyphen: cleaned === userProfile.publicProfileSlug,
    });
    if (!validation.valid) {
      setSlugCheckState('invalid');
      setSlugValidationReason(validation.error ?? null);
      return;
    }
    setSlugValidationReason(null);

    setSlugCheckState('checking');
    try {
      const result = await checkPublicProfileSlugAvailable(cleaned, user.uid);
      if (result.ownedByMe) {
        setSlugCheckState('owned');
      } else if (result.available) {
        setSlugCheckState('available');
      } else {
        setSlugCheckState('taken');
        const alts = await findAvailableUsernameSuggestions(
          {
            desired: cleaned,
            displayName: userProfile.displayName,
            githubUsername: userProfile.githubUsername,
            exclude: cleaned,
          },
          user.uid,
          4
        );
        setHandleSuggestions(alts);
      }
    } catch (err) {
      setSlugCheckState('idle');
      setPublicError(err instanceof Error ? err.message : 'Could not check handle availability.');
    }
  };

  const handlePublishPublic = async () => {
    const cleaned = sanitizeCuratorSlugInput(slugInput);
    setSlugInput(cleaned);
    setPublicError(null);
    setPublicNotice(null);

    const validation = validateUsername(cleaned, {
      allowLegacyHyphen: cleaned === userProfile.publicProfileSlug,
    });
    if (!validation.valid) {
      setSlugCheckState('invalid');
      setSlugValidationReason(validation.error ?? null);
      setPublicError(
        validation.error ||
          'Use 3–30 lowercase letters, numbers, underscores, or dots.'
      );
      return;
    }

    if (
      userProfile.publicProfileSlug &&
      cleaned !== userProfile.publicProfileSlug &&
      cooldown.locked
    ) {
      setPublicError(
        `You can change your @username again in ${cooldown.daysRemaining} ${cooldown.daysRemaining === 1 ? 'day' : 'days'} (14-day cooldown).`
      );
      return;
    }

    setPublishingPublic(true);
    try {
      const publishedSlug = await onPublishPublicProfile(cleaned);
      setSlugInput(publishedSlug);
      setSlugCheckState('owned');
      setHandleSuggestions([]);
      setPublicNotice(`Public showcase published at /@${publishedSlug}`);
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to publish public showcase.');
    } finally {
      setPublishingPublic(false);
    }
  };

  const handleUnpublishPublic = async () => {
    setPublicError(null);
    setPublicNotice(null);
    setUnpublishingPublic(true);
    try {
      await onUnpublishPublicProfile();
      setConfirmUnpublish(false);
      setPublicNotice('Public curator showcase unpublished.');
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to unpublish showcase.');
    } finally {
      setUnpublishingPublic(false);
    }
  };

  const handleCopyProfileUrl = async () => {
    if (!userProfile.publicProfileSlug) return;
    try {
      await navigator.clipboard.writeText(
        buildPublicProfileAbsoluteUrl(userProfile.publicProfileSlug)
      );
      setCopiedProfileUrl(true);
      window.setTimeout(() => setCopiedProfileUrl(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-5">
      {/* Quick access to full avatar/cover editor & privacy controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Need to upload a custom avatar, cover banner, featured repos, or social links?
        </div>
        <div className="flex items-center flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenProfileEditor}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            Avatar & Full Editor
          </button>
          <button
            type="button"
            onClick={onOpenPrivacyCentre}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Shield className="h-3.5 w-3.5" />
            Privacy Controls
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Developer Profile Form */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Developer Identity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Shown across your account, community reviews, and optional public profile.
              </p>
            </div>
            <Sliders className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <form onSubmit={(e) => void handleProfileSubmit(e)} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="dash-display-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Display Name *
                </label>
                <input
                  id="dash-display-name"
                  type="text"
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="dash-role"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Role / Title
                </label>
                <input
                  id="dash-role"
                  type="text"
                  maxLength={60}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Staff Systems Engineer"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="dash-gh-handle"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  GitHub Username
                </label>
                <input
                  id="dash-gh-handle"
                  type="text"
                  maxLength={39}
                  value={ghInput}
                  onChange={(e) => setGhInput(e.target.value)}
                  placeholder="octocat"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="dash-location"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Location
                </label>
                <input
                  id="dash-location"
                  type="text"
                  maxLength={60}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Berlin, Germany"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="dash-website"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Website / Portfolio URL
              </label>
              <input
                id="dash-website"
                type="url"
                maxLength={200}
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://example.dev"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="dash-bio"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Developer Bio
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {bio.length}/280
                </span>
              </div>
              <textarea
                id="dash-bio"
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Open-source builder curating reliable developer tools, CLI utilities, and self-hosted software."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 resize-y"
              />
            </div>

            {/* Preferred Stack */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="dash-stack-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Preferred Stack ({preferredStack.length}/12)
                </label>
              </div>
              <div className="flex gap-2">
                <input
                  id="dash-stack-input"
                  type="text"
                  maxLength={28}
                  value={stackDraft}
                  onChange={(e) => setStackDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddStackTag(stackDraft);
                    }
                  }}
                  placeholder="Add language or tool (e.g., Rust)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => handleAddStackTag(stackDraft)}
                  disabled={!stackDraft.trim() || preferredStack.length >= 12}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {preferredStack.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {preferredStack.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#181E2B] text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveStackTag(tag)}
                        aria-label={`Remove ${tag}`}
                        className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Suggestions:</span>
                {SUGGESTED_STACK.filter(
                  (s) => !preferredStack.some((t) => t.toLowerCase() === s.toLowerCase())
                )
                  .slice(0, 6)
                  .map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => handleAddStackTag(suggestion)}
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      +{suggestion}
                    </button>
                  ))}
              </div>
            </div>

            {profileError && (
              <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {profileError}
              </div>
            )}
            {profileSavedNotice && (
              <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>{profileSavedNotice}</span>
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800/80">
              <button
                type="submit"
                disabled={profileSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
              >
                {profileSaving ? 'Saving…' : 'Save Developer Profile'}
              </button>
            </div>
          </form>
        </section>

        {/* Public Curator Showcase Publishing */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Public Curator Showcase
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Claim a unique <span className="font-mono">/@username</span> handle for your public collections and reviews.
                </p>
              </div>
              {userProfile.publicProfileEnabled ? (
                <Globe className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Lock className="h-4 w-4 text-slate-400 shrink-0" />
              )}
            </div>

            {/* Live Status Box */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131D] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Showcase Status
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    userProfile.publicProfileEnabled
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {userProfile.publicProfileEnabled ? 'Live & Public' : 'Private'}
                </span>
              </div>

              {userProfile.publicProfileEnabled && userProfile.publicProfileSlug ? (
                <div className="mt-2.5 space-y-2.5">
                  <p className="text-xs font-mono text-slate-700 dark:text-slate-300 break-all">
                    {buildPublicProfileAbsoluteUrl(userProfile.publicProfileSlug)}
                  </p>
                  <div className="flex items-center flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onPreviewPublicProfile(userProfile.publicProfileSlug!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <span>View Showcase</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyProfileUrl()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      {copiedProfileUrl ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy URL</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Your account is currently private. Publish below to appear in the community members directory.
                </p>
              )}
            </div>

            {/* Handle Claim Input */}
            <div>
              <label
                htmlFor="dash-public-slug"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Unique GitiHub Handle
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] overflow-hidden focus-within:ring-2 focus-within:ring-blue-600/30 focus-within:border-blue-600">
                  <span className="pl-3 pr-1 text-xs font-mono text-slate-400 select-none">
                    /@
                  </span>
                  <input
                    id="dash-public-slug"
                    type="text"
                    maxLength={30}
                    value={slugInput}
                    onChange={(e) => {
                      setSlugInput(sanitizeCuratorSlugInput(e.target.value));
                      setSlugCheckState('idle');
                      setSlugValidationReason(null);
                    }}
                    placeholder="your.handle"
                    className="w-full bg-transparent py-2 pr-3 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCheckSlug()}
                  disabled={!slugInput || slugCheckState === 'checking'}
                  className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  {slugCheckState === 'checking' ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <span>Check</span>
                  )}
                </button>
              </div>

              {userProfile.publicProfileSlug && cooldown.locked && (
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                  Handle rename cooldown active — you can rename again in{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {cooldown.daysRemaining} {cooldown.daysRemaining === 1 ? 'day' : 'days'}
                  </span>
                  .
                </p>
              )}

              {slugCheckState === 'available' && (
                <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                  Handle @{slugInput} is available.
                </p>
              )}
              {slugCheckState === 'owned' && (
                <p className="mt-1.5 text-xs text-blue-700 dark:text-blue-400">
                  Handle @{slugInput} is linked to your account.
                </p>
              )}
              {slugCheckState === 'taken' && (
                <div className="mt-1.5 space-y-1.5">
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    Handle @{slugInput} is already taken.
                  </p>
                  {handleSuggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Available:</span>
                      {handleSuggestions.map((alt) => (
                        <button
                          key={alt}
                          type="button"
                          onClick={() => {
                            setSlugInput(alt);
                            setSlugCheckState('available');
                            setHandleSuggestions([]);
                          }}
                          className="text-[11px] font-mono font-medium px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer transition-colors"
                        >
                          @{alt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {slugCheckState === 'invalid' && (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                  {slugValidationReason ||
                    'Use 3–30 lowercase letters, numbers, underscores, or dots.'}
                </p>
              )}
            </div>

            {publicError && (
              <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {publicError}
              </div>
            )}
            {publicNotice && (
              <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {publicNotice}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!canCloudWrite || publishingPublic || !slugInput || renameLocked}
              onClick={() => void handlePublishPublic()}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-45 transition-colors cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>
                {publishingPublic
                  ? 'Publishing…'
                  : userProfile.publicProfileEnabled
                    ? 'Update Public Showcase'
                    : 'Publish Public Showcase'}
              </span>
            </button>

            {userProfile.publicProfileEnabled && (
              confirmUnpublish ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={unpublishingPublic}
                    onClick={() => void handleUnpublishPublic()}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {unpublishingPublic ? 'Unpublishing…' : 'Confirm Unpublish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUnpublish(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmUnpublish(true)}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                >
                  Unpublish
                </button>
              )
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
