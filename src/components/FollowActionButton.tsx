import React, { useState } from 'react';
import { Clock, Loader2, Lock, UserCheck, UserMinus, UserPlus, X } from 'lucide-react';
import type { AccountPrivacyMode } from '../types/store';

export interface FollowActionButtonProps {
  isSelf?: boolean;
  isFollowing: boolean;
  isRequested?: boolean;
  followsYou?: boolean;
  targetAccountPrivacy?: AccountPrivacyMode;
  busy?: boolean;
  size?: 'xs' | 'sm' | 'md';
  onFollowToggle: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onCancelRequest?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

export const FollowActionButton: React.FC<FollowActionButtonProps> = ({
  isSelf = false,
  isFollowing,
  isRequested = false,
  followsYou = false,
  targetAccountPrivacy = 'public',
  busy = false,
  size = 'sm',
  onFollowToggle,
  onCancelRequest,
  className = '',
}) => {
  const [hovered, setHovered] = useState(false);

  if (isSelf) return null;

  const sizeClasses =
    size === 'xs'
      ? 'h-7 px-2.5 text-[11px] gap-1 rounded-md min-w-[78px]'
      : size === 'md'
        ? 'h-9 px-4 text-xs gap-1.5 rounded-lg min-w-[116px]'
        : 'h-8 px-3 text-xs gap-1.5 rounded-lg min-w-[96px]';

  const iconSize = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  if (isFollowing) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={onFollowToggle}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-label={hovered ? 'Unfollow member' : 'Following member'}
        className={`inline-flex items-center justify-center font-semibold border transition-colors duration-150 shrink-0 disabled:opacity-60 ${sizeClasses} ${
          hovered
            ? 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 border-red-200 dark:border-red-500/30'
            : 'bg-white dark:bg-[#131823] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700/80 hover:border-red-200'
        } ${className}`}
      >
        {busy ? (
          <Loader2 className={`${iconSize} animate-spin`} />
        ) : hovered ? (
          <>
            <UserMinus className={iconSize} />
            <span>Unfollow</span>
          </>
        ) : (
          <>
            <UserCheck className={`${iconSize} text-blue-600 dark:text-blue-400`} />
            <span>Following</span>
          </>
        )}
      </button>
    );
  }

  if (isRequested) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={(e) => {
          if (onCancelRequest) {
            onCancelRequest(e);
          } else {
            onFollowToggle(e);
          }
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-label={hovered ? 'Cancel follow request' : 'Follow request sent'}
        className={`inline-flex items-center justify-center font-semibold border transition-colors duration-150 shrink-0 disabled:opacity-60 ${sizeClasses} ${
          hovered
            ? 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 border-red-200 dark:border-red-500/30'
            : 'bg-slate-50 dark:bg-[#151A26] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/80'
        } ${className}`}
      >
        {busy ? (
          <Loader2 className={`${iconSize} animate-spin`} />
        ) : hovered ? (
          <>
            <X className={iconSize} />
            <span>Cancel</span>
          </>
        ) : (
          <>
            <Clock className={iconSize} />
            <span>Requested</span>
          </>
        )}
      </button>
    );
  }

  const isPrivate = targetAccountPrivacy === 'private';
  const label = followsYou ? 'Follow Back' : isPrivate ? 'Request' : 'Follow';

  return (
    <button
      type="button"
      disabled={busy}
      onClick={onFollowToggle}
      className={`inline-flex items-center justify-center font-semibold border transition-colors duration-150 shrink-0 disabled:opacity-60 ${sizeClasses} bg-[#111318] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white border-transparent ${className}`}
    >
      {busy ? (
        <Loader2 className={`${iconSize} animate-spin`} />
      ) : isPrivate && !followsYou ? (
        <>
          <Lock className={iconSize} />
          <span>{label}</span>
        </>
      ) : (
        <>
          <UserPlus className={iconSize} />
          <span>{label}</span>
        </>
      )}
    </button>
  );
};
