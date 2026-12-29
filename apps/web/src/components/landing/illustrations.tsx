'use client';

/*
 * Civiq illustration system.
 *
 * One drawing style everywhere: 3px ink outlines, flat fills from a small
 * street-signage palette, rounded joins. Every scene shows a real subject
 * (a phone framing a pothole, a report travelling to the town hall, a
 * before-and-after repair), and each animates as a short story with GSAP.
 *
 * The markup's resting state is the end of the story, so people who prefer
 * reduced motion, or whose scripts fail, see a complete picture. Loops only
 * run while the illustration is on screen.
 */

import { useRef, type RefObject } from 'react';
import {
  gsap,
  motionQueries,
  registerMotion,
  ScrollTrigger,
  useGSAP,
} from '@/lib/motion';

registerMotion();

const ink = '#221a16';
const paper = '#fffaf3';
const amber = '#ffcf3d';
const amberSoft = '#ffe58a';
const coral = '#ff7a59';
const sky = '#8fd0ff';
const mint = '#d3ebf7';
const leaf = '#4fb08f';
const road = '#5c6b67';
const kerb = '#d6ddd9';
const hole = '#2b3633';
const holeDeep = '#1c2523';

const line = {
  stroke: ink,
  strokeWidth: 3,
  strokeLinejoin: 'round' as const,
  strokeLinecap: 'round' as const,
};

type Q = (selector: string) => Element[];

/** Builds a looping timeline that plays only while the scene is visible. */
function useSceneLoop(
  scope: RefObject<SVGSVGElement | null>,
  build: (q: Q) => gsap.core.Timeline,
) {
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(motionQueries.ok, () => {
        const q = gsap.utils.selector(scope);
        const timeline = build(q).pause();
        const trigger = ScrollTrigger.create({
          trigger: scope.current,
          start: 'top bottom',
          end: 'bottom top',
          onToggle: (self) => {
            if (self.isActive) timeline.play();
            else timeline.pause();
          },
        });
        if (trigger.isActive) timeline.play();
      });
    },
    { scope },
  );
}

