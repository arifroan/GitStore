import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SpringVersionBadgeProps {
  version: string;
  className?: string;
  title?: string;
  ariaLabel?: string;
  onClick?: (e: MouseEvent<HTMLSpanElement>) => void;
}

const VERSION_BOUNCE_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 16,
  mass: 0.55,
};

/**
 * Renders a release version badge with a tactile spring scaling animation
 * when clicked, hovered, or when the selected release version updates.
 * Stays calm on initial mount and respects prefers-reduced-motion.
 */
export default function SpringVersionBadge({
  version,
  className = '',
  title,
  ariaLabel,
  onClick,
}: SpringVersionBadgeProps) {
  const prefersReducedMotion = useReducedMotion();
  const [prevVersion, setPrevVersion] = useState<string>(version);
  const [bounceSeq, setBounceSeq] = useState<number>(0);
  const [isClickScaling, setIsClickScaling] = useState<boolean>(false);
  const clickTimerRef = useRef<number | null>(null);

  if (version !== prevVersion) {
    setBounceSeq((seq) => seq + 1);
    setPrevVersion(version);
  }

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  const handleClick = (e: MouseEvent<HTMLSpanElement>) => {
    if (!prefersReducedMotion) {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
      setIsClickScaling(true);
      clickTimerRef.current = window.setTimeout(() => {
        setIsClickScaling(false);
        clickTimerRef.current = null;
      }, 130);
    }
    onClick?.(e);
  };

  const shouldAnimateUpdate = !prefersReducedMotion && bounceSeq > 0;

  return (
    <motion.span
      key={bounceSeq}
      initial={shouldAnimateUpdate ? { scale: 0.78, y: -3 } : false}
      animate={
        prefersReducedMotion
          ? { scale: 1, y: 0 }
          : isClickScaling
            ? { scale: 1.14, y: -1.5 }
            : { scale: 1, y: 0 }
      }
      whileHover={prefersReducedMotion ? undefined : { scale: 1.09, y: -2 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.9, y: 0 }}
      transition={prefersReducedMotion ? { duration: 0 } : VERSION_BOUNCE_SPRING}
      onClick={handleClick}
      title={title ?? version}
      aria-label={ariaLabel}
      className={`inline-flex items-center origin-center will-change-transform select-none ${className}`}
    >
      {version}
    </motion.span>
  );
}
