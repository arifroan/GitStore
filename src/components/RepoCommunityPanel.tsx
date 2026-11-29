import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Flag,
  Loader2,
  MessageSquare,
  Star,
  ThumbsUp,
  Trash2,
  UserX,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ModerationReportInput, RepoReviewItem } from '../types/store';
import { formatRelativeDate } from '../lib/githubApi';
import {
  fetchReviewHelpfulVotes,
  toggleReviewHelpfulVote,
} from '../lib/firebase';
import ProfileCard from './ProfileCard';

interface RepoCommunityPanelProps {
  owner: string;
  repo: string;
  displayName: string;
  user: User | null;
  githubUsername: string | null;
  currentUsername?: string | null;
  blockedUids?: Set<string>;
  upvoteCount: number;
  hasUpvoted: boolean;
  upvoting: boolean;
  reviews: RepoReviewItem[];
  loading: boolean;
  error: string | null;
  onToggleUpvote: () => void;
  onSubmitReview: (payload: {
    rating: number;
    useCase: string;
    body: string;
  }) => Promise<void>;
  onDeleteReview: () => Promise<void>;
  onOpenAuth?: () => void;
  onOpenMemberProfile?: (username: string) => void;
  onBlockAuthor?: (authorUid: string, authorName: string, authorUsername?: string) => Promise<void>;
  onReportReview?: (input: ModerationReportInput) => Promise<void>;
}

