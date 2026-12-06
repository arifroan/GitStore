import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AccountPrivacyMode,
  LibraryCollection,
  LibraryItem,
  MemberCardProfile,
  ProfileSocialLinks,
  ReputationSummary,
  UserDeveloperProfile,
} from '../types/store';
import {
  checkPublicProfileSlugAvailable,
  findAvailableUsernameSuggestions,
} from '../lib/firebase';
import {
  AVATAR_MAX_BYTES,
  COVER_MAX_BYTES,
  COVER_PRESETS,
  getProfileMediaBudgetInfo,
  getUsernameCooldownStatus,
  validateUsername,
} from '../lib/profileRoutes';
import ProfileCard, { CoverBanner, MemberAvatar } from './ProfileCard';
import AvatarCropModal, {
  processCoverImageFile,
  recompressImageDataUrl,
  validateMediaWithServer,
} from './AvatarCropModal';

interface ProfileEditorViewProps {
  user: User | null;
  profile: UserDeveloperProfile;
  library: LibraryItem[];
  collections: LibraryCollection[];
  reputation: ReputationSummary;
  onSaveProfile: (patch: {
    displayName: string;
    username: string | null;
    accountPrivacy: AccountPrivacyMode;
    photoUrl: string | null;
    coverUrl: string | null;
    headline: string;
    bio: string;
    location: string;
    role: string;
    preferredStack: string[];
    websiteUrl: string;
    githubUsername: string | null;
    socialLinks: ProfileSocialLinks;
    featuredRepoIds: string[];
    featuredCollectionIds: string[];
  }) => Promise<void>;
  onBack: () => void;
  onOpenPrivacy: () => void;
  onOpenAuth: () => void;
}

const SUGGESTED_SKILLS = [
  'TypeScript',
  'Rust',
  'Go',
  'Python',
  'React',
  'Node.js',
  'Docker',
  'Kubernetes',
  'PostgreSQL',
  'Linux',
  'AI / LLMs',
  'DevOps',
];

