import Papa from 'papaparse';
import { createLocalOcrWorker } from './localOcr.js';
import { normalizeTesseractResult } from './ocrEngines.js';
import { measureImageQuality, preprocessImageWithOpenCv } from './ocrPreprocessing.js';

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_PDF_PAGES = 30;
const MAX_IMAGE_PIXELS = 20000000;

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';

const DATE_RES = [
  new RegExp(`\\b(\\d{4})-(\\d{1,2})-(\\d{1,2})\\b`, 'i'),                                   // 2024-03-12
  new RegExp(`\\b(\\d{1,2})[\\/\\-.](\\d{1,2})[\\/\\-.](\\d{2,4})\\b`, 'i'),                   // 12/03/2024
  new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-]*${MON}[\\s\\-,']*(\\d{2,4})\\b`, 'i'),   // 12 Mar 2024
  new RegExp(`\\b${MON}[\\s\\-]*(\\d{1,2})(?:st|nd|rd|th)?,?[\\s\\-]*(\\d{4})\\b`, 'i')       // Mar 12, 2024
];
const ALL_DATES_RE = new RegExp(DATE_RES.map((r) => r.source).join('|'), 'gi');

const pad = (n) => String(n).padStart(2, '0');
const fullYear = (y) => { y = Number(y); return y < 100 ? 2000 + y : y; };

function valid(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y <= 1990 || y >= 2100) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Finds the first date in a string. Returns { iso, index, length } or null. */
export function findDate(str, dayFirst = true) {
  let best = null;
  DATE_RES.forEach((re, i) => {
    const m = re.exec(str);
    if (!m || (best && best.index <= m.index)) return;
    let iso = null;
    if (i === 0) iso = valid(+m[1], +m[2], +m[3]);
    else if (i === 1) {
      const [a, b] = [+m[1], +m[2]];
      iso = dayFirst ? valid(fullYear(m[3]), b, a) : valid(fullYear(m[3]), a, b);
      if (!iso) iso = dayFirst ? valid(fullYear(m[3]), a, b) : valid(fullYear(m[3]), b, a);
    } else if (i === 2) iso = valid(fullYear(m[3]), MONTHS[m[2].toLowerCase().slice(0, 3)] || MONTHS[m[2].toLowerCase()], +m[1]);
    else iso = valid(+m[3], MONTHS[m[1].toLowerCase().slice(0, 3)], +m[2]);
    if (iso) best = { iso, index: m.index, length: m[0].length };
  });
  return best;
}

function detectDayFirst(strings) {
  const re = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.]\d{2,4}\b/g;
  let dayFirst = null;
  for (const s of strings) {
    for (const m of s.matchAll(re)) {
      if (+m[1] > 12) return true;
      if (+m[2] > 12) dayFirst = false;
    }
  }
  return dayFirst ?? true;
}

function lineText(line) {
  return typeof line === 'string' ? line : String(line?.text || '');
}

function lineMetadata(line, text) {
  if (typeof line === 'string') return { text, pageNumber: null, engine: 'native', confidence: null, boundingBox: null };
  return {
    text,
    pageNumber: line.pageNumber ?? null,
    engine: line.engine || 'native',
    confidence: line.confidence ?? null,
    boundingBox: line.boundingBox || null
  };
}

