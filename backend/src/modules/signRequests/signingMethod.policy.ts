export type SigningMethodParticipant = {
  is_internal: boolean;
  signing_order: number | null;
  signing_method?: string | null;
};

export type SigningMethodDecision =
  | { allowed: true }
  | { allowed: false; code: string; message: string };

export function requestSigningMethod(signers: SigningMethodParticipant[]): "usb_token" | "electronic" | "mixed" | null {
  const hasUsbToken = signers.some((signer) => signer.signing_method === "usb_token");
  const hasElectronic = signers.some((signer) => signer.signing_method === "electronic");
  if (hasUsbToken && hasElectronic) return "mixed";
  if (hasUsbToken) return "usb_token";
  if (hasElectronic) return "electronic";
  return null;
}

export function canUseUsbTokenForRequest(
  workflowType: string | null,
  signers: SigningMethodParticipant[],
): SigningMethodDecision {
  void signers;
  if (workflowType !== "sequential") {
    return { allowed: false, code: "USB_TOKEN_REQUIRES_SEQUENTIAL", message: "USB Token signing requires a sequential workflow" };
  }
  return { allowed: true };
}

export function canUseElectronicSigningForRequest(signers: SigningMethodParticipant[]): SigningMethodDecision {
  void signers;
  // Kept for callers during the PR3 transition. The binding is enforced per
  // signer snapshot, not by the methods used by other workflow steps.
  return { allowed: true };
}

export function signerSigningMethod(method?: string | null): "electronic" | "usb_token" {
  return method === "usb_token" ? "usb_token" : "electronic";
}
