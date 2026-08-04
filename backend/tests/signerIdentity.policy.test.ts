import test from 'node:test';
import assert from 'node:assert/strict';
import { findStaleManualDuplicateIds, normalizeSignerEmail, signerIdentityKey } from '../src/modules/signRequests/signerIdentity.policy';

test('normalizes email for internal lookup', () => assert.equal(normalizeSignerEmail('  Admin@Acme.Local '), 'admin@acme.local'));

test('uses internal user identity before email', () => {
  assert.equal(signerIdentityKey({ is_internal: true, user_id: 7, email: 'same@example.test' }), 'internal:user:7');
  assert.equal(signerIdentityKey({ is_internal: false, email: 'same@example.test' }), 'external:email:same@example.test');
});

test('does not merge internal and external signers with the same email', () => {
  assert.notEqual(signerIdentityKey({ is_internal: true, email: 'same@example.test' }), signerIdentityKey({ is_internal: false, email: 'same@example.test' }));
});

test('removes only an untouched method-less duplicate', () => {
  assert.deepEqual(findStaleManualDuplicateIds([
    { id: 1, user_id: 7, is_internal: true, signing_method: 'usb_token', status: 'draft', usb_token_signing_sessions: [] },
    { id: 2, user_id: 7, is_internal: true, signing_method: null, status: 'draft', usb_token_signing_sessions: [] },
  ]), [2]);
});

test('preserves signed or session-backed duplicates', () => {
  assert.deepEqual(findStaleManualDuplicateIds([
    { id: 1, user_id: 7, is_internal: true, signing_method: 'electronic', status: 'signed', usb_token_signing_sessions: [] },
    { id: 2, user_id: 7, is_internal: true, signing_method: null, status: 'signed', signed_at: new Date(), usb_token_signing_sessions: [] },
    { id: 3, user_id: 7, is_internal: true, signing_method: null, status: 'draft', usb_token_signing_sessions: [{ id: 'session-1' }] },
  ]), []);
});

test('keeps two intentional workflow signer steps', () => {
  assert.deepEqual(findStaleManualDuplicateIds([
    { id: 1, user_id: 7, is_internal: true, signing_method: 'electronic', status: 'draft', usb_token_signing_sessions: [] },
    { id: 2, user_id: 7, is_internal: true, signing_method: 'usb_token', status: 'draft', usb_token_signing_sessions: [] },
  ]), []);
});
