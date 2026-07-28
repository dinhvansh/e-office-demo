package com.flowdocker.eoffice;

import eu.europa.esig.dss.spi.client.http.DataLoader;
import org.apache.http.Header;
import org.apache.http.HttpEntity;
import org.apache.http.HttpHost;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.client.methods.CloseableHttpResponse;
import org.apache.http.client.methods.HttpGet;
import org.apache.http.client.methods.HttpPost;
import org.apache.http.client.methods.HttpUriRequest;
import org.apache.http.config.Registry;
import org.apache.http.config.RegistryBuilder;
import org.apache.http.conn.DnsResolver;
import org.apache.http.conn.ConnectTimeoutException;
import org.apache.http.conn.socket.ConnectionSocketFactory;
import org.apache.http.conn.socket.PlainConnectionSocketFactory;
import org.apache.http.conn.ssl.SSLConnectionSocketFactory;
import org.apache.http.entity.ByteArrayEntity;
import org.apache.http.impl.client.CloseableHttpClient;
import org.apache.http.impl.client.HttpClients;
import org.apache.http.impl.conn.PoolingHttpClientConnectionManager;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Bounded, SSRF-resistant HTTP loader for certificate/AIA/revocation URLs. */
public final class RestrictedDataLoader implements DataLoader {
  private static final int MAX_DIAGNOSTICS = 30;
  private static final int MAX_DIAGNOSTIC_CHARS = 500;

  private final PadesProcessorConfig config;
  private final ValidatingDnsResolver destinationResolver = new ValidatingDnsResolver();
  private final ValidatingDnsResolver transportResolver;
  private final CloseableHttpClient client;
  private volatile String contentType = "application/octet-stream";
  private final List<String> diagnostics = new ArrayList<>();
  private boolean diagnosticsTruncated;

  public RestrictedDataLoader(PadesProcessorConfig config) {
    this.config = config;
    this.transportResolver = new ValidatingDnsResolver(config.proxyHost());
    Registry<ConnectionSocketFactory> sockets = RegistryBuilder.<ConnectionSocketFactory>create()
      .register("http", PlainConnectionSocketFactory.getSocketFactory())
      .register("https", SSLConnectionSocketFactory.getSystemSocketFactory())
      .build();
    PoolingHttpClientConnectionManager connections = new PoolingHttpClientConnectionManager(sockets, transportResolver);
    connections.setMaxTotal(4);
    connections.setDefaultMaxPerRoute(2);
    RequestConfig requestConfig = RequestConfig.custom()
      .setConnectTimeout(config.connectTimeoutMs())
      .setConnectionRequestTimeout(config.connectTimeoutMs())
      .setSocketTimeout(config.readTimeoutMs())
      .setRedirectsEnabled(false)
      .setAuthenticationEnabled(false)
      .build();
    var builder = HttpClients.custom()
      .setConnectionManager(connections)
      .setDefaultRequestConfig(requestConfig)
      .disableRedirectHandling()
      .disableAutomaticRetries()
      .disableAuthCaching()
      .disableCookieManagement()
      .disableContentCompression();
    if (!config.proxyHost().isBlank()) builder.setProxy(new HttpHost(config.proxyHost(), config.proxyPort()));
    this.client = builder.build();
  }

  @Override public byte[] get(String url) { return request("GET", url, null); }

  @Override public DataAndUrl get(List<String> urls) {
    RuntimeException last = null;
    for (String url : urls) {
      try {
        return new DataAndUrl(url, get(url));
      } catch (RuntimeException error) {
        last = error;
      }
    }
    throw last == null ? new IllegalArgumentException("No URL supplied") : last;
  }

