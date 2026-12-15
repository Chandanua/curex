// Scan service: photo (or typed name) -> text -> medicine -> pack checks -> a full report.
// The report joins everything TRUSTMED knows: evidence, manufacturer, cheaper options, savings,
// a side-by-side comparison and the clinician-review gate. AI only rewrites the result in plain words.
import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, toJson, parseJson } from '../db/db.js';
import { bus, newId, nowIso } from '../core/bus.js';
import { HttpError } from '../core/auth.js';
import { audit } from '../core/audit.js';
import { config } from '../config.js';
import { readPackImage, retryVariants, storableImage } from './ocr.js';
import { visionExtract, visionToText, visionEnabled } from './vision.js';
import { parsePack, licenceMatches } from './packparse.js';
import { identify, normLoose } from './identify.js';
import { normText } from './catalog.js';
import {
  getMedicine, medicineSummary, getMolecule, evidenceFor, unknownProductEvidence, alternativesFor, listMedicines,
  manufacturerProfile, pricesFor, priceSummary, batchAlertFor, traceabilityAudit,
} from './catalog.js';
import { compareMedicines, DISCLAIMER } from './comparison.js';

const SOURCE = 'scanner-service';
const todayIso = () => nowIso().slice(0, 10);

function progress(userId, scanId, step, pct, label) {
  bus.publish('scan.progress', { userId, scanId, step, pct, label }, SOURCE);
}

// ---------- pack checks ----------
export function buildChecks(fields, ident, now = Date.now()) {
  const med = ident?.medicineId ? getMedicine(ident.medicineId) : null;
  const checks = [];
  const e = fields.expiry || {};
  if (e.state === 'expired') checks.push({ id: 'expiry', label: 'Expiry date', status: 'bad', detail: `Expired ${fields.exp.iso} (${e.monthsAgo} month${e.monthsAgo === 1 ? '' : 's'} ago). Do not use this pack.` });
  else if (e.state === 'soon') checks.push({ id: 'expiry', label: 'Expiry date', status: 'warn', detail: `Expires ${fields.exp.iso}, very soon` });
  else if (e.state === 'ok') checks.push({ id: 'expiry', label: 'Expiry date', status: 'ok', detail: `Expires ${fields.exp.iso}` });
  else checks.push({ id: 'expiry', label: 'Expiry date', status: 'unknown', detail: 'Could not read the expiry date. Check the pack yourself.' });

  const alert = fields.batch ? batchAlertFor(fields.batch, med?.id || null) : null;
  if (alert) checks.push({ id: 'batch', label: 'Batch alert check', status: 'bad', detail: `Batch ${fields.batch} is on the demo quality alert list (listed ${alert.listed_on}). Ask a pharmacist or doctor before using it.` });
  else if (fields.batch) checks.push({ id: 'batch', label: 'Batch alert check', status: 'ok', detail: `Batch ${fields.batch} is not on our demo alert list` });
  else checks.push({ id: 'batch', label: 'Batch alert check', status: 'unknown', detail: 'Could not read the batch number' });

  if (med?.manufacturer) {
    const m = licenceMatches(fields.licence, med.manufacturer.licence_no);
    if (m === true) checks.push({ id: 'licence', label: 'Maker licence', status: 'ok', detail: `Licence on the pack matches the record for ${med.manufacturer.name}` });
    else if (m === false) checks.push({ id: 'licence', label: 'Maker licence', status: 'warn', detail: 'Licence number on the pack does not match the maker record' });
    else checks.push({ id: 'licence', label: 'Maker licence', status: 'unknown', detail: 'Could not read the licence number on the pack' });
  } else {
    checks.push({ id: 'licence', label: 'Maker licence', status: 'unknown', detail: 'Maker not in our database, so the licence cannot be checked' });
  }

  if (med && fields.mrp != null) {
    const ref = pricesFor(med.id).find((p) => !p.pharmacy_id);
    if (ref?.mrp && fields.mrp > ref.mrp * 1.05) checks.push({ id: 'price', label: 'Price on pack', status: 'warn', detail: `M.R.P. Rs ${fields.mrp} is higher than the reference Rs ${ref.mrp}` });
    else if (ref) checks.push({ id: 'price', label: 'Price on pack', status: 'ok', detail: `M.R.P. Rs ${fields.mrp} matches the reference list` });
  } else if (fields.mrp != null) {
    checks.push({ id: 'price', label: 'Price on pack', status: 'info', detail: `M.R.P. Rs ${fields.mrp} (no reference price for this brand)` });
  }
  if (fields.prescriptionOnly || med?.rx_schedule === 'H') checks.push({ id: 'rx', label: 'Prescription medicine', status: 'info', detail: 'Schedule H: take only on a doctor\'s prescription' });
  return checks;
}