function Pin({ size = 1 }: { size?: number }) {
  return (
    <g transform={`scale(${size})`}>
      <path
        d="M0 0C-14-16-16-22-16-28a16 16 0 0 1 32 0c0 6-2 12-16 28Z"
        fill={coral}
        {...line}
      />
      <circle cy={-28} r={6} fill={paper} {...line} strokeWidth={2.5} />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Hero: a resident snaps a pothole and the report reaches the council */
/* ------------------------------------------------------------------ */

export function HeroIllustration({ className }: { className?: string }) {
  const scope = useRef<SVGSVGElement>(null);

  useSceneLoop(scope, (q) => {
    // Ambient life, independent of the story.
    gsap.to(q('[data-phone]'), {
      y: -6,
      duration: 2.4,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
    });
    gsap.to(q('[data-cloud]'), {
      x: 16,
      duration: 6,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
    });
    gsap.to(q('[data-glow]'), {
      opacity: 0.1,
      duration: 0.12,
      repeat: -1,
      yoyo: true,
      repeatDelay: 2.6,
      ease: 'steps(1)',
    });

    const path: [number, number][] = [
      [384, 106],
      [389, 70],
      [414, 47],
      [446, 41],
      [470, 56],
    ];
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 1.4 });
    tl.set(q('[data-pin]'), {
      x: path[0]![0],
      y: path[0]![1],
      scale: 0,
      opacity: 1,
    })
      .set(q('[data-trail-reveal]'), { strokeDashoffset: 1 })
      .set(q('[data-check]'), { scale: 0, transformOrigin: '50% 50%' })
      .set(q('[data-flash]'), { opacity: 0 })
      // Frame the problem.
      .fromTo(
        q('[data-brackets]'),
        { scale: 1.18, opacity: 0, transformOrigin: '400px 248px' },
        { scale: 1, opacity: 1, duration: 0.5, ease: 'civiq.out' },
      )
      // Snap.
      .to(
        q('[data-shutter]'),
        {
          scale: 0.78,
          duration: 0.12,
          transformOrigin: '50% 50%',
          yoyo: true,
          repeat: 1,
        },
        '+=0.25',
      )
      .to(q('[data-flash]'), { opacity: 0.95, duration: 0.08 }, '<')
      .to(q('[data-flash]'), { opacity: 0, duration: 0.4 })
      .fromTo(
        q('[data-spark]'),
        { scale: 0, opacity: 0, transformOrigin: '50% 100%' },
        {
          scale: 1,
          opacity: 1,
          duration: 0.25,
          stagger: 0.05,
          yoyo: true,
          repeat: 1,
        },
        '<',
      )
      // Send: the pin travels to the town hall.
      .to(
        q('[data-pin]'),
        { scale: 1, duration: 0.3, ease: 'back.out(2.2)' },
        '-=0.1',
      )
      .to(q('[data-trail-reveal]'), {
        strokeDashoffset: 0,
        duration: 0.9,
        ease: 'civiq.inOut',
      })
      .to(
        q('[data-pin]'),
        {
          keyframes: path.slice(1).map(([x, y]) => ({ x, y })),
          duration: 0.9,
          ease: 'civiq.inOut',
        },
        '<',
      )
      // Solve: the team has it.
      .fromTo(
        q('[data-hall]'),
        { scale: 1 },
        {
          scale: 1.08,
          duration: 0.16,
          yoyo: true,
          repeat: 1,
          transformOrigin: '470px 120px',
        },
      )
      .to(
        q('[data-check]'),
        { scale: 1, duration: 0.4, ease: 'back.out(2.6)' },
        '-=0.05',
      )
      .to({}, { duration: 1.8 })
      .to(q('[data-pin], [data-check]'), { opacity: 0, duration: 0.3 })
      .to(
        q('[data-trail-reveal]'),
        { strokeDashoffset: -1, duration: 0.4 },
        '<',
      )
      .to(q('[data-brackets]'), { opacity: 0, duration: 0.3 }, '<');
    return tl;
  });

  return (
    <svg
      ref={scope}
      className={className}
      viewBox="0 0 520 440"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id="hero-scene">
          <rect x={30} y={70} width={320} height={300} rx={28} />
        </clipPath>
        <clipPath id="hero-viewfinder">
          <rect x={344} y={172} width={112} height={132} rx={12} />
        </clipPath>
        <mask id="hero-trail" maskUnits="userSpaceOnUse">
          <path
            data-trail-reveal
            d="M384 106C370 52 450 20 470 56"
            stroke="#fff"
            strokeWidth={10}
            fill="none"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={0}
          />
        </mask>
      </defs>

      <circle cx={270} cy={236} r={204} fill="rgb(255 255 255 / 6%)" />

      {/* Street scene */}
      <g clipPath="url(#hero-scene)">
        <rect x={30} y={70} width={320} height={300} fill={mint} />
        <circle cx={96} cy={122} r={20} fill={amberSoft} {...line} />
        <path
          data-cloud
          d="M210 116h48a14 14 0 0 0 0-28 20 20 0 0 0-38-6 14 14 0 0 0-10 34Z"
          fill={paper}
          {...line}
        />
        <rect x={52} y={176} width={74} height={130} fill={sky} {...line} />
        {[64, 98].map((x) =>
          [192, 220, 248].map((y) => (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={14}
              height={14}
              rx={2}
              fill={paper}
              {...line}
              strokeWidth={2.5}
            />
          )),
        )}
        <rect x={134} y={146} width={70} height={160} fill={paper} {...line} />
        <rect x={134} y={146} width={70} height={16} fill={coral} {...line} />
        {[148, 178].map((x) =>
          [178, 206, 234].map((y) => (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={14}
              height={16}
              rx={2}
              fill={mint}
              {...line}
              strokeWidth={2.5}
            />
          )),
        )}
        <rect x={160} y={268} width={18} height={38} fill={amber} {...line} />

        {/* Street lamp */}
        <circle
          data-glow
          cx={258}
          cy={148}
          r={24}
          fill={amber}
          opacity={0.28}
        />
        <rect x={218} y={150} width={8} height={152} fill={ink} />
        <path d="M222 158q0-24 26-24h6" stroke={ink} strokeWidth={6} />
        <path d="M246 128h24l-6 14h-12Z" fill={ink} {...line} />
        <circle
          cx={258}
          cy={147}
          r={6}
          fill={amber}
          {...line}
          strokeWidth={2.5}
        />

        {/* Road, pothole and cone */}
        <rect x={20} y={290} width={340} height={12} fill={kerb} {...line} />
        <rect x={20} y={300} width={340} height={80} fill={road} {...line} />
        {[52, 214, 300].map((x) => (
          <rect
            key={x}
            x={x}
            y={334}
            width={30}
            height={6}
            rx={3}
            fill={paper}
          />
        ))}
        <ellipse cx={150} cy={340} rx={38} ry={12} fill={hole} {...line} />
        <ellipse cx={150} cy={337} rx={25} ry={5} fill={holeDeep} />
        <path d="M112 338l-12-6M188 342l12 4 8-6" {...line} strokeWidth={2.5} />
        <path d="M236 352l10-40h6l10 40Z" fill={coral} {...line} />
        <path d="M240 336h18l2 7h-22Z" fill={paper} />
        <rect
          x={228}
          y={350}
          width={40}
          height={8}
          rx={3}
          fill={coral}
          {...line}
        />
      </g>
      <rect x={30} y={70} width={320} height={300} rx={28} {...line} />

      {/* Phone */}
      <g data-phone>
        <g transform="rotate(-6 400 260)">
          <rect
            x={334}
            y={124}
            width={156}
            height={292}
            rx={28}
            fill="rgb(0 0 0 / 22%)"
          />
          <rect
            x={322}
            y={112}
            width={156}
            height={292}
            rx={28}
            fill={ink}
            {...line}
          />
          <rect x={332} y={128} width={136} height={260} rx={18} fill={paper} />
          <rect x={380} y={136} width={40} height={8} rx={4} fill={ink} />
          <rect x={346} y={154} width={58} height={8} rx={4} fill={kerb} />
          <g clipPath="url(#hero-viewfinder)">
            <rect x={344} y={172} width={112} height={132} fill={road} />
            <rect x={344} y={172} width={112} height={22} fill={kerb} />
            <rect x={344} y={192} width={112} height={4} fill={ink} />
            <ellipse cx={400} cy={250} rx={40} ry={15} fill={hole} {...line} />
            <ellipse cx={400} cy={246} rx={27} ry={7} fill={holeDeep} />
            <path d="M360 252l-14-8M440 254l14 6" {...line} strokeWidth={2.5} />
            <rect x={352} y={286} width={26} height={6} rx={3} fill={paper} />
            <rect x={424} y={286} width={26} height={6} rx={3} fill={paper} />
          </g>
          <rect x={344} y={172} width={112} height={132} rx={12} {...line} />
          <g
            data-brackets
            stroke={amber}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M362 230v-16h16M438 230v-16h-16M362 266v16h16M438 266v16h-16" />
          </g>
          <circle cx={400} cy={344} r={20} fill={paper} {...line} />
          <circle
            data-shutter
            cx={400}
            cy={344}
            r={13}
            fill={amber}
            {...line}
            strokeWidth={2.5}
          />
          <rect
            data-flash
            x={332}
            y={128}
            width={136}
            height={260}
            rx={18}
            fill="#ffffff"
            opacity={0}
          />
        </g>
      </g>
      <g stroke={paper} strokeWidth={4} strokeLinecap="round">
        <path data-spark d="M492 168l14-8" opacity={0} />
        <path data-spark d="M496 196h16" opacity={0} />
        <path data-spark d="M490 224l14 8" opacity={0} />
      </g>

      {/* Report travelling to the town hall */}
      <path
        d="M384 106C370 52 450 20 470 56"
        stroke={paper}
        strokeWidth={3}
        strokeDasharray="2 9"
        strokeLinecap="round"
        mask="url(#hero-trail)"
      />
      <g data-hall>
        <circle cx={470} cy={98} r={40} fill={paper} {...line} />
        <path d="M444 94l26-17 26 17Z" fill={amber} {...line} />
        <rect
          x={447}
          y={94}
          width={46}
          height={6}
          fill={paper}
          {...line}
          strokeWidth={2.5}
        />
        {[452, 463, 474, 485].map((x) => (
          <rect
            key={x}
            x={x}
            y={101}
            width={5}
            height={17}
            fill={sky}
            {...line}
            strokeWidth={2}
          />
        ))}
        <rect x={444} y={118} width={52} height={6} rx={2} fill={ink} />
      </g>
      <g data-pin transform="translate(470 56)">
        <Pin />
      </g>
      <g data-check>
        <circle cx={500} cy={66} r={15} fill="#5fd49c" {...line} />
        <path d="M493 66l5 5 9-10" {...line} strokeWidth={3.5} />
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* How it works: three scenes                                          */
/* ------------------------------------------------------------------ */

function ReportScene() {
  const scope = useRef<SVGSVGElement>(null);
  useSceneLoop(scope, (q) => {
    gsap.to(q('[data-bulb]'), {
      fill: '#dfcfbf',
      duration: 0.1,
      repeat: -1,
      yoyo: true,
      repeatDelay: 1.3,
      ease: 'steps(1)',
    });
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 1.6 });
    tl.set(q('[data-pin]'), { x: 286, y: 46, opacity: 0 })
      .set(q('[data-flash]'), { opacity: 0 })
      .fromTo(
        q('[data-brackets]'),
        { scale: 1.2, opacity: 0, transformOrigin: '216px 96px' },
        { scale: 1, opacity: 1, duration: 0.45, ease: 'civiq.out' },
      )
      .to(q('[data-flash]'), { opacity: 0.95, duration: 0.08 }, '+=0.3')
      .to(q('[data-flash]'), { opacity: 0, duration: 0.4 })
      .to(
        q('[data-pin]'),
        { y: 70, opacity: 1, duration: 0.45, ease: 'back.out(2.4)' },
        '-=0.2',
      )
      .to({}, { duration: 1.6 })
      .to(q('[data-pin], [data-brackets]'), { opacity: 0, duration: 0.3 });
    return tl;
  });
  return (
    <svg
      ref={scope}
      viewBox="0 0 320 200"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect width={320} height={200} fill="#fde9b0" />
      <circle cx={268} cy={44} r={60} fill="rgb(255 255 255 / 35%)" />
      <rect x={-4} y={146} width={328} height={10} fill={kerb} {...line} />
      <rect x={-4} y={154} width={328} height={50} fill={road} {...line} />
      <ellipse cx={104} cy={174} rx={30} ry={8} fill={hole} {...line} />
      <ellipse cx={104} cy={172} rx={19} ry={3.5} fill={holeDeep} />
      <rect x={56} y={52} width={7} height={96} fill={ink} />
      <path d="M59 56q0-18 20-18h4" stroke={ink} strokeWidth={5} />
      <path d="M80 32h20l-5 11h-10Z" fill={ink} {...line} />
      <circle
        data-bulb
        cx={90}
        cy={46}
        r={5}
        fill={amber}
        {...line}
        strokeWidth={2}
      />
      <g transform="rotate(8 216 110)">
        <rect
          x={178}
          y={30}
          width={92}
          height={164}
          rx={18}
          fill="rgb(0 0 0 / 14%)"
        />
        <rect
          x={170}
          y={24}
          width={92}
          height={164}
          rx={18}
          fill={ink}
          {...line}
        />
        <rect x={177} y={34} width={78} height={144} rx={12} fill={paper} />
        <rect
          x={184}
          y={54}
          width={64}
          height={78}
          rx={8}
          fill={road}
          {...line}
        />
        <ellipse
          cx={216}
          cy={98}
          rx={20}
          ry={7}
          fill={hole}
          {...line}
          strokeWidth={2.5}
        />
        <g
          data-brackets
          stroke={amber}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M194 86v-9h9M238 86v-9h-9M194 110v9h9M238 110v9h-9" />
        </g>
        <circle
          cx={216}
          cy={154}
          r={12}
          fill={paper}
          {...line}
          strokeWidth={2.5}
        />
        <circle cx={216} cy={154} r={7} fill={amber} />
        <rect
          data-flash
          x={177}
          y={34}
          width={78}
          height={144}
          rx={12}
          fill="#fff"
          opacity={0}
        />
      </g>
      <g data-pin transform="translate(286 70)">
        <Pin size={0.8} />
      </g>
    </svg>
  );
}

