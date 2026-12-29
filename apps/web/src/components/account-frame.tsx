import {
  CameraIcon,
  MapPinIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react/ssr';
import { SiteHeader } from './site-chrome';
import { HeroIllustration } from './landing/illustrations';
import { PageMotion } from './motion/page-motion';

export function AccountFrame({
  children,
  variant = 'auth',
}: {
  children: React.ReactNode;
  variant?: 'auth' | 'account';
}) {
  return (
    <div className={`account-frame account-frame-${variant}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader account />
      <PageMotion>
        {variant === 'auth' ? (
          <main id="main" className="auth-shell container">
            <aside className="auth-story" aria-label="How Civiq works">
              <HeroIllustration className="auth-art" />
              <div className="auth-story-copy">
                <h2>Small reports make better streets.</h2>
                <ul className="story-process">
                  <li>
                    <CameraIcon size={18} aria-hidden="true" />
                    Report a problem in about a minute
                  </li>
                  <li>
                    <MapPinIcon size={18} aria-hidden="true" />
                    Follow it to the team responsible
                  </li>
                  <li>
                    <CheckCircleIcon size={18} aria-hidden="true" />
                    See the repair photo and confirm the fix
                  </li>
                </ul>
              </div>
            </aside>
            <div className="auth-content">{children}</div>
          </main>
        ) : (
          <main id="main" className="container account-main">
            {children}
          </main>
        )}
      </PageMotion>
      <footer className="account-footer container">
        <p>Small reports. Better places.</p>
        <span>
          <ShieldCheckIcon size={16} aria-hidden="true" /> Your details stay
          private.
        </span>
      </footer>
    </div>
  );
}
