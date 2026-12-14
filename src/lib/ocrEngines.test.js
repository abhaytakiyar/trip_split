import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { choosePrimaryEngine, normalizePaddleResult, normalizeTesseractResult } from './ocrEngines.js';

test('normalizes Tesseract and Paddle OCR into the same metadata schema', () => {
  const tesseract = normalizeTesseractResult({
    data: {
      text: '12 Mar 2026 450.00',
      confidence: 82,
      lines: [{ text: '12 Mar 2026 450.00', confidence: 82, bbox: { x0: 1, y0: 2, x1: 101, y1: 22 } }],
      words: [{ text: '450.00', confidence: 90, bbox: { x0: 80, y0: 2, x1: 101, y1: 22 } }]
    }
  }, { pageNumber: 2, imageWidth: 120, imageHeight: 40 });
  const paddle = normalizePaddleResult({
    textRecognition: [{ text: '12 Mar 2026 450.00', score: 0.91, box: { box: [{ x: 1, y: 2 }, { x: 101, y: 2 }, { x: 101, y: 22 }, { x: 1, y: 22 }] } }],
  }, { pageNumber: 2, imageWidth: 120, imageHeight: 40 });
  for (const result of [tesseract, paddle]) {
    assert.equal(result.pageNumber, 2);
    assert.equal(result.imageWidth, 120);
    assert.equal(result.imageHeight, 40);
    assert.equal(result.lines.length, 1);
    assert.equal(typeof result.text, 'string');
  }
  assert.equal(tesseract.engine, 'tesseract');
  assert.equal(paddle.engine, 'paddle');
  assert.equal(paddle.lines[0].boundingBox.width, 100);
});

test('selects native extraction for digital PDFs and avoids Paddle when it is unavailable', () => {
  assert.equal(choosePrimaryEngine({ documentType: 'digital' }), 'native');
  assert.equal(choosePrimaryEngine({ documentType: 'scanned', paddleAvailable: false }), 'tesseract');
  assert.equal(choosePrimaryEngine({ documentType: 'scanned', quality: { blurry: true }, paddleAvailable: true }), 'paddle');
});