function extractReference(text) {
  const patterns = [
    /\b(?:utr|ref(?:erence)?(?:\s*(?:no|number|#))?|txn(?:\s*id)?|cheque)\s*[:#-]?\s*([a-z0-9][a-z0-9/-]{3,30})\b/i,
    /\b([A-Z]{3,8}[0-9]{6,18})\b/
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match[1];
  }
  return null;
}

export function parseAmount(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  let s = String(v).trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /\bdr\b/i.test(s);
  s = s.replace(/rs\.?|inr|usd|eur|gbp/gi, '').replace(/[^\d.,]/g, '').replace(/,/g, '').replace(/^\.+|\.+$/g, '');
  if (!s || isNaN(+s)) return null;
  return neg ? -Number(s) : Number(s);
}

// Group 2 is the amount; group 1 stands in for a lookbehind (unsupported on older iOS Safari).
const AMOUNT_RE = /(^|[^\d/.])(-?\(?(?:₹|rs\.?|inr|\$|€|£)?\s?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}\)?(?:\s?(?:cr|dr)\b)?)/gi;

/* ---------------------------- CSV ---------------------------- */

const H = {
  date: /(txn|transaction|tran|posting|value)?\s*date/i,
  desc: /narration|description|particulars|details|remarks|merchant|transaction\s*info|payee/i,
  debit: /debit|withdrawal|withdrawl|\bdr\b|paid\s*out|money\s*out/i,
  credit: /credit|deposit|\bcr\b|paid\s*in|money\s*in/i,
  amount: /amount|amt|value(?!\s*date)/i,
  type: /^(type|dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit|txn\s*type)$/i
};

function parseCSV(text) {
  const rows = Papa.parse(text.trim(), { skipEmptyLines: true }).data.map((r) => r.map((c) => String(c ?? '').trim()));
  const dayFirst = detectDayFirst(rows.map((r) => r.join(' ')).slice(0, 400));

  const hIdx = rows.findIndex((r) => r.some((c) => H.date.test(c)) && r.some((c) => H.desc.test(c) || H.amount.test(c) || H.debit.test(c)));
  const out = [];
  if (hIdx >= 0) {
    const head = rows[hIdx];
    const col = (re, exclude = []) => head.findIndex((c, i) => re.test(c) && !exclude.includes(i));
    const iDate = col(H.date);
    const iDesc = col(H.desc);
    const iDebit = col(H.debit, [iDate, iDesc]);
    const iCredit = col(H.credit, [iDate, iDesc, iDebit]);
    const iType = head.findIndex((c) => H.type.test(c));
    const iAmt = col(H.amount, [iDate, iDesc, iDebit, iCredit, head.findIndex((c) => /balance/i.test(c))]);
    const iBalance = head.findIndex((c) => /\bbalance\b/i.test(c));

    const data = rows.slice(hIdx + 1);
    const amtVals = iAmt >= 0 ? data.map((r) => parseAmount(r[iAmt])).filter((n) => n != null) : [];
    const hasNegatives = amtVals.some((n) => n < 0);

    for (const r of data) {
      const d = findDate(r[iDate] || '', dayFirst);
      if (!d) continue;
      const description = iDesc >= 0 ? r[iDesc] : r.filter((_, i) => i !== iDate).sort((a, b) => b.length - a.length)[0];
      let amount = null, isDebit = true;
      if (iDebit >= 0 || iCredit >= 0) {
        const dr = parseAmount(r[iDebit]); const cr = parseAmount(r[iCredit]);
        if (dr && Math.abs(dr) > 0) { amount = Math.abs(dr); isDebit = true; }
        else if (cr && Math.abs(cr) > 0) { amount = Math.abs(cr); isDebit = false; }
      }
      if (amount == null && iAmt >= 0) {
        const a = parseAmount(r[iAmt]);
        if (a == null) continue;
        amount = Math.abs(a);
        if (iType >= 0) isDebit = !/^c/i.test(r[iType]);
        else if (/\bcr\b/i.test(r[iAmt])) isDebit = false;
        else isDebit = hasNegatives ? a < 0 : true;
      }
      if (!amount) continue;
      out.push({
        date: d.iso,
        description: description || 'Transaction',
        amount,
        isDebit,
        balanceAfter: iBalance >= 0 ? parseAmount(r[iBalance]) : null,
        referenceNumber: extractReference(r.join(' ')),
        pageNumber: null,
        engine: 'csv',
        confidence: 1,
        boundingBox: null
      });
    }
    return out;
  }
  // No recognizable header: treat each row as text
  return parseLines(rows.map((r) => r.join('  ')));
}

/* ---------------------------- PDF / text ---------------------------- */

const CREDIT_WORDS = /\b(credited|received|refund(?:ed)?|reversal|cashback|deposit|salary|cr\.?)\b/i;
const DEBIT_WORDS = /\b(debited|spent|paid|sent|purchase|withdrawn|txn of|dr\.?)\b/i;

function parseLines(lines, allowUndatedSms = false) {
  const textLines = lines.map(lineText);
  const dayFirst = detectDayFirst(textLines.slice(0, 600));
  const out = [];
  let prevBalance = null;
  let last = null;

  for (const raw of lines) {
    const metadata = lineMetadata(raw, lineText(raw).replace(/\s+/g, ' ').trim());
    const line = metadata.text;
    if (!line) continue;
    if (/\b(failed|declined|unsuccessful|cancelled|canceled|rejected)\b/i.test(line)) continue;
    const d = findDate(line, dayFirst);
    const withoutDates = line.replace(ALL_DATES_RE, ' ');
    const amounts = [...withoutDates.matchAll(AMOUNT_RE)].map((m) => ({ txt: m[2], val: parseAmount(m[2]) })).filter((a) => a.val != null);

    if (/opening balance|balance b\/?f|brought forward/i.test(line) && amounts.length) {
      prevBalance = Math.abs(amounts[amounts.length - 1].val);
      continue;
    }
    // Continuation line of a multi-line narration
    const undatedSms = allowUndatedSms && !d && (DEBIT_WORDS.test(line) || CREDIT_WORDS.test(line)) && amounts.length > 0;
    if ((!d && !undatedSms) || !amounts.length) {
      if (last && !d && !amounts.length && line.length < 80 && !/page \d|statement|balance|total/i.test(line) && last.description.length < 140) {
        last.description += ' ' + line;
      }
      continue;
    }

    let amount = Math.abs(amounts[0].val);
    let balanceAfter = null;
    let isDebit;
    if (undatedSms) {
      isDebit = !CREDIT_WORDS.test(line);
    } else if (amounts.length >= 2) {
      const balance = Math.abs(amounts[amounts.length - 1].val);
      balanceAfter = balance;
      if (prevBalance != null) {
        isDebit = balance < prevBalance;
        const diff = Math.abs(prevBalance - balance);
        // pick the amount column matching the balance change when possible
        const match = amounts.slice(0, -1).find((a) => Math.abs(Math.abs(a.val) - diff) < 0.02);
        if (match) amount = Math.abs(match.val);
      } else {
        isDebit = !(/\bcr\b/i.test(amounts[0].txt) || CREDIT_WORDS.test(line));
      }
      prevBalance = balance;
    } else {
      const t = amounts[0].txt;
      if (/\bcr\b/i.test(t)) isDebit = false;
      else if (/\bdr\b/i.test(t) || amounts[0].val < 0) isDebit = true;
      else if (CREDIT_WORDS.test(line) && !DEBIT_WORDS.test(line)) isDebit = false;
      else isDebit = true;
    }

    const description = withoutDates
      .replace(AMOUNT_RE, '$1 ')
      .replace(/\b\d{9,}\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Transaction';
    const referenceNumber = extractReference(line);
    last = {
      date: d ? d.iso : null,
      description,
      amount,
      isDebit,
      balanceAfter,
      referenceNumber,
      pageNumber: metadata.pageNumber,
      engine: metadata.engine,
      confidence: metadata.confidence,
      boundingBox: metadata.boundingBox
    };
    if (amount > 0) out.push(last);
  }
  return out;
}

async function pdfToLines(buffer, password, recognizePage) {
  // Legacy build supports older iOS Safari versions
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: buffer, password }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) throw new Error(`PDFs may contain at most ${MAX_PDF_PAGES} pages.`);
  const lines = [];
  const pages = [];
  let digitalPages = 0;
  let scannedPages = 0;
  try {
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      try {
        const content = await page.getTextContent();
        const rows = new Map();
        for (const it of content.items) {
          if (!it.str?.trim()) continue;
          const y = Math.round(it.transform[5] / 3) * 3;
          if (!rows.has(y)) rows.set(y, []);
          rows.get(y).push({ x: it.transform[4], y: it.transform[5], s: it.str });
        }
        const pageLines = [...rows.entries()]
          .sort((a, b) => b[0] - a[0])
          .map(([, items]) => {
            items.sort((a, b) => a.x - b.x);
            const x = Math.min(...items.map((item) => item.x));
            const y = Math.max(...items.map((item) => item.y));
            const maxX = Math.max(...items.map((item) => item.x + String(item.s).length * 6));
            return {
              text: items.map((item) => item.s).join('  '),
              pageNumber: p,
              engine: 'native',
              confidence: 1,
              boundingBox: { x, y, width: Math.max(0, maxX - x), height: 12 }
            };
          });
        const digitalTextLength = pageLines.map((line) => line.text).join('\n').trim().length;
        if (digitalTextLength >= 40 && parseLines(pageLines).length) {
          digitalPages++;
          pages.push({ pageNumber: p, type: 'digital', engine: 'native', confidence: 1, textLength: digitalTextLength });
          lines.push(...pageLines.map((line) => ({ ...line, pageNumber: p, engine: 'native', confidence: 1 })));
        } else {
          scannedPages++;
          const recognized = await recognizePage(page, p, pdf.numPages);
          pages.push({ pageNumber: p, type: 'scanned', ...recognized?.pageMetadata });
          lines.push(...(recognized?.lines || []).map((line) => ({ ...line, pageNumber: p })));
        }
      } finally { page.cleanup(); }
    }
  } finally { await pdf.destroy(); }
  return { lines, pages, documentType: digitalPages && !scannedPages ? 'digital' : scannedPages && !digitalPages ? 'scanned' : 'mixed', digitalPages, scannedPages };
}

