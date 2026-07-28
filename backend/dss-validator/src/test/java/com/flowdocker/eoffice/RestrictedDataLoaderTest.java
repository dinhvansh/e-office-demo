package com.flowdocker.eoffice;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RestrictedDataLoaderTest {
  @Test void rejectsUnsupportedProtocols() {
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("file:///etc/passwd"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("ldap://example.test/cert"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("not a url"));
  }

  @Test void rejectsPrivateAndLoopbackDestinations() {
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://127.0.0.1/a"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://192.168.1.1/a"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://[::1]/a"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://[fd00::1]/a"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://[::ffff:127.0.0.1]/a"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://2130706433/a"));
  }

  @Test void rejectsUserInfoAndUnapprovedProtocols() {
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("https://user:pass@example.com/a"));
    assertThrows(IllegalArgumentException.class, () -> RestrictedDataLoader.validate("http://example.com/a", java.util.Set.of("https"), new RestrictedDataLoader.ValidatingDnsResolver()));
  }

  @Test void configFailsClosedForUnsupportedTargetAndProtocols() {
    assertThrows(IllegalArgumentException.class, () -> PadesProcessorConfig.from(Map.of("PADES_TARGET_LEVEL", "LT")));
    assertThrows(IllegalArgumentException.class, () -> PadesProcessorConfig.from(Map.of("PADES_ALLOWED_REVOCATION_PROTOCOLS", "http,file")));
    assertTrue(PadesProcessorConfig.from(Map.of()).allowedProtocols().containsAll(java.util.Set.of("http", "https")));
  }

  @Test void revocationFreshnessRejectsFutureAndExpiredResponses() {
    java.util.Date now = new java.util.Date();
    assertTrue(!DssOcspDataSource.isFresh(new java.util.Date(now.getTime() + 600_000), new java.util.Date(now.getTime() + 1_000_000), 1000));
    assertTrue(!DssOcspDataSource.isFresh(new java.util.Date(now.getTime() - 600_000), new java.util.Date(now.getTime() - 300_000), 1000));
  }
}
