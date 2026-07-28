import assert from "node:assert/strict";
import test from "node:test";
import { assertCertificateCorrelation, classifyPadesError, getLtEnrichmentMode, hasLtEnrichmentConfiguration } from "../src/modules/signRequests/padesValidation.service";
import { canClaimUsbTokenFinalize, isFinalRequiredSigner } from "../src/modules/signRequests/usbTokenSigningFinalize.service";

const report = {
  fingerprint: "05FC2FBE326243161C76B1DC9EBA9DDECB47199A",
  serial: "5404FFFEB7033FB324B728D3C3096E72",
  subject: "UID=MST:1201518548,CN=C?NG TY TNHH S?N XU?T TR?I C?Y H?NG PH?T,L=TI?N GIANG,C=VN",
  issuer: "C=VN,O=Viettel Group,CN=Viettel-CA SHA2",
};

test("matching fingerprint and serial tolerate provider-dependent subject rendering", () => {
  assert.doesNotThrow(() => assertCertificateCorrelation({
    report,
    expectedCertificateFingerprint: "05 FC 2F BE 32 62 43 16 1C 76 B1 DC 9E BA 9D DE CB 47 19 9A",
    expectedCertificateSerial: "5404FFFEB7033FB324B728D3C3096E72",
    expectedCertificateSubject: "OID.0.9.2342.19200300.100.1.1=MST:1201518548, CN=CÔNG TY TNHH SẢN XUẤT TRÁI CÂY HÙNG PHÁT, L=TIỀN GIANG, C=VN",
    expectedCertificateIssuer: "C=VN, O=Viettel Group, CN=Viettel-CA SHA2",
  }));
});

test("fingerprint mismatch is rejected even when textual metadata matches", () => {
  assert.throws(() => assertCertificateCorrelation({
    report,
    expectedCertificateFingerprint: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    expectedCertificateSerial: report.serial,
    expectedCertificateSubject: report.subject,
    expectedCertificateIssuer: report.issuer,
  }), /Signing certificate mismatch/);
});

test("a received result can be retried after a validation failure without signing again", () => {
  assert.equal(canClaimUsbTokenFinalize("result_received"), true);
  assert.equal(canClaimUsbTokenFinalize("validation_failed"), true);
  assert.equal(canClaimUsbTokenFinalize("validating"), false);
  assert.equal(canClaimUsbTokenFinalize("imported"), false);
});

test("LT augmentation is reserved for the final required signer", () => {
  assert.equal(isFinalRequiredSigner(1, [
    { id: 1, status: "pending" },
    { id: 2, status: "waiting_signing" },
  ]), false);
  assert.equal(isFinalRequiredSigner(2, [
    { id: 1, status: "signed" },
    { id: 2, status: "pending" },
  ]), true);
  assert.equal(isFinalRequiredSigner(3, [
    { id: 1, status: "completed" },
    { id: 2, status: "signed" },
    { id: 3, status: "pending" },
  ]), true);
});

test("LT enrichment defaults to optional and preserves the legacy strict LT mapping", () => {
  assert.equal(getLtEnrichmentMode({}), "OPTIONAL");
  assert.equal(getLtEnrichmentMode({ PADES_TARGET_LEVEL: "LT" }), "REQUIRED");
  assert.equal(getLtEnrichmentMode({ PADES_LT_ENRICHMENT_MODE: "DISABLED", PADES_TARGET_LEVEL: "LT" }), "DISABLED");
  assert.equal(hasLtEnrichmentConfiguration({}), false);
  assert.equal(hasLtEnrichmentConfiguration({ PADES_TSA_URL: "https://tsa.example.test", PADES_TRUSTSTORE_PATH: "/run/secrets/pades/truststore.jks" }), true);
});

test("PAdES failure classification prevents blind retries", () => {
  assert.deepEqual(classifyPadesError("PADES_TSA_RATE_LIMITED"), { retryable: true, operatorActionRequired: false });
  assert.deepEqual(classifyPadesError("PADES_REVOCATION_UNAVAILABLE"), { retryable: true, operatorActionRequired: false });
  assert.deepEqual(classifyPadesError("PADES_TSA_UNAUTHORIZED"), { retryable: false, operatorActionRequired: true });
  assert.deepEqual(classifyPadesError("PADES_CERTIFICATE_REVOKED"), { retryable: false, operatorActionRequired: false });
  assert.deepEqual(classifyPadesError("PADES_TSA_IMPRINT_MISMATCH"), { retryable: false, operatorActionRequired: false });
  assert.deepEqual(classifyPadesError("PADES_TSA_NONCE_MISMATCH"), { retryable: false, operatorActionRequired: false });
  assert.deepEqual(classifyPadesError("PADES_TRUSTSTORE_INVALID"), { retryable: false, operatorActionRequired: true });
});
