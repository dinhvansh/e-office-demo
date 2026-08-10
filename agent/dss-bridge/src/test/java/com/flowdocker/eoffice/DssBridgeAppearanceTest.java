package com.flowdocker.eoffice;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.nio.file.Path;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class DssBridgeAppearanceTest {
  @TempDir Path temp;

  @Test
  void centersTrimmedSignatureAndRendersGreenVerificationLabel() throws Exception {
    BufferedImage source = new BufferedImage(600, 240, BufferedImage.TYPE_INT_ARGB);
    Graphics2D graphics = source.createGraphics();
    graphics.setColor(Color.BLACK);
    graphics.fillRoundRect(80, 190, 420, 18, 12, 12);
    graphics.dispose();
    Path sourcePath = temp.resolve("signature.png");
    ImageIO.write(source, "png", sourcePath.toFile());

    byte[] rendered = DssBridge.renderAppearance(
      Map.of("image", sourcePath.toString(), "layout", "LEFT_IMAGE_RIGHT_TEXT"),
      "ĐÃ KÝ SỐ\nAdmin User\nThời gian ký: 10/08/2026 16:03:13\nChứng thư số: Viettel-CA SHA2",
      "IMAGE_AND_TEXT",
      200,
      60
    );
    BufferedImage appearance = ImageIO.read(new java.io.ByteArrayInputStream(rendered));
    int leftDarkMinY = appearance.getHeight();
    int leftDarkMaxY = -1;
    int greenPixels = 0;
    for (int y = 0; y < appearance.getHeight(); y++) {
      for (int x = 0; x < appearance.getWidth(); x++) {
        Color pixel = new Color(appearance.getRGB(x, y), true);
        if (x < appearance.getWidth() * .34 && pixel.getAlpha() > 12 && pixel.getRed() < 80 && pixel.getGreen() < 80 && pixel.getBlue() < 80) {
          leftDarkMinY = Math.min(leftDarkMinY, y);
          leftDarkMaxY = Math.max(leftDarkMaxY, y);
        }
        if (x > appearance.getWidth() * .35 && pixel.getGreen() > pixel.getRed() * 1.4 && pixel.getGreen() > pixel.getBlue() * 1.4) greenPixels++;
      }
    }
    assertTrue(leftDarkMinY > appearance.getHeight() * .25, "signature must not stick to the top");
    assertTrue(leftDarkMaxY < appearance.getHeight() * .75, "signature must not stick to the bottom");
    assertTrue(greenPixels > 30, "verified label and check must render in green");
  }
}
