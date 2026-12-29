'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CameraIcon,
  MapPinIcon,
  SquaresFourIcon,
  MagnifyingGlassIcon,
} from '@phosphor-icons/react';
import { useSlidingIndicator } from './motion/use-sliding-indicator';

export function WorkspaceNav() {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  const indicator = useSlidingIndicator(nav, '[aria-current="page"]', pathname);
  return (
    <nav ref={nav} className="workspace-nav seg" aria-label="Civiq workspace">
      <span ref={indicator} className="seg-indicator" aria-hidden="true" />
      {[
        { href: '/report', label: 'Report an issue', Icon: CameraIcon },
        { href: '/issues', label: 'Explore reports', Icon: MapPinIcon },
        { href: '/track', label: 'Track a report', Icon: MagnifyingGlassIcon },
        { href: '/dashboard', label: 'Dashboard', Icon: SquaresFourIcon },
      ].map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={
            pathname === href || pathname.startsWith(`${href}/`)
              ? 'page'
              : undefined
          }
        >
          <Icon size={18} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
