'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { gsap, motionQueries, registerMotion, useGSAP } from '@/lib/motion';

registerMotion();

/**
 * Glides a highlight pill to the active item of a segmented control.
 *
 * Until it has measured once, the container lacks `.seg-ready` and CSS paints
 * the active item's own background, so the control is correct without
 * JavaScript. Reduced-motion users get an instant jump.
 */
export function useSlidingIndicator(
  container: RefObject<HTMLElement | null>,
  activeSelector: string,
  activeKey: string | undefined,
) {
  const indicator = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const placeRef = useRef<(animate: boolean) => void>(() => {});

  useGSAP(
    () => {
      const root = container.current;
      const pill = indicator.current;
      if (!root || !pill) return;

      const place = (animate: boolean) => {
        const active = root.querySelector<HTMLElement>(activeSelector);
        if (!active) {
          gsap.to(pill, { autoAlpha: 0, duration: 0.15 });
          return;
        }
        const reduce = window.matchMedia(motionQueries.reduce).matches;
        const target = {
          x: active.offsetLeft,
          y: active.offsetTop,
          width: active.offsetWidth,
          height: active.offsetHeight,
          autoAlpha: 1,
        };
        if (!animate || reduce || !placed.current) gsap.set(pill, target);
        // Movement on screen uses ease-in-out, kept under 300ms.
        else gsap.to(pill, { ...target, duration: 0.25, ease: 'civiq.inOut' });
        placed.current = true;
        root.classList.add('seg-ready');
      };

      placeRef.current = place;
      place(true);
    },
    { dependencies: [activeKey], scope: container },
  );

  // Re-measure without animation when the control's size changes.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const resize = new ResizeObserver(() => placeRef.current(false));
    resize.observe(root);
    return () => resize.disconnect();
  }, [container]);

  return indicator;
}