/**
 * Parse a bank / card statement file (CSV, PDF, TXT) entirely on-device.
 * Throws { code: 'PASSWORD' } if a PDF needs a password.
 */
async function imageToCanvas(image) {
  const canvas = document.createElement('canvas');
  let width;
  let height;
  if (image instanceof HTMLImageElement) {
    width = image.naturalWidth;
    height = image.naturalHeight;
  } else if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(image);
    width = bitmap.width;
    height = bitmap.height;
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas;
  } else {
    const url = URL.createObjectURL(image);
    const element = new Image();
    await new Promise((resolve, reject) => { element.onload = resolve; element.onerror = reject; element.src = url; });
    URL.revokeObjectURL(url);
    width = element.naturalWidth;
    height = element.naturalHeight;
  }
  canvas.width = width;
  canvas.height = height;
  if (image instanceof HTMLImageElement) canvas.getContext('2d').drawImage(image, 0, 0);
  return canvas;
}

export async function parseStatementWithMetadata(file, password, options = {}) {
  const name = file.name.toLowerCase();
  if (file.size > MAX_FILE_BYTES) throw new Error('Choose a file at most 15 MB.');
  let worker;
  const engineMetrics = [];
  const recognize = async (image, pageNumber = null) => {
    options.onOcr?.();
    const quality = measureImageQuality(typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement ? image : await imageToCanvas(image));
    let processed = image;
    if (typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement) {
      await preprocessImageWithOpenCv(image);
      processed = image;
    } else {
      processed = await imageToCanvas(image);
      await preprocessImageWithOpenCv(processed);
    }
    if (!worker) worker = await createLocalOcrWorker();
    const started = performance.now();
    const tesseractRaw = await worker.recognize(processed);
    const tesseract = normalizeTesseractResult(tesseractRaw, {
      pageNumber,
      imageWidth: processed.width,
      imageHeight: processed.height
    });
    tesseract.durationMs = performance.now() - started;
    let chosen = tesseract;

    engineMetrics.push({
      engine: 'tesseract',
      status: 'used',
      durationMs: tesseract.durationMs,
      confidence: tesseract.confidence,
      quality
    });
    options.onEngineMetrics?.(engineMetrics);
    return {
      lines: chosen.lines,
      text: chosen.text,
      engine: chosen.engine,
      pageMetadata: {
        type: 'scanned',
        engine: chosen.engine,
        confidence: chosen.confidence,
        quality,
        textLength: chosen.text.length
      }
    };
  };
  try {
    if (name.endsWith('.pdf') || file.type === 'application/pdf') {
      const extraction = await pdfToLines(new Uint8Array(await file.arrayBuffer()), password, async (page, index, total) => {
        options.onProgress?.(`Reading scanned PDF page ${index} of ${total}…`);
        const viewport = page.getViewport({ scale: 2 });
        if (viewport.width * viewport.height > MAX_IMAGE_PIXELS) throw new Error('Each scanned page must be at most 20 megapixels.');
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        try {
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          return await recognize(canvas, index);
        } finally { canvas.width = 0; canvas.height = 0; }
      });
      return {
        transactions: parseLines(extraction.lines),
        document: {
          type: extraction.documentType,
          pages: extraction.pages,
          digitalPages: extraction.digitalPages,
          scannedPages: extraction.scannedPages,
          engineMetrics
        }
      };
    }
    if (/\.(jpe?g|png|webp)$/i.test(name) || ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      const image = await createImageBitmap(file);
      const pixels = image.width * image.height;
      image.close();
      if (pixels > MAX_IMAGE_PIXELS) throw new Error('Images must be at most 20 megapixels.');
      options.onProgress?.('Reading image on this device…');
      const recognized = await recognize(file, 1);
      return {
        transactions: parseLines(recognized.lines),
        document: { type: 'scanned', pages: [{ pageNumber: 1, ...recognized.pageMetadata }], engineMetrics }
      };
    }
    if (!/\.(csv|txt)$/i.test(name) && !['text/csv', 'text/plain'].includes(file.type)) {
      throw new Error('Choose a PDF, CSV, text file, JPEG, PNG or WebP image.');
    }
    const text = await file.text();
    if (name.endsWith('.csv') || text.split('\n', 5).some((l) => (l.match(/,/g) || []).length >= 3)) {
      return { transactions: parseCSV(text), document: { type: 'digital', pages: [], engineMetrics } };
    }
    return {
      transactions: parseLines(text.split(/\r?\n/).map((textLine) => ({ text: textLine, pageNumber: 1, engine: 'native', confidence: 1 }))),
      document: { type: 'digital', pages: [{ pageNumber: 1, type: 'digital', engine: 'native', confidence: 1 }], engineMetrics }
    };
  } catch (e) {
    if (e?.name === 'PasswordException') {
      const err = new Error(password ? 'Wrong password' : 'This PDF is password protected');
      err.code = 'PASSWORD';
      throw err;
    }
    throw e;
  } finally {
    if (worker) await worker.terminate();
  }
}

export async function parseStatement(file, password, options = {}) {
  const result = await parseStatementWithMetadata(file, password, options);
  return result.transactions;
}

export function reconcileStatementTransactions(transactions) {
  return transactions.map((transaction, index) => {
    if (transaction.balanceAfter == null) return transaction;
    const previous = transactions[index - 1]?.balanceAfter;
    if (previous == null) return transaction;
    const expected = previous + (transaction.isDebit ? -transaction.amount : transaction.amount);
    const actual = Math.abs(Number(transaction.balanceAfter));
    return {
      ...transaction,
      balanceMismatch: Math.abs(actual - expected) > 0.02
    };
  });
}

export const parsePastedText = (text) => parseLines(text.split(/\r?\n/), true);
