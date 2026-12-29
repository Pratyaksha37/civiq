import Link from 'next/link';
import { Brand } from './site-chrome';
import { WorkspaceNav } from './workspace-nav';
import { PageMotion } from './motion/page-motion';

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="site-header-bar">
        <header className="site-header container">
          <Brand />
          <Link className="back-home" href="/account">
            Your account
          </Link>
        </header>
      </div>
      <div className="workspace container">
        <WorkspaceNav />
        <main id="main" className="workspace-main">
          <PageMotion>{children}</PageMotion>
        </main>
      </div>
      <footer className="account-footer container">
        <p>Civiq. Small reports. Better places.</p>
        <Link href="/privacy">Privacy & reporting guidance</Link>
      </footer>
    </>
  );
}
