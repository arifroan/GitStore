import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  ExternalLink,
  FolderGit2,
  GitFork,
  Globe,
  Info,
  Loader2,
  MapPin,
  Star,
  Users,
} from 'lucide-react';
import type { GitHubUserProfileDetail, StoreApp } from '../types/store';
import { CATEGORY_COVERS } from '../data/curatedApps';
import {
  fetchGitHubUserProfile,
  formatCompactNumber,
  formatRelativeDate,
  formatShortDate,
  toSafeExternalUrl,
} from '../lib/githubApi';

export interface GitHubUserProfileViewProps {
  login: string;
  onBack: () => void;
  onOpenRepo: (app: StoreApp) => void;
}

export const GitHubUserProfileView: React.FC<GitHubUserProfileViewProps> = ({
  login,
  onBack,
  onOpenRepo,
}) => {
  const [profile, setProfile] = useState<GitHubUserProfileDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchGitHubUserProfile(login, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile(data);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : `Unable to load GitHub profile @${login}.`
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [login]);

  const safeBlog = toSafeExternalUrl(profile?.blog);
  const safeGitHubUrl =
    toSafeExternalUrl(profile?.htmlUrl) || `https://github.com/${encodeURIComponent(login)}`;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-5 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back</span>
      </button>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Loading GitHub developer @{login}...
          </p>
        </div>
      ) : error || !profile ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-10 text-center">
          <p className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            GitHub profile unavailable
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {error || `Could not find GitHub user @${login}.`}
          </p>
          <a
            href={safeGitHubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-semibold bg-[#111318] dark:bg-slate-100 text-white dark:text-slate-900"
          >
            <span>Check on GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header Card — strictly read-only, NO Follow button per GitiHub-only follow policy */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] overflow-hidden">
            <div className="h-24 bg-[#111318] dark:bg-[#0B0E14] bg-[radial-gradient(#273043_1px,transparent_1px)] [background-size:16px_16px] relative">
              <div className="absolute top-3.5 right-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 backdrop-blur-sm border border-white/15 text-[11px] font-medium text-slate-200">
                <span>GitHub {profile.type}</span>
              </div>
            </div>

            <div className="px-6 pb-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 mb-4">
                <div className="flex items-end gap-4 min-w-0">
                  {profile.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={profile.name}
                      className="w-20 h-20 rounded-2xl object-cover border-4 border-white dark:border-[#111520] bg-slate-100 dark:bg-slate-800 shadow-sm shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl border-4 border-white dark:border-[#111520] bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      {profile.login.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="pb-0.5 min-w-0">
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
                      {profile.name}
                    </h1>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      github.com/{profile.login}
                    </p>
                  </div>
                </div>

                <a
                  href={safeGitHubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold bg-[#111318] hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors shrink-0"
                >
                  <span>Open on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {profile.bio && (
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-2xl mb-4">
                  {profile.bio}
                </p>
              )}

              {/* Metadata line */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400 mb-5">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  <strong>{formatCompactNumber(profile.followers)}</strong> followers ·{' '}
                  <strong>{formatCompactNumber(profile.following)}</strong> following
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <FolderGit2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>{formatCompactNumber(profile.publicRepos)} public repos</span>
                </span>
                {profile.company && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span>{profile.company}</span>
                  </span>
                )}
                {profile.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>{profile.location}</span>
                  </span>
                )}
                {safeBlog && (
                  <a
                    href={safeBlog}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span className="truncate max-w-[220px]">
                      {safeBlog.replace(/^https?:\/\//, '')}
                    </span>
                  </a>
                )}
                {profile.createdAt && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>On GitHub since {formatShortDate(profile.createdAt)}</span>
                  </span>
                )}
              </div>

              {/* Explicit GitiHub-only follow boundary notice */}
              <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Read-only GitHub developer preview. Following is exclusively available for{' '}
                  <strong className="font-semibold text-slate-800 dark:text-slate-200">
                    GitiHub accounts
                  </strong>
                  . You can inspect any of @{profile.login}&apos;s public repositories directly below.
                </span>
              </div>
            </div>
          </div>

          {/* Public Repositories Grid */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Top Public Repositories
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                Showing {profile.repos.length} of {formatCompactNumber(profile.publicRepos)}
              </span>
            </div>

            {profile.repos.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-8 text-center text-xs text-slate-500">
                No public repositories listed for @{profile.login}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {profile.repos.map((repo) => (
                  <button
                    key={repo.fullName}
                    type="button"
                    onClick={() =>
                      onOpenRepo({
                        id: repo.fullName,
                        owner: repo.owner,
                        repo: repo.repo,
                        name: repo.repo,
                        tagline: repo.description || 'Public GitHub repository',
                        description:
                          repo.description ||
                          'Inspect releases, README, dependencies, and analytics on GitiHub.',
                        category: 'Developer Tools',
                        platforms: ['macos', 'windows', 'linux'],
                        language: repo.language || 'Multi-language',
                        license: 'Open Source',
                        stars: repo.stars,
                        forks: repo.forks,
                        latestVersion: repo.defaultBranch || 'main',
                        updatedAt: repo.updatedAt,
                        defaultBranch: repo.defaultBranch || 'main',
                        archived: repo.archived,
                        coverImage: CATEGORY_COVERS['Developer Tools'],
                        avatarUrl: profile.avatarUrl || undefined,
                      })
                    }
                    className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] hover:border-blue-400/70 dark:hover:border-blue-500/50 transition-colors group flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                          {repo.repo}
                        </span>
                        {repo.fork && (
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            Fork
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {repo.description || 'No description provided on GitHub.'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/70">
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {repo.language}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Star className="w-3 h-3 text-amber-500" />
                          {formatCompactNumber(repo.stars)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitFork className="w-3 h-3" />
                          {formatCompactNumber(repo.forks)}
                        </span>
                      </div>
                      <span>Updated {formatRelativeDate(repo.updatedAt)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
