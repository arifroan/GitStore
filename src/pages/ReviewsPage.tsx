import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Loader2,
  MessageSquareText,
  Search,
  Star,
  User as UserIcon,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { fetchDirectoryMembers } from '../lib/firebase';
import { formatRelativeDate } from '../lib/githubApi';
import { buildPublicProfilePath, buildRepoPath, isPlainLeftClick } from '../lib/profileRoutes';
import type { MembershipLevel, PublicCuratorProfileData, UserCommunityActivityItem } from '../types/store';

interface ReviewsPageProps {
  reviewId?: string;
  currentUserReviews?: UserCommunityActivityItem[];
  currentUserDisplayName?: string;
  currentUsername?: string | null;
  onNavigate: (path: string) => void;
  onOpenRepo: (owner: string, repo: string) => void;
}

interface CommunityReviewFeedItem {
  id: string;
  repoKey: string;
  fullName: string;
  owner: string;
  repo: string;
  rating: number;
  useCase?: string;
  body: string;
  updatedAt: string;
  authorName: string;
  authorUsername?: string;
  authorLevel?: MembershipLevel;
}

export default function ReviewsPage({
  reviewId,
  currentUserReviews = [],
  currentUserDisplayName,
  currentUsername,
  onNavigate,
  onOpenRepo,
}: ReviewsPageProps) {
  const [members, setMembers] = useState<PublicCuratorProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [minRating, setMinRating] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchDirectoryMembers(48)
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const feed = useMemo<CommunityReviewFeedItem[]>(() => {
    const items: CommunityReviewFeedItem[] = [];
    const seen = new Set<string>();

    for (const member of members) {
      for (const rev of member.publicReviews) {
        const [owner, repo] = rev.fullName.split('/');
        if (!owner || !repo) continue;
        const id = `${member.slug}__${rev.repoKey}`;
        if (seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          repoKey: rev.repoKey,
          fullName: rev.fullName,
          owner,
          repo,
          rating: rev.rating,
          useCase: rev.useCase,
          body: rev.body,
          updatedAt: rev.updatedAt,
          authorName: member.displayName,
          authorUsername: member.slug,
          authorLevel: member.membershipLevel,
        });
      }
    }

    // Include signed-in user's own reviews if they haven't published a directory profile yet
    for (const act of currentUserReviews) {
      if (act.kind !== 'review' || !act.body) continue;
      const [owner, repo] = act.fullName.split('/');
      if (!owner || !repo) continue;
      const slug = currentUsername || 'me';
      const id = `${slug}__${act.repoKey}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        id,
        repoKey: act.repoKey,
        fullName: act.fullName,
        owner,
        repo,
        rating: act.rating ?? 5,
        useCase: act.useCase,
        body: act.body,
        updatedAt: act.updatedAt,
        authorName: currentUserDisplayName || 'You',
        authorUsername: currentUsername || undefined,
      });
    }

    return items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [members, currentUserReviews, currentUserDisplayName, currentUsername]);

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  // Single Review Permalink: /reviews/:id
  if (reviewId) {
    const match = feed.find((item) => item.id.toLowerCase() === reviewId.toLowerCase());

    if (loading && !match) {
      return (
        <section className="max-w-[960px] mx-auto px-4 sm:px-6 py-16 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8] mx-auto" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Loading review...</p>
        </section>
      );
    }

    if (!match) {
      return (
        <>
          <PageHeader
            eyebrow="Community Reviews"
            title="Review not found"
            description="This review may have been removed or belongs to a private profile."
            breadcrumbs={[
              { label: 'Home', path: '/' },
              { label: 'Reviews', path: '/reviews' },
              { label: 'Not Found' },
            ]}
            onNavigate={onNavigate}
          />
          <section className="max-w-[960px] mx-auto px-4 sm:px-6 py-12 text-center">
            <a
              href="/reviews"
              onClick={handleLink('/reviews')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to All Reviews</span>
            </a>
          </section>
        </>
      );
    }

    return (
      <>
        <PageHeader
          eyebrow="Developer Review"
          title={`Review of ${match.fullName}`}
          description={`Written by ${match.authorName} · Rated ${match.rating}/5`}
          breadcrumbs={[
            { label: 'Home', path: '/' },
            { label: 'Reviews', path: '/reviews' },
            { label: match.fullName },
          ]}
          onNavigate={onNavigate}
        />

        <section className="max-w-[900px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm">
                <UserIcon className="w-4 h-4 text-slate-400" aria-hidden="true" />
                {match.authorUsername ? (
                  <a
                    href={buildPublicProfilePath(match.authorUsername)}
                    onClick={handleLink(buildPublicProfilePath(match.authorUsername))}
                    className="font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]"
                  >
                    {match.authorName}
                  </a>
                ) : (
                  <span className="font-semibold text-[#111318] dark:text-slate-100">
                    {match.authorName}
                  </span>
                )}
                {match.authorLevel && (
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    · {match.authorLevel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-0.5 text-amber-500" aria-label={`${match.rating} out of 5 stars`}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-4 h-4 ${i < match.rating ? 'fill-current' : 'opacity-25'}`}
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <span className="font-mono tabular-nums">{formatRelativeDate(match.updatedAt)}</span>
              </div>
            </div>

            {match.useCase && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Use case: </span>
                {match.useCase}
              </div>
            )}

            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
              {match.body}
            </p>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <a
                href={buildRepoPath(match.owner, match.repo)}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onOpenRepo(match.owner, match.repo);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium transition-colors"
              >
                <span>Open {match.fullName}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>

              <a
                href="/reviews"
                onClick={handleLink('/reviews')}
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100"
              >
                Back to all reviews
              </a>
            </div>
          </article>
        </section>
      </>
    );
  }

  // Reviews Directory: /reviews
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feed.filter((item) => {
      if (minRating > 0 && item.rating < minRating) return false;
      if (!q) return true;
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q) ||
        (item.useCase ?? '').toLowerCase().includes(q)
      );
    });
  }, [feed, search, minRating]);

  return (
    <>
      <PageHeader
        eyebrow="Developer Feedback"
        title="Community Reviews"
        description="Honest technical reviews written by developers who test and ship open-source software. Open any application to publish your own review."
        breadcrumbs={[{ label: 'Home', path: '/' }, { label: 'Reviews' }]}
        onNavigate={onNavigate}
        actions={
          <a
            href="/apps"
            onClick={handleLink('/apps')}
            className="px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            Find Software to Review
          </a>
        }
      />

      <section className="max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reviews by repository, keyword, or author..."
              aria-label="Search community reviews"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-sm text-[#111318] dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>

          <select
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            aria-label="Minimum rating filter"
            className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-xs font-medium text-slate-700 dark:text-slate-200 self-start sm:self-auto"
          >
            <option value={0}>All Ratings</option>
            <option value={5}>5 Stars Only</option>
            <option value={4}>4+ Stars</option>
            <option value={3}>3+ Stars</option>
          </select>
        </div>

        {loading ? (
          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
            <MessageSquareText className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-[#111318] dark:text-slate-100">
              {feed.length === 0 ? 'No public community reviews yet' : 'No reviews match your filter'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              {feed.length === 0
                ? 'Open any software page to share a technical evaluation, and enable public profile visibility in Privacy Centre to feature your reviews here.'
                : 'Try adjusting your search query or rating filter.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <a
                href="/apps"
                onClick={handleLink('/apps')}
                className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium"
              >
                Explore Applications
              </a>
              <a
                href="/my-reviews"
                onClick={handleLink('/my-reviews')}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                My Reviews
              </a>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            {filtered.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <a
                      href={buildRepoPath(item.owner, item.repo)}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onOpenRepo(item.owner, item.repo);
                      }}
                      className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate"
                    >
                      {item.fullName}
                    </a>
                    <div
                      className="flex items-center gap-0.5 text-amber-500 shrink-0"
                      aria-label={`${item.rating} out of 5 stars`}
                    >
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${i < item.rating ? 'fill-current' : 'opacity-25'}`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                  </div>

                  {item.useCase && (
                    <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Use case: {item.useCase}
                    </div>
                  )}

                  <p className="mt-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-4">
                    {item.body}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    {item.authorUsername ? (
                      <a
                        href={buildPublicProfilePath(item.authorUsername)}
                        onClick={handleLink(buildPublicProfilePath(item.authorUsername))}
                        className="font-medium text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA]"
                      >
                        {item.authorName}
                      </a>
                    ) : (
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {item.authorName}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">{formatRelativeDate(item.updatedAt)}</span>
                  </div>

                  <a
                    href={`/reviews/${encodeURIComponent(item.id)}`}
                    onClick={handleLink(`/reviews/${encodeURIComponent(item.id)}`)}
                    className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                  >
                    <span>Read review</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
