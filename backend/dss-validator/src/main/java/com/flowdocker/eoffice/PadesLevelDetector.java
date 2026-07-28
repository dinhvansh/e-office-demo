package com.flowdocker.eoffice;

import java.util.List;

/** Selects the lowest actual profile achieved by all signatures in a PDF. */
public final class PadesLevelDetector {
  private static final List<String> ORDER = List.of("PAdES_BASELINE_B", "PAdES_BASELINE_T", "PAdES_BASELINE_LT", "PAdES_BASELINE_LTA");

  private PadesLevelDetector() {}

  public static String lowest(String current, String next) {
    if (!ORDER.contains(current) || !ORDER.contains(next)) return "UNKNOWN";
    int currentIndex = ORDER.indexOf(current);
    int nextIndex = ORDER.indexOf(next);
    return nextIndex < currentIndex ? next : current;
  }

  public static String aggregate(List<String> levels) {
    if (levels == null || levels.isEmpty()) return "UNKNOWN";
    String result = "PAdES_BASELINE_LTA";
    for (String level : levels) {
      result = lowest(result, level);
      if ("UNKNOWN".equals(result)) return result;
    }
    return result;
  }
}
