// Medicine catalog: search, details, alternatives, evidence and prices.
import { all, get, parseJson } from '../db/db.js';
import { config } from '../config.js';

export const RELEASE_LABELS = {
  IR: 'Immediate release',
  SR: 'Sustained release',
  ER: 'Extended release',
  DR: 'Delayed release (gastro-resistant)',
  MR: 'Modified release',
};

export const DOC_LABELS = {
  LICENCE: 'Manufacturing licence',
  GMP: 'GMP certificate',
  WHO_GMP: 'WHO-GMP certificate',
  COA: 'Batch test report (CoA)',
  BE_STUDY: 'Bioequivalence study',
  NSQ_CHECK: 'Quality alert check',
};

// Documents we expect before trusting a product. Generics also need a bioequivalence study.
export const REQUIRED_DOCS = {
  branded: ['LICENCE', 'GMP', 'COA'],
  generic: ['LICENCE', 'GMP', 'COA', 'BE_STUDY'],
};

const round2 = (n) => Math.round(n * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);
export const ageDays = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
export const isStale = (iso) => ageDays(iso) > config.stalePriceDays;

export function rowToMedicine(r) {
  if (!r) return null;
  return {
    ...r,
    ingredients: parseJson(r.ingredients, []),
    jan_aushadhi: !!r.jan_aushadhi,
    release_label: RELEASE_LABELS[r.release_type] || r.release_type,
  };
}

export function medicineSummary(m) {
  if (!m) return null;
  return {
    id: m.id, molecule_id: m.molecule_id, brand_name: m.brand_name, generic_name: m.generic_name, strength: m.strength, form: m.form,
    release_type: m.release_type, release_label: m.release_label, route: m.route, kind: m.kind,
    pack_size: m.pack_size, pack_unit: m.pack_unit, uses: m.uses, storage: m.storage, jan_aushadhi: m.jan_aushadhi,
    ingredients: m.ingredients, rx_schedule: m.rx_schedule, typical_doses_per_day: m.typical_doses_per_day,
    course_days: m.course_days, manufacturer: m.manufacturer ? { id: m.manufacturer.id, name: m.manufacturer.name } : null,
  };
}

export function listMedicines() {
  const mfrs = Object.fromEntries(all('SELECT id, name FROM manufacturers').map((r) => [r.id, r]));
  return all('SELECT * FROM medicines ORDER BY brand_name').map((r) => {
    const m = rowToMedicine(r);
    m.manufacturer = mfrs[m.manufacturer_id] || null;
    return m;
  });
}

export function getMedicine(id) {
  const m = rowToMedicine(get('SELECT * FROM medicines WHERE id = ?', [id]));
  if (!m) return null;
  m.manufacturer = get('SELECT * FROM manufacturers WHERE id = ?', [m.manufacturer_id]) || null;
  return m;
}

// ---------- text matching (search + OCR identification) ----------
export const normText = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function levenshtein(a, b) {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}
export const similarity = (a, b) => (!a || !b ? 0 : 1 - levenshtein(a, b) / Math.max(a.length, b.length));

function scoreMedicine(m, term) {
  const fields = [m.brand_name, m.generic_name, ...m.ingredients.map((i) => i.name)].map(normText);
  const qTokens = term.split(' ').filter(Boolean);
  let best = 0;
  for (const f of fields) {
    if (f.includes(term)) best = Math.max(best, f.startsWith(term) ? 1 : 0.95);
    for (const tok of f.split(' ')) {
      for (const qt of qTokens) {
        if (qt.length < 3) continue;
        if (tok.startsWith(qt)) best = Math.max(best, 0.9);
        best = Math.max(best, similarity(tok, qt) * 0.88);
      }
    }
  }
  return best;
}

export function searchMedicines(q, limit = 12) {
  const term = normText(q);
  const meds = listMedicines();
  if (!term) return meds.slice(0, limit).map(medicineSummary);
  return meds
    .map((m) => ({ m, score: scoreMedicine(m, term) }))
    .filter((x) => x.score >= 0.6)
    .sort((a, b) => b.score - a.score || (a.m.kind === 'branded' ? -1 : 1))
    .slice(0, limit)
    .map(({ m, score }) => ({ ...medicineSummary(m), score: round2(score) }));
}

