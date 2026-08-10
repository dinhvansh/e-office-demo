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
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import javax.naming.ldap.LdapName;
import javax.naming.ldap.Rdn;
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
    String appearanceType = a.getOrDefault("appearance-type", "TEXT_ONLY");
    if (!Set.of("TEXT_ONLY", "IMAGE_ONLY", "IMAGE_AND_TEXT", "INVISIBLE").contains(appearanceType)) throw new IllegalArgumentException("invalid appearance type");
    String layout = a.getOrDefault("layout", "AUTO");
    if (!Set.of("AUTO", "LEFT_IMAGE_RIGHT_TEXT", "TOP_IMAGE_BOTTOM_TEXT").contains(layout)) throw new IllegalArgumentException("invalid appearance layout");
    String text = new String(Base64.getDecoder().decode(a.getOrDefault("text64", "")), java.nio.charset.StandardCharsets.UTF_8); if (text.length() > 2000) throw new IllegalArgumentException("appearance text too long");
    DSSDocument input = new FileDocument(source.toFile()); int previousCount = signatureCount(input);
    try (MSCAPISignatureToken token = new MSCAPISignatureToken()) {
      DSSPrivateKeyEntry key = token.getKeys().stream().filter(k -> fingerprint(k.getCertificate().getCertificate()).equals(requested)).findFirst().orElseThrow(() -> new IllegalStateException("selected certificate/private key is unavailable"));
      PAdESSignatureParameters parameters = new PAdESSignatureParameters(); parameters.setSignatureLevel(SignatureLevel.PAdES_BASELINE_B); parameters.setDigestAlgorithm(DigestAlgorithm.SHA256); parameters.setSigningCertificate(key.getCertificate()); parameters.setCertificateChain(key.getCertificateChain()); parameters.setSignerName(key.getCertificate().getSubject().getPrettyPrintRFC2253());
      String reason = optionalBase64(a, "reason64", 200);
      String location = optionalBase64(a, "location64", 200);
      if (location.isBlank()) location = locationFromDistinguishedName(key.getCertificate().getCertificate().getSubjectX500Principal().getName());
      if (!reason.isBlank()) parameters.setReason(reason);
      if (!location.isBlank()) parameters.setLocation(location);
      SignatureFieldParameters field = new SignatureFieldParameters(); field.setPage(page); field.setOriginX(x); field.setOriginY(y); field.setWidth(width); field.setHeight(height); field.setRotation(VisualSignatureRotation.AUTOMATIC);
      if (!"INVISIBLE".equals(appearanceType)) {
        SignatureImageParameters image = new SignatureImageParameters();
        image.setFieldParameters(field);
        image.setBackgroundColor(java.awt.Color.WHITE);
        image.setImageScaling(ImageScaling.ZOOM_AND_CENTER);
        // DSS' built-in text/image layouter rejects otherwise valid small fields.
        // Render a single fitted image so every visual component scales to the
        // exact rectangle while the PAdES cryptographic signature is unchanged.
        image.setImage(new InMemoryDocument(renderAppearance(a, text, appearanceType, width, height), "appearance.png"));
        parameters.setImageParameters(image);
      }
      PAdESService service = new PAdESService(new CommonCertificateVerifier()); service.setPdfObjFactory(new PdfBoxDefaultObjectFactory()); ToBeSigned data = service.getDataToSign(input, parameters); SignatureValue value = token.sign(data, parameters.getDigestAlgorithm(), key); DSSDocument signed = service.signDocument(input, parameters, value); signed.save(output.toString());
      validate(source, output, previousCount, requested); byte[] result = Files.readAllBytes(output); return new Result(previousCount + 1, hex(MessageDigest.getInstance("SHA-256").digest(result)), result.length, requested);
    }
  }

  static byte[] renderAppearance(Map<String,String> args, String text, String appearanceType, float widthPt, float heightPt) throws IOException {
    int width = Math.max(160, Math.min(1600, Math.round(widthPt * 4)));
    int height = Math.max(80, Math.min(1200, Math.round(heightPt * 4)));
    BufferedImage canvas = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
    Graphics2D graphics = canvas.createGraphics();
    try {
      graphics.setColor(Color.WHITE); graphics.fillRect(0, 0, width, height);
      graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
      int padding = Math.max(4, Math.min(width, height) / 24);
      BufferedImage source = null;
      if (args.containsKey("image") && !"TEXT_ONLY".equals(appearanceType)) {
        source = ImageIO.read(Path.of(args.get("image")).toFile());
        if (source != null) source = trimVisibleContent(source);
      }
      boolean hasText = !"IMAGE_ONLY".equals(appearanceType) && !text.isBlank();
      if (source != null && !hasText) { drawFitted(graphics, source, padding, padding, width - 2 * padding, height - 2 * padding); return png(canvas); }
      int textX = padding, textY = padding, textWidth = width - 2 * padding, textHeight = height - 2 * padding;
      if (source != null) {
        String layout = args.getOrDefault("layout", "AUTO");
        boolean vertical = "TOP_IMAGE_BOTTOM_TEXT".equals(layout)
          || ("AUTO".equals(layout) && width < height * 1.5);
        if (vertical) {
          int imageHeight = Math.max(1, (int) (textHeight * .42)); drawFitted(graphics, source, padding, padding, textWidth, imageHeight);
          textY += imageHeight + padding; textHeight -= imageHeight + padding;
        } else {
          int imageWidth = Math.max(1, (int) (textWidth * .38)); drawFitted(graphics, source, padding, padding, imageWidth, textHeight);
          textX += imageWidth + padding; textWidth -= imageWidth + padding;
        }
      }
      drawFittedText(graphics, text, textX, textY, Math.max(1, textWidth), Math.max(1, textHeight));
      return png(canvas);
    } finally { graphics.dispose(); }
  }

  private static void drawFitted(Graphics2D g, BufferedImage image, int x, int y, int w, int h) {
    double scale = Math.min((double) w / image.getWidth(), (double) h / image.getHeight()); int dw = Math.max(1, (int) (image.getWidth() * scale)); int dh = Math.max(1, (int) (image.getHeight() * scale));
    g.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh, null);
  }

  private static BufferedImage trimVisibleContent(BufferedImage source) {
    int minX = source.getWidth(), minY = source.getHeight(), maxX = -1, maxY = -1;
    for (int y = 0; y < source.getHeight(); y++) {
      for (int x = 0; x < source.getWidth(); x++) {
        int argb = source.getRGB(x, y);
        int alpha = (argb >>> 24) & 0xff;
        int red = (argb >>> 16) & 0xff;
        int green = (argb >>> 8) & 0xff;
        int blue = argb & 0xff;
        if (alpha > 12 && (red < 248 || green < 248 || blue < 248)) {
          minX = Math.min(minX, x); minY = Math.min(minY, y);
          maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        }
      }
    }
    if (maxX < minX || maxY < minY) return source;
    return source.getSubimage(minX, minY, maxX - minX + 1, maxY - minY + 1);
  }

  private static void drawFittedText(Graphics2D g, String value, int x, int y, int w, int h) {
    String[] lines = value.replace("\r", "").split("\n"); int count = Math.min(lines.length, 5);
    for (int size = Math.max(5, Math.min(32, h / Math.max(1, count))); size >= 5; size--) {
      Font font = new Font("SansSerif", Font.PLAIN, size); FontMetrics metrics = g.getFontMetrics(font); int lineHeight = metrics.getHeight();
      if (lineHeight * count > h) continue;
      int baseline = y + Math.max(0, (h - lineHeight * count) / 2) + metrics.getAscent();
      for (int index = 0; index < count; index++) {
        if (index == 0) {
          Font labelFont = new Font("SansSerif", Font.BOLD, size);
          FontMetrics labelMetrics = g.getFontMetrics(labelFont);
          int checkSize = Math.max(8, Math.min(lineHeight, size + 4));
          int gap = Math.max(3, size / 4);
          drawVerifiedCheck(g, x, baseline - labelMetrics.getAscent(), checkSize);
          g.setFont(labelFont); g.setColor(new Color(0, 142, 66));
          String line = ellipsize(lines[index].trim(), labelMetrics, Math.max(1, w - checkSize - gap));
          g.drawString(line, x + checkSize + gap, baseline);
        } else {
          g.setFont(font); g.setColor(Color.BLACK);
          String line = ellipsize(lines[index].trim(), metrics, w);
          g.drawString(line, x, baseline + index * lineHeight);
        }
      }
      return;
    }
  }

  private static void drawVerifiedCheck(Graphics2D g, int x, int y, int size) {
    Color previousColor = g.getColor();
    java.awt.Stroke previousStroke = g.getStroke();
    g.setColor(new Color(0, 142, 66));
    g.setStroke(new BasicStroke(Math.max(2f, size / 6f), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
    int left = x + Math.max(1, size / 8);
    int midX = x + Math.max(3, size * 2 / 5);
    int midY = y + Math.max(4, size * 3 / 4);
    int right = x + size - Math.max(1, size / 10);
    g.drawLine(left, y + size / 2, midX, midY);
    g.drawLine(midX, midY, right, y + Math.max(2, size / 5));
    g.setStroke(previousStroke);
    g.setColor(previousColor);
  }

  private static String ellipsize(String value, FontMetrics metrics, int width) {
    if (metrics.stringWidth(value) <= width) return value; String suffix = "…"; int end = value.length(); while (end > 0 && metrics.stringWidth(value.substring(0, end) + suffix) > width) end--; return value.substring(0, end) + suffix;
  }

  static String optionalBase64(Map<String,String> args, String key, int maxLength) {
    String encoded = args.get(key);
    if (encoded == null || encoded.isBlank()) return "";
    String value;
    try { value = new String(Base64.getDecoder().decode(encoded), java.nio.charset.StandardCharsets.UTF_8).trim(); }
    catch (IllegalArgumentException error) { throw new IllegalArgumentException("invalid " + key); }
    if (value.length() > maxLength || value.chars().anyMatch(Character::isISOControl)) throw new IllegalArgumentException("invalid " + key);
    return value;
  }

  static String locationFromDistinguishedName(String distinguishedName) {
    if (distinguishedName == null || distinguishedName.isBlank()) return "";
    String locality = "", country = "";
    try {
      for (Rdn rdn : new LdapName(distinguishedName).getRdns()) {
        String type = rdn.getType();
        if ("L".equalsIgnoreCase(type) || "LOCALITYNAME".equalsIgnoreCase(type)) locality = String.valueOf(rdn.getValue()).trim();
        if ("C".equalsIgnoreCase(type) || "COUNTRYNAME".equalsIgnoreCase(type)) country = String.valueOf(rdn.getValue()).trim();
      }
    } catch (Exception ignored) { return ""; }
    if (locality.isBlank()) return country;
    if (country.isBlank()) return locality;
    return locality + ", " + country;
  }
  private static byte[] png(BufferedImage image) throws IOException { ByteArrayOutputStream out = new ByteArrayOutputStream(); ImageIO.write(image, "png", out); return out.toByteArray(); }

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
