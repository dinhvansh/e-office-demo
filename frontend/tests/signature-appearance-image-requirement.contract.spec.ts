import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('appearance is chosen before image input and no-image appearances can save immediately', () => {
  const modal = fs.readFileSync(
    path.join(process.cwd(), 'components/signature/SignatureModal.tsx'),
    'utf8',
  );

  expect(modal.indexOf('<SignatureAppearancePicker')).toBeLessThan(modal.indexOf('<Tabs value='));
  expect(modal).toContain("appearance.appearanceType !== 'TEXT_ONLY'");
  expect(modal).toContain("appearance.appearanceType !== 'INVISIBLE'");
  expect(modal).toContain('if (!requiresSignatureImage)');
  expect(modal).toContain('signatureData = TRANSPARENT_SIGNATURE_PLACEHOLDER');
  expect(modal).toContain('không cần vẽ, tải ảnh hoặc gõ tên');
});
