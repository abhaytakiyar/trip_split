export function measureImageQuality(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const pixels = context.getImageData(0, 0, width, height).data;
  let sum = 0;
  let sumSquares = 0;
  let sampled = 0;
  let strongEdges = 0;
  let previous = null;
  const stride = Math.max(4, Math.floor((width * height) / 100000) * 4);
  for (let index = 0; index < pixels.length; index += stride) {
    const luminance = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
    sum += luminance;
    sumSquares += luminance * luminance;
    sampled++;
    if (previous != null && Math.abs(luminance - previous) > 24) strongEdges++;
    previous = luminance;
  }
  const mean = sampled ? sum / sampled : 0;
  const variance = sampled ? Math.max(0, sumSquares / sampled - mean * mean) : 0;
  const contrast = Math.sqrt(variance) / 255;
  const edgeRatio = sampled ? strongEdges / sampled : 0;
  return {
    width,
    height,
    contrast,
    edgeRatio,
    lowContrast: contrast < 0.14,
    blurry: edgeRatio < 0.055
  };
}

export async function preprocessImageWithOpenCv(canvas) {
  try {
    const imported = await import('@techstark/opencv-js');
    let cv = imported.default || imported;
    if (cv instanceof Promise) cv = await cv;
    else if (!cv.Mat) await new Promise((resolve) => { cv.onRuntimeInitialized = resolve; });
    const src = cv.imread(canvas);
    const gray = new cv.Mat();
    const blurred = new cv.Mat();
    const threshold = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(3, 3), 0);
    cv.adaptiveThreshold(blurred, threshold, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 31, 10);
    cv.imshow(canvas, threshold);
    src.delete(); gray.delete(); blurred.delete(); threshold.delete();
    return true;
  } catch {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      data[i] = data[i + 1] = data[i + 2] = gray > 150 ? 255 : gray;
    }
    context.putImageData(image, 0, 0);
    return false;
  }
}
