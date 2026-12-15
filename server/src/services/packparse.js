// Reads the printed details of a medicine pack from OCR text: strength, form, batch, dates, price, licence, maker.
// Pure functions (no database), so they are easy to test with messy OCR output.
import { istParts } from '@trustmed/shared/core.js';

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const FORMS = [
  [/\btab(?:let)?s?\b/i, 'tablet'], [/\bcaps(?:ule)?s?\b/i, 'capsule'], [/\bsyrup\b/i, 'syrup'], [/\bsuspension\b/i, 'suspension'],
  [/\binjection\b/i, 'injection'], [/\b(?:ointment|cream|gel)\b/i, 'topical'], [/\bdrops?\b/i, 'drops'],
];

const fixYear = (y) => { const n = Number(y); return n < 100 ? 2000 + n : n; };
const ym = (m, y) => (m >= 1 && m <= 12 ? { month: m, year: fixYear(y), iso: `${fixYear(y)}-${String(m).padStart(2, '0')}` } : null);

function parseMonthYear(s) {
  if (!s) return null;
  let m = s.match(/(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})\b/);
  if (m) return ym(Number(m[1]), m[2]);
  m = s.match(/\b([A-Za-z]{3,9})\.?\s*[-\/ ]?\s*(\d{4}|\d{2})\b/);
  if (m && MONTHS[m[1].slice(0, 4).toLowerCase()] || (m && MONTHS[m[1].slice(0, 3).toLowerCase()])) {
    return ym(MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()], m[2]);
  }
  return null;
}

export function expiryStatus(exp, now = Date.now()) {
  if (!exp) return { state: 'unknown' };
  const p = istParts(now);
  const nowIdx = p.y * 12 + p.mo + 1;
  const left = exp.year * 12 + exp.month - nowIdx; // months until the end of the expiry month (0 = this month)
  if (left < 0) return { state: 'expired', monthsAgo: -left };
  if (left <= 2) return { state: 'soon', monthsLeft: left };
  return { state: 'ok', monthsLeft: left };
}

const clean = (s) => String(s || '').replace(/[|]+/g, ' ').replace(/\s+/g, ' ').trim();

export function parsePack(rawText, now = Date.now()) {
  const text = String(rawText || '').replace(/\r/g, '');
  const lines = text.split('\n').map(clean).filter(Boolean);
  const flat = lines.join(' \n ');

  // strengths (mg, mcg, g, ml, IU), unique, in reading order
  const strengths = [];
  for (const m of flat.matchAll(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|μg|ug|g|ml|iu)\b/gi)) {
    const unit = m[2].toLowerCase().replace(/[µμ]g|ug/, 'mcg');
    const value = Number(m[1]);
    if (!strengths.some((s) => s.value === value && s.unit === unit)) strengths.push({ value, unit, raw: `${m[1]} ${unit}` });
  }

  let form = null;
  for (const [re, f] of FORMS) if (re.test(flat)) { form = f; break; }

  const count = (flat.match(/(\d{1,3})\s*(?:tablets?|capsules?|tabs?|caps)\b/i) || [])[1];
  const batch = (flat.match(/\bB(?:atch)?\.?\s*(?:No|Number|#)\.?\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,14})/i) || [])[1] || null;

  const mfgRaw = (flat.match(/\bM(?:fg|fd)\.?\s*(?:Date|Dt)\.?\s*[:.\-]?\s*([A-Za-z0-9\/\-. ]{4,12})/i)
    || flat.match(/\bM(?:fg|fd)\.?\s*[:.\-]?\s*(\d{1,2}\s*[\/\-.]\s*\d{2,4}|[A-Za-z]{3,9}\.?\s*\d{2,4})/i) || [])[1];
  const expRaw = (flat.match(/\bExp(?:iry|\.)?\.?\s*(?:Date|Dt)?\.?\s*[:.\-]?\s*([A-Za-z0-9\/\-. ]{4,12})/i) || [])[1];
  const mfg = parseMonthYear(mfgRaw);
  const exp = parseMonthYear(expRaw);

  const mrp = (flat.match(/M\.?\s*R\.?\s*P\.?[^\d\n]{0,18}(\d{1,5}(?:[.,]\d{1,2})?)/i) || [])[1];
  const licenceRaw = (flat.match(/Lic(?:ence|ense)?\.?\s*(?:No|Number)?\.?\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\/'|\-.]{3,20})/i) || [])[1];
  const maker = (flat.match(/(?:Mfd|Mfg|Manufactured|Marketed)\.?\s*by\s*[:.\-]?\s*([^\n]{3,60})/i) || [])[1];

  const rxOnly = /schedule\s*[-]?\s*h\b|prescription of a registered medical/i.test(flat);
  const perDay = (() => {
    const t = flat.toLowerCase();
    if (/(thrice|three times|\b3 times|tds)/.test(t)) return 3;
    if (/(twice|two times|\b2 times|bd\b|bid\b)/.test(t)) return 2;
    if (/(once (?:a|daily)|one time|\bod\b)/.test(t)) return 1;
    return null;
  })();

  return {
    lines, strengths, form, packCount: count ? Number(count) : null,
    batch: batch ? batch.toUpperCase() : null,
    mfg: mfg || null, exp: exp || null, expiry: expiryStatus(exp, now),
    mrp: mrp ? Number(String(mrp).replace(',', '.')) : null,
    licence: licenceRaw ? licenceRaw.replace(/[|']/g, '/').replace(/[.]+$/, '') : null,
    maker: maker ? clean(maker).replace(/,.*$/, '').trim() : null,
    prescriptionOnly: rxOnly, dosesPerDayHint: perDay,
  };
}

// Pack licence vs the maker's record: compare the letters and digits, forgiving OCR slips (I/1, O/0).
export function licenceMatches(onPack, record) {
  if (!onPack || !record) return null;
  const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1').replace(/L/g, '1');
  const a = norm(onPack);
  const b = norm(record);
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const digits = (s) => (s.match(/\d+$/) || [''])[0];
  return digits(a).length >= 3 && digits(a) === digits(b) && a.slice(0, 2) === b.slice(0, 2);
}
