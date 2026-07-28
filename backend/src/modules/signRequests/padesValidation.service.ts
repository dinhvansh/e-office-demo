import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";

export const padesValidationReportSchema = z.object({
  schemaVersion: z.literal("1"),
  ok: z.literal(true),
  signatureCount: z.number().int().positive(),
  sourceSignatureCount: z.number().int().nonnegative(),
  fingerprint: z.string().regex(/^[A-F0-9]{40}$/),
  fingerprintSha256: z.string().regex(/^[A-F0-9]{64}$/),
  subject: z.string().max(1000),
  issuer: z.string().max(1000),
  serial: z.string().regex(/^[A-F0-9]+$/).max(256),
  signingTime: z.string().datetime().nullable(),
  page: z.number().int().positive(),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive(),
  height: z.number().positive(),
  resultSha256: z.string().regex(/^[a-f0-9]{64}$/),
  requestedPadesLevel: z.enum(["PAdES_BASELINE_B", "PAdES_BASELINE_LT"]),
  actualPadesLevel: z.string().min(1).max(64),
  cryptographicValidity: z.boolean(),
  trustChainValidity: z.enum(["VALID", "INVALID", "INDETERMINATE", "NOT_CHECKED"]),
  revocationStatus: z.enum(["GOOD", "REVOKED", "UNKNOWN", "STALE", "INVALID", "NOT_CHECKED"]),
  revocationSource: z.enum(["OCSP", "CRL", "NONE"]),
  timestampStatus: z.enum(["VALID", "INVALID", "INDETERMINATE", "NOT_PRESENT"]),
  warnings: z.array(z.string().max(512)).max(20),
  warningsTruncated: z.boolean(),
  errors: z.array(z.string().max(512)).max(20),
  errorsTruncated: z.boolean(),
  signatures: z.array(z.object({
    id: z.string().min(1).max(256),
    actualPadesLevel: z.string().min(1).max(64),
    cryptographicValidity: z.boolean(),
    adesIndication: z.string().max(64),
    adesSubIndication: z.string().max(128),
    trustChainValidity: z.enum(["VALID", "INVALID", "INDETERMINATE", "NOT_CHECKED"]),
    revocationStatus: z.enum(["GOOD", "REVOKED", "UNKNOWN", "STALE", "INVALID", "NOT_CHECKED"]),
    revocationSource: z.enum(["OCSP", "CRL", "NONE"]),
    timestampStatus: z.enum(["VALID", "INVALID", "INDETERMINATE", "NOT_PRESENT"]),
  })).max(50),
  diagnostics: z.array(z.string().max(500)).max(30),
  diagnosticsTruncated: z.boolean(),
  validationStatus: z.literal("cryptographically_valid"),
});

export type PadesValidationReport = z.infer<typeof padesValidationReportSchema>;

export function assertCertificateCorrelation(input: {
  report: Pick<PadesValidationReport, "fingerprint" | "subject" | "issuer" | "serial">;
  expectedCertificateFingerprint?: string | null;
  expectedCertificateSubject?: string | null;
  expectedCertificateIssuer?: string | null;
  expectedCertificateSerial?: string | null;
}): void {
  const expectedFingerprint = input.expectedCertificateFingerprint?.replace(/[^A-Fa-f0-9]/g, "").toUpperCase();
  if (expectedFingerprint) {
    if (input.report.fingerprint !== expectedFingerprint) throw ApiError.badRequest("Signing certificate mismatch", "CERTIFICATE_MISMATCH");
  } else {
    // Subject and issuer strings are provider/ASN.1 renderer dependent and may
    // differ in attribute order or text encoding. Use them only as a fallback
    // when the Agent cannot provide the certificate fingerprint.
    if (input.expectedCertificateSubject && input.report.subject !== input.expectedCertificateSubject) throw ApiError.badRequest("Signing certificate subject mismatch", "CERTIFICATE_MISMATCH");
    if (input.expectedCertificateIssuer && input.report.issuer !== input.expectedCertificateIssuer) throw ApiError.badRequest("Signing certificate issuer mismatch", "CERTIFICATE_MISMATCH");
  }
  if (input.expectedCertificateSerial && input.report.serial !== input.expectedCertificateSerial.replace(/[^A-Fa-f0-9]/g, "").toUpperCase()) {
    throw ApiError.badRequest("Signing certificate serial mismatch", "CERTIFICATE_MISMATCH");
  }
}

