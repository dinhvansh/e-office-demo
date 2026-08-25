import sharp from 'sharp';

const SIGNATURE_TRIM_THRESHOLD = 10;
const SIGNATURE_PADDING_RATIO = 0.04;

export async function normalizeSignatureImageBytes(input: Buffer): Promise<Buffer> {
  const metadata = await sharp(input).metadata();
  const background = metadata.hasAlpha
    ? { r: 0, g: 0, b: 0, alpha: 0 }
    : { r: 255, g: 255, b: 255, alpha: 1 };
  const trimmed = await sharp(input)
    .trim({ background, threshold: SIGNATURE_TRIM_THRESHOLD })
    .png()
    .toBuffer({ resolveWithObject: true });
  const padding = Math.max(
    2,
    Math.ceil(Math.max(trimmed.info.width, trimmed.info.height) * SIGNATURE_PADDING_RATIO),
  );

  return sharp(trimmed.data)
    .extend({
      top: padding,
      right: padding,
      bottom: padding,
      left: padding,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
}
