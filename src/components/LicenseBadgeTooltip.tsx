import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  ExternalLink,
  FileText,
  Info,
  Minus,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { resolveLicenseProfile, type LicenseCategory } from '../lib/licenseInfo';
import { BADGE_HOVER_SPRING } from './RepoMetaBadge';

interface LicenseBadgeTooltipProps {
  license: string;
  licenseSpdx?: string | null;
  licenseFullName?: string | null;
  licenseUrl?: string | null;
  licenseFilePath?: string | null;
  onInspectLicense?: () => void;
}

const CATEGORY_STYLE: Record<
  LicenseCategory,
  {
    triggerText: string;
    triggerBorder: string;
    triggerBg: string;
    categoryText: string;
    glowOuter: string;
    glowInner: string;
    ringColor: string;
  }
> = {
  Permissive: {
    triggerText: 'text-emerald-800 dark:text-emerald-300',
    triggerBorder:
      'border-emerald-200/90 dark:border-emerald-800/70 hover:border-emerald-400 dark:hover:border-emerald-500/80',
    triggerBg: 'bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-50 dark:hover:bg-emerald-950/55',
    categoryText: 'text-emerald-700 dark:text-emerald-400',
    glowOuter: 'rgba(16, 185, 129, 0.36)',
    glowInner: 'rgba(52, 211, 153, 0.2)',
    ringColor: 'rgba(16, 185, 129, 0.6)',
  },
  'Weak Copyleft': {
    triggerText: 'text-blue-800 dark:text-blue-300',
    triggerBorder:
      'border-blue-200/90 dark:border-blue-800/70 hover:border-blue-400 dark:hover:border-blue-500/80',
    triggerBg: 'bg-blue-50/70 dark:bg-blue-950/35 hover:bg-blue-50 dark:hover:bg-blue-950/55',
    categoryText: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    glowOuter: 'rgba(59, 130, 246, 0.36)',
    glowInner: 'rgba(96, 165, 250, 0.2)',
    ringColor: 'rgba(59, 130, 246, 0.6)',
  },
  'Strong Copyleft': {
    triggerText: 'text-amber-900 dark:text-amber-300',
    triggerBorder:
      'border-amber-200/90 dark:border-amber-800/70 hover:border-amber-400 dark:hover:border-amber-500/80',
    triggerBg: 'bg-amber-50/70 dark:bg-amber-950/35 hover:bg-amber-50 dark:hover:bg-amber-950/55',
    categoryText: 'text-amber-700 dark:text-amber-400',
    glowOuter: 'rgba(245, 158, 11, 0.36)',
    glowInner: 'rgba(251, 191, 36, 0.2)',
    ringColor: 'rgba(245, 158, 11, 0.6)',
  },
  'Source-Available': {
    triggerText: 'text-amber-900 dark:text-amber-300',
    triggerBorder:
      'border-amber-200/90 dark:border-amber-800/70 hover:border-amber-400 dark:hover:border-amber-500/80',
    triggerBg: 'bg-amber-50/70 dark:bg-amber-950/35 hover:bg-amber-50 dark:hover:bg-amber-950/55',
    categoryText: 'text-amber-700 dark:text-amber-400',
    glowOuter: 'rgba(245, 158, 11, 0.36)',
    glowInner: 'rgba(251, 191, 36, 0.2)',
    ringColor: 'rgba(245, 158, 11, 0.6)',
  },
  'Custom / Other': {
    triggerText: 'text-slate-700 dark:text-slate-200',
    triggerBorder:
      'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500',
    triggerBg: 'bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100/80 dark:hover:bg-slate-800',
    categoryText: 'text-slate-600 dark:text-slate-300',
    glowOuter: 'rgba(99, 102, 241, 0.3)',
    glowInner: 'rgba(129, 140, 248, 0.16)',
    ringColor: 'rgba(100, 116, 139, 0.55)',
  },
  Unspecified: {
    triggerText: 'text-slate-600 dark:text-slate-400',
    triggerBorder:
      'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500',
    triggerBg: 'bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70',
    categoryText: 'text-slate-600 dark:text-slate-400',
    glowOuter: 'rgba(100, 116, 139, 0.28)',
    glowInner: 'rgba(148, 163, 184, 0.14)',
    ringColor: 'rgba(100, 116, 139, 0.5)',
  },
};

function CategoryIcon({ category, className }: { category: LicenseCategory; className?: string }) {
  if (category === 'Permissive') {
    return <ShieldCheck className={className} aria-hidden="true" />;
  }
  if (category === 'Strong Copyleft' || category === 'Source-Available') {
    return <ShieldAlert className={className} aria-hidden="true" />;
  }
  if (category === 'Unspecified') {
    return <FileText className={className} aria-hidden="true" />;
  }
  return <Scale className={className} aria-hidden="true" />;
}

