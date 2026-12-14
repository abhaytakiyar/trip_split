export const OCR_ENGINES = ['tesseract', 'paddle'];

function boxFromPoints(points = []) {
  if (!Array.isArray(points) || !points.length) return null;
  const xs = points.map((point) => Number(point.x ?? point[0])).filter(Number.isFinite);
  const ys = points.map((point) => Number(point.y ?? point[1])).filter(Number.isFinite);
  if (!xs.length || !ys.length) return null;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function normalizeTesseractResult(result, { pageNumber = null, imageWidth = null, imageHeight = null } = {}) {
  const data = result?.data || result || {};
  const words = (data.words || []).map((word) => ({
    text: String(word.text || ''),
    confidence: Number.isFinite(word.confidence) ? word.confidence / 100 : null,
    boundingBox: word.bbox ? {
      x: word.bbox.x0, y: word.bbox.y0,
      width: word.bbox.x1 - word.bbox.x0,
      height: word.bbox.y1 - word.bbox.y0
    } : null
  }));
  const lines = (data.lines || []).map((line) => ({
    text: String(line.text || ''),
    confidence: Number.isFinite(line.confidence) ? line.confidence / 100 : null,
    boundingBox: line.bbox ? {
      x: line.bbox.x0, y: line.bbox.y0,
      width: line.bbox.x1 - line.bbox.x0,
      height: line.bbox.y1 - line.bbox.y0
    } : null
  }));
  return {
    engine: 'tesseract',
    pageNumber,
    text: String(data.text || ''),
    lines: lines.length ? lines : String(data.text || '').split(/\r?\n/).filter(Boolean).map((text) => ({ text, confidence: null, boundingBox: null })),
    words,
    confidence: Number.isFinite(data.confidence) ? data.confidence / 100 : null,
    imageWidth,
    imageHeight
  };
}

export function normalizePaddleResult(result, { pageNumber = null, imageWidth = null, imageHeight = null } = {}) {
  const recognized = Array.isArray(result?.textRecognition) ? result.textRecognition : [];
  const lines = recognized.map((line) => ({
    text: String(line.text || ''),
    confidence: Number.isFinite(line.score) ? line.score : null,
    boundingBox: boxFromPoints(line.box?.box || line.box?.points || line.bbox)
  }));
  return {
    engine: 'paddle',
    pageNumber,
    text: lines.map((line) => line.text).join('\n'),
    lines,
    words: lines.map((line) => ({ text: line.text, confidence: line.confidence, boundingBox: line.boundingBox })),
    confidence: lines.length
      ? lines.reduce((sum, line) => sum + (line.confidence ?? 0), 0) / lines.length
      : null,
    imageWidth,
    imageHeight
  };
}

export function choosePrimaryEngine({ documentType, quality = null, paddleAvailable = false, paddleRequested = false }) {
  if (documentType === 'digital') return 'native';
  if (paddleRequested && paddleAvailable) return 'paddle';
  if (quality?.blurry || quality?.lowContrast) return paddleAvailable ? 'paddle' : 'tesseract';
  return 'tesseract';
}