// ---------- prices ----------
export function pricesFor(medicineId) {
  return all(
    `SELECT p.*, ph.name AS pharmacy_name, ph.kind AS pharmacy_kind, ph.distance_km, ph.address, ph.hours, ph.phone
     FROM prices p LEFT JOIN pharmacies ph ON ph.id = p.pharmacy_id
     WHERE p.medicine_id = ? ORDER BY p.price * 1.0 / p.pack_size`,
    [medicineId],
  ).map((r) => ({
    ...r,
    in_stock: !!r.in_stock,
    per_unit: round2(r.price / r.pack_size),
    stale: isStale(r.updated_at),
    age_days: ageDays(r.updated_at),
  }));
}

// Lowest price that can actually be bought (in stock), falling back to the reference list price.
export function priceSummary(medicineId) {
  const list = pricesFor(medicineId);
  const reference = list.find((p) => !p.pharmacy_id) || null;
  const buyable = list.filter((p) => p.pharmacy_id && p.in_stock).sort((a, b) => a.per_unit - b.per_unit);
  const best = buyable[0] || reference;
  return { reference, best, all: list };
}

// ---------- evidence ----------
export function evidenceFor(medicineId) {
  const m = get('SELECT id, manufacturer_id, kind FROM medicines WHERE id = ?', [medicineId]);
  if (!m) return null;
  const today = todayIso();
  const docs = all('SELECT * FROM evidence_documents WHERE medicine_id = ? OR manufacturer_id = ? ORDER BY doc_type', [medicineId, m.manufacturer_id]);
  const items = docs.map((d) => {
    const lapsed = d.status === 'verified' && d.valid_until && d.valid_until < today;
    return {
      ...d,
      status: lapsed ? 'expired' : d.status,
      label: DOC_LABELS[d.doc_type] || d.doc_type,
      level: d.medicine_id ? 'product' : 'manufacturer',
    };
  });
  const required = REQUIRED_DOCS[m.kind] || REQUIRED_DOCS.generic;
  for (const t of required) {
    if (!items.some((i) => i.doc_type === t)) {
      items.push({
        id: `missing_${t}_${medicineId}`, doc_type: t, label: DOC_LABELS[t], title: `${DOC_LABELS[t]} (not submitted)`,
        status: 'unavailable', level: ['COA', 'BE_STUDY'].includes(t) ? 'product' : 'manufacturer', source: null,
      });
    }
  }
  const counts = { verified: 0, unverified: 0, unavailable: 0, expired: 0, flagged: 0 };
  for (const i of items) counts[i.status] = (counts[i.status] || 0) + 1;
  const reqVerified = required.filter((t) => items.some((i) => i.doc_type === t && i.status === 'verified')).length;
  const warnings = [];
  for (const i of items) {
    if (i.status === 'flagged') warnings.push({ level: 'danger', text: `${i.label}: ${i.notes || 'flagged'}` });
    if (i.status === 'expired') warnings.push({ level: 'warning', text: `${i.label} expired${i.valid_until ? ' on ' + i.valid_until : ''}` });
    if (i.status === 'unavailable' && required.includes(i.doc_type)) warnings.push({ level: 'warning', text: `${i.label} not available` });
    if (i.status === 'unverified' && required.includes(i.doc_type)) warnings.push({ level: 'info', text: `${i.label} submitted but not yet verified` });
  }
  const order = { flagged: 0, expired: 1, unavailable: 2, unverified: 3, verified: 4 };
  items.sort((a, b) => order[a.status] - order[b.status] || a.label.localeCompare(b.label));
  return { items, counts, required, requiredVerified: reqVerified, completeness: round2(reqVerified / required.length), warnings };
}

// ---------- alternatives ----------
export const ingredientNames = (m) => m.ingredients.map((i) => normText(i.name)).sort().join('+');
export const ingredientStrengths = (m) => m.ingredients.map((i) => `${normText(i.name)}:${normText(i.strength)}`).sort().join('+');

