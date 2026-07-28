package com.flowdocker.eoffice;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PadesProcessorConfigTest {
  @Test void defaultsToOptionalBbWithoutTsaOrTruststore() {
    PadesProcessorConfig config = PadesProcessorConfig.from(Map.of());
    assertEquals("OPTIONAL", config.ltEnrichmentMode());
    assertEquals("B", config.requestedLevel());
    assertEquals("", config.tsaUrl());
  }

  @Test void legacyLtTargetMapsToRequiredAndRequiresTsaAndTruststore() {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
      () -> PadesProcessorConfig.from(Map.of("PADES_TARGET_LEVEL", "LT")));
    assertEquals("PADES_LT_CONFIG_INVALID", error.getMessage());
  }

  @Test void tsaCredentialsMustBeConfiguredAsAPair() {
    Map<String, String> environment = new HashMap<>();
    environment.put("PADES_LT_ENRICHMENT_MODE", "REQUIRED");
    environment.put("PADES_TRUSTSTORE_PATH", "C:/test/truststore.jks");
    environment.put("PADES_TSA_URL", "https://1.1.1.1/rfc3161");
    environment.put("PADES_TSA_USERNAME", "user");
    assertThrows(IllegalArgumentException.class, () -> PadesProcessorConfig.from(environment));
  }

  @Test void requiredModeRejectsInsecureTsaTransport() {
    Map<String, String> environment = new HashMap<>();
    environment.put("PADES_LT_ENRICHMENT_MODE", "REQUIRED");
    environment.put("PADES_TRUSTSTORE_PATH", "C:/test/truststore.jks");
    environment.put("PADES_TSA_URL", "http://1.1.1.1/rfc3161");
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () -> PadesProcessorConfig.from(environment));
    assertEquals("PADES_LT_CONFIG_INVALID", error.getMessage());
  }

  @Test void optionalAndDisabledDoNotRequireLtConfiguration() {
    assertEquals("OPTIONAL", PadesProcessorConfig.from(Map.of("PADES_LT_ENRICHMENT_MODE", "OPTIONAL")).ltEnrichmentMode());
    assertEquals("DISABLED", PadesProcessorConfig.from(Map.of("PADES_LT_ENRICHMENT_MODE", "DISABLED")).ltEnrichmentMode());
  }

  @Test void configuredUnreadableTruststoreFailsWithStableCode() {
    PadesProcessorConfig config = PadesProcessorConfig.from(Map.of(
      "PADES_LT_ENRICHMENT_MODE", "OPTIONAL",
      "PADES_TRUSTSTORE_PATH", "C:/does-not-exist/pades-truststore.jks",
      "PADES_TSA_URL", "https://1.1.1.1/rfc3161"
    ));
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
      () -> CommonVerifierFactory.createForLt(config));
    assertEquals("PADES_LT_CONFIG_INVALID", error.getMessage());
  }

  @Test void verifierUsesOcspFirstWithCrlFallback() throws Exception {
    CommonVerifierFactory.Context context = CommonVerifierFactory.create(PadesProcessorConfig.from(Map.of(
      "PADES_LT_ENRICHMENT_MODE", "OPTIONAL",
      "PADES_TRUSTSTORE_PATH", "C:/does-not-exist/pades-truststore.jks",
      "PADES_TSA_URL", "https://1.1.1.1/rfc3161"
    )));
    assertTrue(context.verifier().isRevocationFallback());
    assertTrue(context.verifier().getRevocationDataLoadingStrategyFactory()
      instanceof eu.europa.esig.dss.spi.validation.OCSPFirstRevocationDataLoadingStrategyFactory);
    assertNotNull(context.verifier().getOcspSource());
    assertNotNull(context.verifier().getCrlSource());
  }
}
