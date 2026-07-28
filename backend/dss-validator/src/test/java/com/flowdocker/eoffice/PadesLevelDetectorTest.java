package com.flowdocker.eoffice;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PadesLevelDetectorTest {
  @Test void detectsBaselineProfilesWithoutHardCodingB() {
    assertEquals("PAdES_BASELINE_B", PadesLevelDetector.aggregate(java.util.List.of("PAdES_BASELINE_B")));
    assertEquals("PAdES_BASELINE_T", PadesLevelDetector.aggregate(java.util.List.of("PAdES_BASELINE_T")));
    assertEquals("PAdES_BASELINE_LT", PadesLevelDetector.aggregate(java.util.List.of("PAdES_BASELINE_LT")));
    assertEquals("UNKNOWN", PadesLevelDetector.aggregate(java.util.List.of("PAdES_BASELINE_B", "UNKNOWN")));
  }

  @Test void multiSignatureDocumentReportsLowestRequiredProfile() {
    assertEquals("PAdES_BASELINE_B", PadesLevelDetector.aggregate(
      java.util.List.of("PAdES_BASELINE_LT", "PAdES_BASELINE_B")));
  }
}
