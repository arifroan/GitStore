import { useMemo } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bookmark,
  MessageSquare,
  Star,
  ThumbsUp,
} from 'lucide-react';
import type { LibraryItem, UserCommunityActivityItem } from '../../types/store';
import { formatRelativeDate } from '../../lib/githubApi';
import { isPlainLeftClick } from '../../lib/profileRoutes';
import { splitRepoFullName } from './types';

interface RecentActivityProps {
  items: LibraryItem[];
  communityActivity: UserCommunityActivityItem[];
  onNavigate: (path: string) => void;
  onInspectRepo: (owner: string, repo: string) => void;
}

interface TimelineEntry {
  key: string;
  kind: 'review' | 'upvote' | 'save';
  fullName: string;
  subtitle: string;
  timestamp: string;
  rating?: number;
}

export default function RecentActivity({
  items,
  communityActivity,
  onNavigate,
  onInspectRepo,
}: RecentActivityProps) {
  const entries = useMemo<TimelineEntry[]>(() => {
    const combined: TimelineEntry[] = [];

    for (const act of communityActivity) {
      combined.push({
        key: `act:${act.activityKey}`,
        kind: act.kind,
        fullName: act.fullName,
        subtitle:
          act.kind === 'review'
            ? act.useCase
              ? `Reviewed · ${act.useCase}`
              : 'Published community review'
            : 'Upvoted repository',
        timestamp: act.updatedAt || act.createdAt,
        rating: act.rating,
      });
    }

    for (const item of items) {
      if (!item.savedAt) continue;
      combined.push({
        key: `save:${item.fullName}`,
        kind: 'save',
        fullName: item.fullName,
        subtitle: item.category ? `Saved to library · ${item.category}` : 'Saved to library',
        timestamp: item.savedAt,
      });
    }

    return combined
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
  }, [items, communityActivity]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <section
      aria-label="Recent account activity"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex flex-col"
    >
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
            Recent Activity
          </h3>
        </div>
        <a
          href="/dashboard/activity"
          onClick={(e) => handleLink(e, '/dashboard/activity')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
        >
          <span>View all</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>

      {entries.length === 0 ? (
        <div className="p-6 text-center flex-1 flex flex-col items-center justify-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No account activity recorded yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
            Save repositories, write reviews, or upvote open-source projects to build your real activity timeline.
          </p>
          <a
            href="/apps"
            onClick={(e) => handleLink(e, '/apps')}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Browse Software Directory
          </a>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {entries.map((entry) => {
            const parsed = splitRepoFullName(entry.fullName);
            return (
              <li
                key={entry.key}
                className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500">
                    {entry.kind === 'review' ? (
                      <MessageSquare className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    ) : entry.kind === 'upvote' ? (
                      <ThumbsUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Bookmark className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    {parsed ? (
                      <button
                        type="button"
                        onClick={() => onInspectRepo(parsed.owner, parsed.repo)}
                        className="text-left text-xs sm:text-[13px] font-semibold font-mono text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 truncate block max-w-full cursor-pointer"
                      >
                        {entry.fullName}
                      </button>
                    ) : (
                      <p className="text-xs sm:text-[13px] font-semibold font-mono text-slate-900 dark:text-white truncate">
                        {entry.fullName}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>{entry.subtitle}</span>
                      {entry.kind === 'review' && typeof entry.rating === 'number' && entry.rating > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
                          <Star className="h-3 w-3 fill-current" />
                          {entry.rating}/5
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0 mt-0.5">
                  {formatRelativeDate(entry.timestamp)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
