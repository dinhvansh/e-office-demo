import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';

import { settingsRepository } from '../src/modules/settings/settings.repository';
import { settingsService } from '../src/modules/settings/settings.service';

const originals = {
  getSetting: settingsRepository.getSetting,
  getAllSettings: settingsRepository.getAllSettings,
  upsertSetting: settingsRepository.upsertSetting,
};

function replace(target: object, key: string, value: unknown) {
  (target as Record<string, unknown>)[key] = value;
}

const storedEmailConfig = {
  smtp_host: 'smtp.example.test',
  smtp_port: 587,
  smtp_secure: false,
  smtp_user: 'mailer@example.test',
  smtp_password: 'server-only-password',
  oauth_client_secret: 'server-only-client-secret',
  oauth_refresh_token: 'server-only-refresh-token',
};

afterEach(() => {
  replace(settingsRepository, 'getSetting', originals.getSetting);
  replace(settingsRepository, 'getAllSettings', originals.getAllSettings);
  replace(settingsRepository, 'upsertSetting', originals.upsertSetting);
});

test('email settings reads expose configured flags but never secret values', async () => {
  replace(settingsRepository, 'getSetting', async () => ({ setting_value: storedEmailConfig }));

  const result = await settingsService.getEmailConfig(7) as Record<string, unknown>;

  assert.equal(result.smtp_password, undefined);
  assert.equal(result.oauth_client_secret, undefined);
  assert.equal(result.oauth_refresh_token, undefined);
  assert.equal(result.smtp_password_configured, true);
  assert.equal(result.oauth_client_secret_configured, true);
  assert.equal(result.oauth_refresh_token_configured, true);
});

test('all-settings reads sanitize nested email configuration', async () => {
  replace(settingsRepository, 'getAllSettings', async () => [{
    setting_key: 'email_config',
    setting_value: storedEmailConfig,
  }]);

  const result = await settingsService.getAllSettings(7);
  const email = result.email_config as Record<string, unknown>;

  assert.equal(email.smtp_password, undefined);
  assert.equal(email.oauth_client_secret, undefined);
  assert.equal(email.oauth_refresh_token, undefined);
  assert.equal(email.smtp_password_configured, true);
});

test('saving a blank secret preserves the stored secret', async () => {
  replace(settingsRepository, 'getSetting', async () => ({ setting_value: storedEmailConfig }));
  let persisted: Record<string, unknown> | undefined;
  replace(settingsRepository, 'upsertSetting', async (_tenantId: number, _key: string, value: unknown) => {
    persisted = value as Record<string, unknown>;
    return value;
  });

  await settingsService.saveEmailConfig(7, {
    smtp_host: 'smtp.changed.example.test',
    smtp_port: '465',
    smtp_password: '',
    smtp_password_configured: true,
  }, 9);

  assert.equal(persisted?.smtp_password, 'server-only-password');
  assert.equal(persisted?.smtp_password_configured, undefined);
  assert.equal(persisted?.smtp_host, 'smtp.changed.example.test');
  assert.equal(persisted?.smtp_port, 465);
});

test('saving a new secret replaces the stored secret', async () => {
  replace(settingsRepository, 'getSetting', async () => ({ setting_value: storedEmailConfig }));
  let persisted: Record<string, unknown> | undefined;
  replace(settingsRepository, 'upsertSetting', async (_tenantId: number, _key: string, value: unknown) => {
    persisted = value as Record<string, unknown>;
    return value;
  });

  await settingsService.saveEmailConfig(7, {
    smtp_host: 'smtp.example.test',
    smtp_password: 'replacement-password',
  }, 9);

  assert.equal(persisted?.smtp_password, 'replacement-password');
});
