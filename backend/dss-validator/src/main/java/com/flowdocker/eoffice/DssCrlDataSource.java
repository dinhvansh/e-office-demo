package com.flowdocker.eoffice;

import eu.europa.esig.dss.crl.CRLUtils;
import eu.europa.esig.dss.model.x509.CertificateToken;
import eu.europa.esig.dss.spi.x509.revocation.crl.CRLSource;
import eu.europa.esig.dss.spi.x509.revocation.crl.CRLToken;
import org.bouncycastle.asn1.ASN1OctetString;
import org.bouncycastle.asn1.ASN1Primitive;
import org.bouncycastle.asn1.x509.DistributionPoint;
import org.bouncycastle.asn1.x509.DistributionPointName;
import org.bouncycastle.asn1.x509.GeneralName;
import org.bouncycastle.asn1.x509.GeneralNames;
import org.bouncycastle.asn1.x509.CRLDistPoint;
import org.bouncycastle.asn1.x509.Extension;

import java.net.URI;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/** Retrieves signed, current CRLs for DSS validation and OCSP fallback. */
public final class DssCrlDataSource implements CRLSource {
  private static final long MAX_AGE_WITHOUT_NEXT_UPDATE_MS = Duration.ofDays(7).toMillis();
  private final RestrictedDataLoader loader;

  public DssCrlDataSource(RestrictedDataLoader loader) { this.loader = loader; }

  @Override public CRLToken getRevocationToken(CertificateToken certificate, CertificateToken issuer) {
    for (String url : urls(certificate.getCertificate())) {
      try {
        CRLToken token = validateResponse(loader.get(url), issuer);
        if (token == null) continue;
        token.setSourceURL(url);
        loader.diagnostic("crl accepted status=" + token.getStatus() + " host=" + URI.create(url).getHost());
        return token;
      } catch (Exception error) {
        loader.diagnostic("crl parse_error=" + error.getClass().getSimpleName() + " host=" + URI.create(url).getHost());
      }
    }
    return null;
  }

  static CRLToken validateResponse(byte[] response, CertificateToken issuer) {
    try {
      var validity = CRLUtils.buildCRLValidity(CRLUtils.buildCRLBinary(response), issuer);
      if (!validity.isValid()) return null;
      CRLToken token = new CRLToken(issuer, validity);
      if (!token.isValid()) return null;
      if (!DssOcspDataSource.isFresh(token.getThisUpdate(), token.getNextUpdate(), MAX_AGE_WITHOUT_NEXT_UPDATE_MS)) return null;
      return token;
    } catch (Exception error) {
      return null;
    }
  }

  private static List<String> urls(X509Certificate certificate) {
    List<String> result = new ArrayList<>();
    try {
      byte[] extension = certificate.getExtensionValue(Extension.cRLDistributionPoints.getId());
      if (extension == null) return result;
      CRLDistPoint points = CRLDistPoint.getInstance(ASN1Primitive.fromByteArray(ASN1OctetString.getInstance(extension).getOctets()));
      for (DistributionPoint point : points.getDistributionPoints()) {
        DistributionPointName name = point.getDistributionPoint();
        if (name == null || name.getType() != DistributionPointName.FULL_NAME) continue;
        GeneralNames names = GeneralNames.getInstance(name.getName());
        for (GeneralName general : names.getNames()) {
          if (general.getTagNo() == GeneralName.uniformResourceIdentifier) result.add(URI.create(general.getName().toString()).toString());
        }
      }
    } catch (Exception ignored) { }
    return result;
  }
}
