import { redirect } from 'next/navigation';

/** Compatibility route for old bookmarks. Internal signing is owned by /internal-sign. */
export default async function LegacyInternalSigningRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/sign-requests/${id}/internal-sign`);
}
