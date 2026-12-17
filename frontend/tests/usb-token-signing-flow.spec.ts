import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  connectAgent,
  normalizeAgentLoopbackUrl,
  probeAgent,
  shouldPollSession,
  startBackgroundSigning,
  uiMessage,
  uiStateForSession,
} from '../lib/usb-token-signing-flow';

function findNativeSelects(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return findNativeSelects(target);
    if (!/\.(tsx|jsx)$/.test(entry.name)) return [];
    return /<(select|option)\b/.test(fs.readFileSync(target, 'utf8')) ? [target] : [];
  });
}

test('all application dropdowns use the shared Select component', () => {
  const sourceRoots = [
    path.join(process.cwd(), 'app'),
    path.join(process.cwd(), 'components'),
  ];

  expect(sourceRoots.flatMap(findNativeSelects)).toEqual([]);
});

test('USB signing states stop polling at every terminal or explicit-retry state', () => {
  for (const status of ['imported', 'failed', 'validation_failed', 'cancelled', 'expired'])
    expect(shouldPollSession(status)).toBe(false);
  expect(shouldPollSession('activated')).toBe(true);
  expect(shouldPollSession('result_received')).toBe(true);
  expect(shouldPollSession('issued', 'PIN_CANCELLED')).toBe(false);
});

test('backend session states map to explicit user progress', () => {
  expect(uiMessage('LOADING_SESSION')).toContain('Đang đồng bộ');
  expect(uiStateForSession('issued')).toBe('WAITING_FOR_AGENT');
  expect(uiStateForSession('activated')).toBe('WAITING_FOR_PIN');
  expect(uiStateForSession('uploading')).toBe('SIGNING');
  expect(uiStateForSession('result_received')).toBe('RESULT_RECEIVED');
  expect(uiStateForSession('imported')).toBe('COMPLETED');
  expect(uiStateForSession('validation_failed')).toBe('FAILED');
  expect(uiMessage('WAITING_FOR_PIN')).toContain('PIN');
  expect(uiMessage('STARTING_BACKGROUND_SIGNING')).toContain('USB Token');
  expect(uiMessage('NEEDS_USER_ATTENTION')).toContain('Agent');
});

test('runtime USB screen exposes one-click signing without a method selector', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'components/signing/UsbTokenSigningPanel.tsx'), 'utf8');
  expect(source).not.toMatch(/<select|type=["']radio["']/);
  expect(source).toContain('Yêu cầu ký số bằng USB Token');
  expect(source).toContain('startBackgroundSigning');
  expect(source).toContain('flowLock.current || completed.current');
  expect(source).toContain('Tiến trình ký số USB Token');
  expect(source).toContain('PIN và ký');
  expect(source).toContain('progressActive');
  expect(source).toContain('SUCCESS_POPUP_DURATION_MS = 1500');
  expect(source).toContain("useState<UsbSigningUiState>('LOADING_SESSION')");
  expect(source).not.toContain('sessionStorage');
  expect(source).not.toContain('flowdocker-eoffice-sign://start');
  expect(source).toContain('Thử hoàn tất lại');
  expect(source).toContain("session?.status === 'validation_failed'");
  expect(source).toContain('website có thể chưa được cấp quyền');
  expect(source).toContain('Web Origin được phép');
  expect(source).toContain('setConnectionOrigin(window.location.origin)');
});

