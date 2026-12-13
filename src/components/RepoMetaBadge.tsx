import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Scale } from 'lucide-react';

const LANGUAGE_ACCENT_COLORS: Record<string, string> = {
  TypeScript: '#3178C6',
  JavaScript: '#EAB308',
  Python: '#3572A5',
  Rust: '#EA7A47',
  Go: '#00ADD8',
  'C++': '#F34B7D',
  C: '#64748B',
  'C#': '#16A34A',
  Java: '#C27803',
  Kotlin: '#A97BFF',
  Swift: '#F05138',
  Dart: '#00B4AB',
  Ruby: '#CC342D',
  PHP: '#6366F1',
  Shell: '#22C55E',
  Elixir: '#8B5CF6',
  Zig: '#EC915C',
  Lua: '#3B82F6',
  Scala: '#DC2626',
  R: '#198CE7',
  Julia: '#A270BA',
  Vue: '#41B883',
  Svelte: '#FF3E00',
  HTML: '#E34C26',
  CSS: '#7C3AED',
  Haskell: '#7C3AED',
  OCaml: '#EF7A08',
  Solidity: '#AA6746',
  Nix: '#6366F1',
  DartLang: '#00B4AB',
  GDScript: '#355570',
  'Objective-C': '#438EFF',
};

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

export const BADGE_HOVER_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 22,
  mass: 0.55,
};

const PULSE_TRANSITION = {
  duration: 1.7,
  repeat: Infinity,
  ease: 'easeInOut' as const,
};

