import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  Download,
  GitCompareArrows,
  MoreHorizontal,
  Package,
  Scale,
  Terminal,
} from 'lucide-react';
import type { StarSparklineSeries, StoreApp } from '../types/store';
import {
  formatCompactNumber,
  getCachedStarSparkline,
  getSourceZipUrl,
  requestStarSparkline,
} from '../lib/githubApi';
import { computeRepoHealth, type HealthTone } from '../lib/repoHealth';
import { useStoreQuickActions } from '../context/StoreQuickActionsContext';
import StarGrowthSparkline from './StarGrowthSparkline';

export interface AppCardTrendingMeta {
  rank: number;
  starsDelta: number | null;
  periodSuffix: string;
}

interface AppCardProps {
  app: StoreApp;
  isSaved: boolean;
  isCompared?: boolean;
  variant?: 'default' | 'trending';
  layout?: 'grid' | 'list';
  trendingMeta?: AppCardTrendingMeta;
  showStarSparkline?: boolean;
  sparklineData?: StarSparklineSeries | null;
  sparklineLoading?: boolean;
  showLicenseChip?: boolean;
  activeLicenseFilter?: string;
  onFilterByLicense?: (licenseKey: string) => void;
  onSelect: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
  onToggleCompare?: (app: StoreApp) => void;
}

const PERMISSIVE_LICENSE_KEYS = new Set([
  'mit',
  'apache-2.0',
  'bsd-3-clause',
  'bsd-2-clause',
  'isc',
  'unlicense',
  'cc0-1.0',
  'bsl-1.0',
  'zlib',
]);

const WEAK_COPYLEFT_KEYS = new Set(['mpl-2.0', 'lgpl-3.0', 'lgpl-2.1', 'epl-2.0']);
const STRONG_COPYLEFT_KEYS = new Set(['gpl-3.0', 'gpl-2.0', 'agpl-3.0']);

function getLicenseChipClasses(
  licenseKey: string | null | undefined,
  isActive: boolean,
  isInteractive: boolean
): string {
  const base =
    'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[11px] font-medium leading-tight whitespace-nowrap shrink-0 max-w-[144px] transition-colors';

  if (isActive) {
    return `${base} border-[#1D4ED8]/45 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/55 dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] ${
      isInteractive ? 'cursor-pointer hover:bg-[#1D4ED8]/15 dark:hover:bg-[#3B82F6]/30' : ''
    }`;
  }

  const key = (licenseKey || '').toLowerCase();
  if (PERMISSIVE_LICENSE_KEYS.has(key)) {
    return `${base} border-emerald-200/90 bg-emerald-50/75 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/45 dark:text-emerald-300 ${
      isInteractive ? 'cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-700' : ''
    }`;
  }
  if (WEAK_COPYLEFT_KEYS.has(key)) {
    return `${base} border-sky-200/90 bg-sky-50/75 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/45 dark:text-sky-300 ${
      isInteractive ? 'cursor-pointer hover:border-sky-300 dark:hover:border-sky-700' : ''
    }`;
  }
  if (STRONG_COPYLEFT_KEYS.has(key)) {
    return `${base} border-amber-200/90 bg-amber-50/75 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/45 dark:text-amber-300 ${
      isInteractive ? 'cursor-pointer hover:border-amber-300 dark:hover:border-amber-700' : ''
    }`;
  }
  return `${base} border-slate-200 dark:border-slate-700/80 bg-[#F8F9FB] dark:bg-[#161C29] text-slate-600 dark:text-slate-400`;
}

const HEALTH_TONE_STYLES: Record<
  HealthTone,
  { stroke: string; text: string; bar: string }
> = {
  emerald: {
    stroke: 'stroke-emerald-600 dark:stroke-emerald-400',
    text: 'text-emerald-700 dark:text-emerald-400',
    bar: 'bg-emerald-600 dark:bg-emerald-400',
  },
  blue: {
    stroke: 'stroke-[#1D4ED8] dark:stroke-[#60A5FA]',
    text: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    bar: 'bg-[#1D4ED8] dark:bg-[#60A5FA]',
  },
  amber: {
    stroke: 'stroke-amber-600 dark:stroke-amber-400',
    text: 'text-amber-700 dark:text-amber-400',
    bar: 'bg-amber-600 dark:bg-amber-400',
  },
  red: {
    stroke: 'stroke-red-600 dark:stroke-red-400',
    text: 'text-red-700 dark:text-red-400',
    bar: 'bg-red-600 dark:bg-red-400',
  },
};