  @Override public byte[] post(String url, byte[] data) { return request("POST", url, data); }
  public byte[] postTsa(String url, byte[] data, String username, String password) {
    String authorization = username == null || username.isBlank() ? null
      : java.util.Base64.getEncoder().encodeToString((username + ":" + password).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    return request("POST", url, data, authorization, "application/timestamp-query", true);
  }

  public synchronized void diagnostic(String value) {
    if (diagnostics.size() >= MAX_DIAGNOSTICS) {
      diagnosticsTruncated = true;
      return;
    }
    String clean = value == null ? "diagnostic unavailable" : value.replaceAll("[\\r\\n\\t]", " ");
    diagnostics.add(clean.substring(0, Math.min(clean.length(), MAX_DIAGNOSTIC_CHARS)));
  }

  public synchronized List<String> diagnostics() { return List.copyOf(diagnostics); }
  public synchronized boolean diagnosticsTruncated() { return diagnosticsTruncated; }

  @Override public void setContentType(String contentType) {
    if (contentType != null && !contentType.isBlank()) this.contentType = contentType;
  }

  private byte[] request(String method, String rawUrl, byte[] body) { return request(method, rawUrl, body, null, null, false); }
  private byte[] request(String method, String rawUrl, byte[] body, String authorization) { return request(method, rawUrl, body, authorization, null, false); }
  private byte[] request(String method, String rawUrl, byte[] body, String authorization, String contentTypeOverride) {
    return request(method, rawUrl, body, authorization, contentTypeOverride, false);
  }
  private byte[] request(String method, String rawUrl, byte[] body, String authorization, String contentTypeOverride, boolean tsaRequest) {
    URI uri = validate(rawUrl, config.allowedProtocols(), destinationResolver);
    if (!config.proxyHost().isBlank() && !isIpLiteral(uri.getHost())) {
      throw new IllegalArgumentException("hostname destinations through a proxy are blocked because DNS pinning cannot be guaranteed");
    }
    for (int redirect = 0; ; redirect++) {
      HttpUriRequest request = createRequest(method, uri, body);
      if (authorization != null) request.setHeader("Authorization", "Basic " + authorization);
      if (contentTypeOverride != null && request instanceof HttpPost) {
        request.setHeader("Content-Type", contentTypeOverride);
        request.setHeader("Accept", "application/timestamp-reply, application/octet-stream");
      }
      try (CloseableHttpResponse response = client.execute(request)) {
        int status = response.getStatusLine().getStatusCode();
        diagnostic(method.toLowerCase(Locale.ROOT) + " status=" + status + " host=" + uri.getHost());
        if (status >= 300 && status < 400) {
          if (redirect >= config.maxRedirects()) throw tsaRequest ? tsa("PADES_TSA_REDIRECT_LIMIT") : new IllegalArgumentException("redirect limit exceeded");
          Header location = response.getFirstHeader("Location");
          if (location == null || location.getValue().isBlank()) throw tsaRequest ? tsa("PADES_TSA_RESPONSE_INVALID") : new IllegalArgumentException("redirect location missing");
          uri = validate(uri.resolve(location.getValue()).toString(), config.allowedProtocols(), destinationResolver);
          if (tsaRequest && !"https".equalsIgnoreCase(uri.getScheme()) && "https".equalsIgnoreCase(validate(rawUrl, config.allowedProtocols(), destinationResolver).getScheme())) {
            throw tsa("PADES_TSA_REDIRECT_DOWNGRADE_BLOCKED");
          }
          if (authorization != null && !sameOrigin(uri, validate(rawUrl, config.allowedProtocols(), destinationResolver))) authorization = null;
          if (!config.proxyHost().isBlank() && !isIpLiteral(uri.getHost())) {
            throw new IllegalArgumentException("hostname redirect through a proxy is blocked because DNS pinning cannot be guaranteed");
          }
          continue;
        }
        if (status < 200 || status >= 300) {
          if (tsaRequest) throw tsaStatus(status);
          throw new IllegalArgumentException("HTTP status " + status);
        }
        HttpEntity entity = response.getEntity();
        if (entity == null) throw tsaRequest ? tsa("PADES_TSA_RESPONSE_EMPTY") : new IllegalArgumentException("HTTP response body missing");
        long declaredLength = entity.getContentLength();
        if (declaredLength > config.maxResponseBytes()) throw tsaRequest ? tsa("PADES_TSA_RESPONSE_TOO_LARGE") : new IllegalArgumentException("response exceeds configured limit");
        byte[] bytes = readBounded(entity.getContent(), tsaRequest);
        if (tsaRequest && bytes.length == 0) throw tsa("PADES_TSA_RESPONSE_EMPTY");
        return bytes;
      } catch (IOException error) {
        diagnostic(method.toLowerCase(Locale.ROOT) + " error=" + error.getClass().getSimpleName() + " host=" + uri.getHost());
        if (tsaRequest) throw tsa(timeoutCode(error), error);
        throw new IllegalStateException("HTTP retrieval failed", error);
      }
    }
  }

  private static boolean sameOrigin(URI left, URI right) {
    return left.getScheme().equalsIgnoreCase(right.getScheme())
      && left.getHost().equalsIgnoreCase(right.getHost())
      && left.getPort() == right.getPort();
  }

  private HttpUriRequest createRequest(String method, URI uri, byte[] body) {
    if ("POST".equals(method)) {
      HttpPost request = new HttpPost(uri);
      request.setHeader("Accept", "application/ocsp-response, application/octet-stream");
      request.setHeader("Content-Type", contentType);
      request.setEntity(new ByteArrayEntity(body == null ? new byte[0] : body));
      return request;
    }
    HttpGet request = new HttpGet(uri);
    request.setHeader("Accept", "application/octet-stream");
    return request;
  }

  private byte[] readBounded(InputStream input, boolean tsaRequest) {
    try (InputStream stream = input;
         ByteArrayOutputStream output = new ByteArrayOutputStream(Math.min(64 * 1024, config.maxResponseBytes()))) {
      byte[] buffer = new byte[8192];
      int total = 0;
      int read;
      while ((read = stream.read(buffer)) != -1) {
        total = Math.addExact(total, read);
        if (total > config.maxResponseBytes()) throw tsaRequest ? tsa("PADES_TSA_RESPONSE_TOO_LARGE") : new IllegalArgumentException("response exceeds configured limit");
        output.write(buffer, 0, read);
      }
      return output.toByteArray();
    } catch (IOException error) {
      throw new IllegalStateException("HTTP response buffering failed", error);
    }
  }

  static PadesTsaException tsaStatus(int status) {
    if (status == 401) return tsa("PADES_TSA_UNAUTHORIZED");
    if (status == 403) return tsa("PADES_TSA_FORBIDDEN");
    if (status == 404) return tsa("PADES_TSA_NOT_FOUND");
    if (status == 429) return tsa("PADES_TSA_RATE_LIMITED");
    if (status >= 500 && status <= 599) return tsa("PADES_TSA_SERVER_ERROR");
    return tsa("PADES_TSA_UNAVAILABLE");
  }

  static String timeoutCode(IOException error) {
    if (error instanceof ConnectTimeoutException) return "PADES_TSA_CONNECT_TIMEOUT";
    if (error instanceof java.net.SocketTimeoutException) return "PADES_TSA_READ_TIMEOUT";
    return "PADES_TSA_UNAVAILABLE";
  }

  static PadesTsaException tsa(String code) { return new PadesTsaException(code); }
  static PadesTsaException tsa(String code, Throwable cause) { return new PadesTsaException(code, cause); }

  static final class PadesTsaException extends IllegalStateException {
    PadesTsaException(String code) { super(code); }
    PadesTsaException(String code, Throwable cause) { super(code, cause); }
  }

  static URI validate(String rawUrl) {
    return validate(rawUrl, java.util.Set.of("http", "https"), new ValidatingDnsResolver());
  }

  static URI validate(String rawUrl, java.util.Set<String> allowedProtocols, DnsResolver resolver) {
    final URI uri;
    try {
      uri = URI.create(rawUrl);
    } catch (IllegalArgumentException error) {
      throw new IllegalArgumentException("malformed URL", error);
    }
    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
    String host = uri.getHost();
    if (!allowedProtocols.contains(scheme) || host == null || host.isBlank() || uri.getUserInfo() != null || uri.isOpaque()) {
      throw new IllegalArgumentException("only configured HTTP/HTTPS URLs without userinfo are allowed");
    }
    if (uri.getPort() < -1 || uri.getPort() > 65535 || uri.getRawFragment() != null) throw new IllegalArgumentException("malformed URL authority");
    rejectUnusualNumericHost(host);
    try {
      resolver.resolve(stripIpv6Brackets(host));
    } catch (UnknownHostException error) {
      throw new IllegalArgumentException("destination host cannot be resolved", error);
    }
    return uri;
  }

  private static void rejectUnusualNumericHost(String host) {
    String value = stripIpv6Brackets(host);
    if (!value.matches("[0-9.]+")) return;
    String[] parts = value.split("\\.", -1);
    if (parts.length != 4) throw new IllegalArgumentException("non-canonical numeric host is blocked");
    for (String part : parts) {
      if (part.isEmpty() || part.length() > 3 || (part.length() > 1 && part.startsWith("0"))) {
        throw new IllegalArgumentException("non-canonical numeric host is blocked");
      }
      int number;
      try {
        number = Integer.parseInt(part);
      } catch (NumberFormatException error) {
        throw new IllegalArgumentException("non-canonical numeric host is blocked", error);
      }
      if (number > 255) throw new IllegalArgumentException("non-canonical numeric host is blocked");
    }
  }

  private static boolean isIpLiteral(String host) {
    String value = stripIpv6Brackets(host);
    return value.contains(":") || value.matches("[0-9.]+");
  }

  private static String stripIpv6Brackets(String host) {
    return host.startsWith("[") && host.endsWith("]") ? host.substring(1, host.length() - 1) : host;
  }

  static void assertPublic(InetAddress address) throws UnknownHostException {
    byte[] bytes = address.getAddress();
    if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
      || address.isSiteLocalAddress() || address.isMulticastAddress()) {
      throw new UnknownHostException("private or local destination is blocked");
    }
    if (address instanceof Inet6Address) {
      int first = bytes[0] & 0xff;
      if ((first & 0xfe) == 0xfc) throw new UnknownHostException("IPv6 unique-local destination is blocked");
      if (isIpv4Mapped(bytes)) assertPublic(InetAddress.getByAddress(java.util.Arrays.copyOfRange(bytes, 12, 16)));
    } else if (address instanceof Inet4Address) {
      int first = bytes[0] & 0xff;
      int second = bytes[1] & 0xff;
      if (first == 0 || first == 10 || first == 127 || first >= 224
        || (first == 100 && second >= 64 && second <= 127)
        || (first == 169 && second == 254)
        || (first == 172 && second >= 16 && second <= 31)
        || (first == 192 && second == 0)
        || (first == 192 && second == 168)
        || (first == 198 && (second == 18 || second == 19))) {
        throw new UnknownHostException("private, reserved, or local destination is blocked");
      }
    }
  }

  private static boolean isIpv4Mapped(byte[] bytes) {
    if (bytes.length != 16) return false;
    for (int index = 0; index < 10; index++) if (bytes[index] != 0) return false;
    return bytes[10] == (byte) 0xff && bytes[11] == (byte) 0xff;
  }

  static final class ValidatingDnsResolver implements DnsResolver {
    private final String operatorProxyHost;

    ValidatingDnsResolver() { this(""); }
    ValidatingDnsResolver(String operatorProxyHost) { this.operatorProxyHost = stripIpv6Brackets(operatorProxyHost == null ? "" : operatorProxyHost); }

    @Override public InetAddress[] resolve(String host) throws UnknownHostException {
      InetAddress[] addresses = InetAddress.getAllByName(host);
      if (addresses.length == 0) throw new UnknownHostException("destination host cannot be resolved");
      // The proxy is an operator-configured transport endpoint, not a fetched
      // certificate/TSA destination. It may intentionally be private.
      if (stripIpv6Brackets(host).equalsIgnoreCase(operatorProxyHost) && isIpLiteral(host)) return addresses;
      for (InetAddress address : addresses) assertPublic(address);
      return addresses;
    }
  }
}
