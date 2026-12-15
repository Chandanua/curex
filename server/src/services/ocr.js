// Reads text from a photo of a medicine pack. Runs fully offline: Tesseract (WebAssembly) with the English
// language data bundled in node_modules. Optional "sharp" (if installed) cleans the photo first.
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { config } from '../config.js';

const require = createRequire(import.meta.url);
let workerPromise = null;
let queue = Promise.resolve();
let sharpMod; // undefined = not tried, null = not available

async function loadSharp() {
  if (sharpMod === undefined) {
    try { sharpMod = (await import('sharp')).default; } catch { sharpMod = null; }
  }
  return sharpMod;
}

function langPath() {
  const dir = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
  return path.join(dir, '4.0.0_best_int');
}

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const cache = path.join(path.dirname(config.dbFile === ':memory:' ? config.uploadDir : config.dbFile), 'ocr-cache');
      fs.mkdirSync(cache, { recursive: true });
      return createWorker('eng', 1, { langPath: langPath(), gzip: true, cachePath: cache, logger: () => {} });
    })().catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

export async function stopOcr() {
  if (!workerPromise) return;
  const p = workerPromise;
  workerPromise = null;
  try { (await p).terminate(); } catch { /* ignore */ }
}

export async function warmUpOcr() {
  if (await getPaddle()) return true;
  try { await getWorker(); return true; } catch (e) { console.warn('[ocr] could not start:', e.message); return false; }
}

async function prepare(buffer, { rotate = 0, width = 2000 } = {}) {
  const sharp = await loadSharp();
  if (!sharp) return buffer;
  try {
    let img = sharp(buffer, { failOn: 'none' }).rotate(); // honour the phone's EXIF orientation
    if (rotate) img = img.rotate(rotate, { background: { r: 255, g: 255, b: 255 } });
    return await img.resize({ width, withoutEnlargement: false }).grayscale().normalize().sharpen().png().toBuffer();
  } catch {
    return buffer;
  }
}

async function recognize(worker, buf, psm) {
  await worker.setParameters({ tessedit_pageseg_mode: String(psm) });
  const { data } = await worker.recognize(buf);
  return { text: data.text || '', conf: data.confidence || 0 };
}

// ---------- PaddleOCR (primary) ----------
// PaddleOCR (ONNX, offline) reads real photos of foil strips and boxes far better than Tesseract.
// It is an optional dependency: if it cannot load on this machine we fall back to Tesseract.
let paddlePromise; // undefined = not tried, resolves to null when unavailable

async function getPaddle() {
  if (paddlePromise === undefined) {
    paddlePromise = (async () => {
      const mod = await import('@gutenye/ocr-node');
      return await mod.default.create();
    })().catch((e) => { console.warn('[ocr] PaddleOCR not available, using Tesseract:', String(e?.message || e).slice(0, 160)); return null; });
  }
  return paddlePromise;
}

export async function ocrEngineName() {
  return (await getPaddle()) ? 'PaddleOCR (offline)' : 'Tesseract (offline)';
}

// One reading pass. `variant`: 'base' | 'r90' | 'r270' | 'up' (Paddle) or a small rotation angle (Tesseract).
async function paddlePass(paddle, buffer, variant) {
  const sharp = await loadSharp();
  if (!sharp) throw new Error('sharp is needed for PaddleOCR');
  let img = sharp(buffer, { failOn: 'none' }).rotate();
  if (variant === 'r90') img = img.rotate(90);
  if (variant === 'r270') img = img.rotate(270);
  const meta = await sharp(await img.clone().png().toBuffer()).metadata();
  const longSide = Math.max(meta.width, meta.height);
  if (variant === 'up' && longSide < 1400) img = img.resize({ width: Math.round(meta.width * (1400 / longSide)), kernel: 'lanczos3' });
  else if (longSide > 1600) img = img.resize({ width: Math.round(meta.width * (1600 / longSide)) });
  const raw = await img.ensureAlpha(1).raw().toBuffer({ resolveWithObject: true });
  const res = await paddle.detect({ data: raw.data, width: raw.info.width, height: raw.info.height });
  const lines = (res?.texts || []).filter((l) => l.text && l.text.trim());
  const conf = lines.length ? lines.reduce((a, l) => a + (l.mean || 0), 0) / lines.length : 0;
  return { text: lines.map((l) => l.text.trim()).join('\n'), confidence: Math.round(conf * 100), lines: lines.map((l) => ({ text: l.text.trim(), conf: Math.round((l.mean || 0) * 100), h: boxHeight(l.box) })) };
}

async function tesseractPass(buffer, rotate = 0) {
  const worker = await getWorker();
  const prepared = await prepare(buffer, { rotate });
  let best = await recognize(worker, prepared, 3);
  let text = best.text;
  if (best.conf < 72 || text.replace(/\s/g, '').length < 60) {
    const sparse = await recognize(worker, prepared, 11);
    text += '\n' + sparse.text;
    if (sparse.conf > best.conf) best = sparse;
  }
  if (!rotate && best.conf < 45 && (await loadSharp())) {
    for (const rot of [90, 270]) {
      const r = await recognize(worker, await prepare(buffer, { rotate: rot }), 3);
      if (r.conf > best.conf) { best = r; text = r.text; }
    }
  }
  return { text, confidence: Math.round(best.conf), lines: [] };
}

function boxHeight(box) {
  if (!Array.isArray(box) || box.length < 4) return 0;
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  return Math.round(Math.min(d(box[0], box[3]), d(box[1], box[2]), d(box[0], box[1]), d(box[1], box[2])));
}

// The extra passes to try when the first reading does not find the exact product.
export async function retryVariants() {
  return (await getPaddle()) ? ['r90', 'r270', 'up'] : [7, -7, 3.5, -3.5];
}

// Returns { text, confidence, lines, engine, ms }. Runs one photo at a time (the engines are shared).
export function readPackImage(buffer, { variant = 'base' } = {}) {
  const job = queue.then(async () => {
    const t0 = Date.now();
    const paddle = await getPaddle();
    if (paddle && typeof variant === 'string') {
      try {
        return { ...(await paddlePass(paddle, buffer, variant)), engine: 'paddle', ms: Date.now() - t0 };
      } catch (e) {
        console.warn('[ocr] PaddleOCR pass failed, using Tesseract:', String(e?.message || e).slice(0, 160));
      }
    }
    const rotate = typeof variant === 'number' ? variant : variant === 'r90' ? 90 : variant === 'r270' ? 270 : 0;
    return { ...(await tesseractPass(buffer, rotate)), engine: 'tesseract', ms: Date.now() - t0 };
  });
  queue = job.catch(() => {});
  return job;
}

// Shrinks and compresses a photo for storage (keeps the original if sharp is missing).
export async function storableImage(buffer) {
  const sharp = await loadSharp();
  if (!sharp) return { buffer, ext: 'jpg' };
  try {
    return { buffer: await sharp(buffer, { failOn: 'none' }).rotate().resize({ width: 1400, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer(), ext: 'jpg' };
  } catch {
    return { buffer, ext: 'jpg' };
  }
}