export type ExpectedSignatureField = {
  page: number;
  pdfX: number;
  pdfY: number;
  pdfWidth: number;
  pdfHeight: number;
};

const sha256 = (bytes: Uint8Array) => crypto.createHash("sha256").update(bytes).digest("hex");

function validatorJar(): string {
  if (process.env.PADES_VALIDATOR_JAR) return path.resolve(process.env.PADES_VALIDATOR_JAR);
  const packaged = path.resolve(process.cwd(), "bin", "pades-validator.jar");
  if (process.env.NODE_ENV === "production") return packaged;
  return path.resolve(process.cwd(), "dss-validator", "target", "pades-validator-0.1.0.jar");
}

async function execute(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.JAVA_BIN || "java", ["-jar", validatorJar(), ...args], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let outputTooLarge = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(ApiError.badRequest("PAdES validation timed out", "PADES_INVALID"));
    }, 30_000);
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.byteLength;
      if (stdoutBytes > 64_000) {
        outputTooLarge = true;
        child.kill("SIGKILL");
      } else stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes += chunk.byteLength;
      if (stderrBytes <= 16_000) stderr += chunk.toString("utf8");
    });
    child.once("error", () => {
      clearTimeout(timer);
      reject(ApiError.internal("PAdES validator is unavailable", "PADES_VALIDATOR_UNAVAILABLE"));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (outputTooLarge) return reject(ApiError.badRequest("PAdES validator response exceeded size limit", "PADES_VALIDATOR_RESPONSE_TOO_LARGE"));
      if (code !== 0) {
        let message = "PAdES validation failed";
        try {
          const parsed = JSON.parse(stderr.trim()) as { message?: string };
          if (parsed.message) message = parsed.message.slice(0, 240);
        } catch {
          // Validator diagnostics are intentionally not forwarded verbatim.
        }
        return reject(ApiError.badRequest(message, "PADES_INVALID"));
      }
      resolve(stdout.trim());
    });
  });
}

export class PadesValidationService {
  async validate(input: {
    sourceBytes: Buffer;
    resultBytes: Buffer;
    expectedResultSha256: string;
    expectedField: ExpectedSignatureField;
    expectedCertificateFingerprint?: string | null;
    expectedCertificateSubject?: string | null;
    expectedCertificateIssuer?: string | null;
    expectedCertificateSerial?: string | null;
  }): Promise<PadesValidationReport> {
    if (process.env.PADES_TARGET_LEVEL === "LT") {
      throw ApiError.badRequest("PAdES LT is not supported in this build", "PADES_LT_NOT_SUPPORTED_IN_THIS_BUILD");
    }
    if (!input.sourceBytes.subarray(0, 5).equals(Buffer.from("%PDF-")) || !input.resultBytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw ApiError.badRequest("Malformed PDF", "PADES_INVALID");
    }
    const actualHash = sha256(input.resultBytes);
    if (actualHash !== input.expectedResultSha256.toLowerCase()) throw ApiError.badRequest("Result hash mismatch", "RESULT_HASH_MISMATCH");

    const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "eoffice-pades-"));
    const sourcePath = path.join(temporaryDirectory, "source.pdf");
    const resultPath = path.join(temporaryDirectory, "result.pdf");
    try {
      await writeFile(sourcePath, input.sourceBytes, { mode: 0o600 });
      await writeFile(resultPath, input.resultBytes, { mode: 0o600 });
      const output = await execute([
        sourcePath,
        resultPath,
        String(input.expectedField.page),
        String(input.expectedField.pdfX),
        String(input.expectedField.pdfY),
        String(input.expectedField.pdfWidth),
        String(input.expectedField.pdfHeight),
        "2.0",
      ]);
      const report = padesValidationReportSchema.parse(JSON.parse(output));
      if (report.resultSha256 !== actualHash) throw ApiError.badRequest("Validator result hash mismatch", "RESULT_HASH_MISMATCH");
      assertCertificateCorrelation({ report, ...input });
      return report;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw ApiError.badRequest("PAdES validation failed", "PADES_INVALID");
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
}

export const padesValidationService = new PadesValidationService();