export function getLanguageAccentColor(language: string): string {
  return LANGUAGE_ACCENT_COLORS[language] || '#3B82F6';
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(59, 130, 246, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface LicenseToneStyle {
  badgeClass: string;
  glowOuter: string;
  glowInner: string;
  ringColor: string;
}

function getLicenseToneStyle(
  licenseKey: string | null | undefined,
  isActive: boolean,
  isInteractive: boolean
): LicenseToneStyle {
  if (isActive) {
    return {
      badgeClass: `border-[#1D4ED8]/50 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/60 dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] ${
        isInteractive ? 'cursor-pointer hover:bg-[#1D4ED8]/15 dark:hover:bg-[#3B82F6]/30' : ''
      }`,
      glowOuter: 'rgba(37, 99, 235, 0.36)',
      glowInner: 'rgba(96, 165, 250, 0.22)',
      ringColor: 'rgba(59, 130, 246, 0.65)',
    };
  }

  const key = (licenseKey || '').toLowerCase();
  if (PERMISSIVE_LICENSE_KEYS.has(key)) {
    return {
      badgeClass: `border-emerald-200/90 bg-emerald-50/75 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/45 dark:text-emerald-300 ${
        isInteractive ? 'cursor-pointer hover:border-emerald-400 dark:hover:border-emerald-500/80' : ''
      }`,
      glowOuter: 'rgba(16, 185, 129, 0.34)',
      glowInner: 'rgba(52, 211, 153, 0.2)',
      ringColor: 'rgba(16, 185, 129, 0.6)',
    };
  }
  if (WEAK_COPYLEFT_KEYS.has(key)) {
    return {
      badgeClass: `border-sky-200/90 bg-sky-50/75 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/45 dark:text-sky-300 ${
        isInteractive ? 'cursor-pointer hover:border-sky-400 dark:hover:border-sky-500/80' : ''
      }`,
      glowOuter: 'rgba(14, 165, 233, 0.34)',
      glowInner: 'rgba(56, 189, 248, 0.2)',
      ringColor: 'rgba(14, 165, 233, 0.6)',
    };
  }
  if (STRONG_COPYLEFT_KEYS.has(key)) {
    return {
      badgeClass: `border-amber-200/90 bg-amber-50/75 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/45 dark:text-amber-300 ${
        isInteractive ? 'cursor-pointer hover:border-amber-400 dark:hover:border-amber-500/80' : ''
      }`,
      glowOuter: 'rgba(245, 158, 11, 0.34)',
      glowInner: 'rgba(251, 191, 36, 0.2)',
      ringColor: 'rgba(245, 158, 11, 0.6)',
    };
  }

  return {
    badgeClass: `border-slate-200 dark:border-slate-700/80 bg-[#F8F9FB] dark:bg-[#161C29] text-slate-600 dark:text-slate-300 ${
      isInteractive ? 'cursor-pointer hover:border-slate-300 dark:hover:border-slate-600' : ''
    }`,
    glowOuter: 'rgba(99, 102, 241, 0.28)',
    glowInner: 'rgba(129, 140, 248, 0.16)',
    ringColor: 'rgba(100, 116, 139, 0.55)',
  };
}

interface LanguageBadgeProps {
  language: string;
  accentColor?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function LanguageBadge({
  language,
  accentColor,
  size = 'sm',
  className = '',
}: LanguageBadgeProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const accent = accentColor || getLanguageAccentColor(language);

  const isSm = size === 'sm';
  const showMotion = hovered && !prefersReducedMotion;

  return (
    <motion.span
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      animate={showMotion ? { scale: 1.045, y: -1 } : { scale: 1, y: 0 }}
      transition={prefersReducedMotion ? { duration: 0 } : BADGE_HOVER_SPRING}
      className={`relative inline-flex items-center gap-1.5 rounded-md border border-slate-200/85 dark:border-slate-700/80 bg-[#F8F9FB] dark:bg-[#151B28] text-slate-700 dark:text-slate-200 font-mono font-medium leading-tight whitespace-nowrap shrink-0 select-none will-change-transform transition-colors ${
        isSm ? 'px-1.5 py-0.5 text-[11px] max-w-[132px]' : 'px-2 py-0.5 text-xs'
      } ${className}`}
      style={
        hovered
          ? {
              borderColor: hexToRgba(accent, 0.55),
            }
          : undefined
      }
    >
      {/* Pulsing ambient spring glow halo */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={
          showMotion
            ? { opacity: [0.55, 1, 0.55], scale: [1, 1.03, 1] }
            : { opacity: hovered ? 0.85 : 0, scale: 1 }
        }
        transition={
          showMotion
            ? {
                opacity: PULSE_TRANSITION,
                scale: PULSE_TRANSITION,
              }
            : { duration: 0.18 }
        }
        className="pointer-events-none absolute -inset-[1px] rounded-md"
        style={{
          boxShadow: `0 0 12px ${hexToRgba(accent, 0.34)}, inset 0 0 8px ${hexToRgba(accent, 0.18)}`,
          border: `1px solid ${hexToRgba(accent, 0.55)}`,
        }}
      />

      {/* Language color dot with subtle pulse on hover */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={
          showMotion
            ? { scale: [1, 1.32, 1] }
            : { scale: 1 }
        }
        transition={
          showMotion
            ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
            : BADGE_HOVER_SPRING
        }
        className={`relative z-10 rounded-full shrink-0 ${isSm ? 'w-1.5 h-1.5' : 'w-2 h-2'}`}
        style={{
          backgroundColor: accent,
          boxShadow: hovered ? `0 0 7px ${hexToRgba(accent, 0.85)}` : 'none',
        }}
      />

      <span className="relative z-10 truncate">{language}</span>
    </motion.span>
  );
}

interface LicenseBadgeProps {
  license: string;
  licenseKey?: string | null;
  licenseName?: string;
  isActive?: boolean;
  size?: 'sm' | 'md';
  onClick?: () => void;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

export function LicenseBadge({
  license,
  licenseKey,
  licenseName,
  isActive = false,
  size = 'sm',
  onClick,
  ariaLabel,
  title,
  className = '',
}: LicenseBadgeProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const resolvedKey = licenseKey ?? license.toLowerCase();
  const isInteractive = Boolean(onClick);
  const tone = getLicenseToneStyle(resolvedKey, isActive, isInteractive);
  const isSm = size === 'sm';
  const showMotion = (hovered || isActive) && !prefersReducedMotion;
  const shouldPulse = hovered && !prefersReducedMotion;

  const baseClass = `relative inline-flex items-center gap-1 rounded-md border font-mono font-medium leading-tight whitespace-nowrap shrink-0 select-none will-change-transform transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] ${
    isSm ? 'px-1.5 py-0.5 text-[11px] max-w-[144px]' : 'px-2 py-0.5 text-xs'
  } ${tone.badgeClass} ${className}`;

  const content = (
    <>
      {/* Pulsing ambient spring glow halo */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={
          shouldPulse
            ? { opacity: [0.55, 1, 0.55], scale: [1, 1.035, 1] }
            : { opacity: hovered || isActive ? 0.85 : 0, scale: 1 }
        }
        transition={
          shouldPulse
            ? {
                opacity: PULSE_TRANSITION,
                scale: PULSE_TRANSITION,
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
        animate={shouldPulse ? { scale: [1, 1.16, 1] } : { scale: 1 }}
        transition={
          shouldPulse
            ? { duration: 1.5, repeat: Infinity, ease: 'easeInOut' }
            : BADGE_HOVER_SPRING
        }
        className="relative z-10 inline-flex shrink-0"
      >
        <Scale className={isSm ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      </motion.span>
      <span className="relative z-10 truncate">{license}</span>
    </>
  );

  if (isInteractive) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        onHoverStart={() => setHovered(true)}
        onHoverEnd={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        animate={showMotion ? { scale: hovered ? 1.045 : 1, y: hovered ? -1 : 0 } : { scale: 1, y: 0 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
        transition={prefersReducedMotion ? { duration: 0 } : BADGE_HOVER_SPRING}
        aria-pressed={isActive}
        aria-label={ariaLabel}
        title={title || licenseName || license}
        className={baseClass}
      >
        {content}
      </motion.button>
    );
  }

  return (
    <motion.span
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      animate={hovered && !prefersReducedMotion ? { scale: 1.045, y: -1 } : { scale: 1, y: 0 }}
      transition={prefersReducedMotion ? { duration: 0 } : BADGE_HOVER_SPRING}
      title={title || licenseName || license}
      className={baseClass}
    >
      {content}
    </motion.span>
  );
}
