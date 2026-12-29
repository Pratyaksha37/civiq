import type { Metadata } from 'next';
import { IssueDetail } from '@/components/issue-detail';
import { publicIdSchema } from '@civiq/shared';
import { notFound } from 'next/navigation';
export async function generateMetadata({
  params,
}: {
  params: Promise<{ publicId: string }>;
}): Promise<Metadata> {
  const { publicId } = await params;
  return {
    title: `Public report ${publicId}`,
    description:
      'Progress, public updates and repair evidence for a report made on Civiq.',
    alternates: { canonical: `/issues/${publicId}` },
  };
}

export default async function ReportDetail({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const { publicId } = await params;
  if (!publicIdSchema.safeParse(publicId).success) notFound();
  return <IssueDetail publicId={publicId} />;
}
