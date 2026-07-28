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
  if (["electronic", "mixed"].includes(requestSigningMethod(signers) || "")) {
    return { allowed: false, code: "SIGNING_METHOD_LOCKED", message: "This request is already using electronic signing" };
  }
  if (workflowType !== "sequential") {
    return { allowed: false, code: "USB_TOKEN_REQUIRES_SEQUENTIAL", message: "USB Token signing requires a sequential workflow" };
  }
  if (signers.some((signer) => !signer.is_internal)) {
    return { allowed: false, code: "USB_TOKEN_INTERNAL_SIGNERS_ONLY", message: "USB Token signing requires all signers to be internal users" };
  }
  const orders = signers.map((signer) => signer.signing_order);
  if (orders.some((order) => !Number.isInteger(order) || Number(order) <= 0) || new Set(orders).size !== orders.length) {
    return { allowed: false, code: "USB_TOKEN_UNIQUE_ORDER_REQUIRED", message: "USB Token signers must have unique sequential signing orders" };
  }
  return { allowed: true };
}

export function canUseElectronicSigningForRequest(signers: SigningMethodParticipant[]): SigningMethodDecision {
  if (["usb_token", "mixed"].includes(requestSigningMethod(signers) || "")) {
    return { allowed: false, code: "SIGNING_METHOD_LOCKED", message: "This request is already using USB Token signing" };
  }
  return { allowed: true };
}
