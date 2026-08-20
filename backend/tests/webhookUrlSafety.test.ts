import assert from "node:assert/strict";
import test from "node:test";
import { assertSafeWebhookUrl } from "../src/modules/webhooks/webhookUrlSafety";

test("webhook SSRF guard rejects loopback, private and non-global literal addresses", async () => {
  for (const value of ["http://localhost/hook", "http://127.0.0.1/hook", "http://10.0.0.1/hook", "http://100.64.0.1/hook", "http://172.16.0.1/hook", "http://192.168.1.1/hook", "http://169.254.1.1/hook", "http://192.0.2.1/hook", "http://198.51.100.1/hook", "http://203.0.113.1/hook", "http://[::1]/hook", "http://[fc00::1]/hook", "http://[fe80::1]/hook", "http://[100::1]/hook", "http://[2001:2::1]/hook", "http://[2001:db8::1]/hook", "http://[2002:7f00:1::]/hook"]) {
    await assert.rejects(assertSafeWebhookUrl(value));
  }
});

test("webhook SSRF guard permits public HTTPS destinations", async () => {
  await assert.doesNotReject(assertSafeWebhookUrl("https://example.com/webhook"));
  await assert.doesNotReject(assertSafeWebhookUrl("https://198.51.1.1/webhook"));
  await assert.doesNotReject(assertSafeWebhookUrl("https://[2606:4700:4700::1111]/webhook"));
});
