package com.flowdocker.eoffice;

import eu.europa.esig.dss.enumerations.*;
import eu.europa.esig.dss.model.*;
import eu.europa.esig.dss.model.signature.SignatureCryptographicVerification;
import eu.europa.esig.dss.pades.*;
import eu.europa.esig.dss.pades.signature.PAdESService;
import eu.europa.esig.dss.pades.validation.PDFDocumentValidator;
import eu.europa.esig.dss.pdf.pdfbox.PdfBoxDefaultObjectFactory;
import eu.europa.esig.dss.spi.signature.AdvancedSignature;
import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier;
import eu.europa.esig.dss.token.*;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.*;

/** Windows-MY/CSP/CNG backed PAdES-B-B signer. PIN prompting remains inside vendor middleware. */
public final class DssBridge {
  public static void main(String[] args) {
    try {
      if (args.length == 1 && "--version".equals(args[0])) { System.out.println("FlowDocker DSS bridge 0.2.0 (DSS 6.4 PAdES-B-B)"); return; }
      Map<String,String> a = parse(args); if (!"sign".equals(a.get("command"))) throw new IllegalArgumentException("unsupported command");
      Result result = sign(a); System.out.printf(Locale.ROOT, "RESULT signatures=%d sha256=%s size=%d fingerprint=%s%n", result.signatures, result.sha256, result.size, result.fingerprint);
    } catch (Exception error) {
      System.err.println("ERROR " + safe(error.getMessage())); System.exit(2);
    }
  }

  private static Result sign(Map<String,String> a) throws Exception {
    Path source = safeInput(a.get("source")); Path output = safeOutput(a.get("output")); String requested = required(a, "thumbprint").replaceAll("[^A-Fa-f0-9]", "").toUpperCase(Locale.ROOT);
    int page = integer(a, "page", 1, 100000); float x = decimal(a, "x", 0, 100000); float y = decimal(a, "y", 0, 100000); float width = decimal(a, "width", 0.01f, 100000); float height = decimal(a, "height", 0.01f, 100000);
    int rotation = integer(a, "rotation", 0, 270); if (!(rotation == 0 || rotation == 90 || rotation == 180 || rotation == 270)) throw new IllegalArgumentException("invalid rotation");
    String text = new String(Base64.getDecoder().decode(required(a, "text64")), java.nio.charset.StandardCharsets.UTF_8); if (text.length() > 2000) throw new IllegalArgumentException("appearance text too long");
    DSSDocument input = new FileDocument(source.toFile()); int previousCount = signatureCount(input);
    try (MSCAPISignatureToken token = new MSCAPISignatureToken()) {
      DSSPrivateKeyEntry key = token.getKeys().stream().filter(k -> fingerprint(k.getCertificate().getCertificate()).equals(requested)).findFirst().orElseThrow(() -> new IllegalStateException("selected certificate/private key is unavailable"));
      PAdESSignatureParameters parameters = new PAdESSignatureParameters(); parameters.setSignatureLevel(SignatureLevel.PAdES_BASELINE_B); parameters.setDigestAlgorithm(DigestAlgorithm.SHA256); parameters.setSigningCertificate(key.getCertificate()); parameters.setCertificateChain(key.getCertificateChain()); parameters.setSignerName(key.getCertificate().getSubject().getPrettyPrintRFC2253());
      SignatureFieldParameters field = new SignatureFieldParameters(); field.setPage(page); field.setOriginX(x); field.setOriginY(y); field.setWidth(width); field.setHeight(height); field.setRotation(VisualSignatureRotation.AUTOMATIC);
      SignatureImageTextParameters textParams = new SignatureImageTextParameters(); textParams.setText(text); textParams.setFont(new DSSJavaFont("SansSerif", java.awt.Font.PLAIN, 9)); textParams.setTextWrapping(TextWrapping.FILL_BOX_AND_LINEBREAK); textParams.setPadding(4);
      SignatureImageParameters image = new SignatureImageParameters(); image.setFieldParameters(field); image.setTextParameters(textParams); image.setBackgroundColor(java.awt.Color.WHITE); if (a.containsKey("image")) image.setImage(new FileDocument(Path.of(a.get("image")).toFile())); parameters.setImageParameters(image);
      PAdESService service = new PAdESService(new CommonCertificateVerifier()); service.setPdfObjFactory(new PdfBoxDefaultObjectFactory()); ToBeSigned data = service.getDataToSign(input, parameters); SignatureValue value = token.sign(data, parameters.getDigestAlgorithm(), key); DSSDocument signed = service.signDocument(input, parameters, value); signed.save(output.toString());
      validate(source, output, previousCount, requested); byte[] result = Files.readAllBytes(output); return new Result(previousCount + 1, hex(MessageDigest.getInstance("SHA-256").digest(result)), result.length, requested);
    }
  }

