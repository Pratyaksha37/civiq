import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRightIcon } from '@phosphor-icons/react/ssr';
import { categories, categoryLabels } from '@civiq/shared';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';
import { ServiceStatus } from '@/components/service-status';
import { PublicReportPreview } from '@/components/public-report-preview';
import { LandingMotion } from '@/components/landing/landing-motion';
import {
  CategoryGlyph,
  HeroIllustration,
  StatusDemo,
  StepIllustration,
} from '@/components/landing/illustrations';
import './landing.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { absolute: 'Civiq | Report local issues and see them fixed' },
  description:
    'Report potholes, broken streetlights, waste and other local issues in about a minute. Follow every step of the repair and confirm the fix yourself.',
  alternates: { canonical: '/' },
};

const categoryDescriptions: Record<(typeof categories)[number], string> = {
  ROADS: 'Potholes, broken kerbs, damaged footpaths',
  WASTE: 'Overflowing bins, dumped rubbish, litter',
  STREETLIGHTS: 'Lights that are out or flickering',
  WATER: 'Blocked drains, leaks, flooding',
  PARKS: 'Broken benches, play areas, paths',
  OTHER: 'Anything else in a public space',
};

const steps = [
  {
    art: 'report',
    title: 'Report it',
    body: 'Add a photo, drop a pin and say what’s wrong. It takes about a minute, and you don’t need an account.',
  },
  {
    art: 'route',
    title: 'We route it',
    body: 'Your report goes straight to the team responsible for that street, and every hand-off is recorded.',
  },
  {
    art: 'confirm',
    title: 'You confirm the fix',
    body: 'The crew adds a photo of the repair. You compare before and after, then confirm it or reopen it.',
  },
] as const;

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <LandingMotion>
        <main id="main">
          <div className="container">
            <section className="lp-hero" aria-labelledby="intro-title">
              <div className="lp-hero-copy">
                <h1 id="intro-title">Spotted a problem on your street?</h1>
                <p className="lp-lead">
                  Report potholes, broken lights, dumped rubbish and more. Civiq
                  sends it to the team responsible and shows you every step
                  until it’s fixed.
                </p>
                <div className="lp-hero-actions">
                  <Link className="button button-primary" href="/report">
                    Report an issue
                  </Link>
                  <Link className="button lp-button-ghost" href="/track">
                    Track a report
                  </Link>
                </div>
                <p className="lp-hero-note">
                  Free · No account needed · Your details stay private
                </p>
              </div>
              <HeroIllustration className="lp-hero-art" />
            </section>
          </div>

          <section
            className="lp-statement container"
            aria-labelledby="statement-title"
            data-reveal
          >
            <h2 id="statement-title">Small reports. Better streets.</h2>
            <p>
              Every fixed pothole and working streetlight started with someone
              who stopped to report it.
            </p>
          </section>

          <section
            id="how-it-works"
            className="lp-band"
            aria-labelledby="process-title"
          >
            <div className="container">
              <div className="lp-center-head" data-reveal>
                <span className="lp-label">How it works</span>
                <h2 id="process-title">Three steps to a fixed street</h2>
              </div>
              <ol className="lp-steps" data-stagger>
                {steps.map(({ art, title, body }, index) => (
                  <li key={art} className="lp-step">
                    <div className="lp-step-art">
                      <StepIllustration step={art} />
                    </div>
                    <div className="lp-step-copy">
                      <span className="lp-step-number">{index + 1}</span>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="lp-center-action" data-reveal>
                <Link className="button button-dark" href="/report">
                  Report an issue
                </Link>
              </div>
            </div>
          </section>

          <section
            className="lp-status container"
            aria-labelledby="status-title"
          >
            <div className="lp-status-copy" data-reveal>
              <span className="lp-label">Always in the loop</span>
              <h2 id="status-title">Know exactly where your report is.</h2>
              <p>
                Every report shows its status and which team has it. A crew
                can’t mark it fixed without adding a repair photo, and only you
                can confirm the job is done.
              </p>
              <Link className="lp-inline-link" href="/track">
                Track a report <ArrowRightIcon size={16} aria-hidden="true" />
              </Link>
            </div>
            <StatusDemo />
          </section>

          <section
            id="what-to-report"
            className="lp-band"
            aria-labelledby="categories-title"
          >
            <div className="container">
              <div className="lp-center-head" data-reveal>
                <span className="lp-label">What you can report</span>
                <h2 id="categories-title">
                  If it’s public and broken, report it.
                </h2>
              </div>
              <ul className="lp-categories" data-stagger>
                {categories.map((category) => (
                  <li key={category}>
                    <Link
                      className="lp-category"
                      href={`/report?category=${category}`}
                    >
                      <CategoryGlyph category={category} />
                      <span className="lp-category-text">
                        <strong>{categoryLabels[category]}</strong>
                        <span>{categoryDescriptions[category]}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <div data-reveal>
            <Suspense
              fallback={
                <section className="public-preview container">
                  <h2>From your community</h2>
                  <p>Loading recent public reports…</p>
                </section>
              }
            >
              <PublicReportPreview />
            </Suspense>
          </div>

          <section className="lp-cta container" aria-labelledby="cta-title">
            <div className="lp-cta-inner" data-reveal>
              <h2 id="cta-title">Seen something that needs fixing?</h2>
              <p>It takes about a minute, and you can report as a guest.</p>
              <div className="lp-cta-actions">
                <Link className="button button-dark" href="/report">
                  Report an issue
                </Link>
                <Link className="button button-outline" href="/issues">
                  Explore reports
                </Link>
              </div>
            </div>
          </section>
        </main>
      </LandingMotion>
      <SiteFooter />
      <Suspense fallback={null}>
        <ServiceStatus />
      </Suspense>
    </>
  );
}