function RouteScene() {
  const scope = useRef<SVGSVGElement>(null);
  useSceneLoop(scope, (q) => {
    const stops: [number, number][] = [
      [70, 112],
      [104, 82],
      [150, 66],
      [198, 72],
      [232, 96],
    ];
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 1.2 });
    tl.set(q('[data-env]'), {
      x: stops[0]![0],
      y: stops[0]![1],
      opacity: 0,
      scale: 0.6,
    })
      .set(q('[data-tag]'), { opacity: 0, y: 8 })
      .to(q('[data-env]'), {
        opacity: 1,
        scale: 1,
        duration: 0.3,
        ease: 'back.out(2)',
      })
      .to(q('[data-env]'), {
        keyframes: stops.slice(1).map(([x, y]) => ({ x, y })),
        duration: 1.1,
        ease: 'civiq.inOut',
      })
      .to(q('[data-env]'), { opacity: 0, scale: 0.5, duration: 0.2 })
      .fromTo(
        q('[data-hall]'),
        { scale: 1 },
        {
          scale: 1.06,
          duration: 0.15,
          yoyo: true,
          repeat: 1,
          transformOrigin: '256px 170px',
        },
        '<',
      )
      .to(q('[data-tag]'), {
        opacity: 1,
        y: 0,
        duration: 0.35,
        ease: 'civiq.out',
      })
      .to({}, { duration: 1.6 });
    return tl;
  });
  return (
    <svg
      ref={scope}
      viewBox="0 0 320 200"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect width={320} height={200} fill="#cfe9ff" />
      <circle cx={60} cy={40} r={54} fill="rgb(255 255 255 / 40%)" />
      <rect x={-4} y={168} width={328} height={40} fill="#a9d2ef" {...line} />
      <path
        d="M76 112C120 56 210 52 246 104"
        stroke={ink}
        strokeWidth={3}
        strokeDasharray="2 9"
        strokeLinecap="round"
      />
      <g>
        <rect
          x={20}
          y={100}
          width={80}
          height={62}
          rx={10}
          fill={paper}
          {...line}
        />
        <rect x={30} y={110} width={24} height={24} rx={4} fill={road} />
        <ellipse cx={42} cy={124} rx={8} ry={3} fill={holeDeep} />
        <rect x={60} y={112} width={30} height={6} rx={3} fill={ink} />
        <rect x={60} y={124} width={22} height={5} rx={2.5} fill={kerb} />
        <rect x={30} y={142} width={60} height={6} rx={3} fill={kerb} />
      </g>
      <g data-hall>
        <path d="M204 112l52-30 52 30Z" fill={coral} {...line} />
        <rect x={210} y={112} width={92} height={10} fill={paper} {...line} />
        {[218, 241, 264, 287].map((x) => (
          <rect
            key={x}
            x={x}
            y={122}
            width={9}
            height={40}
            fill={paper}
            {...line}
            strokeWidth={2.5}
          />
        ))}
        <rect x={204} y={160} width={104} height={10} rx={2} fill={ink} />
      </g>
      <g data-tag>
        <rect x={204} y={174} width={104} height={24} rx={12} fill={ink} />
        <text
          x={256}
          y={191}
          textAnchor="middle"
          fill={paper}
          fontSize={13}
          fontWeight={700}
          fontFamily="inherit"
        >
          Roads team
        </text>
      </g>
      <g data-env transform="translate(232 96)" opacity={0}>
        <rect
          x={-15}
          y={-10}
          width={30}
          height={20}
          rx={3}
          fill={amber}
          {...line}
          strokeWidth={2.5}
        />
        <path d="M-15-10l15 11 15-11" {...line} strokeWidth={2.5} />
      </g>
    </svg>
  );
}

