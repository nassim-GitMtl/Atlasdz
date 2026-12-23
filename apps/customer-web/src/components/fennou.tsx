'use client';

import { useEffect, useRef, useState } from 'react';

import { FENNOU, type FennouVariant } from '@/lib/fennou';
import { FENNOU_CONFIG } from '@/lib/fennou-config';

/**
 * Fennou, the Atlas DZ fennec. The animation is only downloaded where it is shown; people who
 * ask for less motion get a still picture. With `loop={false}` a looping animation stops on its
 * last pose after one play. `onComplete` fires once, after one play (or at once without motion).
 * Decorative by default: give `label` only when the picture says something the text does not.
 */
export function Fennou({
  variant,
  size,
  loop,
  delayMs = 0,
  label,
  className,
  onComplete,
}: {
  readonly variant: FennouVariant;
  /** Width in CSS pixels; the height follows the picture. */
  readonly size: number;
  readonly loop?: boolean;
  /** Fade in after this long, so quick pages never flash the mascot. */
  readonly delayMs?: number;
  readonly label?: string;
  readonly className?: string;
  readonly onComplete?: () => void;
}) {
  const asset = FENNOU[variant];
  // Which animation already stopped on its last pose (a new variant starts again).
  const [stoppedOn, setStoppedOn] = useState<FennouVariant | null>(null);
  const stopped = stoppedOn === variant;
  const finished = useRef(onComplete);
  useEffect(() => {
    finished.current = onComplete;
  });
  const playsOnce = !asset.loops || loop === false;

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!playsOnce && !still) return;
    const timer = window.setTimeout(
      () => {
        if (asset.loops) setStoppedOn(variant);
        finished.current?.();
      },
      still ? 0 : delayMs + asset.ms,
    );
    return () => window.clearTimeout(timer);
  }, [variant, playsOnce, delayMs, asset]);

  if (!FENNOU_CONFIG.enabled) return null;
  const height = Math.round((size * asset.height) / asset.width);
  const still = `/fennou/still/${variant}.webp`;
  return (
    <picture
      className={['fennou', className].filter(Boolean).join(' ')}
      style={delayMs ? { animationDelay: `${delayMs}ms` } : undefined}
      data-delayed={delayMs ? '' : undefined}
    >
      <source media="(prefers-reduced-motion: reduce)" srcSet={still} />
      {/* A plain img: Next's optimiser would flatten the animation. */}
      <img
        loading="eager"
        src={stopped ? still : `/fennou/${variant}.webp`}
        width={size}
        height={height}
        alt={label ?? ''}
        aria-hidden={label ? undefined : true}
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}