test('the signer chooses a structured appearance at signing time and media remains server-owned', () => {
  const editor = fs.readFileSync(path.join(process.cwd(), 'app/(dashboard)/sign-requests/[id]/editor/page.tsx'), 'utf8');
  const signingPage = fs.readFileSync(path.join(process.cwd(), 'app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx'), 'utf8');
  const profile = fs.readFileSync(path.join(process.cwd(), 'app/(dashboard)/profile/page.tsx'), 'utf8');
  const usbPanel = fs.readFileSync(path.join(process.cwd(), 'components/signing/UsbTokenSigningPanel.tsx'), 'utf8');
  const picker = fs.readFileSync(path.join(process.cwd(), 'components/signing/SignatureAppearancePicker.tsx'), 'utf8');

  for (const type of ['TEXT_ONLY', 'IMAGE_ONLY', 'IMAGE_AND_TEXT', 'INVISIBLE'])
    expect(picker).toContain(type);
  for (const layout of ['AUTO', 'LEFT_IMAGE_RIGHT_TEXT', 'TOP_IMAGE_BOTTOM_TEXT'])
    expect(picker).toContain(layout);
  expect(picker).not.toContain('<select');
  expect(picker).toContain('<SelectTrigger');
  expect(picker).toContain('checked={value[key]}');
  expect(editor).not.toContain('SignatureAppearanceEditor');
  expect(signingPage).toContain('<SignatureModal');
  expect(signingPage).toContain('appearance={appearance}');
  expect(signingPage).toContain('appearance,');
  expect(editor.replace(/\s+/g, ' ')).toContain('Người ký sẽ chọn mẫu và cách hiển thị chữ ký khi thực hiện ký');
  expect(signingPage).toContain('Xác nhận ký');
  expect(profile).toContain('/users/profile/signature');
  expect(profile).toContain('/users/profile/seal');
  expect(profile).toContain("['image/png', 'image/jpeg']");
  expect(usbPanel).toContain('body: JSON.stringify({ appearance })');
  expect(usbPanel).toContain('Tiếp tục ký');
  expect(usbPanel).toContain('Vẽ hoặc thay chữ ký tay');
  expect(usbPanel).toContain("/users/profile/signature");
  expect(usbPanel).not.toMatch(/signature_image_data|rawHtml|filePath/);
});

test('Agent-ready flow probes and starts through loopback with session reference only', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = (async (input: URL | RequestInfo, init?: RequestInit) => {
    requests.push({ url: String(input), init });
    if (String(input).endsWith('/health'))
      return new Response(JSON.stringify({ status: 'ready', protocol_version: '1' }), { status: 200 });
    return new Response(JSON.stringify({ status: 'accepted' }), { status: 202 });
  }) as typeof fetch;
  const base = normalizeAgentLoopbackUrl();
  expect(await probeAgent(fetcher, base)).toBe(true);
  expect((await startBackgroundSigning(fetcher, base, 'cm12345678901234567890')).status).toBe('accepted');
  expect(requests).toHaveLength(2);
  expect(requests[1].url).toBe('http://127.0.0.1:17873/signing-sessions/start');
  expect(JSON.parse(String(requests[1].init?.body))).toEqual({ sessionId: 'cm12345678901234567890' });
  expect(String(requests[1].init?.body)).not.toMatch(/jwt|activation|pin|pdf|path|certificate/i);
});

test('ready Agent never opens custom URI; unavailable Agent opens once then automatically reprobes', async () => {
  let opens = 0;
  let probes = 0;
  const ready = await connectAgent({
    probe: async () => { probes += 1; return true; },
    open: () => { opens += 1; },
    wait: async () => undefined,
    reprobeAttempts: 3,
  });
  expect(ready).toEqual({ ready: true, opened: false });
  expect(opens).toBe(0);
  expect(probes).toBe(1);

  probes = 0;
  const recovered = await connectAgent({
    probe: async () => { probes += 1; return probes === 3; },
    open: () => { opens += 1; },
    wait: async () => undefined,
    reprobeAttempts: 4,
  });
  expect(recovered).toEqual({ ready: true, opened: true });
  expect(opens).toBe(1);
  expect(probes).toBe(3);
});

test('Agent loopback configuration cannot be redirected away from fixed loopback', () => {
  expect(normalizeAgentLoopbackUrl('http://127.0.0.1:17873')).toBe('http://127.0.0.1:17873');
  expect(() => normalizeAgentLoopbackUrl('http://localhost:17873')).toThrow();
  expect(() => normalizeAgentLoopbackUrl('https://attacker.example')).toThrow();
});
