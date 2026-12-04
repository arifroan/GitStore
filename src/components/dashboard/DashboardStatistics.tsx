import { ArrowUpRight, Award, Bookmark, FolderKanban, MessageSquare } from 'lucide-react';
import type {
  LibraryCollection,
  LibraryItem,
  ReputationSummary,
  UserCommunityActivityItem,
} from '../../types/store';
import { isPlainLeftClick } from '../../lib/profileRoutes';

interface DashboardStatisticsProps {
  items: LibraryItem[];
  collections: LibraryCollection[];
  communityActivity: UserCommunityActivityItem[];
  reputation: ReputationSummary;
  onNavigate: (path: string) => void;
}

export default function DashboardStatistics({
  items,
  collections,
  communityActivity,
  reputation,
  onNavigate,
}: DashboardStatisticsProps) {
  const pinnedCount = items.filter((i) => i.pinned).length;
  const wishlistedCount = items.filter((i) => i.wishlisted).length;
  const publicCollectionsCount = collections.filter((c) => c.isPublic).length;

  const reviews = communityActivity.filter((a) => a.kind === 'review');
  const upvotesCount = communityActivity.filter((a) => a.kind === 'upvote').length;
  const ratedReviews = reviews.filter((r) => typeof r.rating === 'number' && r.rating > 0);
  const avgRating =
    ratedReviews.length > 0
      ? (
          ratedReviews.reduce((sum, r) => sum + (r.rating ?? 0), 0) / ratedReviews.length
        ).toFixed(1)
      : null;

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const cards = [
    {
      label: 'Saved Software',
      value: items.length.toLocaleString(),
      detail:
        items.length === 0
          ? 'No repositories saved yet'
          : `${pinnedCount} pinned · ${wishlistedCount} wishlisted`,
      path: '/dashboard/apps',
      icon: Bookmark,
      iconClass: 'text-blue-700 dark:text-blue-400',
    },
    {
      label: 'Collections',
      value: collections.length.toLocaleString(),
      detail:
        collections.length === 0
          ? 'Create your first collection'
          : `${publicCollectionsCount} public · ${collections.length - publicCollectionsCount} private`,
      path: '/dashboard/collections',
      icon: FolderKanban,
      iconClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Reviews & Votes',
      value: reviews.length.toLocaleString(),
      detail:
        reviews.length === 0 && upvotesCount === 0
          ? 'No community reviews yet'
          : avgRating
            ? `${avgRating}/5 avg rating · ${upvotesCount} upvotes`
            : `${upvotesCount} repo ${upvotesCount === 1 ? 'upvote' : 'upvotes'}`,
      path: '/dashboard/reviews',
      icon: MessageSquare,
      iconClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      label: 'Reputation',
      value: `${reputation.totalPoints.toLocaleString()} pts`,
      detail: `${reputation.level} · ${reputation.earnedAchievements.length}/${reputation.achievements.length} badges`,
      path: '/dashboard/reputation',
      icon: Award,
      iconClass: 'text-violet-700 dark:text-violet-400',
    },
  ];

  return (
    <section aria-label="Account statistics">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <a
              key={card.label}
              href={card.path}
              onClick={(e) => handleLink(e, card.path)}
              className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <div className="flex items-center gap-1">
                  <Icon className={`h-4 w-4 ${card.iconClass}`} />
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors" />
                </div>
              </div>

              <div className="mt-2.5">
                <p className="text-2xl font-display font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {card.detail}
                </p>
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
}