export default function LicenseBadgeTooltip({
  license,
  licenseSpdx,
  licenseFullName,
  licenseUrl,
  licenseFilePath,
  onInspectLicense,
}: LicenseBadgeTooltipProps) {
  const prefersReducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();
  const isGlowing = hovered || open;
  const shouldPulse = isGlowing && !prefersReducedMotion;

  const profile = resolveLicenseProfile(license, licenseSpdx, licenseFullName);
  const tone = CATEGORY_STYLE[profile.category];
  const displayLabel =
    licenseSpdx || (license && license !== 'Not specified' ? license : 'No license');

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleOpen = () => {
    clearCloseTimer();
    setOpen(true);
  };

  const handleScheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      closeTimerRef.current = null;
    }, 140);
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center"
      onMouseEnter={handleOpen}
      onMouseLeave={handleScheduleClose}
    >
      <motion.button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onHoverStart={() => setHovered(true)}
        onHoverEnd={() => setHovered(false)}
        onFocus={() => {
          setHovered(true);
          handleOpen();
        }}
        onBlur={(e) => {
          setHovered(false);
          if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
            setOpen(false);
          }
        }}
        animate={shouldPulse ? { scale: 1.045, y: -1 } : { scale: 1, y: 0 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
        transition={prefersReducedMotion ? { duration: 0 } : BADGE_HOVER_SPRING}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        aria-label={`License: ${profile.fullName} (${profile.category}). Hover or activate for license permissions.`}
        className={`relative inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer will-change-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] ${tone.triggerBg} ${tone.triggerBorder} ${tone.triggerText}`}
      >
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={
            shouldPulse
              ? { opacity: [0.55, 1, 0.55], scale: [1, 1.035, 1] }
              : { opacity: isGlowing ? 0.85 : 0, scale: 1 }
          }
          transition={
            shouldPulse
              ? {
                  opacity: { duration: 1.7, repeat: Infinity, ease: 'easeInOut' },
                  scale: { duration: 1.7, repeat: Infinity, ease: 'easeInOut' },
                }
              : { duration: 0.18 }
          }
          className="pointer-events-none absolute -inset-[1px] rounded-md"
          style={{
            boxShadow: `0 0 12px ${tone.glowOuter}, inset 0 0 8px ${tone.glowInner}`,
            border: `1px solid ${tone.ringColor}`,
          }}
        />
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={shouldPulse ? { scale: [1, 1.15, 1] } : { scale: 1 }}
          transition={
            shouldPulse
              ? { duration: 1.5, repeat: Infinity, ease: 'easeInOut' }
              : BADGE_HOVER_SPRING
          }
          className="relative z-10 inline-flex shrink-0"
        >
          <Scale className="w-3.5 h-3.5 shrink-0" />
        </motion.span>
        <span className="relative z-10">{displayLabel}</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={tooltipId}
            role="tooltip"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -3, scale: 0.97 }}
            transition={prefersReducedMotion ? { duration: 0.01 } : BADGE_HOVER_SPRING}
            onMouseEnter={handleOpen}
            onMouseLeave={handleScheduleClose}
            className="absolute left-0 top-full mt-2 z-40 w-[300px] sm:w-[350px] max-w-[calc(100vw-3rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] shadow-lg text-left font-sans origin-top-left"
          >
          {/* Tooltip Header */}
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#111318] dark:text-slate-100 leading-snug">
                  {profile.fullName}
                </div>
                <div className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium ${tone.categoryText}`}>
                  <CategoryIcon category={profile.category} className="w-3 h-3 shrink-0" />
                  <span>{profile.category}</span>
                  {licenseSpdx && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {licenseSpdx}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {profile.summary}
            </p>
          </div>

          {/* Permissions, Conditions & Limitations */}
          <div className="px-4 py-3 space-y-3 text-xs">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                Common Permissions
              </div>
              <ul className="space-y-1">
                {profile.permissions.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-1.5 text-slate-700 dark:text-slate-200"
                  >
                    <Check
                      className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Conditions
                </div>
                <ul className="space-y-1">
                  {profile.conditions.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-1.5 text-slate-600 dark:text-slate-300"
                    >
                      <Info
                        className="w-3 h-3 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Limitations
                </div>
                <ul className="space-y-1">
                  {profile.limitations.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-1.5 text-slate-500 dark:text-slate-400"
                    >
                      <Minus
                        className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] rounded-b-xl flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Summary only · Not legal advice
            </span>
            <div className="flex items-center gap-3">
              {onInspectLicense && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onInspectLicense();
                  }}
                  className="text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap cursor-pointer"
                >
                  License details
                </button>
              )}
              {licenseUrl && (
                <a
                  href={licenseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] whitespace-nowrap"
                >
                  <span>{licenseFilePath || 'LICENSE'}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
