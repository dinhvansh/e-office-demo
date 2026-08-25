import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('internal electronic signing previews the selected structured appearance on the PDF', () => {
  const page = fs.readFileSync(
    path.join(process.cwd(), 'app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx'),
    'utf8',
  );
  const viewer = fs.readFileSync(
    path.join(process.cwd(), 'components/pdf/PDFSigningViewer.tsx'),
    'utf8',
  );
  const stamp = fs.readFileSync(
    path.join(process.cwd(), 'components/signing/SignatureAppearanceStamp.tsx'),
    'utf8',
  );
  const modal = fs.readFileSync(
    path.join(process.cwd(), 'components/signature/SignatureModal.tsx'),
    'utf8',
  );

  expect(page).toContain('signatureAppearance={appearance}');
  expect(page).toContain('signatureSignerName=');
  expect(page).toContain('signatureSignerPosition={mySigner.position}');
  expect(viewer).toContain('<SignatureAppearanceStamp');
  expect(viewer).toContain('signatureImageSrc={fieldValues[field.id]}');
  expect(viewer).toContain('autoVertical={boxPx.height > boxPx.width}');
  expect(stamp).toContain('data-signature-appearance={config.appearanceType}');
  expect(stamp).toContain("compact ? 'gap-0 p-0'");
  expect(stamp).toContain("compact ? 'whitespace-normal break-words' : 'truncate'");
  expect(stamp).toContain("compact ? 'h-full w-[42%] shrink-0'");
  expect(stamp).toContain('flex flex-col justify-center overflow-hidden');
  expect(stamp).toContain("config.showPosition && (signerPosition || showPlaceholderValues)");
  expect(stamp).toContain("config.showSigningTime ?");
  expect(modal).toContain('normalizeSignatureImageDataUrl(selectedSignaturePreview)');
  expect(modal).toContain('normalizeSignatureImageDataUrl(signatureData)');
});
