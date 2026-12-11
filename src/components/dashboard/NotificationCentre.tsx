import { useMemo, useState } from 'react';
import { Bell, Check, CheckCheck, Trash2 } from 'lucide-react';
import type { FollowRequestRecord, UserNotification } from '../../types/store';
import { formatRelativeDate } from '../../lib/githubApi';
import { FollowRequestsPanel } from '../FollowRequestsPanel';
import SpringCounterBadge from '../SpringCounterBadge';

interface NotificationCentreProps {
  notifications: UserNotification[];
  incomingFollowRequests?: FollowRequestRecord[];
  onApproveFollowRequest?: (request: FollowRequestRecord) => Promise<void>;
  onDeclineFollowRequest?: (requesterUid: string) => Promise<void>;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onDeleteNotification: (notificationId: string) => Promise<void>;
  onPreviewPublicProfile: (slug: string) => void;
}

export default function NotificationCentre({
  notifications,
  incomingFollowRequests = [],
  onApproveFollowRequest,
  onDeclineFollowRequest,
  onMarkNotificationRead,
  onDeleteNotification,
  onPreviewPublicProfile,
}: NotificationCentreProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const unreadList = useMemo(() => notifications.filter((n) => !n.read), [notifications]);
  const visible = useMemo(
    () => (filter === 'unread' ? unreadList : notifications),
    [filter, notifications, unreadList]
  );

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      await onMarkNotificationRead(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteNotification(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadList.length === 0) return;
    setMarkingAll(true);
    try {
      for (const notif of unreadList) {
        await onMarkNotificationRead(notif.id);
      }
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-4">
      {incomingFollowRequests.length > 0 && onApproveFollowRequest && onDeclineFollowRequest && (
        <FollowRequestsPanel
          requests={incomingFollowRequests}
          onApprove={onApproveFollowRequest}
          onDecline={onDeclineFollowRequest}
          onOpenMemberProfile={onPreviewPublicProfile}
          title="Incoming Follow Requests"
        />
      )}

      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
              filter === 'all'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span>All</span>
            <SpringCounterBadge
              count={notifications.length}
              hideWhenZero={false}
              format={(n) => `(${n})`}
              className="font-mono tabular-nums"
            />
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
              filter === 'unread'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span>Unread</span>
            <SpringCounterBadge
              count={unreadList.length}
              hideWhenZero={false}
              format={(n) => `(${n})`}
              className="font-mono tabular-nums"
            />
          </button>
        </div>

        {unreadList.length > 0 && (
          <button
            type="button"
            disabled={markingAll}
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>{markingAll ? 'Updating…' : 'Mark All Read'}</span>
          </button>
        )}
      </div>

      {/* List */}
      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
          <Bell className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="mt-3 text-sm font-display font-semibold text-slate-900 dark:text-white">
            {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {filter === 'unread'
              ? 'You have read all of your current alerts.'
              : 'When members follow your curator profile, upvote your reviews, or when you unlock achievements, alerts will appear here.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] divide-y divide-slate-100 dark:divide-slate-800/80">
          {visible.map((notif) => {
            const isBusy = busyId === notif.id;
            return (
              <div
                key={notif.id}
                className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                  !notif.read ? 'bg-blue-50/40 dark:bg-blue-500/[0.04]' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {!notif.read && (
                      <span
                        className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0"
                        aria-label="Unread"
                      />
                    )}
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {notif.title}
                    </h4>
                  </div>
                  <p className="mt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300">
                    {notif.message}
                  </p>
                  <div className="mt-1.5 flex items-center flex-wrap gap-2 text-[11px] text-slate-400 dark:text-slate-500">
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

                <div className="flex items-center gap-1.5 shrink-0">
                  {!notif.read && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleMarkRead(notif.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Mark Read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(notif.id)}
                    aria-label={`Delete notification ${notif.title}`}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:text-rose-400 dark:hover:border-rose-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