const RING_SIZE = 36;
const RING_STROKE = 3;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const CARD_HOVER_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 25,
  mass: 0.7,
};

export default function AppCard({
  app,
  isSaved,
  isCompared = false,
  variant = 'default',
  layout = 'grid',
  trendingMeta,
  showStarSparkline = true,
  sparklineData,
  sparklineLoading = false,
  showLicenseChip = false,
  activeLicenseFilter = '',
  onFilterByLicense,
  onSelect,
  onToggleSave,
  onToggleCompare,
}: AppCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [imgError, setImgError] = useState(false);
  const [copiedQuickCmd, setCopiedQuickCmd] = useState(false);
  const [isCardHovered, setIsCardHovered] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const fullName = `${app.owner}/${app.repo}`;
  const isExternalSparkline = sparklineData !== undefined || sparklineLoading;
  const shouldShowSparkline = showStarSparkline;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const quickCopyText =
    app.installHint?.command || `git clone https://github.com/${app.owner}/${app.repo}.git`;
  const quickCopyLabel = app.installHint?.command
    ? `Copy ${app.installHint.label} install command`
    : `Copy git clone command for ${fullName}`;

  const handleCopyQuickCommand = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(quickCopyText).catch(() => undefined);
    }
    setCopiedQuickCmd(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedQuickCmd(false);
    }, 1800);
  };

  const [autoSparkline, setAutoSparkline] = useState<
    StarSparklineSeries | null | undefined
  >(() =>
    shouldShowSparkline && !isExternalSparkline
      ? getCachedStarSparkline(fullName)
      : undefined
  );

  useEffect(() => {
    if (!shouldShowSparkline || isExternalSparkline) return;

    const cached = getCachedStarSparkline(fullName);
    if (cached !== undefined) {
      setAutoSparkline(cached);
      return;
    }

    setAutoSparkline(undefined);
    let cancelled = false;
    let started = false;

    const triggerLoad = () => {
      if (started || cancelled) return;
      started = true;
      void requestStarSparkline(fullName).then((series) => {
        if (!cancelled) {
          setAutoSparkline(series);
        }
      });
    };

    const node = cardRef.current;
    if (typeof IntersectionObserver !== 'undefined' && node) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            triggerLoad();
          }
        },
        { rootMargin: '240px 0px' }
      );
      observer.observe(node);
      return () => {
        cancelled = true;
        observer.disconnect();
      };
    }

    triggerLoad();
    return () => {
      cancelled = true;
    };
  }, [fullName, shouldShowSparkline, isExternalSparkline]);

  const resolvedSparklineData = isExternalSparkline ? sparklineData : autoSparkline;
  const resolvedSparklineLoading = isExternalSparkline
    ? sparklineLoading
    : autoSparkline === undefined;

  const quickActions = useStoreQuickActions();
  const isMenuOpen = quickActions?.activeMenuAppId === app.id;

  const handleCardContextMenu = (event: React.MouseEvent<HTMLElement>) => {
    if (!quickActions) return;
    event.preventDefault();
    quickActions.openQuickMenuAtPoint(app, event.clientX, event.clientY);
  };

  const normalizedLicenseKey = app.licenseKey?.toLowerCase() ?? null;
  const isLicenseFilterable = Boolean(normalizedLicenseKey && onFilterByLicense);
  const isLicenseActive = Boolean(
    normalizedLicenseKey &&
      activeLicenseFilter &&
      activeLicenseFilter.toLowerCase() === normalizedLicenseKey
  );

  const health = useMemo(() => computeRepoHealth(app), [app]);
  const toneStyle = HEALTH_TONE_STYLES[health.tone];
  const strokeOffset =
    RING_CIRCUMFERENCE - (health.score / 100) * RING_CIRCUMFERENCE;

  // Compact List Row layout (shared cleanly by Curated, Trending, and Search views)
  if (layout === 'list') {
    const displayTitle = variant === 'trending' ? app.repo : app.name;
    return (
      <article
        ref={cardRef}
        onContextMenu={handleCardContextMenu}
        className={`group relative px-4 sm:px-5 py-3.5 bg-white dark:bg-[#121620] hover:bg-[#F8F9FB] dark:hover:bg-[#161C29] transition-colors duration-150 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 ${
          isMenuOpen ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
        }`}
      >
        {/* Left: Rank/Identity + Title + Single-line Tagline */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
            {variant === 'trending' && trendingMeta && (
              <span className="font-mono text-xs font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                #{trendingMeta.rank}
              </span>
            )}
            <button
              type="button"
              onClick={() => onSelect(app)}
              className="font-display text-sm sm:text-[15px] font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate max-w-full text-left cursor-pointer"
            >
              {displayTitle}
            </button>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500 truncate max-w-[220px]">
              {fullName}
            </span>
            {variant === 'trending' &&
              trendingMeta &&
              typeof trendingMeta.starsDelta === 'number' &&
              trendingMeta.starsDelta > 0 && (
                <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                  +{trendingMeta.starsDelta.toLocaleString('en-US')} {trendingMeta.periodSuffix}
                </span>
              )}
          </div>

          <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 truncate">
            {app.tagline || 'Open-source repository on GitHub.'}
          </p>

          {/* Compact unboxed inline metadata */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            {variant !== 'trending' && (
              <>
                <span>{app.category}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{app.language}</span>
            {app.license && (
              <>
                <span aria-hidden="true">·</span>
                {showLicenseChip && isLicenseFilterable && normalizedLicenseKey ? (
                  <button
                    type="button"
                    onClick={() => onFilterByLicense?.(normalizedLicenseKey)}
                    aria-pressed={isLicenseActive}
                    className={`font-mono hover:underline cursor-pointer ${
                      isLicenseActive
                        ? 'text-[#1D4ED8] dark:text-[#60A5FA] font-semibold'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {app.license}
                  </button>
                ) : (
                  <span className="font-mono">{app.license}</span>
                )}
              </>
            )}
            {variant !== 'trending' && (
              <>
                <span aria-hidden="true">·</span>
                <span className={`font-mono font-medium tabular-nums ${toneStyle.text}`}>
                  Grade {health.grade} ({health.score})
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: 30d Star Velocity Sparkline + Tabular Metrics + Inline Quick Actions */}
        <div className="flex items-center justify-between lg:justify-end gap-3.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800/70">
          {showStarSparkline && (
            <div className="hidden md:block">
              <StarGrowthSparkline
                repoFullName={fullName}
                data={resolvedSparklineData}
                loading={resolvedSparklineLoading}
                variant="inline"
              />
            </div>
          )}

          <div className="flex items-center gap-2 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
            <span>{formatCompactNumber(app.stars)} stars</span>
            {variant === 'trending' && typeof app.forks === 'number' && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {formatCompactNumber(app.forks)} forks
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyQuickCommand}
              aria-label={copiedQuickCmd ? 'Copied command to clipboard' : quickCopyLabel}
              title={copiedQuickCmd ? 'Copied!' : `${quickCopyLabel}: ${quickCopyText}`}
              className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                copiedQuickCmd
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E121B] text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {copiedQuickCmd ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : app.installHint?.command ? (
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(app)}
                aria-pressed={isCompared}
                aria-label={
                  isCompared
                    ? `Remove ${fullName} from comparison`
                    : `Select ${fullName} to compare`
                }
                title={isCompared ? 'Selected for comparison' : 'Compare repository'}
                className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                  isCompared
                    ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E121B] text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleSave(app)}
              aria-label={
                isSaved ? `Remove ${fullName} from library` : `Save ${fullName} to library`
              }
              title={isSaved ? 'Saved in Library' : 'Save to Library'}
              className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                isSaved
                  ? 'border-[#1D4ED8]/35 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E121B] text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {isSaved ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {quickActions && (
              <button
                type="button"
                data-quick-menu-trigger="true"
                onClick={(e) => quickActions.openQuickMenuFromElement(app, e.currentTarget)}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                aria-label={`Quick actions for ${fullName}`}
                title="Quick actions (or right-click row)"
                className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                  isMenuOpen
                    ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E121B] text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelect(app)}
              className="inline-flex items-center gap-1 px-3 h-9 sm:h-8 text-xs font-medium text-[#111318] dark:text-slate-100 bg-[#ECEFF4] dark:bg-[#1B2230] hover:bg-[#1D4ED8] dark:hover:bg-[#2563EB] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Inspect</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </article>
    );
  }

  if (variant === 'trending') {
    return (
      <motion.article
        ref={cardRef}
        onContextMenu={handleCardContextMenu}
        whileHover={
          prefersReducedMotion
            ? undefined
            : {
                y: -4,
                boxShadow:
                  '0 18px 34px -14px rgba(29, 78, 216, 0.2), 0 0 20px -4px rgba(59, 130, 246, 0.24)',
              }
        }
        onHoverStart={() => setIsCardHovered(true)}
        onHoverEnd={() => setIsCardHovered(false)}
        transition={prefersReducedMotion ? { duration: 0 } : CARD_HOVER_SPRING}
        className={`group relative flex flex-col justify-between rounded-xl border bg-white dark:bg-[#121620] p-5 transition-colors duration-200 will-change-transform ${
          isMenuOpen
            ? 'border-[#1D4ED8]/50 dark:border-[#60A5FA]/50'
            : isCardHovered && !prefersReducedMotion
              ? 'border-[#3B82F6]/50 dark:border-[#60A5FA]/55'
              : 'border-slate-200/90 dark:border-slate-800'
        }`}
      >
        <motion.div
          aria-hidden="true"
          initial={false}
          animate={{ opacity: isCardHovered && !prefersReducedMotion ? 1 : 0 }}
          transition={prefersReducedMotion ? { duration: 0 } : CARD_HOVER_SPRING}
          className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-[#3B82F6]/45 dark:ring-[#60A5FA]/50 shadow-[inset_0_0_20px_rgba(59,130,246,0.14)] dark:shadow-[inset_0_0_22px_rgba(96,165,250,0.18)]"
        />
        <div>
          {/* Top unboxed metadata row: Rank, Language, Star Gain */}
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 min-w-0 truncate">
              {trendingMeta && (
                <>
                  <span className="font-mono font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                    #{trendingMeta.rank}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="truncate">{app.language}</span>
            </div>

            {trendingMeta &&
              typeof trendingMeta.starsDelta === 'number' &&
              trendingMeta.starsDelta > 0 && (
                <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                  +{trendingMeta.starsDelta.toLocaleString('en-US')}{' '}
                  {trendingMeta.periodSuffix}
                </span>
              )}
          </div>

          {/* Owner / Repository Name */}
          <button
            type="button"
            onClick={() => onSelect(app)}
            className="mt-2.5 text-left group/title block w-full cursor-pointer"
          >
            <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
              {app.owner}
            </div>
            <h3 className="mt-0.5 font-display text-lg font-semibold text-[#111318] dark:text-slate-100 group-hover/title:text-[#1D4ED8] dark:group-hover/title:text-[#60A5FA] transition-colors truncate">
              {app.repo}
            </h3>
          </button>

          {/* Repository Description */}
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 min-h-[2.625rem]">
            {app.tagline || 'No description provided on GitHub.'}
          </p>

          {/* 30-Day Star Growth Line Chart */}
          {showStarSparkline && (
            <StarGrowthSparkline
              repoFullName={fullName}
              data={resolvedSparklineData}
              loading={resolvedSparklineLoading}
            />
          )}
        </div>

        {/* Footer Metrics + Compare / Save / View Details */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums min-w-0 truncate">
            <span>{formatCompactNumber(app.stars)} stars</span>
            {typeof app.forks === 'number' && (
              <>
                <span
                  aria-hidden="true"
                  className="text-slate-300 dark:text-slate-700"
                >
                  ·
                </span>
                <span>{formatCompactNumber(app.forks)} forks</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(app)}
                aria-pressed={isCompared}
                aria-label={
                  isCompared
                    ? `Remove ${fullName} from comparison`
                    : `Select ${fullName} to compare`
                }
                title={isCompared ? 'Selected for comparison' : 'Compare repository'}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer ${
                  isCompared
                    ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleSave(app)}
              aria-label={
                isSaved
                  ? `Remove ${fullName} from library`
                  : `Save ${fullName} to library`
              }
              title={isSaved ? 'Saved in Library' : 'Save to Library'}
              className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer ${
                isSaved
                  ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {isSaved ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
            </button>

            {quickActions && (
              <button
                type="button"
                data-quick-menu-trigger="true"
                onClick={(e) => quickActions.openQuickMenuFromElement(app, e.currentTarget)}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                aria-label={`Quick actions for ${fullName}`}
                title="Quick actions (or right-click card)"
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer ${
                  isMenuOpen
                    ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelect(app)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#111318] dark:text-slate-100 bg-[#F1F3F7] dark:bg-[#1B2230] hover:bg-[#1D4ED8] dark:hover:bg-[#2563EB] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Details</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </motion.article>
    );
  }

  return (
    <motion.article
      ref={cardRef}
      onContextMenu={handleCardContextMenu}
      whileHover={
        prefersReducedMotion
          ? undefined
          : {
              y: -4,
              boxShadow:
                '0 18px 34px -14px rgba(29, 78, 216, 0.2), 0 0 20px -4px rgba(59, 130, 246, 0.24)',
            }
      }
      onHoverStart={() => setIsCardHovered(true)}
      onHoverEnd={() => setIsCardHovered(false)}
      transition={prefersReducedMotion ? { duration: 0 } : CARD_HOVER_SPRING}
      className={`group relative flex flex-col bg-white dark:bg-[#121620] border rounded-xl overflow-hidden transition-colors duration-200 will-change-transform ${
        isMenuOpen
          ? 'border-[#1D4ED8]/50 dark:border-[#60A5FA]/50'
          : isCardHovered && !prefersReducedMotion
            ? 'border-[#3B82F6]/50 dark:border-[#60A5FA]/55'
            : 'border-slate-200/90 dark:border-slate-800'
      }`}
    >
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isCardHovered && !prefersReducedMotion ? 1 : 0 }}
        transition={prefersReducedMotion ? { duration: 0 } : CARD_HOVER_SPRING}
        className="pointer-events-none absolute inset-0 z-10 rounded-xl ring-1 ring-inset ring-[#3B82F6]/45 dark:ring-[#60A5FA]/50 shadow-[inset_0_0_20px_rgba(59,130,246,0.14)] dark:shadow-[inset_0_0_22px_rgba(96,165,250,0.18)]"
      />
      {/* 4:3 visual lead */}
      <button
        type="button"
        onClick={() => onSelect(app)}
        className="relative aspect-[4/3] w-full bg-[#ECEFF4] dark:bg-[#191F2C] overflow-hidden text-left cursor-pointer"
      >
        {!imgError && app.coverImage ? (
          <img
            src={app.coverImage}
            alt={`${app.name} open-source application showcase`}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-500 dark:text-slate-400 p-6">
            <Package className="w-8 h-8 mb-2 stroke-[1.5]" />
            <span className="font-display text-sm font-semibold text-slate-700 dark:text-slate-200">{app.name}</span>
          </div>
        )}
        <div
          className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/65 via-black/25 to-transparent pointer-events-none"
          aria-hidden="true"
        />
        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white/95 font-mono tabular-nums">
          <span className="truncate max-w-[70%]">{app.owner}/{app.repo}</span>
          <span className="shrink-0">{app.latestVersion}</span>
        </div>
      </button>

      {/* Card body: uniform field order & clean unboxed metadata */}
      <div className="flex flex-col flex-1 p-5">
        {showLicenseChip ? (
          <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0 truncate">
              <span className="truncate">{app.category}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{app.language}</span>
            </div>

            {isLicenseFilterable && normalizedLicenseKey ? (
              <button
                type="button"
                onClick={() => onFilterByLicense?.(normalizedLicenseKey)}
                aria-pressed={isLicenseActive}
                aria-label={
                  isLicenseActive
                    ? `Clear ${app.license} license filter`
                    : `Filter search results by ${app.license} license`
                }
                title={
                  isLicenseActive
                    ? `Filtered by ${app.licenseName || app.license} — click to clear`
                    : `${app.licenseName || app.license} — click to filter by this license`
                }
                className={getLicenseChipClasses(normalizedLicenseKey, isLicenseActive, true)}
              >
                <Scale className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{app.license}</span>
              </button>
            ) : (
              <span
                title={app.licenseName || app.license}
                className={getLicenseChipClasses(normalizedLicenseKey, false, false)}
              >
                <Scale className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{app.license}</span>
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1.5 truncate">
            <span>{app.category}</span>
            <span aria-hidden="true">·</span>
            <span>{app.language}</span>
            <span aria-hidden="true">·</span>
            <span>{app.license}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => onSelect(app)}
          className="text-left group/title cursor-pointer"
        >
          <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100 group-hover/title:text-[#1D4ED8] dark:group-hover/title:text-[#60A5FA] transition-colors truncate">
            {app.name}
          </h3>
        </button>

        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 flex-1">
          {app.tagline}
        </p>

        {/* Repository Health Radial Gauge + Hover/Focus Factor Breakdown */}
        <div
          tabIndex={0}
          role="group"
          aria-label={`Repository health score ${health.score} out of 100 (${health.tier}). Last update ${health.lastUpdatedLabel}, ${health.cadenceLabel}, ${health.issuesLabel}.`}
          className="group/health relative mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] rounded-md"
        >
          {/* Small SVG radial progress ring */}
          <div className="relative w-9 h-9 shrink-0" aria-hidden="true">
            <svg
              width={RING_SIZE}
              height={RING_SIZE}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              className="-rotate-90"
            >
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                strokeWidth={RING_STROKE}
                className="stroke-slate-200/90 dark:stroke-slate-800"
              />
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={strokeOffset}
                className={toneStyle.stroke}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
              {health.score}
            </span>
          </div>

          {/* Unboxed health label + compact factor metadata */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                <span className="font-medium text-[#111318] dark:text-slate-100">
                  Grade {health.grade}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className={`font-medium ${toneStyle.text}`}>{health.tier}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {health.lastUpdatedLabel}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
              <span className="truncate">{health.cadenceLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{health.issuesLabel}</span>
            </div>
          </div>

          {/* Hover/focus breakdown popover showing 4 factor progress bars */}
          <div
            role="tooltip"
            className="pointer-events-none opacity-0 translate-y-1 group-hover/health:opacity-100 group-hover/health:translate-y-0 group-focus-within/health:opacity-100 group-focus-within/health:translate-y-0 transition-all duration-150 absolute bottom-full inset-x-0 mb-2 z-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B27] p-3 shadow-lg"
          >
            <div className="flex items-center justify-between text-[11px] mb-2">
              <span className="font-medium text-[#111318] dark:text-slate-100">
                Maintenance Grade
              </span>
              <span className={`font-mono font-semibold tabular-nums ${toneStyle.text}`}>
                {health.grade} · {health.score}/100
              </span>
            </div>
            <div className="space-y-2">
              {health.factors.map((factor) => (
                <div key={factor.id}>
                  <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                    <span className="text-slate-600 dark:text-slate-300">{factor.label}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {factor.detail}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${toneStyle.bar}`}
                      style={{ width: `${Math.max(factor.pct, 4)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {showStarSparkline && (
          <StarGrowthSparkline
            repoFullName={fullName}
            data={resolvedSparklineData}
            loading={resolvedSparklineLoading}
          />
        )}

        {/* Bottom baseline metrics + working actions */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
          <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {formatCompactNumber(app.stars)} stars
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyQuickCommand}
              aria-label={copiedQuickCmd ? 'Copied command to clipboard' : quickCopyLabel}
              title={copiedQuickCmd ? 'Copied!' : `${quickCopyLabel}: ${quickCopyText}`}
              className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                copiedQuickCmd
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {copiedQuickCmd ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : app.installHint?.command ? (
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(app)}
                aria-pressed={isCompared}
                aria-label={
                  isCompared
                    ? `Remove ${app.name} from comparison`
                    : `Select ${app.name} to compare`
                }
                title={isCompared ? 'Selected for comparison' : 'Compare repository'}
                className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                  isCompared
                    ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleSave(app)}
              aria-label={isSaved ? `Remove ${app.name} from library` : `Save ${app.name} to library`}
              className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                isSaved
                  ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
              title={isSaved ? 'Saved in Library' : 'Save to Library'}
            >
              {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            </button>

            <a
              href={getSourceZipUrl(app.owner, app.repo, app.defaultBranch)}
              rel="noopener noreferrer"
              aria-label={`Download ${app.name} source zip`}
              title="Download source ZIP"
              className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </a>

            {quickActions && (
              <button
                type="button"
                data-quick-menu-trigger="true"
                onClick={(e) => quickActions.openQuickMenuFromElement(app, e.currentTarget)}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                aria-label={`Quick actions for ${app.name}`}
                title="Quick actions (or right-click card)"
                className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg border transition-colors cursor-pointer ${
                  isMenuOpen
                    ? 'border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelect(app)}
              className="inline-flex items-center gap-1 px-3 h-9 sm:h-8 text-xs font-medium text-[#111318] dark:text-slate-100 bg-[#F1F3F7] dark:bg-[#1B2230] hover:bg-[#1D4ED8] dark:hover:bg-[#2563EB] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>View</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
