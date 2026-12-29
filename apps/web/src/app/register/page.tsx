import type { Metadata } from 'next';
import { AccountFrame } from '@/components/account-frame';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = {
  title: 'Create an account',
  description:
    'Create a free Civiq account to follow your reports and confirm repairs.',
  alternates: { canonical: '/register' },
  robots: { index: false, follow: true },
};

export default function Register() {
  return (
    <AccountFrame>
      <AuthForm mode="register" />
    </AccountFrame>
  );
}
