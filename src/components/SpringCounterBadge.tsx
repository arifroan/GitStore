import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react';

interface SpringCounterBadgeProps {
  count: number;
  format?: (count: number) => string;
  hideWhenZero?: boolean;
  className?: string;
  title?: string;
  ariaLabel?: string;
}

const APPEAR_SPRING = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 16,
  mass: 0.55,
};

const SETTLE_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 13,
  mass: 0.55,
};

/**
 * Renders a numeric counter badge that performs a subtle, physics-driven
 * spring bounce whenever `count` increments (including `0 -> 1` appear),
 * without unmounting the DOM node on consecutive increments. Stays calm on
 * initial mount, decrements, and when reduced motion is preferred.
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
  const [scope, animate] = useAnimate<HTMLSpanElement>();
  const prevCountRef = useRef<number>(count);

  const isVisible = !hideWhenZero || count > 0;

  useEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = count;

    if (prefersReducedMotion || count <= prev) {
      return;
    }

    // When transitioning from hidden (0) to visible (1+), AnimatePresence's
    // initial spring enter already delivers the pop-in bounce.
    if (hideWhenZero && prev <= 0) {
      return;
    }

    const el = scope.current;
    if (!el) return;

    let cancelled = false;

    const runSpringBounce = async () => {
      try {
        await animate(
          el,
          { scale: 1.24, y: -2.5 },
          { duration: 0.085, ease: 'easeOut' }
        );
        if (cancelled || !scope.current) return;
        await animate(el, { scale: 1, y: 0 }, SETTLE_SPRING);
      } catch {
        // Animation interrupted by unmount or rapid consecutive increment.
      }
    };

    void runSpringBounce();

    return () => {
      cancelled = true;
    };
  }, [count, hideWhenZero, prefersReducedMotion, animate, scope]);

  return (
    <AnimatePresence initial={false}>
      {isVisible && (
        <motion.span
          key="counter-badge"
          ref={scope}
          initial={
            prefersReducedMotion
              ? { opacity: 1, scale: 1, y: 0 }
              : { opacity: 0, scale: 0.65, y: 2 }
          }
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.7, transition: { duration: 0.14 } }
          }
          transition={prefersReducedMotion ? { duration: 0.01 } : APPEAR_SPRING}
          title={title}
          aria-label={ariaLabel}
          className={`inline-flex items-center justify-center origin-center will-change-transform ${className}`}
        >
          {format(count)}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
