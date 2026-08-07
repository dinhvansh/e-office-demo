export type SigningFieldRequirement = 'OPTIONAL' | 'EXACTLY_ONE_SIGNATURE';

export function signingFieldRequirement(signingMethod?: string | null): SigningFieldRequirement {
  return signingMethod === 'USB_TOKEN_SIGN' || signingMethod === 'usb_token'
    ? 'EXACTLY_ONE_SIGNATURE'
    : 'OPTIONAL';
}
