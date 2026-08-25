const CONTENT_ALPHA_THRESHOLD = 8;
const WHITE_THRESHOLD = 248;

function hasVisibleInk(red: number, green: number, blue: number, alpha: number) {
  if (alpha <= CONTENT_ALPHA_THRESHOLD) return false;
  return alpha < 250 || red < WHITE_THRESHOLD || green < WHITE_THRESHOLD || blue < WHITE_THRESHOLD;
}

export async function normalizeSignatureImageDataUrl(source: string): Promise<string> {
  if (!source.startsWith('data:image/')) return source;

  return new Promise((resolve) => {
    const image = new window.Image();
    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      if (!width || !height) return resolve(source);

      const sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = width;
      sourceCanvas.height = height;
      const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true });
      if (!sourceContext) return resolve(source);
      sourceContext.drawImage(image, 0, 0, width, height);

      const pixels = sourceContext.getImageData(0, 0, width, height).data;
      let left = width;
      let top = height;
      let right = -1;
      let bottom = -1;

      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const offset = (y * width + x) * 4;
          if (!hasVisibleInk(pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3])) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }

      if (right < left || bottom < top) return resolve(source);

      const contentWidth = right - left + 1;
      const contentHeight = bottom - top + 1;
      const padding = Math.max(2, Math.ceil(Math.max(contentWidth, contentHeight) * 0.04));
      const targetCanvas = document.createElement('canvas');
      targetCanvas.width = contentWidth + padding * 2;
      targetCanvas.height = contentHeight + padding * 2;
      const targetContext = targetCanvas.getContext('2d');
      if (!targetContext) return resolve(source);
      targetContext.drawImage(
        sourceCanvas,
        left,
        top,
        contentWidth,
        contentHeight,
        padding,
        padding,
        contentWidth,
        contentHeight,
      );
      resolve(targetCanvas.toDataURL('image/png'));
    };
    image.onerror = () => resolve(source);
    image.src = source;
  });
}
