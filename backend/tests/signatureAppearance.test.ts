import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCenteredTextBaselines,
  DEFAULT_SIGNATURE_APPEARANCE,
  parseSignatureAppearance,
  resolveActualAppearanceType,
  signatureAppearanceSchema,
} from '../src/modules/signRequests/signatureAppearance';

test('image-and-text lines are centered vertically inside their region', () => {
  const baselines = calculateCenteredTextBaselines({
    regionY: 100,
    regionHeight: 80,
    padding: 2,
    fontSize: 10,
    lineCount: 3,
  });

  assert.deepEqual(baselines, [147, 135, 123]);
  const blockTop = baselines[0] + 10;
  const blockBottom = baselines[2];
  assert.equal((blockTop + blockBottom) / 2, 140);
  assert.equal(100 + 80 / 2, 140);
});

test('signature appearance uses safe image-and-text defaults', () => {
  assert.equal(DEFAULT_SIGNATURE_APPEARANCE.appearanceType, 'IMAGE_AND_TEXT');
  assert.equal(DEFAULT_SIGNATURE_APPEARANCE.useSignerImage, true);
  assert.equal(DEFAULT_SIGNATURE_APPEARANCE.useSeal, false);
  assert.equal(DEFAULT_SIGNATURE_APPEARANCE.layout, 'AUTO');
});

test('signature appearance accepts all supported types', () => {
  for (const appearanceType of ['TEXT_ONLY', 'IMAGE_ONLY', 'IMAGE_AND_TEXT', 'INVISIBLE'] as const) {
    assert.equal(parseSignatureAppearance({ appearanceType }).appearanceType, appearanceType);
  }
});

test('signature appearance rejects arbitrary template fields and overlong labels', () => {
  assert.throws(() => signatureAppearanceSchema.parse({ html: '<script />' }));
  assert.throws(() => signatureAppearanceSchema.parse({ customLabel: 'x'.repeat(121) }));
});

test('signature appearance falls back to text when an image is unavailable', () => {
  assert.equal(resolveActualAppearanceType('IMAGE_ONLY', false), 'TEXT_ONLY');
  assert.equal(resolveActualAppearanceType('IMAGE_AND_TEXT', false), 'TEXT_ONLY');
  assert.equal(resolveActualAppearanceType('INVISIBLE', false), 'INVISIBLE');
});