export default function RepoCommunityPanel({
  owner,
  repo,
  displayName,
  user,
  githubUsername,
  currentUsername,
  blockedUids,
  upvoteCount,
  hasUpvoted,
  upvoting,
  reviews,
  loading,
  error,
  onToggleUpvote,
  onSubmitReview,
  onDeleteReview,
  onOpenAuth,
  onOpenMemberProfile,
  onBlockAuthor,
  onReportReview,
}: RepoCommunityPanelProps) {
  const visibleReviews = useMemo(
    () =>
      blockedUids && blockedUids.size > 0
        ? reviews.filter((r) => !blockedUids.has(r.ownerUid))
        : reviews,
    [reviews, blockedUids]
  );

  const existingUserReview = useMemo(
    () => (user ? reviews.find((r) => r.ownerUid === user.uid) ?? null : null),
    [reviews, user]
  );

  const [rating, setRating] = useState<number>(5);
  const [useCase, setUseCase] = useState<string>('');
  const [body, setBody] = useState<string>('');
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Per-review helpful votes map (authorUid -> voterUids[])
  const [helpfulVotesMap, setHelpfulVotesMap] = useState<Record<string, string[]>>({});
  const [helpfulBusyUid, setHelpfulBusyUid] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (existingUserReview) {
      setRating(existingUserReview.rating);
      setUseCase(existingUserReview.useCase ?? '');
      setBody(existingUserReview.body);
    } else {
      setRating(5);
      setUseCase('');
      setBody('');
    }
  }, [existingUserReview]);

  useEffect(() => {
    let cancelled = false;
    const authorUids = visibleReviews.map((r) => r.ownerUid);
    if (authorUids.length === 0) {
      setHelpfulVotesMap({});
      return;
    }
    fetchReviewHelpfulVotes(owner, repo, authorUids)
      .then((map) => {
        if (!cancelled) setHelpfulVotesMap(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [owner, repo, visibleReviews]);

  const averageRating = useMemo(() => {
    if (visibleReviews.length === 0) return null;
    const sum = visibleReviews.reduce((acc, r) => acc + r.rating, 0);
    return sum / visibleReviews.length;
  }, [visibleReviews]);

  const isVerifiedUser = Boolean(user && (user.emailVerified || !user.email));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = body.trim();
    if (trimmed.length < 10) {
      setFormError('Please write at least 10 characters so other developers find it useful.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitReview({
        rating,
        useCase: useCase.trim().slice(0, 40),
        body: trimmed.slice(0, 600),
      });
      setComposerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not publish your review right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setFormError(null);
    setDeleting(true);
    try {
      await onDeleteReview();
      setComposerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not delete your review right now.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleHelpful = async (review: RepoReviewItem) => {
    if (!user || !isVerifiedUser) {
      onOpenAuth?.();
      return;
    }
    if (user.uid === review.ownerUid) return;
    const voters = helpfulVotesMap[review.ownerUid] ?? [];
    const alreadyVoted = voters.includes(user.uid);
    setHelpfulBusyUid(review.ownerUid);
    try {
      const next = await toggleReviewHelpfulVote(
        user,
        {
          owner,
          repo,
          authorUid: review.ownerUid,
          voterName: user.displayName || githubUsername || 'Community Member',
          voterUsername: currentUsername,
        },
        alreadyVoted
      );
      setHelpfulVotesMap((prev) => {
        const list = prev[review.ownerUid] ?? [];
        const updated = next
          ? Array.from(new Set([...list, user.uid]))
          : list.filter((id) => id !== user.uid);
        return { ...prev, [review.ownerUid]: updated };
      });
    } catch {
      // handled cleanly without breaking UI
    } finally {
      setHelpfulBusyUid(null);
    }
  };

  const handleQuickReport = async (review: RepoReviewItem) => {
    if (!user || !onReportReview) return;
    try {
      await onReportReview({
        targetType: 'review',
        targetId: `${review.repoKey}:${review.ownerUid}`,
        targetOwnerUid: review.ownerUid,
        reason: 'misleading',
        details: `Reported community review on ${review.fullName} by ${review.authorName}.`,
      });
      setReportedIds((prev) => new Set(prev).add(review.id));
    } catch {
      // ignore
    }
  };

  return (
    <section
      id="community-reviews"
      aria-labelledby="community-reviews-heading"
      className="mt-6 bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare
              className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
              aria-hidden="true"
            />
            <h2
              id="community-reviews-heading"
              className="font-display text-base font-semibold text-[#111318] dark:text-slate-100"
            >
              Community Upvotes & Reviews
            </h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{upvoteCount} {upvoteCount === 1 ? 'upvote' : 'upvotes'}</span>
            <span aria-hidden="true">·</span>
            {averageRating !== null ? (
              <span>
                {averageRating.toFixed(1)} / 5.0 average ({visibleReviews.length}{' '}
                {visibleReviews.length === 1 ? 'review' : 'reviews'})
              </span>
            ) : (
              <span>No reviews yet</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={upvoting}
            onClick={onToggleUpvote}
            aria-pressed={hasUpvoted}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums disabled:opacity-60 ${
              hasUpvoted
                ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            {upvoting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <ThumbsUp className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{hasUpvoted ? 'Upvoted' : 'Upvote'}</span>
            <span className="font-mono">({upvoteCount})</span>
          </button>

          {user && isVerifiedUser ? (
            <button
              type="button"
              onClick={() => setComposerOpen((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {composerOpen
                ? 'Close Editor'
                : existingUserReview
                  ? 'Edit Your Review'
                  : 'Write a Review'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#111318] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Verify Email to Review' : 'Sign in to Review'}
            </button>
          )}
        </div>
      </div>

      {/* Review Composer for Signed-In Verified Users */}
      {composerOpen && user && isVerifiedUser && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="mt-4 pb-5 border-b border-slate-100 dark:border-slate-800/80 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Your rating for {displayName}
              </label>
              <div className="mt-1.5 flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-label={`Rate ${star} out of 5 stars`}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        star <= rating
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {rating} / 5
                </span>
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              Posting as{' '}
              <span className="font-medium text-[#111318] dark:text-slate-200">
                {currentUsername
                  ? `@${currentUsername}`
                  : githubUsername
                    ? `@${githubUsername}`
                    : user.displayName || 'Community Member'}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="review-use-case"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Use case <span className="font-normal text-slate-400">(optional, max 40 chars)</span>
            </label>
            <input
              id="review-use-case"
              type="text"
              maxLength={40}
              value={useCase}
              onChange={(e) => setUseCase(e.target.value)}
              placeholder="e.g., Production API, Homelab NAS, Indie Game"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label
                htmlFor="review-body"
                className="font-medium text-slate-700 dark:text-slate-300"
              >
                Practical takeaways
              </label>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {body.trim().length}/600
              </span>
            </div>
            <textarea
              id="review-body"
              rows={3}
              maxLength={600}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Share what worked well, setup tips, or trade-offs you noticed in real projects..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none resize-y"
            />
          </div>

          {formError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{formError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              {existingUserReview && (
                <button
                  type="button"
                  disabled={deleting || submitting}
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deleting ? 'Deleting...' : 'Delete review'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || body.trim().length < 10}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{existingUserReview ? 'Update Review' : 'Publish Review'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Error State */}
      {error && (
        <div className="mt-4 text-xs text-amber-700 dark:text-amber-400">
          {error}
        </div>
      )}

      {/* Reviews List with Compact Profile Cards & Helpful Votes */}
      {loading ? (
        <div className="mt-4 space-y-3 animate-pulse">
          <div className="h-4 w-1/3 bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-12 w-full bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
      ) : visibleReviews.length === 0 ? (
        <div className="mt-4 py-4 text-sm text-slate-500 dark:text-slate-400">
          No community notes for {displayName} yet. Upvote or share how you use it to help other developers evaluate this project.
        </div>
      ) : (
        <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
          {visibleReviews.map((review) => {
            const helpfulVoters = helpfulVotesMap[review.ownerUid] ?? [];
            const hasMarkedHelpful = Boolean(user && helpfulVoters.includes(user.uid));
            const isOwnReview = Boolean(user && user.uid === review.ownerUid);

            return (
              <article key={review.id} className="py-4 first:pt-2 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <ProfileCard
                      variant="compact"
                      profile={{
                        username: review.authorUsername || '',
                        displayName: review.authorName,
                        avatarUrl: review.authorAvatarUrl,
                        membershipLevel: review.authorLevel || 'Contributor',
                        isVerified: review.authorVerified,
                        showStatistics: false,
                      }}
                      onOpenProfile={review.authorUsername ? onOpenMemberProfile : undefined}
                    />
                    {review.useCase && (
                      <span className="text-xs text-[#1D4ED8] dark:text-[#60A5FA] font-medium">
                        {review.useCase}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatRelativeDate(review.updatedAt)}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-0.5"
                    aria-label={`Rated ${review.rating} out of 5`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                          star <= review.rating
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-200 dark:text-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <p className="mt-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {review.body}
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isOwnReview || helpfulBusyUid === review.ownerUid}
                    onClick={() => void handleToggleHelpful(review)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors tabular-nums cursor-pointer disabled:opacity-50 disabled:cursor-default ${
                      hasMarkedHelpful
                        ? 'border-[#1D4ED8]/40 bg-blue-50/70 dark:bg-blue-950/30 text-[#1D4ED8] dark:text-[#60A5FA]'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    <ThumbsUp className="w-3 h-3" />
                    <span>Helpful</span>
                    {helpfulVoters.length > 0 && (
                      <span className="font-mono">({helpfulVoters.length})</span>
                    )}
                  </button>

                  {user && !isOwnReview && (
                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      {onReportReview && (
                        <button
                          type="button"
                          disabled={reportedIds.has(review.id)}
                          onClick={() => void handleQuickReport(review)}
                          className="inline-flex items-center gap-1 hover:text-amber-600 cursor-pointer disabled:opacity-50"
                        >
                          <Flag className="w-3 h-3" />
                          <span>{reportedIds.has(review.id) ? 'Reported' : 'Report'}</span>
                        </button>
                      )}
                      {onBlockAuthor && (
                        <button
                          type="button"
                          onClick={() =>
                            void onBlockAuthor(
                              review.ownerUid,
                              review.authorName,
                              review.authorUsername
                            )
                          }
                          className="inline-flex items-center gap-1 hover:text-rose-600 cursor-pointer"
                        >
                          <UserX className="w-3 h-3" />
                          <span>Block</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
