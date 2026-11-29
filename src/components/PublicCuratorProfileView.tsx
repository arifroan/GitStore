import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Globe,
  MapPin,
  Pin,
  User as UserIcon,
} from 'lucide-react';
import type { PublicCuratorProfileData, StoreApp } from '../types/store';
import { fetchPublicCuratorProfile } from '../lib/firebase';
import { buildPublicCuratorProfileUrl } from '../lib/libraryShare';
import { formatCompactNumber, formatRelativeDate, toSafeExternalUrl } from '../lib/githubApi';

interface PublicCuratorProfileViewProps {
  slug: string;
  savedSet: Set<string>;
  onBack: () => void;
  onInspectRepo: (owner: string, repo: string) => void;
  onToggleSave: (app: StoreApp) => void;
}

export default function PublicCuratorProfileView({
  slug,
  savedSet,
  onBack,
  onInspectRepo,
  onToggleSave,
}: PublicCuratorProfileViewProps) {
  const [profile, setProfile] = useState<PublicCuratorProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPublicCuratorProfile(slug)
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load this public curator profile right now.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleCopyProfileUrl = async () => {
    const url = buildPublicCuratorProfileUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1040px] mx-auto px-6 py-10 space-y-6 animate-pulse">
        <div className="h-5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2 flex-1">
              <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-64 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
          <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10">
          <h1 className="font-display text-xl font-semibold text-[#111318] dark:text-slate-100">
            {error ? 'Unable to load curator profile' : 'Curator profile not found'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {error ||
              `No public curator profile is currently published at "@${slug}". It may have been unpublished or renamed.`}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-6 px-4 py-2 text-sm font-medium rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors cursor-pointer"
          >
            Explore Storefront
          </button>
        </div>
      </div>
    );
  }

  const safeWebsite = profile.websiteUrl ? toSafeExternalUrl(profile.websiteUrl) : null;

  return (
    <div className="max-w-[1040px] mx-auto px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Storefront</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyProfileUrl()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8]/50 dark:hover:border-[#60A5FA]/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedUrl ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copiedUrl ? 'Link Copied' : 'Copy Profile Link'}</span>
        </button>
      </div>

      {/* Editorial Curator Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-start gap-5">
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 object-cover shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
              <UserIcon className="w-7 h-7" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
                {profile.displayName}
              </h1>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                @{profile.slug}
              </span>
            </div>

            {profile.role && (
              <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">
                {profile.role}
              </p>
            )}

            {profile.bio && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                {profile.bio}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              {profile.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{profile.location}</span>
                </span>
              )}
              {profile.githubUsername && (
                <a
                  href={`https://github.com/${encodeURIComponent(profile.githubUsername)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2"
                >
                  <span>github.com/{profile.githubUsername}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {safeWebsite && (
                <a
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{safeWebsite.replace(/^https:\/\//, '')}</span>
                </a>
              )}
              <span>Updated {formatRelativeDate(profile.updatedAt)}</span>
            </div>

            {profile.preferredStack.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Stack:</span>
                {profile.preferredStack.map((tech, idx) => (
                  <span key={tech} className="inline-flex items-center gap-2">
                    {idx > 0 && (
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span className="font-mono text-[#111318] dark:text-slate-200">{tech}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Flat Stats Bar */}
        <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Saved Repositories</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {profile.savedReposCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Collections</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {profile.collectionsCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Community Reviews</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {profile.reviewsCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Upvotes Given</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {profile.upvotesCount}
            </div>
          </div>
        </div>
      </section>

      {/* Featured Repositories Showcase */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Featured Repositories
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {profile.showcase.length} showcased
          </span>
        </div>

        {profile.showcase.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            This curator hasn&apos;t featured any repositories yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.showcase.map((repo) => {
              const isSaved = savedSet.has(repo.fullName);
              const asStoreApp: StoreApp = {
                id: repo.fullName,
                owner: repo.owner,
                repo: repo.repo,
                name: repo.name,
                tagline: repo.description,
                description: repo.description,
                category: 'Developer Tools',
                platforms: ['linux'],
                language: repo.language,
                license: 'Open Source',
                stars: repo.stars,
                latestVersion: repo.defaultBranch,
                updatedAt: profile.updatedAt,
                defaultBranch: repo.defaultBranch,
                coverImage: '',
              };

              return (
                <article
                  key={repo.fullName}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspectRepo(repo.owner, repo.repo)}
                            className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate text-left cursor-pointer"
                          >
                            {repo.name}
                          </button>
                          {repo.pinned && (
                            <Pin
                              className="w-3 h-3 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
                              aria-label="Pinned pick"
                            />
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                          {repo.fullName} · {repo.language} · ★ {formatCompactNumber(repo.stars)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleSave(asStoreApp)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSaved
                            ? 'border-[#1D4ED8]/40 dark:border-[#60A5FA]/50 bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <Bookmark className={`w-3 h-3 ${isSaved ? 'fill-current' : ''}`} />
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>

                    {repo.description && (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {repo.description}
                      </p>
                    )}

                    {repo.note && (
                      <p className="mt-2.5 text-xs text-slate-700 dark:text-slate-300 bg-[#F8F9FB] dark:bg-[#0E121B] rounded-md px-2.5 py-1.5 leading-relaxed">
                        “{repo.note}”
                      </p>
                    )}
                  </div>

                  {repo.tags && repo.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {repo.tags.map((tag) => (
                        <span key={tag}>#{tag}</span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
