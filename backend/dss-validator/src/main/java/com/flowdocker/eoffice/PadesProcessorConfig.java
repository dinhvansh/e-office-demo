package com.flowdocker.eoffice;

import java.nio.file.Path;
import java.net.URI;
import java.util.Map;
import java.util.Locale;
import java.util.Set;

/** Process-local configuration for safe DSS validation. */
public record PadesProcessorConfig(
    String ltEnrichmentMode,
    Path truststorePath,
    String truststoreType,
    String truststorePassword,
    int connectTimeoutMs,
    int readTimeoutMs,
    int maxResponseBytes,
    int maxRedirects,
    String proxyHost,
    int proxyPort,
    Set<String> allowedProtocols,
    String tsaUrl,
    String tsaUsername,
    String tsaPassword,
    String tsaPolicyOid
) {
  public static PadesProcessorConfig fromEnvironment() {
    return from(System.getenv());
  }

  static PadesProcessorConfig from(Map<String, String> environment) {
    String legacyTarget = value(environment, "PADES_TARGET_LEVEL", "B").toUpperCase(Locale.ROOT);
    if (!legacyTarget.equals("B") && !legacyTarget.equals("LT")) throw new IllegalArgumentException("PADES_TARGET_LEVEL must be B or LT");
    String configuredMode = value(environment, "PADES_LT_ENRICHMENT_MODE", "").toUpperCase(Locale.ROOT);
    String mode = configuredMode.isBlank() ? (legacyTarget.equals("LT") ? "REQUIRED" : "OPTIONAL") : configuredMode;
    if (!Set.of("DISABLED", "OPTIONAL", "REQUIRED").contains(mode)) {
      throw new IllegalArgumentException("PADES_LT_ENRICHMENT_MODE must be DISABLED, OPTIONAL or REQUIRED");
    }
    Path truststore = optionalPath(environment, "PADES_TRUSTSTORE_PATH");
    String tsaUrl = value(environment, "PADES_TSA_URL", "");
    String tsaUsername = value(environment, "PADES_TSA_USERNAME", "");
    String tsaPassword = value(environment, "PADES_TSA_PASSWORD", "");
    String tsaPolicyOid = value(environment, "PADES_TSA_POLICY_OID", "");
    String proxyHost = value(environment, "PADES_PROXY_HOST", "");
    int proxyPort = integer(environment, "PADES_PROXY_PORT", 0, 0, 65535);
    if (proxyHost.isBlank() != (proxyPort == 0)) throw new IllegalArgumentException("PADES_PROXY_HOST and PADES_PROXY_PORT must be configured together");
    Set<String> protocols = protocols(value(environment, "PADES_ALLOWED_REVOCATION_PROTOCOLS", "http,https"));
    PadesProcessorConfig config = new PadesProcessorConfig(mode, truststore, value(environment, "PADES_TRUSTSTORE_TYPE", "JKS"),
      value(environment, "PADES_TRUSTSTORE_PASSWORD", ""), integer(environment, "PADES_HTTP_CONNECT_TIMEOUT_MS", 5000, 100, 60000),
      integer(environment, "PADES_HTTP_READ_TIMEOUT_MS", 15000, 100, 120000), integer(environment, "PADES_HTTP_MAX_RESPONSE_BYTES", 8 * 1024 * 1024, 1024, 64 * 1024 * 1024),
      integer(environment, "PADES_HTTP_MAX_REDIRECTS", 3, 0, 10), proxyHost, proxyPort, protocols, tsaUrl, tsaUsername, tsaPassword, tsaPolicyOid);
    if (config.requiresLt()) config.requireLtConfiguration();
    return config;
  }

  public String requestedLevel() { return requiresLt() ? "LT" : "B"; }
  public boolean requiresLt() { return "REQUIRED".equals(ltEnrichmentMode); }
  public boolean isLtEnrichmentEnabled() { return !"DISABLED".equals(ltEnrichmentMode); }
  public boolean hasLtConfiguration() { return truststorePath != null && !tsaUrl.isBlank(); }

  public void requireLtConfiguration() {
    if (!hasLtConfiguration() || (!tsaUsername.isBlank() != !tsaPassword.isBlank())) {
      throw new IllegalArgumentException("PADES_LT_CONFIG_INVALID");
    }
    try {
      URI parsed = RestrictedDataLoader.validate(tsaUrl);
      if (!"https".equalsIgnoreCase(parsed.getScheme())) throw new IllegalArgumentException("PADES_LT_CONFIG_INVALID");
    } catch (RuntimeException error) { throw new IllegalArgumentException("PADES_LT_CONFIG_INVALID", error); }
  }

  private static String value(Map<String, String> environment, String name, String fallback) {
    String value = environment.get(name);
    return value == null || value.isBlank() ? fallback : value.trim();
  }

  private static Path optionalPath(Map<String, String> environment, String name) {
    String value = environment.get(name);
    return value == null || value.isBlank() ? null : Path.of(value).toAbsolutePath().normalize();
  }

  private static int integer(Map<String, String> environment, String name, int fallback, int min, int max) {
    try {
      int value = Integer.parseInt(value(environment, name, Integer.toString(fallback)));
      if (value < min || value > max) throw new IllegalArgumentException(name + " is outside allowed range");
      return value;
    } catch (NumberFormatException error) {
      throw new IllegalArgumentException(name + " must be an integer", error);
    }
  }

  private static Set<String> protocols(String configured) {
    Set<String> parsed = java.util.Arrays.stream(configured.split(","))
      .map(value -> value.trim().toLowerCase(Locale.ROOT))
      .filter(value -> !value.isBlank())
      .collect(java.util.stream.Collectors.toUnmodifiableSet());
    if (parsed.isEmpty() || !Set.of("http", "https").containsAll(parsed)) {
      throw new IllegalArgumentException("PADES_ALLOWED_REVOCATION_PROTOCOLS may contain only http and https");
    }
    return parsed;
  }
}