export function alternativesFor(id) {
  const base = getMedicine(id);
  if (!base) return null;
  const baseKey = ingredientNames(base);
  const basePrice = priceSummary(id).best;
  return listMedicines()
    .filter((m) => m.id !== id && ingredientNames(m) === baseKey)
    .map((m) => {
      const diffs = [];
      if (ingredientStrengths(m) !== ingredientStrengths(base)) diffs.push('strength');
      if (m.form !== base.form) diffs.push('form');
      if (m.release_type !== base.release_type) diffs.push('release');
      if (m.route !== base.route) diffs.push('route');
      const price = priceSummary(m.id).best;
      const ev = evidenceFor(m.id);
      return {
        medicine: medicineSummary(m),
        match: diffs.length ? 'differs' : 'exact',
        differences: diffs,
        perUnit: price ? price.per_unit : null,
        baseUnit: basePrice ? basePrice.per_unit : null,
        savingPct: price && basePrice ? Math.round((1 - price.per_unit / basePrice.per_unit) * 100) : null,
        priceStale: price ? price.stale : null,
        evidence: ev.counts,
        completeness: ev.completeness,
        warnings: ev.warnings.filter((w) => w.level !== 'info').length,
      };
    })
    .sort((a, b) => (a.match === b.match ? (a.perUnit ?? 1e9) - (b.perUnit ?? 1e9) : a.match === 'exact' ? -1 : 1));
}

export function manufacturerProfile(id) {
  const m = get('SELECT * FROM manufacturers WHERE id = ?', [id]);
  if (!m) return null;
  const docs = all('SELECT * FROM evidence_documents WHERE manufacturer_id = ? ORDER BY doc_type', [id]).map((d) => ({ ...d, label: DOC_LABELS[d.doc_type] || d.doc_type }));
  const products = all('SELECT * FROM medicines WHERE manufacturer_id = ? ORDER BY brand_name', [id]).map(rowToMedicine).map(medicineSummary);
  return { ...m, evidence: docs, products };
}

export function pharmacyById(id) {
  return id ? get('SELECT * FROM pharmacies WHERE id = ?', [id]) : null;
}

// ---------- molecules (general information) and batch alerts ----------
export function rowToMolecule(r) {
  if (!r) return null;
  return { ...r, aliases: parseJson(r.aliases, []), cautions: parseJson(r.cautions, []), side_effects: parseJson(r.side_effects, []), brands: parseJson(r.brands, []) };
}
export const listMolecules = () => all('SELECT * FROM molecules ORDER BY name').map(rowToMolecule);
export const getMolecule = (id) => rowToMolecule(id ? get('SELECT * FROM molecules WHERE id = ?', [id]) : null);

export function batchAlertFor(batch, medicineId = null) {
  if (!batch) return null;
  const b = String(batch).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return all('SELECT * FROM batch_alerts').find((a) => a.batch.toUpperCase().replace(/[^A-Z0-9]/g, '') === b && (!medicineId || !a.medicine_id || a.medicine_id === medicineId)) || null;
}

// What we show for a product that is not in our curated database: nothing is claimed, everything is "unavailable".
export function unknownProductEvidence(kind = 'branded') {
  const items = REQUIRED_DOCS[kind].map((t) => ({
    id: `unknown_${t}`, doc_type: t, label: DOC_LABELS[t], title: `${DOC_LABELS[t]} (no record for this brand)`,
    status: 'unavailable', level: ['COA', 'BE_STUDY'].includes(t) ? 'product' : 'manufacturer', source: null,
  }));
  const counts = { verified: 0, unverified: 0, unavailable: items.length, expired: 0, flagged: 0 };
  return { items, counts, required: REQUIRED_DOCS[kind], requiredVerified: 0, completeness: 0,
    warnings: [{ level: 'warning', text: 'This brand is not in our curated database, so no evidence can be shown for it.' }] };
}

// Evidence traceability audit: every claim shown (anything not "unavailable") must cite a source.
export function traceabilityAudit() {
  const docs = all('SELECT status, source FROM evidence_documents');
  const claims = docs.filter((d) => d.status !== 'unavailable');
  const withSource = claims.filter((d) => d.source && String(d.source).trim());
  const prices = all('SELECT source, updated_at FROM prices');
  const pricesOk = prices.filter((p) => p.source && p.updated_at);
  const total = claims.length + prices.length;
  const ok = withSource.length + pricesOk.length;
  return { evidenceClaims: claims.length, evidenceWithSource: withSource.length, unavailableShownAsSuch: docs.length - claims.length,
    priceClaims: prices.length, pricesWithSource: pricesOk.length, pct: total ? Math.round((ok / total) * 1000) / 10 : 100 };
}
