import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('public signer completion follows Runtime V2 and artifact readiness', () => {
  const page = fs.readFileSync(path.join(process.cwd(), 'app/sign/[token]/page.tsx'), 'utf8');
  const thankYou = fs.readFileSync(path.join(process.cwd(), 'components/signing/ThankYouPage.tsx'), 'utf8');

  expect(page).toContain("artifact_status: 'waiting_workflow' | 'generating' | 'ready'");
  expect(page).toContain("const canDownload = data.completion?.artifact_ready === true");
  expect(page).toContain('onDownload={canDownload ? async () =>');
  expect(page).toContain("data.completion?.artifact_status !== 'generating'");
  expect(page).toContain('window.setInterval(() => void fetchSigningData(), 3000)');
  expect(thankYou).toContain("completionState === 'waiting_workflow'");
  expect(thankYou).toContain('Quy trình đang tiếp tục');
  expect(thankYou).toContain('Người xử lý tiếp theo');
  expect(thankYou).toContain('Nút tải sẽ xuất hiện khi bản PDF cuối đã được tạo và xác minh.');
});

test('signing controllers use the shared client IP resolver and external audit identity', () => {
  const publicController = fs.readFileSync(path.join(process.cwd(), '../backend/src/modules/public/publicSign.controller.ts'), 'utf8');
  const internalController = fs.readFileSync(path.join(process.cwd(), '../backend/src/modules/signRequests/signRequests.controller.ts'), 'utf8');
  const command = fs.readFileSync(path.join(process.cwd(), '../backend/src/modules/public/publicSigningCommand.service.ts'), 'utf8');

  expect(publicController).toContain('ipAddress: getClientIp(req)');
  expect(internalController).toContain('getClientIp(req)');
  expect(command).toContain('event: "sign.external_signed"');
  expect(command).toContain('actor_type: "external_signer"');
  expect(command).toContain('actor_email: signer.email');
});

test('sign-request detail exposes copy and resend actions without embedding signing tokens', () => {
  const detail = fs.readFileSync(path.join(process.cwd(), 'app/(dashboard)/sign-requests/[id]/page.tsx'), 'utf8');
  expect(detail).toContain('Link ký bên ngoài');
  expect(detail).toContain('/sign-link`');
  expect(detail).toContain('/resend-invite`');
  expect(detail).toContain('navigator.clipboard.writeText(result.sign_url)');
  expect(detail).not.toContain('signing_token');
});
