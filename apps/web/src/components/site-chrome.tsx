import Link from 'next/link';
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  ListIcon,
} from '@phosphor-icons/react/ssr';

export function Brand() {
  return (
    <Link className="wordmark" href="/" aria-label="Civiq home">
      civiq
      <span className="brand-dot" aria-hidden="true" />
    </Link>
  );
}

export function SiteHeader({ account = false }: { account?: boolean }) {
  if (account) {
    return (
      <header className="site-header container">
        <Brand />
        <Link className="back-home" href="/">
          <ArrowLeftIcon size={17} aria-hidden="true" /> Back to home
        </Link>
      </header>
    );
  }
  return (
    <div className="site-header-bar">
      <header className="site-header container">
        <Brand />
        <nav aria-label="Main navigation">
          <Link className="nav-link" href="/issues">
            Explore reports
          </Link>
          <Link className="nav-link" href="/track">
            Track a report
          </Link>
          <Link className="nav-link" href="/dashboard">
            Dashboard
          </Link>
          <Link className="nav-link nav-link-strong" href="/sign-in">
            Sign in
          </Link>
          {/* Phones: the same destinations behind a menu, so nothing is lost
              when the inline links no longer fit. Works without JavaScript. */}
          <details className="mobile-menu">
            <summary>
              <ListIcon size={20} aria-hidden="true" />
              Menu
            </summary>
            <div className="mobile-menu-panel">
              <Link href="/issues">Explore reports</Link>
              <Link href="/track">Track a report</Link>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/sign-in">Sign in</Link>
            </div>
          </details>
          <Link className="button button-small button-lime" href="/report">
            <span>
              Report<span className="nav-long"> an issue</span>
            </span>
            <ArrowUpRightIcon size={18} aria-hidden="true" />
          </Link>
        </nav>
      </header>
    </div>
  );
}

const footerLinks = [
  {
    heading: 'Residents',
    links: [
      { href: '/report', label: 'Report an issue' },
      { href: '/track', label: 'Track a report' },
      { href: '/issues', label: 'Explore reports' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { href: '/sign-in', label: 'Sign in' },
      { href: '/register', label: 'Create an account' },
      { href: '/dashboard', label: 'Dashboard' },
    ],
  },
  {
    heading: 'About',
    links: [{ href: '/privacy', label: 'Privacy & reporting guidance' }],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer container">
      <div className="site-footer-brand">
        <Brand />
        <p>Small reports. Better places.</p>
        <p className="site-footer-note">
          Not an emergency service. For danger to life, call your local
          emergency number.
        </p>
      </div>
      <nav className="site-footer-links" aria-label="Footer">
        {footerLinks.map(({ heading, links }) => (
          <div key={heading}>
            <h2>{heading}</h2>
            <ul>
              {links.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href}>{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </footer>
  );
}
