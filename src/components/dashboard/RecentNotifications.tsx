import { useState } from 'react';
import { ArrowUpRight, Bell, Check } from 'lucide-react';
import type { UserNotification } from '../../types/store';
import { formatRelativeDate } from '../../lib/githubApi';
import { isPlainLeftClick } from '../../lib/profileRoutes';
import SpringCounterBadge from '../SpringCounterBadge';

interface RecentNotificationsProps {
  notifications: UserNotification[];
  onNavigate: (path: string) => void;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onPreviewPublicProfile: (slug: string) => void;
}

export default function RecentNotifications({
  notifications,
  onNavigate,
  onMarkNotificationRead,
  onPreviewPublicProfile,
}: RecentNotificationsProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const recent = notifications.slice(0, 5);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      await onMarkNotificationRead(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-label="Recent notifications"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] flex flex-col"
    >
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
            Recent Notifications
          </h3>
          <SpringCounterBadge
            count={unreadCount}
            format={(n) => `${n} unread`}
            className="font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded bg-blue-600 text-white dark:bg-blue-500"
          />
        </div>
        <a
          href="/dashboard/notifications"
          onClick={(e) => handleLink(e, '/dashboard/notifications')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
        >
          <span>Open inbox</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>

      {recent.length === 0 ? (
        <div className="p-6 text-center flex-1 flex flex-col items-center justify-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            All caught up
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
            New followers, helpful review votes, and unlocked achievement alerts will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {recent.map((notif) => (
            <li
              key={notif.id}
              className={`px-4 sm:px-5 py-3 flex items-start justify-between gap-3 ${
                !notif.read ? 'bg-blue-50/40 dark:bg-blue-500/[0.04]' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {!notif.read && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0"
                      aria-label="Unread"
                    />
                  )}
                  <p className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                    {notif.title}
                  </p>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                  {notif.message}
                </p>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                  <span className="font-mono tabular-nums">
                    {formatRelativeDate(notif.createdAt)}
                  </span>
                  {notif.actorUsername && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onPreviewPublicProfile(notif.actorUsername!)}
                        className="font-mono text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        @{notif.actorUsername}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!notif.read && (
                <button
                  type="button"
                  disabled={busyId === notif.id}
                  onClick={() => void handleMarkRead(notif.id)}
                  title="Mark as read"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                  <span className="hidden sm:inline">Read</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
