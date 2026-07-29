import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  shouldPollSession,
  uiMessage,
  uiStateForSession,
} from '../lib/usb-token-signing-flow';

test('USB signing states stop polling at every terminal state', () => {
  for (const status of ['imported', 'failed', 'cancelled', 'expired']) {
    expect(shouldPollSession(status)).toBe(false);
  }
  expect(shouldPollSession('activated')).toBe(true);
  expect(shouldPollSession('result_received')).toBe(true);
  expect(shouldPollSession('issued', 'PIN_CANCELLED')).toBe(false);
});

test('backend session states map to explicit user progress', () => {
  expect(uiStateForSession('issued')).toBe('WAITING_FOR_AGENT');
  expect(uiStateForSession('activated')).toBe('WAITING_FOR_PIN');
  expect(uiStateForSession('uploading')).toBe('SIGNING');
  expect(uiStateForSession('result_received')).toBe('RESULT_RECEIVED');
  expect(uiStateForSession('imported')).toBe('COMPLETED');
  expect(uiMessage('WAITING_FOR_PIN')).toContain('PIN');
});

test('runtime USB screen exposes one-click signing without a method selector', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'components/signing/UsbTokenSigningPanel.tsx'), 'utf8');
  expect(source).not.toMatch(/<select|type=["']radio["']/);
  expect(source).toContain('Yêu cầu ký số bằng USB Token');
  expect(source).toContain('openSigningSession(result.session, token)');
  expect(source).toContain('if (flowLock.current) return');
  expect(source).not.toContain('sessionStorage');
  expect(source).not.toContain('Mở FlowDocker Agent</Button>');
});
