import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('internal signing combines signature creation and appearance confirmation', () => {
  const page = fs.readFileSync(
    path.join(process.cwd(), 'app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx'),
    'utf8',
  );
  const modal = fs.readFileSync(
    path.join(process.cwd(), 'components/signature/SignatureModal.tsx'),
    'utf8',
  );

  expect(page).toContain('<SignatureModal');
  expect(page).toContain("title={user?.signature_image_url ? 'Xác nhận chữ ký và cách hiển thị' : 'Tạo chữ ký và chọn cách hiển thị'}");
  expect(page).toContain('appearance={appearance}');
  expect(page).toContain('confirmLabel="Xác nhận và ký"');
  expect(page).toContain('manageSignatureExternally={signingMethod === \'electronic\'}');
  expect(page).toContain("if (field.type === 'signature') setAppearanceOpen(true)");
  expect(page).toContain('for (const field of signatureFields) nextSignatures[field.id] = signature');
  expect(page).not.toContain('<Dialog open={appearanceOpen}');
  expect(modal).toContain('<SignatureAppearancePicker');
  expect(modal).toContain('signatureImageSrc={selectedSignaturePreview || null}');
});
