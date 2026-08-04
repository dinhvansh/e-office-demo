export type SignerIdentityInput = {
  user_id?: number | null;
  email?: string | null;
  is_internal?: boolean | null;
};

export function normalizeSignerEmail(email: string | null | undefined): string {
  return (email || '').trim().toLowerCase();
}

/** Internal and external signers remain distinct even with the same email. */
export function signerIdentityKey(input: SignerIdentityInput): string {
  if (input.is_internal && input.user_id != null) return `internal:user:${input.user_id}`;
  return `${input.is_internal ? 'internal' : 'external'}:email:${normalizeSignerEmail(input.email)}`;
}

export type LegacySignerCandidate = {
  id: number;
  user_id?: number | null;
  is_internal?: boolean | null;
  signing_method?: string | null;
  status?: string | null;
  signed_at?: Date | null;
  signature_data?: string | null;
  signing_token?: string | null;
  otp_verified_at?: Date | null;
  usb_token_signing_sessions?: Array<{ id: string }>;
};

/** Only an untouched draft row can be removed as a stale duplicate. */
export function isSafeToRemoveLegacySigner(signer: LegacySignerCandidate): boolean {
  const status = (signer.status || 'draft').toLowerCase();
  return (status === 'draft' || status === 'pending') && !signer.signed_at && !signer.signature_data &&
    !signer.signing_token && !signer.otp_verified_at && (signer.usb_token_signing_sessions?.length || 0) === 0;
}

export function findStaleManualDuplicateIds(signers: LegacySignerCandidate[]): number[] {
  const byUser = new Map<number, LegacySignerCandidate[]>();
  for (const signer of signers) {
    if (!signer.is_internal || signer.user_id == null) continue;
    const group = byUser.get(signer.user_id) || [];
    group.push(signer);
    byUser.set(signer.user_id, group);
  }
  return [...byUser.values()].flatMap((group) => group.some((s) => !!s.signing_method)
    ? group.filter((s) => !s.signing_method && isSafeToRemoveLegacySigner(s)).map((s) => s.id)
    : []);
}
