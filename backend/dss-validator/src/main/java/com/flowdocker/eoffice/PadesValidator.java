package com.flowdocker.eoffice;

import eu.europa.esig.dss.model.FileDocument;
import eu.europa.esig.dss.model.signature.SignatureCryptographicVerification;
import eu.europa.esig.dss.pades.validation.PDFDocumentValidator;
import eu.europa.esig.dss.pdf.pdfbox.PdfBoxDefaultObjectFactory;
import eu.europa.esig.dss.detailedreport.DetailedReport;
import eu.europa.esig.dss.diagnostic.CertificateRevocationWrapper;
import eu.europa.esig.dss.diagnostic.CertificateWrapper;
import eu.europa.esig.dss.diagnostic.DiagnosticData;
import eu.europa.esig.dss.diagnostic.SignatureWrapper;
import eu.europa.esig.dss.diagnostic.TimestampWrapper;
import eu.europa.esig.dss.enumerations.CertificateStatus;
import eu.europa.esig.dss.enumerations.Indication;
import eu.europa.esig.dss.enumerations.RevocationType;
import eu.europa.esig.dss.enumerations.SubIndication;
import eu.europa.esig.dss.validation.reports.Reports;
import eu.europa.esig.dss.spi.signature.AdvancedSignature;
import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationWidget;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.PDSignature;
import org.apache.pdfbox.pdmodel.interactive.form.PDField;
import org.apache.pdfbox.pdmodel.interactive.form.PDSignatureField;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

/** Structural, cryptographic, trust and revocation validation for one incremental PAdES revision. */
public final class PadesValidator {
  private static final long MAX_BYTES = 25L * 1024 * 1024;
  private static final int MAX_SIGNATURES = 50;

  static {
    java.util.logging.LogManager.getLogManager().reset();
    java.util.logging.Logger.getLogger("").setLevel(java.util.logging.Level.OFF);
  }

  public static void main(String[] args) {
    try {
      if (args.length == 3 && "--augment-lt".equals(args[0])) {
        PadesLtAugmenter.augment(input(args[1]), output(args[2]));
        System.out.println("{\"schemaVersion\":\"1\",\"ok\":true,\"operation\":\"augment-lt\"}");
        return;
      }
      if (args.length == 9 && "--validate-final".equals(args[0])) {
        Path source = input(args[1]); Path result = input(args[2]);
        Report report = validate(source, result, Integer.parseInt(args[3]), Float.parseFloat(args[4]), Float.parseFloat(args[5]),
          Float.parseFloat(args[6]), Float.parseFloat(args[7]), Float.parseFloat(args[8]), false);
        System.out.println(report.json());
        return;
      }
      if (args.length != 8) throw new IllegalArgumentException("expected source, result, page, x, y, width, height");
      Path source = input(args[0]); Path result = input(args[1]);
      int page = Integer.parseInt(args[2]);
      float x = Float.parseFloat(args[3]); float y = Float.parseFloat(args[4]);
      float width = Float.parseFloat(args[5]); float height = Float.parseFloat(args[6]);
      float tolerance = Float.parseFloat(args[7]);
      Report report = validate(source, result, page, x, y, width, height, tolerance, true);
      System.out.println(report.json());
    } catch (Exception error) {
      String message = safe(error.getMessage());
      String code = errorCode(message);
      System.err.println("{\"schemaVersion\":\"1\",\"ok\":false,\"code\":\"" + code + "\",\"message\":\"" + escape(message) + "\"}");
      System.exit(2);
    }
  }

  private static String errorCode(String message) {
    for (String code : List.of("PADES_LT_CONFIG_INVALID", "PADES_TSA_UNAVAILABLE", "PADES_TSA_RESPONSE_INVALID",
      "PADES_TSA_UNAUTHORIZED", "PADES_TSA_FORBIDDEN", "PADES_TSA_NOT_FOUND", "PADES_TSA_RATE_LIMITED",
      "PADES_TSA_SERVER_ERROR", "PADES_TSA_CONNECT_TIMEOUT", "PADES_TSA_READ_TIMEOUT", "PADES_TSA_RESPONSE_TOO_LARGE",
      "PADES_TSA_RESPONSE_EMPTY", "PADES_TSA_IMPRINT_MISMATCH", "PADES_TSA_NONCE_MISMATCH",
      "PADES_TSA_REDIRECT_LIMIT", "PADES_TSA_REDIRECT_DOWNGRADE_BLOCKED",
      "PADES_TSA_UNTRUSTED", "PADES_REVOCATION_UNAVAILABLE", "PADES_CERTIFICATE_REVOKED",
      "PADES_TRUST_PATH_INVALID", "PADES_LT_LEVEL_NOT_ACHIEVED", "PADES_LT_FINAL_VALIDATION_FAILED",
      "PADES_LT_AUGMENTATION_FAILED", "PADES_LT_ENRICHMENT_DISABLED", "PADES_LT_NOT_SUPPORTED_IN_THIS_BUILD")) {
      if (message.equals(code) || message.startsWith(code + ":")) return code;
    }
    return "PADES_INVALID";
  }

