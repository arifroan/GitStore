import React, { useState } from 'react';
import { Check, Loader2, Lock, UserCheck, X } from 'lucide-react';
import type { FollowRequestRecord } from '../types/store';
import { formatRelativeDate } from '../lib/githubApi';
import SpringCounterBadge from './SpringCounterBadge';

export interface FollowRequestsPanelProps {
  requests: FollowRequestRecord[];
  onApprove: (request: FollowRequestRecord) => Promise<void> | void;
  onDecline: (requesterUid: string) => Promise<void> | void;
  onOpenMemberProfile: (username: string) => void;
  compact?: boolean;
  title?: string;
}

export const FollowRequestsPanel: React.FC<FollowRequestsPanelProps> = ({
  requests,
  onApprove,
  onDecline,
  onOpenMemberProfile,
  compact = false,
  title = 'Follow Requests',
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'approve' | 'decline' | null>(null);

  const handleApprove = async (req: FollowRequestRecord) => {
    setBusyId(req.requesterUid);
    setBusyAction('approve');
    try {
      await onApprove(req);
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  };

  const handleDecline = async (requesterUid: string) => {
    setBusyId(requesterUid);
    setBusyAction('decline');
    try {
      await onDecline(requesterUid);
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  };

  if (requests.length === 0) {
    if (compact) return null;
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 mx-auto mb-3 flex items-center justify-center text-slate-400">
          <UserCheck className="w-4 h-4" />
        </div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">No pending follow requests</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          When someone requests to follow your private GitiHub profile, you can approve or decline them here.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-[#0D1018]">
        <div className="flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            {title}
          </h3>
        </div>
        <SpringCounterBadge
          count={requests.length}
          format={(n) => `${n} pending`}
          className="text-[11px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30"
        />
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {requests.map((req) => {
          const isBusy = busyId === req.requesterUid;
          const initials = req.requesterDisplayName.slice(0, 2).toUpperCase();
          return (
            <div
              key={req.id}
              className={`flex items-center justify-between gap-3 ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}`}
            >
              <button
                type="button"
                disabled={!req.requesterUsername}
                onClick={() => {
                  if (req.requesterUsername) {
                    onOpenMemberProfile(req.requesterUsername);
                  }
                }}
                className="flex items-center gap-3 min-w-0 text-left group disabled:cursor-default"
              >
                {req.requesterAvatarUrl ? (
                  <img
                    src={req.requesterAvatarUrl}
                    alt={req.requesterDisplayName}
                    className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {req.requesterDisplayName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {req.requesterUsername ? (
                      <span className="font-mono">@{req.requesterUsername}</span>
                    ) : (
                      'GitiHub member'
                    )}
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                    <span>{formatRelativeDate(req.createdAt)}</span>
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleApprove(req)}
                  className="h-7 px-2.5 rounded-md text-xs font-semibold bg-[#111318] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors inline-flex items-center gap-1 disabled:opacity-60"
                >
                  {isBusy && busyAction === 'approve' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Check className="w-3 h-3" />
                  )}
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDecline(req.requesterUid)}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white dark:bg-[#151A26] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-500/30 transition-colors inline-flex items-center gap-1 disabled:opacity-60"
                >
                  {isBusy && busyAction === 'decline' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <X className="w-3 h-3" />
                  )}
                  <span>Decline</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
