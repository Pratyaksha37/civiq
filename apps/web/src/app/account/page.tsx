import type { Metadata } from 'next';
import { AccountFrame } from '@/components/account-frame';
import { AccountPanel } from '@/components/account-panel';

export const metadata: Metadata = {
  title: 'Your account',
  description: 'Manage your Civiq account.',
  alternates: { canonical: '/account' },
  robots: { index: false, follow: true },
};

export default function Account() {
  return (
    <AccountFrame variant="account">
      <AccountPanel />
    </AccountFrame>
  );
}
