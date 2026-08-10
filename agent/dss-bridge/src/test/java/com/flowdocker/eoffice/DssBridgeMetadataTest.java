package com.flowdocker.eoffice;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import org.junit.jupiter.api.Test;

final class DssBridgeMetadataTest {
  @Test
  void decodesUtf8BusinessReasonAndBoundsMetadata() {
    String encoded = Base64.getEncoder().encodeToString("Ký xác nhận tài liệu trên E-Office".getBytes(StandardCharsets.UTF_8));
    assertEquals("Ký xác nhận tài liệu trên E-Office", DssBridge.optionalBase64(Map.of("reason64", encoded), "reason64", 200));
    String oversized = Base64.getEncoder().encodeToString("x".repeat(201).getBytes(StandardCharsets.UTF_8));
    assertThrows(IllegalArgumentException.class, () -> DssBridge.optionalBase64(Map.of("reason64", oversized), "reason64", 200));
  }

  @Test
  void derivesLocationFromCertificateSubjectWithoutIpOrNetworkData() {
    assertEquals("TIỀN GIANG, VN", DssBridge.locationFromDistinguishedName("UID=MST:1201518548,CN=CÔNG TY TNHH SẢN XUẤT TRÁI CÂY HÙNG PHÁT,L=TIỀN GIANG,C=VN"));
    assertEquals("", DssBridge.locationFromDistinguishedName("CN=Signer"));
  }
}