function ConfirmScene() {
  const scope = useRef<SVGSVGElement>(null);
  useSceneLoop(scope, (q) => {
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 1.6 });
    tl.set(q('[data-after]'), {
      scaleX: 0,
      opacity: 0,
      transformOrigin: '226px 92px',
    })
      .set(q('[data-check]'), { scale: 0, transformOrigin: '268px 152px' })
      .set(q('[data-sparkle]'), {
        scale: 0,
        opacity: 0,
        transformOrigin: '50% 50%',
      })
      .to(
        q('[data-after]'),
        { scaleX: 1, opacity: 1, duration: 0.5, ease: 'civiq.out' },
        0.4,
      )
      .to(
        q('[data-check]'),
        { scale: 1, duration: 0.45, ease: 'back.out(2.6)' },
        '+=0.2',
      )
      .to(
        q('[data-sparkle]'),
        {
          scale: 1,
          opacity: 1,
          duration: 0.25,
          stagger: 0.06,
          yoyo: true,
          repeat: 1,
        },
        '<',
      )
      .to({}, { duration: 1.8 });
    return tl;
  });
  return (
    <svg
      ref={scope}
      viewBox="0 0 320 200"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect width={320} height={200} fill="#d4f0e2" />
      <circle cx={160} cy={100} r={92} fill="rgb(255 255 255 / 35%)" />
      <g transform="rotate(-6 95 98)">
        <rect
          x={40}
          y={36}
          width={110}
          height={128}
          rx={8}
          fill={paper}
          {...line}
        />
        <rect x={50} y={46} width={90} height={80} rx={4} fill={road} />
        <rect x={50} y={46} width={90} height={14} fill={kerb} />
        <ellipse
          cx={95}
          cy={96}
          rx={26}
          ry={9}
          fill={hole}
          {...line}
          strokeWidth={2.5}
        />
        <ellipse cx={95} cy={94} rx={16} ry={3.5} fill={holeDeep} />
        <text
          x={95}
          y={150}
          textAnchor="middle"
          fill={ink}
          fontSize={14}
          fontWeight={700}
          fontFamily="inherit"
        >
          Before
        </text>
      </g>
      <g data-after>
        <g transform="rotate(5 226 92)">
          <rect
            x={170}
            y={28}
            width={110}
            height={128}
            rx={8}
            fill={paper}
            {...line}
          />
          <rect x={180} y={38} width={90} height={80} rx={4} fill={road} />
          <rect x={180} y={38} width={90} height={14} fill={kerb} />
          <rect x={198} y={80} width={54} height={20} rx={8} fill="#4b5956" />
          <rect x={186} y={104} width={20} height={5} rx={2.5} fill={paper} />
          <rect x={244} y={104} width={20} height={5} rx={2.5} fill={paper} />
          <text
            x={225}
            y={142}
            textAnchor="middle"
            fill={ink}
            fontSize={14}
            fontWeight={700}
            fontFamily="inherit"
          >
            After
          </text>
        </g>
      </g>
      <g data-check>
        <circle cx={268} cy={152} r={24} fill={amber} {...line} />
        <path d="M257 152l8 8 14-16" {...line} strokeWidth={4} />
      </g>
      <g fill={ink}>
        <path data-sparkle d="M300 116l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" />
        <path data-sparkle d="M236 178l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
      </g>
    </svg>
  );
}

