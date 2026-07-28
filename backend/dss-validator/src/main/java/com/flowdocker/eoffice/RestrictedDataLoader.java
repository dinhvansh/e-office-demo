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
  private final ValidatingDnsResolver resolver = new ValidatingDnsResolver();
  private final CloseableHttpClient client;
  private volatile String contentType = "application/octet-stream";
  private final List<String> diagnostics = new ArrayList<>();
  private boolean diagnosticsTruncated;

  public RestrictedDataLoader(PadesProcessorConfig config) {
    this.config = config;
    Registry<ConnectionSocketFactory> sockets = RegistryBuilder.<ConnectionSocketFactory>create()
      .register("http", PlainConnectionSocketFactory.getSocketFactory())
      .register("https", SSLConnectionSocketFactory.getSystemSocketFactory())
      .build();
    PoolingHttpClientConnectionManager connections = new PoolingHttpClientConnectionManager(sockets, resolver);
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

  private byte[] request(String method, String rawUrl, byte[] body) {
    URI uri = validate(rawUrl, config.allowedProtocols(), resolver);
    if (!config.proxyHost().isBlank() && !isIpLiteral(uri.getHost())) {
      throw new IllegalArgumentException("hostname destinations through a proxy are blocked because DNS pinning cannot be guaranteed");
    }
    for (int redirect = 0; ; redirect++) {
      HttpUriRequest request = createRequest(method, uri, body);
      try (CloseableHttpResponse response = client.execute(request)) {
        int status = response.getStatusLine().getStatusCode();
        diagnostic(method.toLowerCase(Locale.ROOT) + " status=" + status + " host=" + uri.getHost());
        if (status >= 300 && status < 400) {
          if (redirect >= config.maxRedirects()) throw new IllegalArgumentException("redirect limit exceeded");
          Header location = response.getFirstHeader("Location");
          if (location == null || location.getValue().isBlank()) throw new IllegalArgumentException("redirect location missing");
          uri = validate(uri.resolve(location.getValue()).toString(), config.allowedProtocols(), resolver);
          if (!config.proxyHost().isBlank() && !isIpLiteral(uri.getHost())) {
            throw new IllegalArgumentException("hostname redirect through a proxy is blocked because DNS pinning cannot be guaranteed");
          }
          continue;
        }
        if (status < 200 || status >= 300) throw new IllegalArgumentException("HTTP status " + status);
        HttpEntity entity = response.getEntity();
        if (entity == null) throw new IllegalArgumentException("HTTP response body missing");
        long declaredLength = entity.getContentLength();
        if (declaredLength > config.maxResponseBytes()) throw new IllegalArgumentException("response exceeds configured limit");
        return readBounded(entity.getContent());
      } catch (IOException error) {
        diagnostic(method.toLowerCase(Locale.ROOT) + " error=" + error.getClass().getSimpleName() + " host=" + uri.getHost());
        throw new IllegalStateException("HTTP retrieval failed", error);
      }
    }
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

  private byte[] readBounded(InputStream input) {
    try (InputStream stream = input;
         ByteArrayOutputStream output = new ByteArrayOutputStream(Math.min(64 * 1024, config.maxResponseBytes()))) {
      byte[] buffer = new byte[8192];
      int total = 0;
      int read;
      while ((read = stream.read(buffer)) != -1) {
        total = Math.addExact(total, read);
        if (total > config.maxResponseBytes()) throw new IllegalArgumentException("response exceeds configured limit");
        output.write(buffer, 0, read);
      }
      return output.toByteArray();
    } catch (IOException error) {
      throw new IllegalStateException("HTTP response buffering failed", error);
    }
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
    @Override public InetAddress[] resolve(String host) throws UnknownHostException {
      InetAddress[] addresses = InetAddress.getAllByName(host);
      if (addresses.length == 0) throw new UnknownHostException("destination host cannot be resolved");
      for (InetAddress address : addresses) assertPublic(address);
      return addresses;
    }
  }
}