// ---------- running a scan ----------
export async function runScan({ user, buffer = null, mime = 'image/jpeg', text = '', source = 'upload' }) {
  const t0 = Date.now();
  const id = newId('sc');
  const uid = user?.id || null;
  progress(uid, id, 'upload', 8, 'Photo received');

  let ocrText = String(text || '');
  let conf = null;
  let engine = 'typed';
  let imagePath = null;
  let vision = null;
  let ocrLines = [];

  if (buffer) {
    if (buffer.length > config.maxUploadMb * 1024 * 1024) throw new HttpError(413, `Photo is too large (max ${config.maxUploadMb} MB)`);
    const img = await storableImage(buffer);
    fs.mkdirSync(config.uploadDir, { recursive: true });
    imagePath = `uploads/${id}.${img.ext}`;
    fs.writeFileSync(path.join(config.uploadDir, `${id}.${img.ext}`), img.buffer);
    progress(uid, id, 'read', 22, visionEnabled() ? 'Reading the pack with AI vision' : 'Reading the text on the pack');
    if (visionEnabled()) vision = await visionExtract(buffer, mime);
    if (vision) { ocrText = visionToText(vision); engine = 'vision'; conf = 90; }
    else {
      try {
        const r = await readPackImage(buffer);
        ocrText = r.text; conf = r.confidence; engine = 'ocr';
        ocrLines = r.lines || [];
      } catch (e) {
        console.error('[scan] OCR failed:', e.message);
        throw new HttpError(422, 'Could not read this photo. Try a clearer, well-lit photo of the front of the pack.');
      }
    }
  }

  progress(uid, id, 'match', 55, 'Finding the medicine');
  let fields = parsePack(ocrText);
  let ident = identify(fields, ocrText);
  // Real photos are often turned or have text running sideways. If we did not find the exact product,
  // read again (turned / enlarged) and keep the combined text when it helps.
  const rank = (i) => (i.level === 'product' ? 2 : i.level === 'molecule' ? 1 : 0);
  if (buffer && engine === 'ocr' && ident.level !== 'product') {
    for (const variant of await retryVariants()) {
      if (ident.level === 'molecule' && (ident.brandHint || fields.strengths.length)) break;
      progress(uid, id, 'match', 60, 'Reading the pack again from another angle');
      try {
        const r = await readPackImage(buffer, { variant });
        const merged = `${ocrText}\n${r.text}`;
        const f2 = parsePack(merged);
        const i2 = identify(f2, merged);
        if (rank(i2) > rank(ident) || (rank(i2) === rank(ident) && rank(ident) > 0)) {
          ocrText = merged; fields = f2; ident = i2; conf = Math.max(conf || 0, r.confidence);
          ocrLines = ocrLines.concat(r.lines || []);
        }
        if (ident.level === 'product') break;
      } catch { break; }
    }
  }
  // A brand we know only by name (for example "Pacimol"), plus the strength printed next to it.
  if (ident.level === 'molecule') try {
    const mol0 = getMolecule(ident.moleculeId);
    const loose = normLoose(ocrText);
    let name = ident.brandHint;
    if (!name) {
      // otherwise the biggest printed words that are not the medicine's generic name
      const generic = new Set(normText(`${mol0?.name || ''} ${(mol0?.aliases || []).filter((a) => !(mol0?.brands || []).includes(a)).join(' ')} tablets tablet capsules ip bp usp mg mcg each film coated contains gastro resistant and`).split(' '));
      const big = [...ocrLines].filter((l) => l.conf >= 70 && l.text.length <= 24 && /[a-z]{3,}/i.test(l.text)).sort((a, b) => b.h - a.h);
      const pick = big.find((l) => normText(l.text).split(' ').filter((w) => /[a-z]/.test(w)).every((w) => !generic.has(w) && w.length >= 2) && !/mfd|mfg|exp|batch|b no|m r p|rs|lic|store|keep|warning|made in|regd/i.test(l.text));
      if (pick) name = normText(pick.text).replace(/\b(\d+)\b/g, ' ').replace(/\s+/g, ' ').trim() || null;
    }
    if (name && /[a-z]{2,}/i.test(name)) {
      const m = loose.match(new RegExp(`\\b${name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/ /g, '\\s*')}\\s*(\\d{1,4})\\b`));
      const num = m ? Number(m[1]) : null;
      if (!fields.strengths.length && num >= 1) fields.strengths = [{ value: num, unit: 'mg', raw: `${num} mg`, inferred: true }];
      const titled = name.split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
      fields.brand = `${titled}${num ? ` ${num}` : ''}`;
    }
  } catch (e) { console.warn('[scan] brand guess skipped:', e.message); }
  const med = ident.medicineId ? getMedicine(ident.medicineId) : null;
  if (!fields.brand) fields.brand = med?.brand_name || (ident.level === 'molecule' ? null : fields.lines.find((l) => /^[A-Za-z][A-Za-z0-9 \-]{2,30}$/.test(l) && !/tablet|capsule|each|contains|mfd|mfg|exp|batch|price|store|keep|schedule/i.test(l))) || null;
  const mol = getMolecule(ident.moleculeId);

  progress(uid, id, 'evidence', 72, 'Checking evidence, batch and licence');
  const checks = buildChecks(fields, ident);
  run(`INSERT INTO scans (id, user_id, source, image_path, ocr_text, ocr_conf, fields, level, medicine_id, confidence, candidates, checks, engine, ms, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [id, uid, source, imagePath, ocrText.slice(0, 6000), conf, toJson({ ...fields, lines: undefined, moleculeId: ident.moleculeId }), ident.level, ident.medicineId, ident.confidence,
    toJson(ident.candidates), toJson(checks), engine, Date.now() - t0, nowIso()]);

  progress(uid, id, 'done', 100, ident.level === 'none' ? 'Could not recognise the medicine' : 'Report ready');
  bus.publish('scan.completed', {
    scanId: id, userId: uid, userName: user?.name, level: ident.level, medicine: med?.brand_name || mol?.name || null,
    confidence: ident.confidence, engine, ms: Date.now() - t0, flags: checks.filter((c) => c.status === 'bad').length,
  }, SOURCE);
  audit('user', uid, 'scan.created', 'scan', id, { level: ident.level, engine });
  return scanView(id);
}

export function scanRow(id) {
  const r = get('SELECT * FROM scans WHERE id = ?', [id]);
  if (!r) return null;
  return { ...r, fields: parseJson(r.fields, {}), candidates: parseJson(r.candidates, []), checks: parseJson(r.checks, []) };
}

export function scanView(id) {
  const s = scanRow(id);
  if (!s) throw new HttpError(404, 'Scan not found');
  const med = s.medicine_id ? getMedicine(s.medicine_id) : null;
  const mol = getMolecule(s.fields.moleculeId);
  return {
    id: s.id, createdAt: s.created_at, source: s.source, engine: s.engine, ms: s.ms, confidence: s.confidence, level: s.level,
    imageUrl: s.image_path ? `/api/scans/${s.id}/image` : null,
    title: med ? med.brand_name : s.level === 'none' ? 'Not recognised' : s.fields.brand || mol?.name || 'Unknown medicine',
    subtitle: med ? med.generic_name : [mol?.name, s.fields.strengths?.[0]?.raw].filter(Boolean).join(' '),
    medicineId: s.medicine_id, moleculeId: s.fields.moleculeId || null,
    checks: s.checks, flags: s.checks.filter((c) => c.status === 'bad').length,
  };
}

export function listScans(userId, limit = 8) {
  return all('SELECT id FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', [userId, limit]).map((r) => scanView(r.id));
}

export function relinkScan(user, id, medicineId) {
  const s = scanRow(id);
  if (!s) throw new HttpError(404, 'Scan not found');
  if (s.user_id !== user.id) throw new HttpError(403, 'Not your scan');
  const med = getMedicine(medicineId);
  if (!med) throw new HttpError(404, 'Medicine not found');
  const checks = buildChecks({ ...s.fields, expiry: s.fields.expiry }, { medicineId: med.id });
  run('UPDATE scans SET medicine_id = ?, level = ?, confidence = ?, checks = ?, fields = ? WHERE id = ?',
    [med.id, 'product', 1, toJson(checks), toJson({ ...s.fields, moleculeId: med.molecule_id, userConfirmed: true }), id]);
  return scanView(id);
}

// ---------- the report ----------
// A medicine built from the pack for brands that are not in our database (nothing about the brand is claimed).
export function virtualMedicine(s) {
  const f = s.fields;
  const mol = getMolecule(f.moleculeId);
  if (!mol) return null;
  const st = f.strengths?.[0];
  const strength = st ? `${st.value} ${st.unit}` : '';
  const packCount = f.packCount || null;
  const per = f.mrp != null && packCount ? Math.round((f.mrp / packCount) * 100) / 100 : null;
  return {
    virtual: true, id: null, molecule_id: mol.id, brand_name: f.brand || `${mol.name} ${strength}`.trim(), generic_name: `${mol.name} ${strength}`.trim(),
    ingredients: [{ name: mol.name, strength }], strength, form: f.form || 'tablet', release_type: 'unknown', release_label: 'Not stated on pack', route: 'oral',
    pack_size: packCount || 0, pack_unit: `${f.form || 'tablet'}s`, kind: 'branded', rx_schedule: f.prescriptionOnly ? 'H' : null, storage: null,
    uses: mol.uses, typical_doses_per_day: 1, course_days: null, jan_aushadhi: false,
    manufacturer: f.maker ? { id: null, name: f.maker } : null,
    packPrice: per == null ? null : { per_unit: per, price: f.mrp, pack_size: packCount, pharmacy_name: null, pharmacy_id: null, source: 'Printed on your pack (M.R.P.)', updated_at: todayIso(), stale: false, age_days: 0 },
  };
}

function pharmaciesFor(medicineId) {
  const prices = pricesFor(medicineId);
  return all('SELECT * FROM pharmacies ORDER BY distance_km').map((ph) => {
    const p = prices.find((x) => x.pharmacy_id === ph.id);
    return { id: ph.id, name: ph.name, kind: ph.kind, address: ph.address, hours: ph.hours, phone: ph.phone, distance_km: ph.distance_km, price: p ? { price: p.price, packSize: p.pack_size, perUnit: p.per_unit, inStock: p.in_stock, updatedAt: p.updated_at, stale: p.stale } : null };
  });
}

export function buildReport(user, id, { altId = null, dosesPerDay = null } = {}) {
  const s = scanRow(id);
  if (!s) throw new HttpError(404, 'Scan not found');
  if (user.role === 'patient' && s.user_id !== user.id) throw new HttpError(403, 'Not your scan');
  const med = s.medicine_id ? getMedicine(s.medicine_id) : null;
  const mol = getMolecule(med?.molecule_id || s.fields.moleculeId);
  const virtual = !med ? virtualMedicine(s) : null;
  const base = med || virtual;

  // cheaper options
  let options = [];
  if (med) options = alternativesFor(med.id) || [];
  else if (virtual) {
    const key = virtual.molecule_id;
    options = listMedicines().filter((m) => m.molecule_id === key && (!virtual.strength || m.strength.replace(/\s/g, '').toLowerCase() === virtual.strength.replace(/\s/g, '').toLowerCase())).map((m) => {
      const price = priceSummary(m.id).best;
      const ev = evidenceFor(m.id);
      const perUnit = price?.per_unit ?? null;
      const baseUnit = virtual.packPrice?.per_unit ?? null;
      return {
        medicine: medicineSummary(m), match: 'exact', differences: [], perUnit, baseUnit,
        savingPct: perUnit != null && baseUnit ? Math.round((1 - perUnit / baseUnit) * 100) : null, priceStale: price?.stale ?? null,
        evidence: ev.counts, completeness: ev.completeness, warnings: ev.warnings.filter((w) => w.level !== 'info').length,
      };
    }).sort((a, b) => (a.perUnit ?? 1e9) - (b.perUnit ?? 1e9));
  }

  // choose the option to compare: the one asked for, else the cheapest exact match with a price
  const pick = (altId && options.find((o) => o.medicine.id === altId))
    || options.find((o) => o.match === 'exact' && o.perUnit != null && (o.savingPct == null || o.savingPct > 0))
    || options.find((o) => o.match === 'exact') || options[0] || null;
  const alt = pick ? pick.medicine.id : null;

  let comparison = null;
  if (base && alt) comparison = compareMedicines(base, alt, { dosesPerDay: dosesPerDay || undefined });

  const evidence = med ? evidenceFor(med.id) : virtual ? unknownProductEvidence('branded') : null;
  const manufacturer = med?.manufacturer ? manufacturerProfile(med.manufacturer.id) : null;
  const audit = traceabilityAudit();

  return {
    scan: scanView(id),
    identified: !!med,
    moleculeOnly: !med && !!virtual,
    notRecognised: !med && !virtual,
    fields: { ...s.fields, lines: undefined },
    ocrText: s.ocr_text,
    candidates: s.candidates,
    checks: s.checks,
    medicine: med ? medicineSummary(med) : virtual ? { ...medicineSummary(virtual), virtual: true } : null,
    molecule: mol,
    evidence,
    manufacturer,
    options,
    selectedAlt: alt,
    comparison,
    whereToBuy: alt ? pharmaciesFor(alt) : [],
    gate: 'Clinician review is required before any substitution. An ingredient match alone never proves two medicines are interchangeable.',
    traceability: { pct: audit.pct, claims: audit.evidenceClaims + audit.priceClaims },
    disclaimer: DISCLAIMER,
  };
}
