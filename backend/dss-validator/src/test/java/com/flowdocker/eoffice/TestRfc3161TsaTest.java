package com.flowdocker.eoffice;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import eu.europa.esig.dss.enumerations.DigestAlgorithm;
import eu.europa.esig.dss.enumerations.SignatureLevel;
import eu.europa.esig.dss.model.FileDocument;
import eu.europa.esig.dss.model.TimestampBinary;
import eu.europa.esig.dss.model.x509.CertificateToken;
import eu.europa.esig.dss.pades.PAdESSignatureParameters;
import eu.europa.esig.dss.pades.signature.PAdESService;
import eu.europa.esig.dss.pades.validation.PDFDocumentValidator;
import eu.europa.esig.dss.pdf.pdfbox.PdfBoxDefaultObjectFactory;
import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier;
import eu.europa.esig.dss.spi.x509.CommonTrustedCertificateSource;
import eu.europa.esig.dss.spi.x509.revocation.crl.ExternalResourcesCRLSource;
import eu.europa.esig.dss.spi.x509.tsp.KeyEntityTSPSource;
import eu.europa.esig.dss.token.KeyStoreSignatureTokenConnection;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.BasicConstraints;
import org.bouncycastle.asn1.x509.ExtendedKeyUsage;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.KeyPurposeId;
import org.bouncycastle.asn1.x509.KeyUsage;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.X509v2CRLBuilder;
import org.bouncycastle.cert.jcajce.JcaX509CRLConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.cms.CMSSignedData;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.tsp.TimeStampToken;
import org.bouncycastle.tsp.TimeStampRequest;
import org.bouncycastle.tsp.TimeStampRequestGenerator;
import org.bouncycastle.tsp.TimeStampResponse;
import org.bouncycastle.tsp.TimeStampResponseGenerator;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoGeneratorBuilder;
import org.bouncycastle.cert.jcajce.JcaX509CertificateHolder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;
import org.bouncycastle.util.CollectionStore;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.Test;