export function StepIllustration({
  step,
}: {
  step: 'report' | 'route' | 'confirm';
}) {
  if (step === 'report') return <ReportScene />;
  if (step === 'route') return <RouteScene />;
  return <ConfirmScene />;
}

/* ------------------------------------------------------------------ */
/* Category spot illustrations                                          */
/* ------------------------------------------------------------------ */

const thin = { ...line, strokeWidth: 2.5 };

export function CategoryGlyph({ category }: { category: string }) {
  return (
    <svg
      className="lp-glyph"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {category === 'ROADS' && (
        <>
          <rect
            x={4}
            y={36}
            width={56}
            height={22}
            rx={5}
            fill={road}
            {...thin}
          />
          <rect x={8} y={46} width={10} height={3} rx={1.5} fill={paper} />
          <ellipse cx={30} cy={47} rx={9} ry={4} fill={holeDeep} {...thin} />
          <path d="M44 50l4-24h3l4 24Z" fill={coral} {...thin} />
          <path d="M45.6 40h7l1 4h-9Z" fill={paper} />
          <rect
            x={40}
            y={49}
            width={18}
            height={5}
            rx={2}
            fill={coral}
            {...thin}
          />
        </>
      )}
      {category === 'WASTE' && (
        <>
          <circle cx={24} cy={14} r={6} fill={paper} {...thin} />
          <rect
            x={33}
            y={6}
            width={8}
            height={14}
            rx={2}
            fill={leaf}
            {...thin}
            transform="rotate(18 37 13)"
          />
          <path d="M16 26h32l-3 32H19Z" fill={sky} {...thin} />
          <path d="M26 32v20M38 32v20" {...thin} />
          <rect
            x={12}
            y={19}
            width={40}
            height={8}
            rx={3}
            fill={leaf}
            {...thin}
          />
        </>
      )}
      {category === 'STREETLIGHTS' && (
        <>
          <path d="M41 17L30 50h26L48 17Z" fill={amberSoft} opacity={0.8} />
          <rect x={18} y={14} width={5} height={44} fill={ink} />
          <path d="M20 17q0-9 13-9h6" stroke={ink} strokeWidth={4} />
          <path d="M37 5h15l-3 8h-9Z" fill={ink} {...thin} />
          <circle
            cx={44.5}
            cy={16}
            r={4}
            fill={amber}
            {...thin}
            strokeWidth={2}
          />
          <rect x={12} y={56} width={17} height={4} rx={2} fill={ink} />
        </>
      )}
      {category === 'WATER' && (
        <>
          <ellipse cx={32} cy={56} rx={26} ry={5} fill={sky} {...thin} />
          <rect
            x={12}
            y={30}
            width={40}
            height={22}
            rx={4}
            fill={road}
            {...thin}
          />
          <path
            d="M20 35v12M28 35v12M36 35v12M44 35v12"
            stroke={paper}
            strokeWidth={3}
            strokeLinecap="round"
          />
          <path
            d="M20 8c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12Z"
            fill={sky}
            {...thin}
          />
          <path
            d="M42 4c3 5 5 7 5 10a5 5 0 0 1-10 0c0-3 2-5 5-10Z"
            fill={sky}
            {...thin}
          />
        </>
      )}
      {category === 'PARKS' && (
        <>
          <rect
            x={41}
            y={30}
            width={6}
            height={26}
            rx={2}
            fill="#b07a4f"
            {...thin}
          />
          <circle cx={44} cy={22} r={14} fill={leaf} {...thin} />
          <rect
            x={6}
            y={32}
            width={30}
            height={5}
            rx={2}
            fill={amber}
            {...thin}
          />
          <rect
            x={6}
            y={41}
            width={30}
            height={5}
            rx={2}
            fill={amber}
            {...thin}
          />
          <path d="M10 46v10M32 46v10" {...thin} />
          <path d="M2 58h60" {...thin} />
        </>
      )}
      {category === 'OTHER' && (
        <>
          <rect x={29} y={40} width={6} height={20} fill={ink} />
          <path d="M32 4l22 22-22 22-22-22Z" fill={amber} {...thin} />
          <text
            x={32}
            y={33}
            textAnchor="middle"
            fontSize={20}
            fontWeight={800}
            fill={ink}
            fontFamily="inherit"
          >
            ?
          </text>
        </>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Status demo: an illustrated phone showing a report moving along      */
/* ------------------------------------------------------------------ */

const demoSteps = [
  'Reported',
  'Assigned to Roads team',
  'Work in progress',
  'Fixed: repair photo added',
  'You confirmed the fix',
];

export function StatusDemo() {
  const scope = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(motionQueries.ok, () => {
        const items = gsap.utils.toArray<HTMLElement>(
          '[data-demo-step]',
          scope.current,
        );
        const fill = scope.current?.querySelector('[data-demo-fill]');
        if (!fill) return;
        const tl = gsap.timeline({
          repeat: -1,
          repeatDelay: 1.6,
          paused: true,
        });
        tl.set(items, { attr: { 'data-state': 'next' } }).set(fill, {
          scaleY: 0,
        });
        items.forEach((item, index) => {
          tl.set(
            item,
            { attr: { 'data-state': 'done' } },
            index * 0.7 + 0.3,
          ).to(
            fill,
            {
              scaleY: index / (items.length - 1),
              duration: 0.5,
              ease: 'civiq.inOut',
            },
            index * 0.7 + 0.3,
          );
        });
        tl.to({}, { duration: 1.4 });
        ScrollTrigger.create({
          trigger: scope.current,
          start: 'top 85%',
          end: 'bottom top',
          onToggle: (self) => {
            if (self.isActive) tl.play();
            else tl.pause();
          },
        });
      });
    },
    { scope },
  );
  return (
    <div ref={scope} className="lp-demo" aria-hidden="true">
      <div className="lp-demo-phone">
        <div className="lp-demo-screen">
          <span className="lp-demo-notch" />
          <p className="lp-demo-ref">CQ-4F21 · Roads &amp; footpaths</p>
          <p className="lp-demo-title">Cracked footpath on Library Road</p>
          <ol className="lp-demo-steps">
            <span className="lp-demo-track" />
            <span className="lp-demo-fill" data-demo-fill />
            {demoSteps.map((step) => (
              <li key={step} data-demo-step data-state="done">
                <span className="lp-demo-dot" />
                {step}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
