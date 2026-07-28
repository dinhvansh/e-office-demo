package com.flowdocker.eoffice;

import eu.europa.esig.dss.model.x509.CertificateToken;
import eu.europa.esig.dss.enumerations.CertificateStatus;
import eu.europa.esig.dss.spi.DSSRevocationUtils;
import eu.europa.esig.dss.spi.x509.revocation.ocsp.OCSPSource;
import eu.europa.esig.dss.spi.x509.revocation.ocsp.OCSPToken;
import org.bouncycastle.asn1.ASN1OctetString;
import org.bouncycastle.asn1.ASN1Primitive;
import org.bouncycastle.asn1.x509.AccessDescription;
import org.bouncycastle.asn1.x509.AuthorityInformationAccess;
import org.bouncycastle.asn1.x509.GeneralName;
import org.bouncycastle.cert.ocsp.BasicOCSPResp;
import org.bouncycastle.cert.ocsp.OCSPReq;
import org.bouncycastle.cert.ocsp.OCSPReqBuilder;
import org.bouncycastle.cert.ocsp.OCSPResp;
import org.bouncycastle.cert.ocsp.SingleResp;
import org.bouncycastle.cert.ocsp.RespID;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509CertificateHolder;
import org.bouncycastle.operator.jcajce.JcaContentVerifierProviderBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;

import java.net.URI;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.util.Date;
import java.util.ArrayList;
import java.util.List;

/** Retrieves OCSP tokens and rejects unusable responses before DSS fallback selection. */
public final class DssOcspDataSource implements OCSPSource {
  private static final String OCSP_METHOD = "1.3.6.1.5.5.7.48.1";
  private static final long MAX_AGE_WITHOUT_NEXT_UPDATE_MS = Duration.ofHours(24).toMillis();
  private static final long CLOCK_SKEW_MS = Duration.ofMinutes(5).toMillis();
  private final RestrictedDataLoader loader;

  public DssOcspDataSource(RestrictedDataLoader loader) { this.loader = loader; }

  @Override public OCSPToken getRevocationToken(CertificateToken certificate, CertificateToken issuer) {
    for (String url : urls(certificate.getCertificate())) {
      try {
        OCSPReq request = new OCSPReqBuilder().addRequest(DSSRevocationUtils.getOCSPCertificateID(certificate, issuer, eu.europa.esig.dss.enumerations.DigestAlgorithm.SHA256)).build();
        loader.setContentType("application/ocsp-request");
        OCSPResp response = new OCSPResp(loader.post(url, request.getEncoded()));
        loader.diagnostic("ocsp status=" + response.getStatus() + " host=" + URI.create(url).getHost());
        OCSPToken token = validateResponse(response, certificate, issuer);
        if (token == null) continue;
        token.setSourceURL(url);
        loader.diagnostic("ocsp accepted status=" + token.getStatus() + " host=" + URI.create(url).getHost());
        return token;
      } catch (Exception error) {
        loader.diagnostic("ocsp parse_error=" + error.getClass().getSimpleName() + " host=" + URI.create(url).getHost());
      }
    }
    return null;
  }

  static OCSPToken validateResponse(OCSPResp response, CertificateToken certificate, CertificateToken issuer) {
    try {
      if (response.getStatus() != OCSPResp.SUCCESSFUL) return null;
      BasicOCSPResp basic = DSSRevocationUtils.fromRespToBasic(response);
      if (basic == null) return null;
      SingleResp single = DSSRevocationUtils.getLatestSingleResponse(basic, certificate, issuer);
      if (single == null) return null;
      OCSPToken token = new OCSPToken(basic, single, certificate, issuer);
      if (!token.isValid()) return null;
      if (!isAuthorizedResponder(basic, issuer)) return null;
      if (!isFresh(token.getThisUpdate(), token.getNextUpdate(), MAX_AGE_WITHOUT_NEXT_UPDATE_MS)) return null;
      if (CertificateStatus.UNKNOWN.equals(token.getStatus())) return null;
      return token;
    } catch (Exception error) {
      return null;
    }
  }

  static OCSPToken validateResponse(byte[] response, CertificateToken certificate, CertificateToken issuer) {
    try {
      return validateResponse(new OCSPResp(response), certificate, issuer);
    } catch (Exception error) {
      return null;
    }
  }

  private static boolean isAuthorizedResponder(BasicOCSPResp basic, CertificateToken issuer) throws Exception {
    var digestCalculator = new JcaDigestCalculatorProviderBuilder().build().get(RespID.HASH_SHA1);
    var issuerHolder = new JcaX509CertificateHolder(issuer.getCertificate());
    RespID issuerResponderId = new RespID(issuerHolder.getSubjectPublicKeyInfo(), digestCalculator);
    for (var responder : basic.getCerts()) {
      RespID responderId = new RespID(responder.getSubjectPublicKeyInfo(), digestCalculator);
      if (!responderId.equals(basic.getResponderId())) continue;
      if (responder.getSubjectPublicKeyInfo().equals(issuerHolder.getSubjectPublicKeyInfo())) return true;
      if (!responder.isSignatureValid(new JcaContentVerifierProviderBuilder().build(issuer.getCertificate()))) continue;
      var responderCertificate = new JcaX509CertificateConverter().getCertificate(responder);
      responderCertificate.checkValidity();
      var extendedKeyUsage = responderCertificate.getExtendedKeyUsage();
      return extendedKeyUsage != null && extendedKeyUsage.contains("1.3.6.1.5.5.7.3.9");
    }
    return issuerResponderId.equals(basic.getResponderId());
  }

  private static List<String> urls(X509Certificate certificate) {
    List<String> result = new ArrayList<>();
    try {
      byte[] extension = certificate.getExtensionValue(org.bouncycastle.asn1.x509.Extension.authorityInfoAccess.getId());
      if (extension == null) return result;
      AuthorityInformationAccess aia = AuthorityInformationAccess.getInstance(ASN1Primitive.fromByteArray(ASN1OctetString.getInstance(extension).getOctets()));
      for (AccessDescription access : aia.getAccessDescriptions()) {
        if (!OCSP_METHOD.equals(access.getAccessMethod().getId())) continue;
        GeneralName name = access.getAccessLocation();
        if (name.getTagNo() == GeneralName.uniformResourceIdentifier) result.add(URI.create(name.getName().toString()).toString());
      }
    } catch (Exception ignored) { }
    return result;
  }

  static boolean isFresh(Date thisUpdate, Date nextUpdate, long maxAgeWithoutNextUpdateMs) {
    if (thisUpdate == null) return false;
    long now = System.currentTimeMillis();
    if (thisUpdate.getTime() > now + CLOCK_SKEW_MS) return false;
    if (nextUpdate != null) return nextUpdate.getTime() + CLOCK_SKEW_MS >= now && nextUpdate.after(thisUpdate);
    return now - thisUpdate.getTime() <= maxAgeWithoutNextUpdateMs;
  }
}
