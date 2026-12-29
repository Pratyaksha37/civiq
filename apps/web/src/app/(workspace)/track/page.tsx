import type { Metadata } from 'next';
import { TrackForm } from '@/components/track-form';
export const metadata: Metadata = {
  title: 'Track a report',
  description:
    'Check the progress of a report with its reference and private tracking key.',
  alternates: { canonical: '/track' },
  robots: { index: false, follow: true },
};

export default function Track() {
  return <TrackForm />;
}
