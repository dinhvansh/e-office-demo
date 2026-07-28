import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { padesValidationReportSchema } from "../src/modules/signRequests/padesValidation.service";

describe("PAdES validation report", () => {
  it("parses requested and actual levels separately", () => {
    const report = padesValidationReportSchema.parse({
      schemaVersion: "1",
      ok: true,
      signatureCount: 1,
      sourceSignatureCount: 0,
      fingerprint: "A".repeat(40),
      fingerprintSha256: "B".repeat(64),
      subject: "CN=Signer",
      issuer: "CN=Issuer",
      serial: "01",
      signingTime: null,
      page: 1,
      x: 1,
      y: 2,
      width: 100,
      height: 40,
      resultSha256: "c".repeat(64),
      requestedPadesLevel: "PAdES_BASELINE_B",
      actualPadesLevel: "PAdES_BASELINE_T",
      cryptographicValidity: true,
      trustChainValidity: "INDETERMINATE",
      revocationStatus: "UNKNOWN",
      revocationSource: "OCSP",
      timestampStatus: "INDETERMINATE",
      warnings: ["chain not trusted"],
      warningsTruncated: false,
      errors: [],
      errorsTruncated: false,
      signatures: [{
        id: "sig-1",
        actualPadesLevel: "PAdES_BASELINE_T",
        cryptographicValidity: true,
        adesIndication: "INDETERMINATE",
        adesSubIndication: "NO_POE",
        trustChainValidity: "INDETERMINATE",
        revocationStatus: "UNKNOWN",
        revocationSource: "OCSP",
        timestampStatus: "INDETERMINATE",
      }],
      diagnostics: ["ocsp status=200 host=ocsp.example.test"],
      diagnosticsTruncated: false,
      validationStatus: "cryptographically_valid",
    });
    assert.equal(report.requestedPadesLevel, "PAdES_BASELINE_B");
    assert.equal(report.actualPadesLevel, "PAdES_BASELINE_T");
  });
});
