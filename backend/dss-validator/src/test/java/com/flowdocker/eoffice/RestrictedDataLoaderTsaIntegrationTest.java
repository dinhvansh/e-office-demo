package com.flowdocker.eoffice;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Exercises the real Apache client through a local HTTP proxy while destinations stay public. */
class RestrictedDataLoaderTsaIntegrationTest {
  private HttpServer proxy;

  @AfterEach void stopProxy() { if (proxy != null) proxy.stop(0); }

  @Test void preservesAuthOnlyAcrossSameOriginRedirect() throws Exception {
    AtomicInteger requests = new AtomicInteger();
    proxy = proxy(exchange -> {
      int request = requests.incrementAndGet();
      assertEquals("Basic dXNlcjpwYXNz", exchange.getRequestHeaders().getFirst("Authorization"));
      if (request == 1) { exchange.getResponseHeaders().add("Location", "http://1.1.1.1/final"); exchange.sendResponseHeaders(302, -1); }
      else reply(exchange, 200, new byte[] { 1 });
    });
    assertEquals(1, loader(1_024, 1_000).postTsa("http://1.1.1.1/start", new byte[] { 2 }, "user", "pass").length);
    assertEquals(2, requests.get());
  }

  @Test void stripsAuthAcrossCrossOriginRedirectAndRejectsPrivateRedirect() throws Exception {
    AtomicInteger requests = new AtomicInteger();
    proxy = proxy(exchange -> {
      int request = requests.incrementAndGet();
      if (request == 1) {
        assertEquals("Basic dXNlcjpwYXNz", exchange.getRequestHeaders().getFirst("Authorization"));
        exchange.getResponseHeaders().add("Location", "http://8.8.8.8/final"); exchange.sendResponseHeaders(302, -1);
      } else { assertEquals(null, exchange.getRequestHeaders().getFirst("Authorization")); reply(exchange, 200, new byte[] { 1 }); }
    });
    loader(1_024, 1_000).postTsa("http://1.1.1.1/start", new byte[] { 2 }, "user", "pass");
    assertEquals(2, requests.get());
    proxy.stop(0); proxy = proxy(exchange -> { exchange.getResponseHeaders().add("Location", "http://127.0.0.1/private"); exchange.sendResponseHeaders(302, -1); });
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () -> loader(1_024, 1_000).postTsa("http://1.1.1.1/start", new byte[] { 2 }, "", ""));
    assertTrue(error.getMessage().contains("destination"));
  }

  @Test void mapsStatusSizeAndReadTimeoutWithoutLeakingCredentials() throws Exception {
    proxy = proxy(exchange -> { exchange.sendResponseHeaders(429, -1); });
    RestrictedDataLoader.PadesTsaException status = assertThrows(RestrictedDataLoader.PadesTsaException.class,
      () -> loader(1_024, 1_000).postTsa("http://1.1.1.1/tsa", new byte[] { 2 }, "user", "secret"));
    assertEquals("PADES_TSA_RATE_LIMITED", status.getMessage());
    proxy.stop(0); proxy = proxy(exchange -> { exchange.sendResponseHeaders(200, 2_048); });
    assertEquals("PADES_TSA_RESPONSE_TOO_LARGE", assertThrows(RestrictedDataLoader.PadesTsaException.class,
      () -> loader(1_024, 1_000).postTsa("http://1.1.1.1/tsa", new byte[] { 2 }, "", "")).getMessage());
    proxy.stop(0); proxy = proxy(exchange -> { try { Thread.sleep(300); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); } });
    assertEquals("PADES_TSA_READ_TIMEOUT", assertThrows(RestrictedDataLoader.PadesTsaException.class,
      () -> loader(1_024, 100).postTsa("http://1.1.1.1/tsa", new byte[] { 2 }, "", "")).getMessage());
  }

  @Test void mapsTsaHttpStatusFamiliesThroughTheRealClient() throws Exception {
    assertTsaStatus(401, "PADES_TSA_UNAUTHORIZED");
    assertTsaStatus(403, "PADES_TSA_FORBIDDEN");
    assertTsaStatus(404, "PADES_TSA_NOT_FOUND");
    assertTsaStatus(429, "PADES_TSA_RATE_LIMITED");
    assertTsaStatus(500, "PADES_TSA_SERVER_ERROR");
    assertTsaStatus(502, "PADES_TSA_SERVER_ERROR");
    assertTsaStatus(503, "PADES_TSA_SERVER_ERROR");
    assertTsaStatus(504, "PADES_TSA_SERVER_ERROR");
  }

  @Test void redirectLoopStopsAtTheConfiguredLimit() throws Exception {
    proxy = proxy(exchange -> { exchange.getResponseHeaders().add("Location", "http://1.1.1.1/loop"); exchange.sendResponseHeaders(302, -1); });
    assertEquals("PADES_TSA_REDIRECT_LIMIT", assertThrows(RestrictedDataLoader.PadesTsaException.class,
      () -> loader(1_024, 1_000).postTsa("http://1.1.1.1/loop", new byte[] { 2 }, "", "")).getMessage());
  }

  @Test void revocationGetAndPostBlockPrivateRedirectTimeoutAndOversizedResponse() throws Exception {
    proxy = proxy(exchange -> { exchange.getResponseHeaders().add("Location", "http://169.254.169.254/latest/meta-data"); exchange.sendResponseHeaders(302, -1); });
    assertThrows(IllegalArgumentException.class, () -> loader(1_024, 1_000).get("http://1.1.1.1/crl"));
    assertThrows(IllegalArgumentException.class, () -> loader(1_024, 1_000).post("http://1.1.1.1/ocsp", new byte[] { 1 }));
    proxy.stop(0); proxy = proxy(exchange -> { exchange.sendResponseHeaders(200, 2_048); });
    assertThrows(IllegalArgumentException.class, () -> loader(1_024, 1_000).get("http://1.1.1.1/crl"));
    assertThrows(IllegalArgumentException.class, () -> loader(1_024, 1_000).post("http://1.1.1.1/ocsp", new byte[] { 1 }));
    proxy.stop(0); proxy = proxy(exchange -> { try { Thread.sleep(300); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); } });
    assertThrows(IllegalStateException.class, () -> loader(1_024, 100).get("http://1.1.1.1/crl"));
    assertThrows(IllegalStateException.class, () -> loader(1_024, 100).post("http://1.1.1.1/ocsp", new byte[] { 1 }));
  }

  private RestrictedDataLoader loader(int maxBytes, int readTimeout) {
    return new RestrictedDataLoader(PadesProcessorConfig.from(Map.of(
      "PADES_PROXY_HOST", "127.0.0.1", "PADES_PROXY_PORT", Integer.toString(proxy.getAddress().getPort()),
      "PADES_HTTP_MAX_RESPONSE_BYTES", Integer.toString(maxBytes), "PADES_HTTP_READ_TIMEOUT_MS", Integer.toString(readTimeout)
    )));
  }

  private void assertTsaStatus(int status, String code) throws Exception {
    if (proxy != null) proxy.stop(0);
    proxy = proxy(exchange -> exchange.sendResponseHeaders(status, -1));
    assertEquals(code, assertThrows(RestrictedDataLoader.PadesTsaException.class,
      () -> loader(1_024, 1_000).postTsa("http://1.1.1.1/tsa", new byte[] { 2 }, "user", "secret")).getMessage());
  }

  private static HttpServer proxy(com.sun.net.httpserver.HttpHandler handler) throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0); server.createContext("/", handler); server.start(); return server;
  }
  private static void reply(HttpExchange exchange, int status, byte[] body) throws java.io.IOException { exchange.sendResponseHeaders(status, body.length); exchange.getResponseBody().write(body); exchange.close(); }
}