  private static void validate(Path source, Path output, int previousCount, String fingerprint) throws Exception {
    if (Files.size(output) <= Files.size(source)) throw new IllegalStateException("signed PDF has no incremental revision");
    try (InputStream left = Files.newInputStream(source); InputStream right = Files.newInputStream(output)) { int a, b; while ((a = left.read()) != -1) { b = right.read(); if (a != b) throw new IllegalStateException("source revision was rewritten"); } }
    PDFDocumentValidator validator = new PDFDocumentValidator(new FileDocument(output.toFile())); validator.setPdfObjFactory(new PdfBoxDefaultObjectFactory()); validator.setCertificateVerifier(new CommonCertificateVerifier()); List<AdvancedSignature> signatures = validator.getSignatures();
    if (signatures.size() != previousCount + 1) throw new IllegalStateException("expected one new PDF signature");
    for (AdvancedSignature signature : signatures) { signature.checkSignatureIntegrity(); SignatureCryptographicVerification verification = signature.getSignatureCryptographicVerification(); if (verification == null || !verification.isSignatureValid()) throw new IllegalStateException("cryptographic signature validation failed"); }
    AdvancedSignature newest = signatures.get(signatures.size() - 1); if (newest.getSigningCertificateToken() == null || !fingerprint(newest.getSigningCertificateToken().getCertificate()).equals(fingerprint)) throw new IllegalStateException("signing certificate mismatch");
  }

  private static int signatureCount(DSSDocument document) { PDFDocumentValidator validator = new PDFDocumentValidator(document); validator.setPdfObjFactory(new PdfBoxDefaultObjectFactory()); return validator.getSignatures().size(); }
  private static String fingerprint(X509Certificate cert) { try { return hex(MessageDigest.getInstance("SHA-1").digest(cert.getEncoded())); } catch (Exception e) { throw new IllegalStateException("certificate fingerprint unavailable"); } }
  private static Map<String,String> parse(String[] args) { Map<String,String> values = new HashMap<>(); if (args.length < 1) return values; values.put("command", args[0]); for (int i=1;i<args.length;i+=2) { if (i+1>=args.length || !args[i].startsWith("--") || values.put(args[i].substring(2), args[i+1]) != null) throw new IllegalArgumentException("invalid or duplicate argument"); } return values; }
  private static String required(Map<String,String> a, String key) { String value=a.get(key); if (value==null || value.isBlank()) throw new IllegalArgumentException("missing "+key); return value; }
  private static int integer(Map<String,String> a,String k,int min,int max){int v=Integer.parseInt(required(a,k));if(v<min||v>max)throw new IllegalArgumentException("invalid "+k);return v;}
  private static float decimal(Map<String,String> a,String k,float min,float max){float v=Float.parseFloat(required(a,k));if(!Float.isFinite(v)||v<min||v>max)throw new IllegalArgumentException("invalid "+k);return v;}
  private static Path safeInput(String value) throws IOException { Path p=Paths.get(required(Map.of("v",value),"v")).toAbsolutePath().normalize(); if(!Files.isRegularFile(p)||Files.size(p)>25L*1024*1024)throw new IllegalArgumentException("invalid source PDF"); return p; }
  private static Path safeOutput(String value) throws IOException { Path p=Paths.get(required(Map.of("v",value),"v")).toAbsolutePath().normalize(); if(p.getParent()==null||!Files.isDirectory(p.getParent())||Files.exists(p))throw new IllegalArgumentException("invalid output path"); return p; }
  private static String hex(byte[] bytes){return java.util.HexFormat.of().withUpperCase().formatHex(bytes);}
  private static String safe(String value){if(value==null)return "operation failed";String clean=value.replaceAll("[\r\n\t]"," ").replaceAll("(?i)(pin|password|token)=[^ ]+","$1=<redacted>");return clean.substring(0,Math.min(300,clean.length()));}
  private record Result(int signatures,String sha256,long size,String fingerprint){}
}
