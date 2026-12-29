import type { Metadata } from 'next';
import { IssueList } from '@/components/issue-list';
export const metadata: Metadata = {
  title: 'Explore public reports',
  description:
    'Browse local issues reported by residents, filter by category, status and ward, and see the progress on each repair.',
  alternates: { canonical: '/issues' },
};

export default function Issues() {
  return <IssueList />;
}
