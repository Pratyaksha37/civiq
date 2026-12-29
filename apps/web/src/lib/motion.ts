'use client';

import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

let registered = false;

/**
 * Registers GSAP plugins and the shared easing curves once per page.
 *
 * Motion rules:
 * - Ease-out for anything entering; the strong curve below starts fast so the
 *   interface feels like it responds immediately.
 * - Only transform, opacity and (sparingly) filter are animated.
 * - Nothing scales up from zero: entrances start at 0.96 or a short offset.
 * - Reduced-motion users get the final state with no movement.
 */
export function registerMotion() {
  if (registered || typeof window === 'undefined') return;
  gsap.registerPlugin(useGSAP, ScrollTrigger, CustomEase);
  CustomEase.create('civiq.out', '0.23, 1, 0.32, 1');
  CustomEase.create('civiq.inOut', '0.77, 0, 0.175, 1');
  gsap.defaults({ ease: 'civiq.out', duration: 0.7 });
  registered = true;
}

export const motionQueries = {
  ok: '(prefers-reduced-motion: no-preference)',
  reduce: '(prefers-reduced-motion: reduce)',
  wide: '(min-width: 960px)',
} as const;

/** Removes the pre-paint hiding class once GSAP owns the initial state. */
export function markMotionReady() {
  document.documentElement.classList.add('motion-ready');
}

/**
 * Content must never depend on animation frames to become visible. Browsers
 * pause requestAnimationFrame for occluded windows and some background tabs,
 * which would leave an entrance stuck at its hidden first frame. Timers still
 * run, so jump the animation to its end if it has not finished in time.
 */
export function ensureFinishes(animation: gsap.core.Animation, slackMs = 600) {
  const deadline = animation.totalDuration() * 1000 + slackMs;
  window.setTimeout(() => {
    if (animation.progress() < 1) animation.progress(1);
  }, deadline);
  return animation;
}

export { gsap, ScrollTrigger, useGSAP };