  private static Path output(String value) {
    Path path = Path.of(value).toAbsolutePath().normalize();
    Path parent = path.getParent();
    if (parent == null) throw new IllegalArgumentException("invalid output path");
    try { Files.createDirectories(parent); } catch (Exception error) { throw new IllegalArgumentException("invalid output path", error); }
    return path;
  }

  private static Report validate(Path source, Path result, int expectedPage, float expectedX, float expectedY, float expectedWidth, float expectedHeight, float tolerance, boolean rawMode) throws Exception {
    if (rawMode && Files.size(result) <= Files.size(source)) throw new IllegalStateException("result has no incremental revision");
    if (rawMode) assertPrefix(source, result);

    List<AdvancedSignature> sourceSignatures = signatures(source);
    ValidationContext context = validationContext();
    List<AdvancedSignature> resultSignatures = context.signatures(result);
    if (rawMode && resultSignatures.size() != sourceSignatures.size() + 1) throw new IllegalStateException("signature count mismatch");
    if (resultSignatures.size() > MAX_SIGNATURES) throw new IllegalStateException("too many signatures");
    validateCryptography(sourceSignatures, "previous signature invalid");
    validateCryptography(resultSignatures, "result signature invalid");
    Reports reports = context.reports(result);
    Map<String, Boolean> cryptographicResults = resultSignatures.stream()
      .collect(Collectors.toUnmodifiableMap(AdvancedSignature::getId, PadesValidator::isCryptographicallyValid));

    AdvancedSignature newest = resultSignatures.get(resultSignatures.size() - 1);
    if (newest.getSigningCertificateToken() == null) throw new IllegalStateException("signing certificate missing");
    X509Certificate certificate = newest.getSigningCertificateToken().getCertificate();
    certificate.checkValidity();
    boolean[] usage = certificate.getKeyUsage();
    if (usage != null && (usage.length == 0 || !usage[0])) throw new IllegalStateException("certificate does not allow digital signature");

    FieldBox field = newestField(result, rawMode);
    if (field.page != expectedPage
      || Math.abs(field.x - expectedX) > tolerance
      || Math.abs(field.y - expectedY) > tolerance
      || Math.abs(field.width - expectedWidth) > tolerance
      || Math.abs(field.height - expectedHeight) > tolerance) {
      throw new IllegalStateException("signature field mismatch");
    }

    String sha1 = fingerprint(certificate, "SHA-1");
    String sha256 = fingerprint(certificate, "SHA-256");
    return Report.from(
      resultSignatures.size(), sourceSignatures.size(), sha1, sha256,
      certificate.getSubjectX500Principal().getName(), certificate.getIssuerX500Principal().getName(),
      certificate.getSerialNumber().toString(16).toUpperCase(Locale.ROOT), field.signingTime,
      field.page, field.x, field.y, field.width, field.height,
      HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(result))),
      resultSignatures, reports, cryptographicResults, context.truststoreConfigured(),
      context.loader().diagnostics(), context.loader().diagnosticsTruncated()
    );
  }

  private static List<AdvancedSignature> signatures(Path path) {
    PDFDocumentValidator validator = new PDFDocumentValidator(new FileDocument(path.toFile()));
    validator.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
    validator.setCertificateVerifier(new CommonCertificateVerifier());
    return validator.getSignatures();
  }

  private static ValidationContext validationContext() throws Exception {
    PadesProcessorConfig config = PadesProcessorConfig.fromEnvironment();
    CommonVerifierFactory.Context context = CommonVerifierFactory.create(config);
    return new ValidationContext(context.verifier(), context.loader(), config.truststorePath() != null);
  }

  private static void validateCryptography(List<AdvancedSignature> signatures, String message) {
    for (AdvancedSignature signature : signatures) {
      signature.checkSignatureIntegrity();
      if (!isCryptographicallyValid(signature)) throw new IllegalStateException(message);
    }
  }

  static boolean isCryptographicallyValid(AdvancedSignature signature) {
    return isCryptographicallyValid(signature.getSignatureCryptographicVerification());
  }

  static boolean isCryptographicallyValid(SignatureCryptographicVerification verification) {
    return verification != null && verification.isSignatureValid();
  }

  private static FieldBox newestField(Path result, boolean rawMode) throws Exception {
    try (PDDocument document = Loader.loadPDF(result.toFile())) {
      if (document.getDocumentCatalog().getAcroForm() == null) throw new IllegalStateException("signature field missing");
      PDSignatureField newestField = null;
      PDSignature newest = null;
      for (PDField candidate : document.getDocumentCatalog().getAcroForm().getFieldTree()) {
        if (!(candidate instanceof PDSignatureField field) || field.getSignature() == null) continue;
        if (newest == null || coveredEnd(field.getSignature()) > coveredEnd(newest)) {
          newestField = field;
          newest = field.getSignature();
        }
      }
      if (newest == null || newestField == null) throw new IllegalStateException("new signature is not attached to a visible field");
      int[] range = newest.getByteRange();
      if (range == null || range.length != 4 || range[0] != 0 || range[1] < 1 || range[2] <= range[1] || range[3] < 1 || (rawMode && (long) range[2] + range[3] != Files.size(result))) {
        throw new IllegalStateException("invalid signature byte range");
      }
      PDAnnotationWidget widget = newestField.getWidgets().stream().findFirst().orElseThrow(() -> new IllegalStateException("signature widget missing"));
      PDPage widgetPage = widget.getPage();
      int page = widgetPage == null ? findPage(document, widget) : document.getPages().indexOf(widgetPage);
      if (page < 0) throw new IllegalStateException("signature page missing");
      PDRectangle box = widget.getRectangle();
      if (box == null || box.getWidth() <= 0 || box.getHeight() <= 0) throw new IllegalStateException("signature bounds invalid");
      Instant signingTime = newest.getSignDate() == null ? null : newest.getSignDate().toInstant();
      return new FieldBox(page + 1, box.getLowerLeftX(), box.getLowerLeftY(), box.getWidth(), box.getHeight(), signingTime);
    }
  }

  private static int findPage(PDDocument document, PDAnnotationWidget widget) throws Exception {
    for (int index = 0; index < document.getNumberOfPages(); index++) if (document.getPage(index).getAnnotations().contains(widget)) return index;
    return -1;
  }

  private static long coveredEnd(PDSignature signature) {
    int[] range = signature.getByteRange();
    return range == null || range.length != 4 ? -1 : (long) range[2] + range[3];
  }

  private static void assertPrefix(Path source, Path result) throws Exception {
    try (InputStream left = Files.newInputStream(source); InputStream right = Files.newInputStream(result)) {
      int value;
      while ((value = left.read()) != -1) if (right.read() != value) throw new IllegalStateException("source revision was rewritten");
    }
  }

  private static Path input(String value) throws Exception {
    Path path = Path.of(value).toAbsolutePath().normalize();
    if (!Files.isRegularFile(path) || Files.size(path) < 5 || Files.size(path) > MAX_BYTES) throw new IllegalArgumentException("invalid PDF input");
    try (InputStream stream = Files.newInputStream(path)) {
      if (!Arrays.equals(stream.readNBytes(5), "%PDF-".getBytes(java.nio.charset.StandardCharsets.US_ASCII))) throw new IllegalArgumentException("input is not PDF");
    }
    return path;
  }

  private static String fingerprint(X509Certificate certificate, String algorithm) throws Exception {
    return HexFormat.of().withUpperCase().formatHex(MessageDigest.getInstance(algorithm).digest(certificate.getEncoded()));
  }

  private static String safe(String value) {
    if (value == null || value.isBlank()) return "validation failed";
    String clean = value.replaceAll("[\\r\\n\\t]", " ").replaceAll("(?i)(pin|password|token)=[^ ]+", "$1=<redacted>");
    return clean.substring(0, Math.min(clean.length(), 240));
  }

  private static String escape(String value) { return value.replace("\\", "\\\\").replace("\"", "\\\""); }

  private record FieldBox(int page, float x, float y, float width, float height, Instant signingTime) {}
  private record ValidationContext(CommonCertificateVerifier verifier, RestrictedDataLoader loader, boolean truststoreConfigured) {
    List<AdvancedSignature> signatures(Path path) {
      PDFDocumentValidator validator = new PDFDocumentValidator(new FileDocument(path.toFile()));
      validator.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
      validator.setCertificateVerifier(verifier);
      return validator.getSignatures();
    }
    Reports reports(Path path) {
      PDFDocumentValidator validator = new PDFDocumentValidator(new FileDocument(path.toFile()));
      validator.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
      validator.setCertificateVerifier(verifier);
      try {
        return validator.validateDocument();
      } catch (RuntimeException error) {
        // A missing optional policy must not turn a cryptographically valid B-level
        // import into a false negative. The report is marked indeterminate below.
        loader.diagnostic("dss detailed report unavailable: " + error.getClass().getSimpleName());
        return null;
      }
    }
  }

  private record Report(int signatureCount, int sourceSignatureCount, String fingerprint, String fingerprintSha256, String subject, String issuer, String serial, Instant signingTime, int page, float x, float y, float width, float height, String resultSha256, String requestedPadesLevel, String actualPadesLevel, boolean cryptographicValidity, String trustChainValidity, String revocationStatus, String revocationSource, String timestampStatus, List<String> warnings, boolean warningsTruncated, List<String> errors, boolean errorsTruncated, List<SignatureReport> signatures, List<String> diagnostics, boolean diagnosticsTruncated) {
    static Report from(int signatureCount, int sourceSignatureCount, String fingerprint, String fingerprintSha256, String subject, String issuer, String serial, Instant signingTime, int page, float x, float y, float width, float height, String resultSha256, List<AdvancedSignature> resultSignatures, Reports reports, Map<String, Boolean> cryptographicResults, boolean truststoreConfigured, List<String> diagnostics, boolean diagnosticsTruncated) {
      DiagnosticData diagnostic = reports == null ? null : reports.getDiagnosticData();
      DetailedReport detailed = reports == null ? null : reports.getDetailedReport();
      List<SignatureReport> signatureReports = new ArrayList<>();
      List<String> levels = new ArrayList<>();
      BoundedMessages warnings = new BoundedMessages();
      BoundedMessages errors = new BoundedMessages();
      boolean crypto = true;
      String trust = "VALID";
      RevocationResult revocation = null;
      String timestamp = "VALID";

      if (reports == null) {
        warnings.add("DSS detailed validation unavailable; trust and revocation are indeterminate");
        for (AdvancedSignature signature : resultSignatures) {
          String id = bounded(signature.getId(), 256);
          String level = signature.getDataFoundUpToLevel() == null ? "UNKNOWN" : signature.getDataFoundUpToLevel().name();
          levels.add(level);
          boolean signatureCrypto = Boolean.TRUE.equals(cryptographicResults.get(signature.getId()));
          crypto &= signatureCrypto;
          String signatureTrust = truststoreConfigured ? "INDETERMINATE" : "NOT_CHECKED";
          String signatureTimestamp = signature.getAllTimestamps().isEmpty() ? "NOT_PRESENT" : "INDETERMINATE";
          trust = aggregateTrust(trust, signatureTrust);
          timestamp = aggregateTimestamp(timestamp, signatureTimestamp);
          revocation = new RevocationResult("NOT_CHECKED", "NONE");
          signatureReports.add(new SignatureReport(id, level, signatureCrypto, "UNKNOWN", "UNKNOWN",
            signatureTrust, "NOT_CHECKED", "NONE", signatureTimestamp));
        }
      } else for (SignatureWrapper signature : diagnostic.getSignatures()) {
        String id = bounded(signature.getId(), 256);
        String level = signature.getSignatureFormat() == null ? "UNKNOWN" : signature.getSignatureFormat().name();
        levels.add(level);
        boolean signatureCrypto = Boolean.TRUE.equals(cryptographicResults.get(signature.getId()));
        crypto &= signatureCrypto;
        Indication indication = detailed.getFinalIndication(signature.getId());
        SubIndication subIndication = detailed.getFinalSubIndication(signature.getId());
        String signatureTrust = trustStatus(signature, truststoreConfigured, indication, subIndication);
        RevocationResult signatureRevocation = revocationStatus(diagnostic, signature);
        String signatureTimestamp = timestampStatus(signature);
        trust = aggregateTrust(trust, signatureTrust);
        revocation = revocation == null ? signatureRevocation : aggregateRevocation(revocation, signatureRevocation);
        timestamp = aggregateTimestamp(timestamp, signatureTimestamp);
        detailed.getAdESValidationWarnings(signature.getId()).forEach(message -> warnings.add(message.getKey() + ": " + message.getValue()));
        detailed.getAdESValidationErrors(signature.getId()).forEach(message -> errors.add(message.getKey() + ": " + message.getValue()));
        signatureReports.add(new SignatureReport(id, level, signatureCrypto, name(indication), name(subIndication),
          signatureTrust, signatureRevocation.status(), signatureRevocation.source(), signatureTimestamp));
      }

      if (signatureReports.isEmpty()) throw new IllegalStateException("DSS report contains no signatures");
      if (revocation == null) revocation = new RevocationResult("NOT_CHECKED", "NONE");
      return new Report(signatureCount, sourceSignatureCount, fingerprint, fingerprintSha256,
        bounded(subject, 1000), bounded(issuer, 1000), bounded(serial, 256), signingTime,
        page, x, y, width, height, resultSha256,
        "PAdES_BASELINE_" + PadesProcessorConfig.fromEnvironment().requestedLevel(),
        PadesLevelDetector.aggregate(levels), crypto, trust, revocation.status(), revocation.source(), timestamp,
        warnings.values(), warnings.truncated(), errors.values(), errors.truncated(),
        List.copyOf(signatureReports), diagnostics, diagnosticsTruncated);
    }

    String json() {
      return String.format(Locale.ROOT,
        "{\"schemaVersion\":\"1\",\"ok\":true,\"signatureCount\":%d,\"sourceSignatureCount\":%d,\"fingerprint\":\"%s\",\"fingerprintSha256\":\"%s\",\"subject\":\"%s\",\"issuer\":\"%s\",\"serial\":\"%s\",\"signingTime\":%s,\"page\":%d,\"x\":%.4f,\"y\":%.4f,\"width\":%.4f,\"height\":%.4f,\"resultSha256\":\"%s\",\"requestedPadesLevel\":\"%s\",\"actualPadesLevel\":\"%s\",\"cryptographicValidity\":%s,\"trustChainValidity\":\"%s\",\"revocationStatus\":\"%s\",\"revocationSource\":\"%s\",\"timestampStatus\":\"%s\",\"warnings\":%s,\"warningsTruncated\":%s,\"errors\":%s,\"errorsTruncated\":%s,\"signatures\":%s,\"diagnostics\":%s,\"diagnosticsTruncated\":%s,\"validationStatus\":\"%s\"}",
        signatureCount, sourceSignatureCount, fingerprint, fingerprintSha256, escape(subject), escape(issuer), escape(serial),
        signingTime == null ? "null" : "\"" + signingTime + "\"", page, x, y, width, height, resultSha256, requestedPadesLevel, actualPadesLevel,
        cryptographicValidity, trustChainValidity, revocationStatus, revocationSource, timestampStatus,
        jsonArray(warnings), warningsTruncated, jsonArray(errors), errorsTruncated, jsonSignatures(signatures),
        jsonArray(diagnostics), diagnosticsTruncated, cryptographicValidity ? "cryptographically_valid" : "invalid");
    }

    private static String trustStatus(SignatureWrapper signature, boolean configured, Indication indication, SubIndication subIndication) {
      if (!configured) return "NOT_CHECKED";
      if (signature.isTrustedChain() || signature.isCertificateChainFromTrustedStore()) return "VALID";
      if (subIndication == SubIndication.CHAIN_CONSTRAINTS_FAILURE
        || subIndication == SubIndication.CERTIFICATE_CHAIN_GENERAL_FAILURE
        || subIndication == SubIndication.NO_CERTIFICATE_CHAIN_FOUND
        || subIndication == SubIndication.NO_CERTIFICATE_CHAIN_FOUND_NO_POE) return "INVALID";
      return indication == Indication.TOTAL_FAILED || indication == Indication.FAILED ? "INVALID" : "INDETERMINATE";
    }

    private static RevocationResult revocationStatus(DiagnosticData diagnostic, SignatureWrapper signature) {
      CertificateWrapper certificate = signature.getSigningCertificate();
      if (certificate == null) return new RevocationResult("NOT_CHECKED", "NONE");
      CertificateRevocationWrapper token = diagnostic.getLatestRevocationDataForCertificate(certificate);
      if (token == null) return new RevocationResult("NOT_CHECKED", "NONE");
      String source = token.getRevocationType() == RevocationType.OCSP ? "OCSP" : "CRL";
      if (!token.isSignatureIntact() || !token.isSignatureValid()) return new RevocationResult("INVALID", source);
      if (CertificateStatus.REVOKED.equals(token.getStatus()) || token.isRevoked()) return new RevocationResult("REVOKED", source);
      Date validationTime = diagnostic.getValidationDate() == null ? new Date() : diagnostic.getValidationDate();
      if (token.getThisUpdate() == null || token.getThisUpdate().after(new Date(validationTime.getTime() + 300_000L))) {
        return new RevocationResult("INVALID", source);
      }
      if (token.getNextUpdate() != null && token.getNextUpdate().before(validationTime)) return new RevocationResult("STALE", source);
      if (CertificateStatus.UNKNOWN.equals(token.getStatus()) || !token.isKnown()) return new RevocationResult("UNKNOWN", source);
      return new RevocationResult("GOOD", source);
    }

    private static String timestampStatus(SignatureWrapper signature) {
      List<TimestampWrapper> timestamps = signature.getSignatureTimestamps();
      if (timestamps.isEmpty()) return "NOT_PRESENT";
      if (timestamps.stream().anyMatch(value -> !value.isSignatureIntact() || !value.isSignatureValid())) return "INVALID";
      return timestamps.stream().allMatch(TimestampWrapper::isTrustedChain) ? "VALID" : "INDETERMINATE";
    }

    private static String aggregateTrust(String left, String right) {
      List<String> order = List.of("VALID", "NOT_CHECKED", "INDETERMINATE", "INVALID");
      return order.indexOf(right) > order.indexOf(left) ? right : left;
    }

    private static RevocationResult aggregateRevocation(RevocationResult left, RevocationResult right) {
      List<String> order = List.of("GOOD", "NOT_CHECKED", "UNKNOWN", "STALE", "INVALID", "REVOKED");
      return order.indexOf(right.status()) > order.indexOf(left.status()) ? right : left;
    }

    private static String aggregateTimestamp(String left, String right) {
      List<String> order = List.of("VALID", "NOT_PRESENT", "INDETERMINATE", "INVALID");
      return order.indexOf(right) > order.indexOf(left) ? right : left;
    }

    private static String name(Enum<?> value) { return value == null ? "UNKNOWN" : value.name(); }
    private static String bounded(String value, int max) {
      if (value == null) return "";
      return value.substring(0, Math.min(value.length(), max));
    }
    private static String jsonArray(List<String> values) { return values.stream().map(value -> "\"" + escape(value) + "\"").collect(Collectors.joining(",", "[", "]")); }
    private static String jsonSignatures(List<SignatureReport> values) { return values.stream().map(SignatureReport::json).collect(Collectors.joining(",", "[", "]")); }
  }

  private record RevocationResult(String status, String source) {}

  private record SignatureReport(String id, String level, boolean cryptographicValidity, String adesIndication, String adesSubIndication, String trustChainValidity, String revocationStatus, String revocationSource, String timestampStatus) {
    String json() {
      return "{\"id\":\"" + escape(id) + "\",\"actualPadesLevel\":\"" + escape(level)
        + "\",\"cryptographicValidity\":" + cryptographicValidity + ",\"adesIndication\":\"" + escape(adesIndication)
        + "\",\"adesSubIndication\":\"" + escape(adesSubIndication) + "\",\"trustChainValidity\":\"" + escape(trustChainValidity)
        + "\",\"revocationStatus\":\"" + escape(revocationStatus) + "\",\"revocationSource\":\"" + escape(revocationSource)
        + "\",\"timestampStatus\":\"" + escape(timestampStatus) + "\"}";
    }
  }

  private static final class BoundedMessages {
    private static final int MAX_MESSAGES = 20;
    private static final int MAX_CHARS = 512;
    private final List<String> values = new ArrayList<>();
    private boolean truncated;

    void add(String value) {
      if (values.size() >= MAX_MESSAGES) {
        truncated = true;
        return;
      }
      String clean = value == null ? "validation message unavailable" : value.replaceAll("[\\r\\n\\t]", " ");
      if (clean.length() > MAX_CHARS) truncated = true;
      values.add(clean.substring(0, Math.min(clean.length(), MAX_CHARS)));
    }
    List<String> values() { return List.copyOf(values); }
    boolean truncated() { return truncated; }
  }
}
