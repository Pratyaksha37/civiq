'use client';

import { useRef } from 'react';
import {
  ensureFinishes,
  gsap,
  markMotionReady,
  motionQueries,
  registerMotion,
  useGSAP,
} from '@/lib/motion';

registerMotion();

/**
 * Building blocks that ease in when they appear. Matching shared classes
 * (instead of tagging every component) means content that arrives later —
 * fetched lists, dashboard tabs, tracking results, success screens — gets the
 * same entrance without any per-component wiring.
 *
 * Keep this list to block-level surfaces. Field errors, toasts and other
 * state feedback must appear instantly.
 */
export const enterSelector = [
  '.page-heading > *',
  '.panel',
  '.notice',
  '.filter-bar',
  '.dashboard-tabs',
  '.issue-list > li',
  '.empty-state',
  '.metric-grid > div',
  '.timeline > li',
  '.evidence-photo',
  '.success-panel > *',
  '.map-wrap',
  '.user-list > li',
  '.management-list > li',
  '.auth-story-copy > *',
  '.auth-panel > *',
  '.account-panel',
].join(', ');

/**
 * Product-UI timing: a group finishes in about
 * 300ms, only the first few items stagger, and the gaps shrink so the group
 * reads as one motion instead of a metronome.
 */
const entranceDelays = [0, 0.04, 0.07, 0.09, 0.1];
const entranceDelay = (index: number) =>
  entranceDelays[Math.min(index, entranceDelays.length - 1)] ?? 0;

function inDocumentOrder(a: Element, b: Element) {
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1;
}

/** Keeps only the outermost elements, so nested matches ride along. */
function outermost(elements: Element[], root: Element) {
  const batch = new Set(elements);
  return elements
    .filter((element) => {
      for (let p = element.parentElement; p && p !== root; p = p.parentElement)
        if (batch.has(p)) return false;
      return true;
    })
    .sort(inDocumentOrder);
}

/**
 * Eases inner-page content in on mount and fades in matching blocks added
 * later. Elements are animated once; a block's matching descendants ride along
 * with it instead of animating separately.
 */
export function PageMotion({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = scope.current;
      if (!root) return;
      const mm = gsap.matchMedia();

      const seen = new WeakSet<Element>();
      const fresh = (candidates: Element[]) => {
        const unseen = candidates.filter((element) => !seen.has(element));
        unseen.forEach((element) => seen.add(element));
        return outermost(unseen, root);
      };
      const collect = (node: Node): Element[] => {
        if (!(node instanceof Element)) return [];
        const found = [...node.querySelectorAll(enterSelector)];
        if (node.matches(enterSelector)) found.unshift(node);
        return found;
      };

      /*
       * Content that arrives after the page is up (a tab switch, fetched
       * results) is seen many times a day, so it appears together with a short
       * fade and no movement. Mutation callbacks run before paint, so it is
       * hidden by the first frame before it is ever seen.
       */
      const fadeIn = (elements: Element[]) => {
        if (!elements.length) return;
        ensureFinishes(
          gsap.fromTo(
            elements,
            { autoAlpha: 0 },
            {
              autoAlpha: 1,
              duration: 0.15,
              ease: 'civiq.out',
              clearProps: 'opacity,visibility',
            },
          ),
        );
      };
      const watch = () => {
        const observer = new MutationObserver((records) => {
          fadeIn(
            fresh(
              records.flatMap((record) =>
                [...record.addedNodes].flatMap(collect),
              ),
            ),
          );
        });
        observer.observe(root, { childList: true, subtree: true });
        return () => observer.disconnect();
      };

      mm.add(motionQueries.ok, () => {
        // The first view of a page gets one short, staggered rise.
        const first = fresh([...root.querySelectorAll(enterSelector)]);
        if (first.length)
          ensureFinishes(
            gsap.fromTo(
              first,
              { autoAlpha: 0, y: 8 },
              {
                autoAlpha: 1,
                y: 0,
                duration: 0.22,
                ease: 'civiq.out',
                stagger: (index) => entranceDelay(index),
                clearProps: 'opacity,visibility,transform,translate',
              },
            ),
          );
        markMotionReady();
        return watch();
      });

      // Reduced motion means gentler, not none: no movement, and the initial
      // page is shown as rendered, but late content still fades in softly.
      mm.add(motionQueries.reduce, () => {
        root
          .querySelectorAll(enterSelector)
          .forEach((element) => seen.add(element));
        markMotionReady();
        return watch();
      });
    },
    { scope },
  );

  return (
    <div
      ref={scope}
      className={['page-motion', className].filter(Boolean).join(' ')}
    >
      {children}
    </div>
  );
}
