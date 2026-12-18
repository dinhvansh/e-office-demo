import { notFound } from 'next/navigation';
import { ApplicationsPage } from '@/features/applications';

export const dynamic = 'force-dynamic';

export default function Page() {
  // The catalog is an opt-in surface in every environment. Playwright and
  // local rehearsals explicitly set APPLICATIONS_ENABLED=true on the server.
  if (process.env.APPLICATIONS_ENABLED !== 'true') notFound();
  return <ApplicationsPage />;
}
