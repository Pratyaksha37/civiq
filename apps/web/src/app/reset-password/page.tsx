import type { Metadata } from 'next';
import { AccountFrame } from '@/components/account-frame';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = {
  title: 'Choose a new password',
  description: 'Set a new password for your Civiq account.',
  alternates: { canonical: '/reset-password' },
  robots: { index: false, follow: true },
};

export default function ResetPassword() {
  return (
    <AccountFrame>
      <AuthForm mode="reset" />
    </AccountFrame>
  );
}
