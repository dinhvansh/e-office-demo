import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { normalizeSignatureImageBytes } from '../src/modules/signRequests/signatureImage';

test('signature image normalization removes asymmetric transparent canvas padding', async () => {
  const source = await sharp({
    create: {
      width: 400,
      height: 180,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{
      input: {
        create: {
          width: 180,
          height: 42,
          channels: 4,
          background: { r: 20, g: 20, b: 20, alpha: 1 },
        },
      },
      left: 70,
      top: 28,
    }])
    .png()
    .toBuffer();

  const normalized = await normalizeSignatureImageBytes(source);
  const metadata = await sharp(normalized).metadata();

  assert.ok(metadata.width && metadata.width < 230);
  assert.ok(metadata.height && metadata.height < 90);
  assert.equal(metadata.hasAlpha, true);
});
