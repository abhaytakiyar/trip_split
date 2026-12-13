export async function createLocalOcrWorker() {
  const { createWorker } = await import('tesseract.js');
  const path = new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.origin).href;
  return createWorker('eng', 1, {
    workerPath: `${path}worker.min.js`, corePath: path, langPath: path,
    workerBlobURL: false, cacheMethod: 'none'
  });
}
