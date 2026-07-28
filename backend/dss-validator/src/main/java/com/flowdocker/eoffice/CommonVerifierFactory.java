package com.flowdocker.eoffice;

import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier;
import eu.europa.esig.dss.spi.validation.RevocationDataVerifier;
import eu.europa.esig.dss.spi.x509.CommonTrustedCertificateSource;
import eu.europa.esig.dss.spi.x509.KeyStoreCertificateSource;
import eu.europa.esig.dss.spi.x509.aia.DefaultAIASource;

import java.nio.file.Files;

/** Shared DSS verifier construction for validation and LT augmentation. */
public final class CommonVerifierFactory {
  private CommonVerifierFactory() {}

  public static Context create(PadesProcessorConfig config) throws Exception {
    return create(config, false);
  }

  public static Context createForLt(PadesProcessorConfig config) throws Exception {
    config.requireLtConfiguration();
    return create(config, true);
  }

  private static Context create(PadesProcessorConfig config, boolean strictLt) throws Exception {
    CommonCertificateVerifier verifier = new CommonCertificateVerifier();
    RestrictedDataLoader loader = new RestrictedDataLoader(config);
    if (config.isLtEnrichmentEnabled() && config.hasLtConfiguration()) {
      verifier.setAIASource(new DefaultAIASource(loader));
      verifier.setOcspSource(new DssOcspDataSource(loader));
      verifier.setCrlSource(new DssCrlDataSource(loader));
      verifier.setRevocationFallback(true);
      verifier.setRevocationDataLoadingStrategyFactory(new eu.europa.esig.dss.spi.validation.OCSPFirstRevocationDataLoadingStrategyFactory());
      RevocationDataVerifier revocationVerifier = RevocationDataVerifier.createDefaultRevocationDataVerifier();
      revocationVerifier.setCheckRevocationFreshnessNextUpdate(true);
      verifier.setRevocationDataVerifier(revocationVerifier);
      verifier.setCheckRevocationForUntrustedChains(true);
      if (!Files.isRegularFile(config.truststorePath()) || !Files.isReadable(config.truststorePath())) {
        if (strictLt) throw new IllegalArgumentException("PADES_LT_CONFIG_INVALID");
        return new Context(verifier, loader);
      }
      KeyStoreCertificateSource keyStore;
      try {
        keyStore = new KeyStoreCertificateSource(config.truststorePath().toFile(), config.truststoreType(), config.truststorePassword().toCharArray());
      } catch (Exception error) {
        if (strictLt) throw new IllegalArgumentException("PADES_LT_CONFIG_INVALID", error);
        return new Context(verifier, loader);
      }
      if (keyStore.getNumberOfCertificates() == 0) {
        if (strictLt) throw new IllegalArgumentException("PADES_LT_CONFIG_INVALID");
        return new Context(verifier, loader);
      }
      CommonTrustedCertificateSource trusted = new CommonTrustedCertificateSource();
      trusted.importAsTrusted(keyStore);
      verifier.setTrustedCertSources(trusted);
    }
    return new Context(verifier, loader);
  }

  public record Context(CommonCertificateVerifier verifier, RestrictedDataLoader loader) {}
}
