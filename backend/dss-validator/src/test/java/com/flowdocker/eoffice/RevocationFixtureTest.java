package com.flowdocker.eoffice;

import eu.europa.esig.dss.enumerations.CertificateStatus;
import eu.europa.esig.dss.model.x509.CertificateToken;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.BasicConstraints;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.KeyUsage;
import org.bouncycastle.cert.X509v2CRLBuilder;
import org.bouncycastle.cert.jcajce.JcaX509CRLConverter;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509CertificateHolder;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.cert.ocsp.CertificateID;
import org.bouncycastle.cert.ocsp.OCSPResp;
import org.bouncycastle.cert.ocsp.OCSPRespBuilder;
import org.bouncycastle.cert.ocsp.RevokedStatus;
import org.bouncycastle.cert.ocsp.UnknownStatus;
import org.bouncycastle.cert.ocsp.jcajce.JcaBasicOCSPRespBuilder;
import org.bouncycastle.cert.ocsp.jcajce.JcaCertificateID;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RevocationFixtureTest {
  @Test void crlDistinguishesGoodRevokedMalformedWrongIssuerInvalidSignatureAndStale() throws Exception {
    Pki pki = pki(); CertificateToken issuer = new CertificateToken(pki.root());
    assertEquals(CertificateStatus.GOOD, DssCrlDataSource.validateResponse(crl(pki, false, false, pki.rootKeys()).getEncoded(), issuer).getStatus());
    java.security.cert.X509CRL revoked = crl(pki, true, false, pki.rootKeys());
    assertTrue(revoked.isRevoked(pki.signer()));
    assertNotNull(DssCrlDataSource.validateResponse(revoked.getEncoded(), issuer));
    assertNull(DssCrlDataSource.validateResponse(new byte[] { 1, 2, 3 }, issuer));
    Pki other = pki();
    assertNull(DssCrlDataSource.validateResponse(crl(other, false, false, other.rootKeys()).getEncoded(), issuer));
    assertNull(DssCrlDataSource.validateResponse(crl(pki, false, false, other.rootKeys()).getEncoded(), issuer));
    assertNull(DssCrlDataSource.validateResponse(crl(pki, false, true, pki.rootKeys()).getEncoded(), issuer));
  }

  @Test void ocspDistinguishesGoodRevokedUnknownMalformedInvalidStaleAndWrongCertId() throws Exception {
    Pki pki = pki(); CertificateToken certificate = new CertificateToken(pki.signer()); CertificateToken issuer = new CertificateToken(pki.root());
    assertEquals(CertificateStatus.GOOD, DssOcspDataSource.validateResponse(ocsp(pki, null, false, pki.signer().getSerialNumber(), pki.rootKeys()), certificate, issuer).getStatus());
    assertEquals(CertificateStatus.REVOKED, DssOcspDataSource.validateResponse(ocsp(pki, new RevokedStatus(new Date(), 0), false, pki.signer().getSerialNumber(), pki.rootKeys()), certificate, issuer).getStatus());
    assertNull(DssOcspDataSource.validateResponse(ocsp(pki, new UnknownStatus(), false, pki.signer().getSerialNumber(), pki.rootKeys()), certificate, issuer));
    assertNull(DssOcspDataSource.validateResponse(new byte[] { 48, 3, 10, 1, 6 }, certificate, issuer));
    Pki other = pki();
    assertNull(DssOcspDataSource.validateResponse(ocsp(pki, null, false, pki.signer().getSerialNumber(), other.rootKeys()), certificate, issuer));
    assertNull(DssOcspDataSource.validateResponse(ocsp(pki, null, false, pki.signer().getSerialNumber(), other.rootKeys(), other.root()), certificate, issuer));
    assertNull(DssOcspDataSource.validateResponse(ocsp(pki, null, true, pki.signer().getSerialNumber(), pki.rootKeys()), certificate, issuer));
    assertNull(DssOcspDataSource.validateResponse(ocsp(pki, null, false, pki.signer().getSerialNumber().add(BigInteger.ONE), pki.rootKeys()), certificate, issuer));
  }

  private static OCSPResp ocsp(Pki pki, org.bouncycastle.cert.ocsp.CertificateStatus status, boolean stale,
      BigInteger serial, KeyPair signingKeys) throws Exception {
    return ocsp(pki, status, stale, serial, signingKeys, pki.root());
  }

  private static OCSPResp ocsp(Pki pki, org.bouncycastle.cert.ocsp.CertificateStatus status, boolean stale,
      BigInteger serial, KeyPair signingKeys, X509Certificate responderCertificate) throws Exception {
    var calculators = new JcaDigestCalculatorProviderBuilder().build();
    var calculator = calculators.get(new org.bouncycastle.asn1.x509.AlgorithmIdentifier(
      org.bouncycastle.asn1.nist.NISTObjectIdentifiers.id_sha256));
    var id = new JcaCertificateID(calculator, pki.root(), serial);
    var responderCalculator = calculators.get(new org.bouncycastle.asn1.x509.AlgorithmIdentifier(
      org.bouncycastle.asn1.oiw.OIWObjectIdentifiers.idSHA1, org.bouncycastle.asn1.DERNull.INSTANCE));
    var builder = new JcaBasicOCSPRespBuilder(responderCertificate.getPublicKey(), responderCalculator);
    Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    Date thisUpdate = Date.from(stale ? now.minus(3, ChronoUnit.DAYS) : now.minus(1, ChronoUnit.MINUTES));
    Date nextUpdate = Date.from(stale ? now.minus(2, ChronoUnit.DAYS) : now.plus(1, ChronoUnit.DAYS));
    builder.addResponse(id, status, thisUpdate, nextUpdate, null);
    var basic = builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(signingKeys.getPrivate()),
      new org.bouncycastle.cert.X509CertificateHolder[] { new JcaX509CertificateHolder(responderCertificate) }, new Date());
    return new OCSPResp(new OCSPRespBuilder().build(OCSPRespBuilder.SUCCESSFUL, basic).getEncoded());
  }

  private static java.security.cert.X509CRL crl(Pki pki, boolean revoked, boolean stale, KeyPair signingKeys) throws Exception {
    Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    X509v2CRLBuilder builder = new X509v2CRLBuilder(new X500Name(pki.root().getSubjectX500Principal().getName()),
      Date.from(stale ? now.minus(3, ChronoUnit.DAYS) : now.minus(1, ChronoUnit.MINUTES)));
    builder.setNextUpdate(Date.from(stale ? now.minus(2, ChronoUnit.DAYS) : now.plus(1, ChronoUnit.DAYS)));
    if (revoked) builder.addCRLEntry(pki.signer().getSerialNumber(), Date.from(now.minus(1, ChronoUnit.HOURS)), 0);
    return new JcaX509CRLConverter().getCRL(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(signingKeys.getPrivate())));
  }

  private static Pki pki() throws Exception {
    KeyPair rootKeys = keys(); Instant now = Instant.now(); X500Name rootName = new X500Name("CN=PR2 Root " + System.nanoTime());
    var rootBuilder = new JcaX509v3CertificateBuilder(rootName, serial(), Date.from(now.minus(1, ChronoUnit.DAYS)), Date.from(now.plus(30, ChronoUnit.DAYS)), rootName, rootKeys.getPublic());
    rootBuilder.addExtension(Extension.basicConstraints, true, new BasicConstraints(true)); rootBuilder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.keyCertSign | KeyUsage.cRLSign));
    X509Certificate root = new JcaX509CertificateConverter().getCertificate(rootBuilder.build(new JcaContentSignerBuilder("SHA256withRSA").build(rootKeys.getPrivate())));
    KeyPair signerKeys = keys(); var signerBuilder = new JcaX509v3CertificateBuilder(rootName, serial(), Date.from(now.minus(1, ChronoUnit.DAYS)), Date.from(now.plus(30, ChronoUnit.DAYS)), new X500Name("CN=PR2 Signer"), signerKeys.getPublic());
    signerBuilder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false)); signerBuilder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature));
    X509Certificate signer = new JcaX509CertificateConverter().getCertificate(signerBuilder.build(new JcaContentSignerBuilder("SHA256withRSA").build(rootKeys.getPrivate())));
    return new Pki(rootKeys, root, signer);
  }
  private static KeyPair keys() throws Exception { KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA"); generator.initialize(2048); return generator.generateKeyPair(); }
  private static BigInteger serial() { return BigInteger.valueOf(System.nanoTime()).abs().add(BigInteger.ONE); }
  private record Pki(KeyPair rootKeys, X509Certificate root, X509Certificate signer) {}
}
