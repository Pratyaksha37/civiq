import type { Metadata } from 'next';
import { AccountFrame } from '@/components/account-frame';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to follow your reports and confirm repairs.',
  alternates: { canonical: '/sign-in' },
  robots: { index: false, follow: true },
};

export default function SignIn() {
  return (
    <AccountFrame>
      <AuthForm mode="login" />
    </AccountFrame>
  );
}
