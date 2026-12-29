'use client';

import { useRef } from 'react';
import {
  ensureFinishes,
  gsap,
  markMotionReady,
  motionQueries,
  registerMotion,
  type ScrollTrigger,
  useGSAP,
} from '@/lib/motion';

registerMotion();

/**
 * Landing-page motion, driven by data attributes.
 *
 * The headline and lead are never hidden: they are the page's
 * largest content and must paint immediately (Lighthouse LCP). Motion is
 * reserved for what explains the product:
 *
 * .lp-hero-art     the hero illustration settles in; it then runs its own
 *                  looping story (components/landing/illustrations.tsx)
 * data-reveal      fades up once when scrolled into view. Opacity only, never
 *                  visibility, so headings stay in the accessibility tree.
 * data-stagger     children fade up in sequence once in view
 *
 * Marketing timing: 0.5–0.6s entrances, 80–120ms steps.
 */
export function LandingMotion({ children }: { children: React.ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add(motionQueries.ok, () => {
        const q = gsap.utils.selector(scope);

        // The illustration settles in after the headline has painted.
        ensureFinishes(
          gsap.fromTo(
            q('.lp-hero-art'),
            { opacity: 0, scale: 0.96 },
            {
              opacity: 1,
              scale: 1,
              duration: 0.7,
              ease: 'civiq.out',
              delay: 0.1,
            },
          ),
        );

        const finishOnEnter = (self: ScrollTrigger) => {
          if (self.animation) ensureFinishes(self.animation);
        };

        q('[data-reveal]').forEach((element) => {
          gsap.fromTo(
            element,
            { opacity: 0, y: 20 },
            {
              opacity: 1,
              y: 0,
              duration: 0.6,
              ease: 'civiq.out',
              scrollTrigger: {
                trigger: element,
                start: 'top 88%',
                once: true,
                onEnter: finishOnEnter,
              },
            },
          );
        });

        q('[data-stagger]').forEach((group) => {
          gsap.fromTo(
            group.children,
            { opacity: 0, y: 16 },
            {
              opacity: 1,
              y: 0,
              duration: 0.5,
              ease: 'civiq.out',
              stagger: 0.08,
              scrollTrigger: {
                trigger: group,
                start: 'top 86%',
                once: true,
                onEnter: finishOnEnter,
              },
            },
          );
        });

        markMotionReady();
      });

      mm.add(motionQueries.reduce, () => {
        markMotionReady();
      });
    },
    { scope },
  );

  return (
    <div ref={scope} className="lp">
      {children}
    </div>
  );
}
