import { Router } from 'express';
import { all, get, run, toJson, parseJson } from '../db/db.js';
import { optionalAuth, requireAuth, HttpError } from '../core/auth.js';
import { bus, newId, nowIso } from '../core/bus.js';
import {
  searchMedicines, getMedicine, medicineSummary, evidenceFor, pricesFor, alternativesFor,
  manufacturerProfile,
} from '../services/catalog.js';
import { compareMedicines } from '../services/comparison.js';
import { explainComparison, aiStatus } from '../services/ai.js';

export const catalogRouter = Router();

catalogRouter.get('/medicines', (req, res) => {
  res.json({ results: searchMedicines(req.query.q || '', Math.min(Number(req.query.limit) || 12, 50)) });
});

catalogRouter.get('/medicines/:id', (req, res) => {
  const m = getMedicine(req.params.id);
  if (!m) throw new HttpError(404, 'Medicine not found');
  res.json({
    medicine: medicineSummary(m),
    manufacturer: m.manufacturer,
    evidence: evidenceFor(m.id),
    prices: pricesFor(m.id),
    alternatives: alternativesFor(m.id),
  });
});

catalogRouter.get('/medicines/:id/alternatives', (req, res) => {
  const list = alternativesFor(req.params.id);
  if (!list) throw new HttpError(404, 'Medicine not found');
  res.json({ alternatives: list });
});

catalogRouter.get('/manufacturers/:id', (req, res) => {
  const m = manufacturerProfile(req.params.id);
  if (!m) throw new HttpError(404, 'Manufacturer not found');
  res.json({ manufacturer: m });
});

catalogRouter.get('/pharmacies', (req, res) => {
  const medId = req.query.medicineId;
  const prices = medId ? pricesFor(medId) : [];
  res.json({
    pharmacies: all('SELECT id, name, kind, address, city, phone, hours, distance_km FROM pharmacies ORDER BY distance_km').map((p) => ({
      ...p, price: prices.find((x) => x.pharmacy_id === p.id) || null,
    })),
  });
});

catalogRouter.post('/compare', optionalAuth, (req, res) => {
  const { a, b, dosesPerDay } = req.body || {};
  if (!a || !b) throw new HttpError(400, 'Choose two medicines to compare');
  if (a === b) throw new HttpError(400, 'Choose two different medicines');
  const result = compareMedicines(a, b, { dosesPerDay });
  bus.publish('comparison.created', { patientId: req.user?.id || null, a: result.a.brand_name, b: result.b.brand_name, verdict: result.verdict }, 'comparison-service');
  const id = newId('cp');
  run('INSERT INTO comparisons (id, patient_id, medicine_a, medicine_b, doses_per_day, result, created_at) VALUES (?,?,?,?,?,?,?)',
    [id, req.user?.role === 'patient' ? req.user.id : null, a, b, result.price.dosesPerDay, toJson(result), nowIso()]);
  res.json({ id, result });
});

catalogRouter.get('/comparisons', requireAuth('patient'), (req, res) => {
  const rows = all('SELECT id, medicine_a, medicine_b, result, created_at FROM comparisons WHERE patient_id = ? ORDER BY created_at DESC LIMIT 20', [req.user.id]);
  res.json({
    comparisons: rows.map((r) => {
      const x = parseJson(r.result, {});
      return { id: r.id, createdAt: r.created_at, a: x.a?.brand_name, b: x.b?.brand_name, aId: r.medicine_a, bId: r.medicine_b, verdict: x.verdict, saving: x.price?.saving, period: x.price?.period?.label };
    }),
  });
});

catalogRouter.get('/comparisons/:id', optionalAuth, (req, res) => {
  const r = get('SELECT * FROM comparisons WHERE id = ?', [req.params.id]);
  if (!r) throw new HttpError(404, 'Comparison not found');
  if (r.patient_id && req.user?.id !== r.patient_id && !['doctor', 'admin'].includes(req.user?.role)) throw new HttpError(403, 'Not allowed');
  res.json({ id: r.id, result: parseJson(r.result, null) });
});

catalogRouter.post('/ai/explain', optionalAuth, async (req, res) => {
  const { comparisonId, a, b, lang = 'en', senior = false, dosesPerDay } = req.body || {};
  let result;
  if (comparisonId) {
    const r = get('SELECT result FROM comparisons WHERE id = ?', [comparisonId]);
    if (!r) throw new HttpError(404, 'Comparison not found');
    result = parseJson(r.result, null);
  } else if (a && b) result = compareMedicines(a, b, { dosesPerDay });
  else throw new HttpError(400, 'Nothing to explain');
  res.json(await explainComparison(result, { lang, senior: !!senior }));
});

catalogRouter.get('/ai/status', (_req, res) => res.json(aiStatus()));
