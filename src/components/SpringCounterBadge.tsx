import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SpringCounterBadgeProps {
  count: number;
  format?: (count: number) => string;
  hideWhenZero?: boolean;
  className?: string;
  title?: string;
  ariaLabel?: string;
}

const COUNTER_BOUNCE_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 13,
  mass: 0.55,
};

/**
 * Renders a numeric counter badge that performs a crisp spring bounce
 * whenever `count` increments (including 0 -> 1), updating synchronously on
 * render to prevent a 1-frame flash while staying calm on initial mount,
 * decrements, and when the user prefers reduced motion.
 */
export default function SpringCounterBadge({
  count,
  format = (n) => String(n),
  hideWhenZero = true,
  className = '',
  title,
  ariaLabel,
}: SpringCounterBadgeProps) {
  const prefersReducedMotion = useReducedMotion();
  const [prevCount, setPrevCount] = useState<number>(count);
  const [bounceSeq, setBounceSeq] = useState<number>(0);

  if (count !== prevCount) {
    if (count > prevCount) {
      setBounceSeq((seq) => seq + 1);
    }
    setPrevCount(count);
  }

  if (hideWhenZero && count <= 0) {
    return null;
  }

  const shouldAnimate = !prefersReducedMotion && bounceSeq > 0;

  return (
    <motion.span
      key={bounceSeq}
      initial={shouldAnimate ? { scale: 0.62, y: -3 } : false}
      animate={{ scale: 1, y: 0 }}
      transition={COUNTER_BOUNCE_SPRING}
      title={title}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center origin-center will-change-transform ${className}`}
    >
      {format(count)}
    </motion.span>
  );
}
