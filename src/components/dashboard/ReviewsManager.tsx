import { useMemo, useState } from 'react';
import { MessageSquare, Search, Star, Trash2 } from 'lucide-react';
import type { UserCommunityActivityItem } from '../../types/store';
import { formatRelativeDate } from '../../lib/githubApi';
import { splitRepoFullName } from './types';

interface ReviewsManagerProps {
  communityActivity: UserCommunityActivityItem[];
  onInspectRepo: (owner: string, repo: string) => void;
  onDeleteReview: (owner: string, repo: string) => Promise<void>;
  onGoStorefront: () => void;
}

export default function ReviewsManager({
  communityActivity,
  onInspectRepo,
  onDeleteReview,
  onGoStorefront,
}: ReviewsManagerProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'rating'>('recent');
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reviews = useMemo(
    () => communityActivity.filter((item) => item.kind === 'review'),
    [communityActivity]
  );

  const avgRating = useMemo(() => {
    const rated = reviews.filter((r) => typeof r.rating === 'number' && r.rating > 0);
    if (rated.length === 0) return null;
    const sum = rated.reduce((acc, r) => acc + (r.rating ?? 0), 0);
    return (sum / rated.length).toFixed(1);
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews
      .filter((r) => {
        if (!q) return true;
        return (
          r.fullName.toLowerCase().includes(q) ||
          (r.useCase && r.useCase.toLowerCase().includes(q)) ||
          (r.body && r.body.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'rating') return (b.rating ?? 0) - (a.rating ?? 0);
        return (
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
        );
      });
  }, [reviews, query, sortBy]);

  const handleConfirmDelete = async (review: UserCommunityActivityItem) => {
    const parsed = splitRepoFullName(review.fullName);
    if (!parsed) return;
    setBusyKey(review.activityKey);
    setNotice(null);
    try {
      await onDeleteReview(parsed.owner, parsed.repo);
      setConfirmKey(null);
      setNotice(`Deleted your review for ${review.fullName}.`);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Review Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Published Reviews
          </span>
          <p className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {reviews.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Average Rating Given
          </span>
          <p className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {avgRating ? `${avgRating} / 5` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            With Production Use-Case
          </span>
          <p className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {reviews.filter((r) => Boolean(r.useCase?.trim())).length}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      {reviews.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your reviews by repository, use-case, or content…"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>
          <select
            aria-label="Sort reviews"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'rating')}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="recent">Most Recent</option>
            <option value="rating">Highest Rating</option>
          </select>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Review List */}
      {reviews.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
          <MessageSquare className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="mt-3 text-sm font-display font-semibold text-slate-900 dark:text-white">
            You haven&apos;t published any reviews yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Open any repository page to share a rating, production use-case, and hands-on feedback for fellow developers.
          </p>
          <button
            type="button"
            onClick={onGoStorefront}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            Browse Repositories
          </button>
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No reviews matched &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReviews.map((review) => {
            const parsed = splitRepoFullName(review.fullName);
            const isBusy = busyKey === review.activityKey;
            return (
              <article
                key={review.activityKey}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      {parsed ? (
                        <button
                          type="button"
                          onClick={() => onInspectRepo(parsed.owner, parsed.repo)}
                          className="text-sm font-semibold font-mono text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
                        >
                          {review.fullName}
                        </button>
                      ) : (
                        <span className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
                          {review.fullName}
                        </span>
                      )}
                      {typeof review.rating === 'number' && review.rating > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {review.rating}/5
                        </span>
                      )}
                      {review.useCase && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          · {review.useCase}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {review.body || 'Rated without written commentary.'}
                    </p>
                    <p className="mt-2 text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      Updated {formatRelativeDate(review.updatedAt || review.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {confirmKey === review.activityKey ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmDelete(review)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? 'Deleting…' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmKey(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmKey(review.activityKey)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
