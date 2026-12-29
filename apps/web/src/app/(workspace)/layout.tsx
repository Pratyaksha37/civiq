import { WorkspaceShell } from '@/components/workspace-shell';

/**
 * Shared shell for report, explore, track, dashboard, detail and privacy
 * pages. Living in a layout keeps the header and navigation mounted across
 * navigation, so the active-page indicator can glide between routes.
 */
export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
