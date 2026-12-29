import type { Metadata } from 'next';
import { Dashboard } from '@/components/dashboard';
export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Staff and resident dashboard for Civiq reports.',
  alternates: { canonical: '/dashboard' },
  robots: { index: false, follow: true },
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { tab } = await searchParams;
  return (
    <Dashboard {...(typeof tab === 'string' ? { initialTab: tab } : {})} />
  );
}