export default function ProfileEditorView({
  user,
  profile,
  library,
  collections,
  reputation,
  onSaveProfile,
  onBack,
  onOpenPrivacy,
  onOpenAuth,
}: ProfileEditorViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [username, setUsername] = useState(profile.publicProfileSlug || '');
  const [photoUrl, setPhotoUrl] = useState<string | null>(profile.photoUrl || null);
  const [coverUrl, setCoverUrl] = useState<string | null>(
    profile.coverUrl || 'preset:graphite-grid'
  );
  const [headline, setHeadline] = useState(profile.headline || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [location, setLocation] = useState(profile.location || '');
  const [role, setRole] = useState(profile.role || '');
  const [stack, setStack] = useState<string[]>(profile.preferredStack || []);
  const [stackInput, setStackInput] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState(profile.websiteUrl || '');
  const [githubUsername, setGithubUsername] = useState(profile.githubUsername || '');
  const [socialLinks, setSocialLinks] = useState<ProfileSocialLinks>({
    github: profile.socialLinks?.github || '',
    x: profile.socialLinks?.x || '',
    linkedin: profile.socialLinks?.linkedin || '',
    mastodon: profile.socialLinks?.mastodon || '',
    customUrl: profile.socialLinks?.customUrl || '',
  });
  const [featuredRepoIds, setFeaturedRepoIds] = useState<string[]>(
    profile.featuredRepoIds || []
  );
  const [featuredCollectionIds, setFeaturedCollectionIds] = useState<string[]>(
    profile.featuredCollectionIds || []
  );
  const [accountPrivacy, setAccountPrivacy] = useState<AccountPrivacyMode>(
    profile.privacy?.accountPrivacy === 'private' ? 'private' : 'public'
  );

  // 14-day username rename cooldown
  const cooldownStatus = useMemo(
    () => getUsernameCooldownStatus(profile.usernameChangedAt),
    [profile.usernameChangedAt]
  );
  const usernameRenameLocked = Boolean(profile.publicProfileSlug && cooldownStatus.locked);

  // Username live availability & smart suggestions state
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'current' | 'taken' | 'invalid'
  >('idle');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [handleSuggestions, setHandleSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Media upload state
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Preview, validation & save state
  const [previewVariant, setPreviewVariant] = useState<'compact' | 'detailed' | 'featured'>('detailed');
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveBanner, setSaveBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // Sync draft when profile prop changes cleanly after save
  const initialSnapshot = useMemo(
    () =>
      JSON.stringify({
        displayName: profile.displayName || '',
        username: profile.publicProfileSlug || '',
        photoUrl: profile.photoUrl || null,
        coverUrl: profile.coverUrl || 'preset:graphite-grid',
        headline: profile.headline || '',
        bio: profile.bio || '',
        location: profile.location || '',
        role: profile.role || '',
        stack: profile.preferredStack || [],
        websiteUrl: profile.websiteUrl || '',
        githubUsername: profile.githubUsername || '',
        socialLinks: {
          github: profile.socialLinks?.github || '',
          x: profile.socialLinks?.x || '',
          linkedin: profile.socialLinks?.linkedin || '',
          mastodon: profile.socialLinks?.mastodon || '',
          customUrl: profile.socialLinks?.customUrl || '',
        },
        featuredRepoIds: profile.featuredRepoIds || [],
        featuredCollectionIds: profile.featuredCollectionIds || [],
        accountPrivacy: profile.privacy?.accountPrivacy === 'private' ? 'private' : 'public',
      }),
    [profile]
  );

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        displayName,
        username,
        photoUrl,
        coverUrl,
        headline,
        bio,
        location,
        role,
        stack,
        websiteUrl,
        githubUsername,
        socialLinks,
        featuredRepoIds,
        featuredCollectionIds,
        accountPrivacy,
      }),
    [
      displayName,
      username,
      photoUrl,
      coverUrl,
      headline,
      bio,
      location,
      role,
      stack,
      websiteUrl,
      githubUsername,
      socialLinks,
      featuredRepoIds,
      featuredCollectionIds,
      accountPrivacy,
    ]
  );

  const isDirty = currentSnapshot !== initialSnapshot;

  // Browser navigation unsaved-changes guard
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // Debounced username uniqueness check + smart available suggestions
  useEffect(() => {
    const trimmed = username.trim().toLowerCase().replace(/^@+/, '');
    const currentSlug = (profile.publicProfileSlug || '').toLowerCase();

    if (!trimmed) {
      setUsernameStatus('idle');
      setUsernameError(null);
      return;
    }
    if (currentSlug && trimmed === currentSlug) {
      setUsernameStatus('current');
      setUsernameError(null);
      setHandleSuggestions([]);
      return;
    }

    const validation = validateUsername(trimmed);
    if (!validation.valid) {
      setUsernameStatus('invalid');
      setUsernameError(validation.error);
      return;
    }
    if (!user) {
      setUsernameStatus('idle');
      setUsernameError(null);
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await checkPublicProfileSlugAvailable(validation.normalized, user.uid);
        if (cancelled) return;
        if (res.available) {
          setUsernameStatus('available');
          setUsernameError(null);
          setHandleSuggestions([]);
        } else {
          setUsernameStatus('taken');
          setUsernameError(`"@${validation.normalized}" is already claimed by another member.`);
          setLoadingSuggestions(true);
          const alts = await findAvailableUsernameSuggestions(
            {
              desired: validation.normalized,
              displayName,
              githubUsername,
            },
            user.uid,
            4
          );
          if (!cancelled) {
            setHandleSuggestions(alts);
            setLoadingSuggestions(false);
          }
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus('idle');
          setLoadingSuggestions(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, user, profile.publicProfileSlug, displayName, githubUsername]);

  // Auto-suggest available handles when claiming first username
  useEffect(() => {
    if (!user || profile.publicProfileSlug || username.trim().length > 0) return;
    let cancelled = false;
    setLoadingSuggestions(true);
    findAvailableUsernameSuggestions(
      {
        displayName: displayName || user.displayName || '',
        githubUsername,
      },
      user.uid,
      4
    )
      .then((alts) => {
        if (!cancelled) setHandleSuggestions(alts);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingSuggestions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, profile.publicProfileSlug, username, displayName, githubUsername]);

  const handleReset = () => {
    setDisplayName(profile.displayName || '');
    setUsername(profile.publicProfileSlug || '');
    setPhotoUrl(profile.photoUrl || null);
    setCoverUrl(profile.coverUrl || 'preset:graphite-grid');
    setHeadline(profile.headline || '');
    setBio(profile.bio || '');
    setLocation(profile.location || '');
    setRole(profile.role || '');
    setStack(profile.preferredStack || []);
    setWebsiteUrl(profile.websiteUrl || '');
    setGithubUsername(profile.githubUsername || '');
    setSocialLinks({
      github: profile.socialLinks?.github || '',
      x: profile.socialLinks?.x || '',
      linkedin: profile.socialLinks?.linkedin || '',
      mastodon: profile.socialLinks?.mastodon || '',
      customUrl: profile.socialLinks?.customUrl || '',
    });
    setFeaturedRepoIds(profile.featuredRepoIds || []);
    setFeaturedCollectionIds(profile.featuredCollectionIds || []);
    setAccountPrivacy(profile.privacy?.accountPrivacy === 'private' ? 'private' : 'public');
    setFieldErrors({});
    setSaveBanner(null);
    setLeaveConfirmOpen(false);
  };

  const handleAttemptBack = () => {
    if (isDirty) {
      setLeaveConfirmOpen(true);
      return;
    }
    onBack();
  };

  const addSkill = (raw: string) => {
    const clean = raw.trim().slice(0, 24);
    if (!clean || stack.length >= 8) return;
    if (stack.some((s) => s.toLowerCase() === clean.toLowerCase())) return;
    setStack((prev) => [...prev, clean]);
    setStackInput('');
  };

  const removeSkill = (skill: string) => {
    setStack((prev) => prev.filter((s) => s !== skill));
  };

  const toggleFeaturedRepo = (fullName: string) => {
    setFeaturedRepoIds((prev) => {
      if (prev.includes(fullName)) return prev.filter((id) => id !== fullName);
      if (prev.length >= 6) return prev;
      return [...prev, fullName];
    });
  };

  const toggleFeaturedCollection = (colId: string) => {
    setFeaturedCollectionIds((prev) => {
      if (prev.includes(colId)) return prev.filter((id) => id !== colId);
      if (prev.length >= 4) return prev;
      return [...prev, colId];
    });
  };

  const handleCoverFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    setSaveBanner(null);
    try {
      const optimized = await processCoverImageFile(file);
      const serverCheck = await validateMediaWithServer('cover', optimized);
      if (!serverCheck.valid) {
        throw new Error(serverCheck.error || 'Cover image failed server validation.');
      }
      setCoverUrl(optimized);
    } catch (err) {
      setSaveBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to process cover image.',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }

    setSaveBanner(null);
    setFieldErrors({});

    const cleanUsername = username.trim().toLowerCase().replace(/^@+/, '');
    if (cleanUsername) {
      const uCheck = validateUsername(cleanUsername);
      if (!uCheck.valid) {
        setFieldErrors({ username: uCheck.error || 'Invalid username.' });
        return;
      }
      if (usernameStatus === 'taken') {
        setFieldErrors({ username: `"@${cleanUsername}" is already taken.` });
        return;
      }
    }

    setSaving(true);
    try {
      // Server-side validation check
      const valRes = await fetch('/api/profile/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim(),
          username: cleanUsername,
          headline: headline.trim(),
          bio: bio.trim(),
          location: location.trim(),
          role: role.trim(),
          websiteUrl: websiteUrl.trim(),
          socialLinks,
          preferredStack: stack,
        }),
      });
      if (valRes.status === 400 || valRes.status === 429) {
        const payload = (await valRes.json()) as {
          errors?: Record<string, string>;
          error?: string;
        };
        if (payload.errors && Object.keys(payload.errors).length > 0) {
          setFieldErrors(payload.errors);
          setSaveBanner({
            kind: 'error',
            text: 'Please review the highlighted fields before saving.',
          });
          setSaving(false);
          return;
        }
        if (payload.error) {
          setSaveBanner({ kind: 'error', text: payload.error });
          setSaving(false);
          return;
        }
      }

      let finalPhotoUrl = photoUrl;
      if (finalPhotoUrl && finalPhotoUrl.startsWith('data:image/') && finalPhotoUrl.length > AVATAR_MAX_BYTES) {
        finalPhotoUrl = await recompressImageDataUrl(finalPhotoUrl, 'avatar');
        const avatarCheck = await validateMediaWithServer('avatar', finalPhotoUrl);
        if (!avatarCheck.valid) {
          throw new Error(avatarCheck.error || 'Avatar failed media size validation.');
        }
        setPhotoUrl(finalPhotoUrl);
      }

      let finalCoverUrl = coverUrl;
      if (finalCoverUrl && finalCoverUrl.startsWith('data:image/') && finalCoverUrl.length > COVER_MAX_BYTES) {
        finalCoverUrl = await recompressImageDataUrl(finalCoverUrl, 'cover');
        const coverCheck = await validateMediaWithServer('cover', finalCoverUrl);
        if (!coverCheck.valid) {
          throw new Error(coverCheck.error || 'Cover image failed media size validation.');
        }
        setCoverUrl(finalCoverUrl);
      }

      await onSaveProfile({
        displayName: displayName.trim(),
        username: usernameRenameLocked ? profile.publicProfileSlug || null : cleanUsername || null,
        accountPrivacy,
        photoUrl: finalPhotoUrl,
        coverUrl: finalCoverUrl,
        headline: headline.trim(),
        bio: bio.trim(),
        location: location.trim(),
        role: role.trim(),
        preferredStack: stack,
        websiteUrl: websiteUrl.trim(),
        githubUsername: githubUsername.trim().replace(/^@+/, '') || null,
        socialLinks,
        featuredRepoIds,
        featuredCollectionIds,
      });

      setSaveBanner({
        kind: 'success',
        text: 'Profile changes saved and synced with your visibility settings.',
      });
      setLeaveConfirmOpen(false);
    } catch (err) {
      setSaveBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const avatarBudget = useMemo(
    () => getProfileMediaBudgetInfo(photoUrl, 'avatar'),
    [photoUrl]
  );
  const coverBudget = useMemo(
    () => getProfileMediaBudgetInfo(coverUrl, 'cover'),
    [coverUrl]
  );

  const previewCardData: MemberCardProfile = useMemo(() => {
    const featuredRepos = library
      .filter((item) => featuredRepoIds.includes(item.fullName))
      .slice(0, 3)
      .map((item) => ({
        fullName: item.fullName,
        owner: item.owner,
        repo: item.repo,
        name: item.name,
        language: item.language,
        stars: item.stars,
      }));
    return {
      username: username.trim().toLowerCase() || 'your-handle',
      displayName: displayName.trim() || 'Developer',
      avatarUrl: photoUrl || undefined,
      coverUrl: coverUrl || undefined,
      headline: headline.trim() || undefined,
      bio: bio.trim() || undefined,
      role: role.trim() || undefined,
      isVerified: profile.isVerified,
      verificationLabel: profile.verificationLabel || undefined,
      membershipLevel: reputation.level,
      reputationPoints: reputation.totalPoints,
      savedReposCount: library.length,
      collectionsCount: collections.length,
      reviewsCount: reputation.ledger.filter((e) => e.category === 'reviews').length,
      showStatistics: true,
      achievements: reputation.earnedAchievements.slice(0, 3).map((a) => ({
        id: a.id,
        title: a.title,
        tier: a.tier,
      })),
      featuredRepos:
        featuredRepos.length > 0
          ? featuredRepos
          : library.slice(0, 3).map((i) => ({
              fullName: i.fullName,
              owner: i.owner,
              repo: i.repo,
              name: i.name,
              language: i.language,
              stars: i.stars,
            })),
    };
  }, [
    displayName,
    username,
    photoUrl,
    coverUrl,
    headline,
    bio,
    role,
    profile.isVerified,
    profile.verificationLabel,
    reputation,
    library,
    collections.length,
    featuredRepoIds,
  ]);

  if (!user) {
    return (
      <section className="max-w-[960px] mx-auto px-6 py-12">
        <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
          <h1 className="font-display text-xl font-bold text-[#111318] dark:text-slate-100">
            Sign in to edit your GitiHub profile
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Claim a unique @username, customize your developer card, and control what appears publicly.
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
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <button
            type="button"
            onClick={handleAttemptBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account Dashboard</span>
          </button>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
            Profile Editor
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure your GitiHub developer identity, avatar, cover banner, links, and featured software.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <span>Privacy Centre</span>
          </button>
        </div>
      </div>

      {/* Unsaved-changes warning banner */}
      {leaveConfirmOpen && isDirty && (
        <div className="mt-5 p-4 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>You have unsaved profile changes. Discard them and leave?</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLeaveConfirmOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-medium text-amber-900 dark:text-amber-200 cursor-pointer"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium cursor-pointer"
            >
              Discard & Leave
            </button>
          </div>
        </div>
      )}

      {saveBanner && (
        <div
          className={`mt-5 px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            saveBanner.kind === 'success'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{saveBanner.text}</span>
          <button
            type="button"
            onClick={() => setSaveBanner(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Form Column */}
        <form onSubmit={(e) => void handleSave(e)} className="lg:col-span-7 space-y-6">
          {/* Media: Avatar & Cover */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="relative">
              <CoverBanner coverUrl={coverUrl} heightClass="h-32" />
              <div className="absolute top-3 right-3 flex items-center gap-2">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleCoverFileSelect(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 hover:bg-black/85 text-white text-xs font-medium backdrop-blur-xs cursor-pointer"
                >
                  {uploadingCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5" />
                  )}
                  <span>Upload Cover</span>
                </button>
              </div>
            </div>

            <div className="p-5">
              <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 mb-3">
                <div className="flex items-end gap-3.5">
                  <div className="rounded-lg ring-4 ring-white dark:ring-[#121620]">
                    <MemberAvatar src={photoUrl} name={displayName || 'Developer'} size="xl" />
                  </div>
                  <div className="flex items-center gap-2 pb-1">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) setPendingAvatarFile(f);
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Upload & Crop Avatar</span>
                    </button>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl(null)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer"
                        title="Remove avatar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span className={avatarBudget.overLimit ? 'text-amber-600 dark:text-amber-400' : ''}>
                  Avatar: {avatarBudget.mode === 'none' ? `max ${avatarBudget.maxKb} KB` : avatarBudget.kbLabel}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className={coverBudget.overLimit ? 'text-amber-600 dark:text-amber-400' : ''}>
                  Cover: {coverBudget.kbLabel} (max {coverBudget.maxKb} KB)
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>Auto-compressed for Firebase free tier</span>
              </div>

              {(avatarBudget.overLimit || coverBudget.overLimit) && (
                <div className="mb-4 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Existing uploaded media exceeds the new {avatarBudget.maxKb} KB / {coverBudget.maxKb} KB free-tier limits and will be automatically re-optimized when you save.
                  </span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Cover Presets
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    0 KB storage
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {COVER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setCoverUrl(preset.id)}
                      className={`rounded-lg overflow-hidden border text-left transition-all cursor-pointer ${
                        coverUrl === preset.id
                          ? 'border-[#1D4ED8] dark:border-[#60A5FA] ring-2 ring-[#1D4ED8]/20'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className={`h-8 w-full ${preset.className}`} />
                      <div className="px-2 py-1 text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate bg-white dark:bg-[#0E121B]">
                        {preset.label}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Core Identity */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              Identity & Biography
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Display Name *
                </label>
                <input
                  type="text"
                  maxLength={80}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
                {fieldErrors.displayName && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.displayName}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Unique Username (/@handle)
                  </label>
                  {usernameRenameLocked && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-700 dark:text-amber-400">
                      <Clock className="w-3 h-3" />
                      <span>{cooldownStatus.daysRemaining}d cooldown</span>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-400">
                    @
                  </span>
                  <input
                    type="text"
                    maxLength={30}
                    disabled={usernameRenameLocked}
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))
                    }
                    placeholder="your.handle"
                    className="w-full pl-7 pr-8 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    {usernameStatus === 'checking' && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                    )}
                    {(usernameStatus === 'available' || usernameStatus === 'current') && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </div>
                </div>
                {usernameRenameLocked && cooldownStatus.nextChangeLabel && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                    Handles can be changed once every 14 days. Next rename unlocks{' '}
                    {cooldownStatus.nextChangeLabel}.
                  </p>
                )}
                {(usernameError || fieldErrors.username) && !usernameRenameLocked && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {usernameError || fieldErrors.username}
                  </p>
                )}
                {usernameStatus === 'available' && username.trim() && !usernameRenameLocked && (
                  <p className="mt-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    Available at /@{username.trim().toLowerCase()}
                  </p>
                )}
                {usernameStatus === 'current' && username.trim() && !usernameRenameLocked && (
                  <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Active profile URL: /@{username.trim().toLowerCase()}
                  </p>
                )}
                {!usernameRenameLocked &&
                  (handleSuggestions.length > 0 || loadingSuggestions) &&
                  (usernameStatus === 'taken' || !profile.publicProfileSlug) && (
                    <div className="mt-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                        <Sparkles className="w-3 h-3 text-[#1D4ED8] dark:text-[#60A5FA]" />
                        <span>
                          {loadingSuggestions
                            ? 'Checking available handles...'
                            : 'Available suggestions:'}
                        </span>
                      </div>
                      {handleSuggestions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {handleSuggestions.map((cand) => (
                            <button
                              key={cand}
                              type="button"
                              onClick={() => setUsername(cand)}
                              className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151A26] text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                            >
                              @{cand}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
              </div>
            </div>

            {/* Account Privacy Mode (Public vs Private with Follow Requests) */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-3.5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5 min-w-0">
                {accountPrivacy === 'private' ? (
                  <Lock className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                ) : (
                  <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#111318] dark:text-slate-100">
                    Private Account (Approve Follow Requests)
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {accountPrivacy === 'private'
                      ? 'Only approved GitiHub followers can view your curated showcase, collections, reviews, and activity. New followers must send a request.'
                      : 'Anyone on GitiHub can follow you immediately and view your enabled public sections.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={accountPrivacy === 'private'}
                onClick={() =>
                  setAccountPrivacy((prev) => (prev === 'private' ? 'public' : 'private'))
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  accountPrivacy === 'private'
                    ? 'bg-[#1D4ED8] border-[#1D4ED8] dark:bg-[#2563EB] dark:border-[#2563EB]'
                    : 'bg-slate-200 border-slate-300 dark:bg-slate-800 dark:border-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    accountPrivacy === 'private' ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">Headline</label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {headline.length}/120
                </span>
              </div>
              <input
                type="text"
                maxLength={120}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="e.g., Staff Systems Engineer curating Rust CLIs and self-hosted infrastructure"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">Biography</label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {bio.length}/280
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Describe the ecosystems you build in, what software you evaluate, and what guides your curation..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Professional Role
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g., Principal Infrastructure Engineer"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Location
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Seattle, WA / Remote"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Skills & Technology Stack */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                Skills & Technology Stack
              </h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">{stack.length}/8</span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={24}
                value={stackInput}
                onChange={(e) => setStackInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill(stackInput);
                  }
                }}
                placeholder="Add skill or framework (e.g., Rust, Next.js, Kubernetes)"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
              />
              <button
                type="button"
                disabled={!stackInput.trim() || stack.length >= 8}
                onClick={() => addSkill(stackInput)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-slate-300 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {stack.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {stack.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-mono text-[#111318] dark:text-slate-200"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() => removeSkill(item)}
                      aria-label={`Remove ${item}`}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 pt-1">
              {SUGGESTED_SKILLS.filter(
                (s) => !stack.some((curr) => curr.toLowerCase() === s.toLowerCase())
              )
                .slice(0, 8)
                .map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={stack.length >= 8}
                    onClick={() => addSkill(suggestion)}
                    className="px-2 py-1 rounded border border-dashed border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer disabled:opacity-40"
                  >
                    + {suggestion}
                  </button>
                ))}
            </div>
          </div>

          {/* Website & External Links */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              Website & External Links
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  GitHub Handle
                </label>
                <input
                  type="text"
                  maxLength={39}
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value.replace(/^@+/, ''))}
                  placeholder="octocat"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Personal Website (https://)
                </label>
                <input
                  type="url"
                  maxLength={240}
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.dev"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
                {fieldErrors.websiteUrl && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.websiteUrl}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  X / Twitter URL
                </label>
                <input
                  type="url"
                  maxLength={240}
                  value={socialLinks.x || ''}
                  onChange={(e) => setSocialLinks((prev) => ({ ...prev, x: e.target.value }))}
                  placeholder="https://x.com/handle"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  LinkedIn URL
                </label>
                <input
                  type="url"
                  maxLength={240}
                  value={socialLinks.linkedin || ''}
                  onChange={(e) => setSocialLinks((prev) => ({ ...prev, linkedin: e.target.value }))}
                  placeholder="https://linkedin.com/in/handle"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Featured Applications & Collections */}
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                  Featured Applications
                </h2>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {featuredRepoIds.length}/6 selected
                </span>
              </div>
              {library.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Save open-source applications from the catalog to feature them on your profile.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {library.slice(0, 24).map((item) => {
                    const selected = featuredRepoIds.includes(item.fullName);
                    return (
                      <button
                        key={item.fullName}
                        type="button"
                        onClick={() => toggleFeaturedRepo(item.fullName)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-blue-50/50 dark:bg-blue-950/25'
                            : 'border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#111318] dark:text-slate-100 truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {item.fullName}
                          </div>
                        </div>
                        <Star
                          className={`w-3.5 h-3.5 shrink-0 ${
                            selected
                              ? 'fill-[#1D4ED8] text-[#1D4ED8] dark:fill-[#60A5FA] dark:text-[#60A5FA]'
                              : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                  Featured Collections
                </h2>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {featuredCollectionIds.length}/4 selected
                </span>
              </div>
              {collections.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create collections in your Library to highlight curated software stacks.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {collections.map((col) => {
                    const selected = featuredCollectionIds.includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleFeaturedCollection(col.id)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-blue-50/50 dark:bg-blue-950/25'
                            : 'border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-xs font-medium text-[#111318] dark:text-slate-100 truncate">
                            {col.name}
                          </span>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Save / Cancel Bar */}
          <div className="sticky bottom-4 z-20 bg-white/95 dark:bg-[#121620]/95 backdrop-blur border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {isDirty ? 'Unsaved changes ready' : 'All changes saved'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isDirty || saving}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
              <button
                type="submit"
                disabled={saving || usernameStatus === 'taken' || usernameStatus === 'invalid'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{saving ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Live Card Preview Column */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111318] dark:text-slate-100">
                <Eye className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                <span>Live Card Preview</span>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-mono">
                {(['compact', 'detailed', 'featured'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setPreviewVariant(v)}
                    className={`px-2 py-1 rounded-md capitalize transition-colors cursor-pointer ${
                      previewVariant === v
                        ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#0B0E14]'
                        : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {previewVariant === 'compact' ? (
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B]">
                <ProfileCard profile={previewCardData} variant="compact" />
              </div>
            ) : (
              <ProfileCard profile={previewCardData} variant={previewVariant} />
            )}

            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Public visitors only see fields enabled in your{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Privacy Centre
              </button>
              . Hidden fields are excluded from public database projections.
            </p>
          </div>
        </aside>
      </div>

      {pendingAvatarFile && (
        <AvatarCropModal
          file={pendingAvatarFile}
          onCancel={() => setPendingAvatarFile(null)}
          onApply={(croppedDataUrl) => {
            setPhotoUrl(croppedDataUrl);
            setPendingAvatarFile(null);
          }}
        />
      )}
    </section>
  );
}
