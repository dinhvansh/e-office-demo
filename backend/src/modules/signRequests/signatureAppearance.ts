import { z } from 'zod';

export const signatureAppearanceSchema = z.object({
  appearanceType: z.enum(['TEXT_ONLY', 'IMAGE_ONLY', 'IMAGE_AND_TEXT', 'INVISIBLE']).default('IMAGE_AND_TEXT'),
  useSignerImage: z.boolean().default(true),
  useSeal: z.boolean().default(false),
  showSignerName: z.boolean().default(true),
  showPosition: z.boolean().default(true),
  showSigningTime: z.boolean().default(true),
  showIssuer: z.boolean().default(true),
  customLabel: z.string().trim().max(120).nullable().default(null),
  layout: z.enum(['AUTO', 'LEFT_IMAGE_RIGHT_TEXT', 'TOP_IMAGE_BOTTOM_TEXT']).default('AUTO'),
}).strict();

export type SignatureAppearanceConfig = z.infer<typeof signatureAppearanceSchema>;
export const DEFAULT_SIGNATURE_APPEARANCE = signatureAppearanceSchema.parse({});

export function parseSignatureAppearance(value: unknown): SignatureAppearanceConfig {
  return signatureAppearanceSchema.parse(value ?? {});
}

export function resolveActualAppearanceType(
  requested: SignatureAppearanceConfig['appearanceType'],
  hasImage: boolean,
): SignatureAppearanceConfig['appearanceType'] {
  if (requested === 'INVISIBLE' || requested === 'TEXT_ONLY') return requested;
  return hasImage ? requested : 'TEXT_ONLY';
}
