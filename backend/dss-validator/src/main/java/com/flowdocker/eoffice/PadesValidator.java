package com.flowdocker.eoffice;

import eu.europa.esig.dss.model.FileDocument;
import eu.europa.esig.dss.model.signature.SignatureCryptographicVerification;
import eu.europa.esig.dss.pades.validation.PDFDocumentValidator;
import eu.europa.esig.dss.pdf.pdfbox.PdfBoxDefaultObjectFactory;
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
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;

/** Offline structural and cryptographic validation for one incremental PAdES revision. */
public final class PadesValidator {
  private static final long MAX_BYTES = 25L * 1024 * 1024;

  public static void main(String[] args) {
    try {
      if (args.length != 8) throw new IllegalArgumentException("expected source, result, page, x, y, width, height");
      Path source = input(args[0]); Path result = input(args[1]);
      int page = Integer.parseInt(args[2]);
      float x = Float.parseFloat(args[3]); float y = Float.parseFloat(args[4]);
      float width = Float.parseFloat(args[5]); float height = Float.parseFloat(args[6]);
      float tolerance = Float.parseFloat(args[7]);
      Report report = validate(source, result, page, x, y, width, height, tolerance);
      System.out.println(report.json());
    } catch (Exception error) {
      System.err.println("{\"ok\":false,\"code\":\"PAdES_INVALID\",\"message\":\"" + escape(safe(error.getMessage())) + "\"}");
      System.exit(2);
    }
  }

  private static Report validate(Path source, Path result, int expectedPage, float expectedX, float expectedY, float expectedWidth, float expectedHeight, float tolerance) throws Exception {
    if (Files.size(result) <= Files.size(source)) throw new IllegalStateException("result has no incremental revision");
    assertPrefix(source, result);

    List<AdvancedSignature> sourceSignatures = signatures(source);
    List<AdvancedSignature> resultSignatures = signatures(result);
    if (resultSignatures.size() != sourceSignatures.size() + 1) throw new IllegalStateException("signature count mismatch");
    validateCryptography(sourceSignatures, "previous signature invalid");
    validateCryptography(resultSignatures, "result signature invalid");

    AdvancedSignature newest = resultSignatures.get(resultSignatures.size() - 1);
    if (newest.getSigningCertificateToken() == null) throw new IllegalStateException("signing certificate missing");
    X509Certificate certificate = newest.getSigningCertificateToken().getCertificate();
    certificate.checkValidity();
    boolean[] usage = certificate.getKeyUsage();
    if (usage != null && (usage.length == 0 || !usage[0])) throw new IllegalStateException("certificate does not allow digital signature");

    FieldBox field = newestField(result);
    if (field.page != expectedPage
      || Math.abs(field.x - expectedX) > tolerance
      || Math.abs(field.y - expectedY) > tolerance
      || Math.abs(field.width - expectedWidth) > tolerance
      || Math.abs(field.height - expectedHeight) > tolerance) {
      throw new IllegalStateException("signature field mismatch");
    }

    String sha1 = fingerprint(certificate, "SHA-1");
    String sha256 = fingerprint(certificate, "SHA-256");
    return new Report(
      resultSignatures.size(), sourceSignatures.size(), sha1, sha256,
      certificate.getSubjectX500Principal().getName(), certificate.getIssuerX500Principal().getName(),
      certificate.getSerialNumber().toString(16).toUpperCase(Locale.ROOT), field.signingTime,
      field.page, field.x, field.y, field.width, field.height,
      HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(result)))
    );
  }

  private static List<AdvancedSignature> signatures(Path path) {
    PDFDocumentValidator validator = new PDFDocumentValidator(new FileDocument(path.toFile()));
    validator.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
    validator.setCertificateVerifier(new CommonCertificateVerifier());
    return validator.getSignatures();
  }

  private static void validateCryptography(List<AdvancedSignature> signatures, String message) {
    for (AdvancedSignature signature : signatures) {
      signature.checkSignatureIntegrity();
      SignatureCryptographicVerification verification = signature.getSignatureCryptographicVerification();
      if (verification == null || !verification.isSignatureValid()) throw new IllegalStateException(message);
    }
  }

  private static FieldBox newestField(Path result) throws Exception {
    try (PDDocument document = Loader.loadPDF(result.toFile())) {
      PDSignature newest = document.getSignatureDictionaries().stream()
        .max((left, right) -> Long.compare(coveredEnd(left), coveredEnd(right)))
        .orElseThrow(() -> new IllegalStateException("signature dictionary missing"));
      int[] range = newest.getByteRange();
      if (range == null || range.length != 4 || range[0] != 0 || range[1] < 1 || range[2] <= range[1] || range[3] < 1 || (long) range[2] + range[3] != Files.size(result)) {
        throw new IllegalStateException("invalid signature byte range");
      }
      if (document.getDocumentCatalog().getAcroForm() == null) throw new IllegalStateException("signature field missing");
      for (PDField candidate : document.getDocumentCatalog().getAcroForm().getFieldTree()) {
        if (!(candidate instanceof PDSignatureField field) || field.getSignature() == null || !Arrays.equals(field.getSignature().getByteRange(), range)) continue;
        PDAnnotationWidget widget = field.getWidgets().stream().findFirst().orElseThrow(() -> new IllegalStateException("signature widget missing"));
        PDPage widgetPage = widget.getPage();
        int page = widgetPage == null ? findPage(document, widget) : document.getPages().indexOf(widgetPage);
        if (page < 0) throw new IllegalStateException("signature page missing");
        PDRectangle box = widget.getRectangle();
        if (box == null || box.getWidth() <= 0 || box.getHeight() <= 0) throw new IllegalStateException("signature bounds invalid");
        Instant signingTime = newest.getSignDate() == null ? null : newest.getSignDate().toInstant();
        return new FieldBox(page + 1, box.getLowerLeftX(), box.getLowerLeftY(), box.getWidth(), box.getHeight(), signingTime);
      }
      throw new IllegalStateException("new signature is not attached to a visible field");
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
  private record Report(int signatureCount, int sourceSignatureCount, String fingerprint, String fingerprintSha256, String subject, String issuer, String serial, Instant signingTime, int page, float x, float y, float width, float height, String resultSha256) {
    String json() {
      return String.format(Locale.ROOT,
        "{\"ok\":true,\"signatureCount\":%d,\"sourceSignatureCount\":%d,\"fingerprint\":\"%s\",\"fingerprintSha256\":\"%s\",\"subject\":\"%s\",\"issuer\":\"%s\",\"serial\":\"%s\",\"signingTime\":%s,\"page\":%d,\"x\":%.4f,\"y\":%.4f,\"width\":%.4f,\"height\":%.4f,\"resultSha256\":\"%s\",\"validationStatus\":\"cryptographically_valid\",\"padesLevel\":\"PAdES_BASELINE_B\"}",
        signatureCount, sourceSignatureCount, fingerprint, fingerprintSha256, escape(subject), escape(issuer), escape(serial),
        signingTime == null ? "null" : "\"" + signingTime + "\"", page, x, y, width, height, resultSha256);
    }
  }
}