/** Test-only RFC 3161 infrastructure; it is not a production or public trust anchor. */
class TestRfc3161TsaTest {
  @Test void createsARealSha256Rfc3161TokenWithTimestampingEku() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    KeyPair keyPair = generator.generateKeyPair();
    Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    X500Name subject = new X500Name("CN=FlowDocker Test TSA");
    var certificateBuilder = new JcaX509v3CertificateBuilder(
      subject, BigInteger.valueOf(System.nanoTime()).abs().add(BigInteger.ONE),
      Date.from(now.minus(1, ChronoUnit.DAYS)), Date.from(now.plus(30, ChronoUnit.DAYS)),
      subject, keyPair.getPublic());
    certificateBuilder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
    certificateBuilder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature));
    certificateBuilder.addExtension(Extension.extendedKeyUsage, true, new ExtendedKeyUsage(KeyPurposeId.id_kp_timeStamping));
    X509Certificate certificate = new JcaX509CertificateConverter().getCertificate(
      certificateBuilder.build(new JcaContentSignerBuilder("SHA256withRSA").build(keyPair.getPrivate())));

    KeyEntityTSPSource source = new KeyEntityTSPSource(keyPair.getPrivate(), certificate, List.of(certificate));
    source.setTsaPolicy("1.3.6.1.4.1.55555.2.1");
    source.setAcceptedDigestAlgorithms(List.of(DigestAlgorithm.SHA256));
    byte[] digest = MessageDigest.getInstance("SHA-256").digest("FlowDocker PR2".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    TimestampBinary binary = source.getTimeStampResponse(DigestAlgorithm.SHA256, digest);

    TimeStampToken token = new TimeStampToken(new CMSSignedData(binary.getBytes()));
    assertNotNull(token.getTimeStampInfo().getGenTime());
    assertEquals("1.3.6.1.4.1.55555.2.1", token.getTimeStampInfo().getPolicy().getId());
    assertArrayEquals(digest, token.getTimeStampInfo().getMessageImprintDigest());
    token.validate(new JcaSimpleSignerInfoVerifierBuilder().build(certificate));
  }

  @Test void rejectsWrongImprintWrongNonceAndMalformedRfc3161Responses() throws Exception {
    KeyPair rootKeys = rsaKeyPair();
    X509Certificate rootCertificate = caCertificate(rootKeys, "CN=Fixture TSA Root");
    KeyPair tsaKeys = rsaKeyPair();
    X509Certificate tsaCertificate = issuedCertificate(tsaKeys, "CN=FlowDocker Fixture TSA", true, rootKeys, rootCertificate);
    var signerInfo = new JcaSimpleSignerInfoGeneratorBuilder().build("SHA256withRSA", tsaKeys.getPrivate(), tsaCertificate);
    var digestCalculator = new JcaDigestCalculatorProviderBuilder().build().get(
      new org.bouncycastle.asn1.x509.AlgorithmIdentifier(
        org.bouncycastle.asn1.oiw.OIWObjectIdentifiers.idSHA1, org.bouncycastle.asn1.DERNull.INSTANCE));
    var generator = new org.bouncycastle.tsp.TimeStampTokenGenerator(signerInfo, digestCalculator,
      new org.bouncycastle.asn1.ASN1ObjectIdentifier("1.3.6.1.4.1.55555.2.1"));
    generator.addCertificates(new CollectionStore<>(List.of(new JcaX509CertificateHolder(tsaCertificate))));
    TimeStampRequestGenerator requestGenerator = new TimeStampRequestGenerator();
    requestGenerator.setCertReq(true);
    byte[] digest = MessageDigest.getInstance("SHA-256").digest("fixture".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    TimeStampRequest request = requestGenerator.generate(DigestAlgorithm.SHA256.getOid(), digest, BigInteger.valueOf(11));
    TimeStampResponse response = new TimeStampResponseGenerator(generator, java.util.Set.of(DigestAlgorithm.SHA256.getOid())).generate(request, BigInteger.ONE, new Date());
    assertNotNull(PadesLtAugmenter.validateTimestampResponse(response.getEncoded(), request));
    TimeStampRequest wrongImprint = requestGenerator.generate(DigestAlgorithm.SHA256.getOid(), new byte[32], BigInteger.valueOf(11));
    assertEquals("PADES_TSA_IMPRINT_MISMATCH", assertThrows(IllegalStateException.class,
      () -> PadesLtAugmenter.validateTimestampResponse(response.getEncoded(), wrongImprint)).getMessage());
    TimeStampRequest wrongNonce = requestGenerator.generate(DigestAlgorithm.SHA256.getOid(), digest, BigInteger.valueOf(12));
    assertEquals("PADES_TSA_NONCE_MISMATCH", assertThrows(IllegalStateException.class,
      () -> PadesLtAugmenter.validateTimestampResponse(response.getEncoded(), wrongNonce)).getMessage());
    assertEquals("PADES_TSA_RESPONSE_INVALID", assertThrows(IllegalStateException.class,
      () -> PadesLtAugmenter.validateTimestampResponse(new byte[] { 1, 2, 3 }, request)).getMessage());
    assertEquals("PADES_TSA_RESPONSE_EMPTY", assertThrows(IllegalStateException.class,
      () -> PadesLtAugmenter.validateTimestampResponse(new byte[0], request)).getMessage());
  }

  @Test void extendsARealPadesBaselineBRevisionWithDssAndTimestampEvidence() throws Exception {
    KeyPair rootKeys = rsaKeyPair();
    X509Certificate rootCertificate = caCertificate(rootKeys, "CN=FlowDocker Test Root");
    KeyPair signerKeys = rsaKeyPair();
    X509Certificate signerCertificate = issuedCertificate(signerKeys, "CN=FlowDocker Test Signer", false, rootKeys, rootCertificate);
    KeyPair tsaKeys = rsaKeyPair();
    X509Certificate tsaCertificate = issuedCertificate(tsaKeys, "CN=FlowDocker Test TSA", true, rootKeys, rootCertificate);
    CertificateToken signerToken = new CertificateToken(signerCertificate);

    java.nio.file.Path directory = java.nio.file.Files.createTempDirectory("pades-lt-test-");
    java.nio.file.Path source = directory.resolve("source.pdf");
    java.nio.file.Path signed = directory.resolve("signed.pdf");
    java.nio.file.Path enriched = directory.resolve("enriched.pdf");
    try {
      try (PDDocument document = new PDDocument()) {
        document.addPage(new PDPage());
        document.save(source.toFile());
      }
      CommonTrustedCertificateSource trust = new CommonTrustedCertificateSource();
      trust.addCertificate(new CertificateToken(rootCertificate));
      CommonCertificateVerifier verifier = new CommonCertificateVerifier();
      verifier.setTrustedCertSources(trust);
      verifier.setCrlSource(new ExternalResourcesCRLSource(new java.io.ByteArrayInputStream(
        crl(rootKeys, rootCertificate).getEncoded())));
      verifier.setRevocationFallback(true);

      char[] password = "test-only".toCharArray();
      java.security.KeyStore keyStore = java.security.KeyStore.getInstance("PKCS12");
      keyStore.load(null, password);
      keyStore.setKeyEntry("signer", signerKeys.getPrivate(), password, new java.security.cert.Certificate[] { signerCertificate, rootCertificate });
      java.io.ByteArrayOutputStream keyStoreBytes = new java.io.ByteArrayOutputStream();
      keyStore.store(keyStoreBytes, password);
      try (KeyStoreSignatureTokenConnection token = new KeyStoreSignatureTokenConnection(
        keyStoreBytes.toByteArray(), "PKCS12", new java.security.KeyStore.PasswordProtection(password))) {
        var key = token.getKeys().get(0);
        PAdESService signingService = new PAdESService(verifier);
        signingService.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
        PAdESSignatureParameters parameters = new PAdESSignatureParameters();
        parameters.setSignatureLevel(SignatureLevel.PAdES_BASELINE_B);
        parameters.setDigestAlgorithm(DigestAlgorithm.SHA256);
        parameters.setSigningCertificate(key.getCertificate());
        parameters.setCertificateChain(key.getCertificateChain());
        var toBeSigned = signingService.getDataToSign(new FileDocument(source.toFile()), parameters);
        signingService.signDocument(new FileDocument(source.toFile()), parameters,
          token.sign(toBeSigned, parameters.getDigestAlgorithm(), key)).save(signed.toString());
      }
      PDFDocumentValidator rawValidator = new PDFDocumentValidator(new FileDocument(signed.toFile()));
      rawValidator.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
      rawValidator.setCertificateVerifier(verifier);
      assertNotNull(rawValidator.getSignatures().get(0).getSigningCertificateToken());

      KeyEntityTSPSource tsp = new KeyEntityTSPSource(tsaKeys.getPrivate(), tsaCertificate, List.of(tsaCertificate, rootCertificate));
      tsp.setTsaPolicy("1.3.6.1.4.1.55555.2.1");
      tsp.setAcceptedDigestAlgorithms(List.of(DigestAlgorithm.SHA256));
      PadesLtAugmenter.augment(new FileDocument(signed.toFile()), verifier, tsp).save(enriched.toString());

      assertEquals(true, java.nio.file.Files.size(enriched) > java.nio.file.Files.size(signed));
      PDFDocumentValidator finalValidator = new PDFDocumentValidator(new FileDocument(enriched.toFile()));
      finalValidator.setPdfObjFactory(new PdfBoxDefaultObjectFactory());
      finalValidator.setCertificateVerifier(verifier);
      var signatures = finalValidator.getSignatures();
      assertEquals(1, signatures.size());
      assertEquals("PAdES_BASELINE_LT", signatures.get(0).getDataFoundUpToLevel().name());
      assertEquals(true, !signatures.get(0).getAllTimestamps().isEmpty());
      try (PDDocument document = Loader.loadPDF(enriched.toFile())) {
        assertNotNull(document.getDocumentCatalog().getCOSObject().getDictionaryObject(COSName.getPDFName("DSS")));
      }
      System.out.println("PR2 acceptance rawSha256=" + sha256(java.nio.file.Files.readAllBytes(signed))
        + " finalSha256=" + sha256(java.nio.file.Files.readAllBytes(enriched)) + " level=PAdES_BASELINE_LT dss=true timestamp=true crl=true");
    } finally {
      try (var files = java.nio.file.Files.walk(directory)) {
        files.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
          try { java.nio.file.Files.deleteIfExists(path); } catch (Exception ignored) {}
        });
      }
    }
  }

  private static KeyPair rsaKeyPair() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    return generator.generateKeyPair();
  }

  private static X509Certificate caCertificate(KeyPair keyPair, String name) throws Exception {
    Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    X500Name subject = new X500Name(name);
    var builder = new JcaX509v3CertificateBuilder(subject, BigInteger.valueOf(System.nanoTime()).abs().add(BigInteger.ONE),
      Date.from(now.minus(1, ChronoUnit.DAYS)), Date.from(now.plus(30, ChronoUnit.DAYS)), subject, keyPair.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(true));
    builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.keyCertSign | KeyUsage.cRLSign));
    return new JcaX509CertificateConverter().getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(keyPair.getPrivate())));
  }

  private static X509Certificate issuedCertificate(KeyPair subjectKeys, String name, boolean timestamping,
      KeyPair issuerKeys, X509Certificate issuerCertificate) throws Exception {
    Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    var builder = new JcaX509v3CertificateBuilder(new X500Name(issuerCertificate.getSubjectX500Principal().getName()),
      BigInteger.valueOf(System.nanoTime()).abs().add(BigInteger.ONE), Date.from(now.minus(1, ChronoUnit.DAYS)),
      Date.from(now.plus(30, ChronoUnit.DAYS)), new X500Name(name), subjectKeys.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
    builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature));
    if (timestamping) builder.addExtension(Extension.extendedKeyUsage, true, new ExtendedKeyUsage(KeyPurposeId.id_kp_timeStamping));
    return new JcaX509CertificateConverter().getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(issuerKeys.getPrivate())));
  }

  private static java.security.cert.X509CRL crl(KeyPair issuerKeys, X509Certificate issuerCertificate) throws Exception {
    Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    X509v2CRLBuilder builder = new X509v2CRLBuilder(
      new X500Name(issuerCertificate.getSubjectX500Principal().getName()), Date.from(now.minus(5, ChronoUnit.MINUTES)));
    builder.setNextUpdate(Date.from(now.plus(1, ChronoUnit.DAYS)));
    return new JcaX509CRLConverter().getCRL(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(issuerKeys.getPrivate())));
  }

  private static String sha256(byte[] value) throws Exception {
    return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
  }
}
