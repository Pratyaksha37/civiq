import type { Metadata } from 'next';
import { categories } from '@civiq/shared';
import { ReportForm } from '@/components/report-form';
export const metadata: Metadata = {
  title: 'Report an issue',
  description:
    'Report a pothole, broken streetlight, overflowing bin or other public issue in about a minute. No account needed.',
  alternates: { canonical: '/report' },
};

export default async function Report({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // Category cards on the home page link here with ?category=, so the choice
  // the resident already made carries into the form.
  const requested = (await searchParams).category;
  const category = categories.find((c) => c === requested);
  return <ReportForm {...(category ? { initialCategory: category } : {})} />;
}
