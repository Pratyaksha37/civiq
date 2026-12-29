import type { Metadata } from 'next';
import { AccountFrame } from '@/components/account-frame';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = {
  title: 'Reset your password',
  description: 'Request a password reset link for your Civiq account.',
  alternates: { canonical: '/forgot-password' },
  robots: { index: false, follow: true },
};

export default function ForgotPassword() {
  return (
    <AccountFrame>
      <AuthForm mode="forgot" />
    </AccountFrame>
  );
}
