import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('internal signing stages the signature before the final workflow confirmation', () => {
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
  expect(page).toContain('confirmLabel="Lưu chữ ký"');
  expect(page).toContain('manageSignatureExternally={signingMethod === \'electronic\'}');
  expect(page).toContain("if (field.type === 'signature') setAppearanceOpen(true)");
  expect(page).toContain('for (const field of signatureFields) nextSignatures[field.id] = signature');
  expect(page).toContain('<Dialog open={finalConfirmOpen}');
  expect(page).toContain('void handleSubmit(fieldSignatures, selectedSignatureType)');
  expect(page).toContain('Xác nhận và hoàn tất');
  expect(page).toContain('setSigningTransition(true)');
  expect(page).toContain("router.replace('/my-tasks')");
  expect(page).toContain('Đang hoàn tất chữ ký');
  expect(page).not.toContain('await fetchSigningData(true)');
  expect(page).toContain('signerCompleted && !hasSignedFile');
  expect(page).toContain('Đang tạo bản PDF đã ký');
  expect(page).toContain('awaitingSignedArtifact ? 2000 : 10000');
  expect(page).toContain("signerStatus !== 'signed' && signerStatus !== 'completed'");
  expect(page).toContain('onFieldClear={handleClearField}');
  expect(page).not.toContain('<Dialog open={appearanceOpen}');
  expect(modal).toContain('<SignatureAppearancePicker');
  expect(modal).toContain('signatureImageSrc={normalizedAppearancePreview || selectedSignaturePreview || null}');
});
