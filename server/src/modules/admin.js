import { Router } from 'express';
import { ocrEngineName } from '../services/ocr.js';
import { all, get, run, toJson, parseJson, dbSizeBytes } from '../db/db.js';
import { requireAuth, HttpError } from '../core/auth.js';
import { bus, newId, nowIso } from '../core/bus.js';
import { audit } from '../core/audit.js';
import { SERVICES } from '@trustmed/shared/core.js';
import { aiStatus } from '../services/ai.js';
import { visionEnabled } from '../services/vision.js';
import { isStale, DOC_LABELS, traceabilityAudit } from '../services/catalog.js';
import { notify } from '../services/notifications.js';
import { triggerTest } from '../services/doses.js';
import { clientStats, summarize } from '../realtime.js';
import { config } from '../config.js';

export const adminRouter = Router();
adminRouter.use(requireAuth('admin'));

adminRouter.get('/overview', async (_req, res) => {
  const count = (sql, p = []) => get(sql, p).n;
  const since = new Date(Date.now() - 86400000).toISOString();
  const ai = aiStatus();
  const audit = traceabilityAudit();
  const products = count('SELECT COUNT(*) AS n FROM medicines');
  const targets = [
    { id: 'products', label: 'Curated medicine products', target: 30, value: products, unit: '', ok: products >= 30 },
    { id: 'languages', label: 'Supported languages', target: 3, value: 3, unit: '', ok: true, note: 'English, Kannada, Hindi' },
    { id: 'traceability', label: 'Source traceability', target: 100, value: audit.pct, unit: '%', ok: audit.pct >= 100, note: `${audit.evidenceWithSource + audit.pricesWithSource} of ${audit.evidenceClaims + audit.priceClaims} claims cite a source` },
  ];
  res.json({
    counts: {
      users: Object.fromEntries(all('SELECT role, COUNT(*) AS n FROM users GROUP BY role').map((r) => [r.role, r.n])),
      medicines: products,
      molecules: count('SELECT COUNT(*) AS n FROM molecules'),
      scans24h: count('SELECT COUNT(*) AS n FROM scans WHERE created_at >= ?', [since]),
      scansTotal: count('SELECT COUNT(*) AS n FROM scans'),
      evidence: Object.fromEntries(all('SELECT status, COUNT(*) AS n FROM evidence_documents GROUP BY status').map((r) => [r.status, r.n])),
      stalePrices: all('SELECT updated_at FROM prices').filter((p) => isStale(p.updated_at)).length,
      reviewsPending: count("SELECT COUNT(*) AS n FROM review_requests WHERE status IN ('pending','in_review')"),
      reviewsTotal: count('SELECT COUNT(*) AS n FROM review_requests'),
      dosesTaken24h: count("SELECT COUNT(*) AS n FROM dose_logs WHERE status = 'taken' AND is_test = 0 AND acted_at >= ?", [since]),
      dosesMissed24h: count("SELECT COUNT(*) AS n FROM dose_logs WHERE status IN ('missed','skipped') AND is_test = 0 AND due_at >= ?", [since]),
      refillsOpen: count("SELECT COUNT(*) AS n FROM refill_requests WHERE status IN ('requested','accepted','ready')"),
    },
    targets,
    services: SERVICES,
    eventCounts: bus.counts,
    clients: clientStats(),
    recentEvents: bus.recent.slice(0, 60).map((e) => ({ id: e.id, type: e.type, at: e.at, source: e.source, summary: summarize(e) })),
    ai, vision: visionEnabled(), ocr: await ocrEngineName(),
    db: { sizeBytes: dbSizeBytes(), file: config.dbFile === ':memory:' ? 'in memory' : 'server/data' },
    demoMode: config.demoMode, timing: config.timing,
    uptimeSec: Math.round((Date.now() - bus.startedAt) / 1000),
  });
});

adminRouter.get('/audit', (req, res) => {
  const rows = all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [Math.min(Number(req.query.limit) || 100, 500)]);
  res.json({ audit: rows.map((r) => ({ ...r, detail: parseJson(r.detail, null) })) });
});

adminRouter.get('/users', (_req, res) => {
  res.json({ users: all('SELECT id, name, email, role, city, created_at FROM users ORDER BY role, name') });
});

// Request triggering: send an alert to everyone (or one role), or ring a test reminder on a patient's dashboard.
adminRouter.post('/broadcast', (req, res) => {
  const { title = '', body = '', role = 'all' } = req.body || {};
  if (String(title).trim().length < 3) throw new HttpError(400, 'Write a short title');
  const users = all(role === 'all' ? 'SELECT id FROM users' : 'SELECT id FROM users WHERE role = ?', role === 'all' ? [] : [role]);
  for (const u of users) notify(u.id, { kind: 'alert', title: String(title).slice(0, 80), body: String(body).slice(0, 240), link: null });
  bus.publish('admin.broadcast', { title, role, recipients: users.length, by: req.user.name }, 'notification-service');
  audit('user', req.user.id, 'admin.broadcast', null, null, { title, role });
  res.json({ ok: true, recipients: users.length });
});

adminRouter.post('/test-dose', (req, res) => {
  const patientId = req.body?.patientId;
  if (!get("SELECT 1 AS x FROM users WHERE id = ? AND role = 'patient'", [patientId])) throw new HttpError(400, 'Choose a patient');
  const dose = triggerTest(patientId);
  audit('user', req.user.id, 'admin.test_dose', 'user', patientId);
  res.status(201).json({ dose });
});

adminRouter.get('/evidence', (_req, res) => {
  const rows = all(`SELECT e.*, m.brand_name AS medicine_name, mf.name AS manufacturer_name FROM evidence_documents e
                    LEFT JOIN medicines m ON m.id = e.medicine_id LEFT JOIN manufacturers mf ON mf.id = e.manufacturer_id
                    ORDER BY CASE e.status WHEN 'unverified' THEN 0 WHEN 'flagged' THEN 1 WHEN 'expired' THEN 2 WHEN 'unavailable' THEN 3 ELSE 4 END, e.doc_type`);
  res.json({ evidence: rows.map((e) => ({ ...e, label: DOC_LABELS[e.doc_type] || e.doc_type, owner: e.medicine_name || e.manufacturer_name })) });
});

adminRouter.patch('/evidence/:id', (req, res) => {
  const e = get('SELECT e.*, m.brand_name, mf.name AS mfr FROM evidence_documents e LEFT JOIN medicines m ON m.id = e.medicine_id LEFT JOIN manufacturers mf ON mf.id = e.manufacturer_id WHERE e.id = ?', [req.params.id]);
  if (!e) throw new HttpError(404, 'Document not found');
  const status = req.body?.status;
  if (!['verified', 'unverified', 'unavailable', 'expired', 'flagged'].includes(status)) throw new HttpError(400, 'Unknown status');
  const verified = ['verified', 'flagged', 'expired'].includes(status);
  run('UPDATE evidence_documents SET status = ?, verified_at = ?, verified_by = ?, notes = COALESCE(?, notes) WHERE id = ?',
    [status, verified ? nowIso().slice(0, 10) : null, verified ? req.user.name : null, req.body?.notes || null, e.id]);
  bus.publish('evidence.updated', { evidenceId: e.id, docType: e.doc_type, owner: e.brand_name || e.mfr, medicineId: e.medicine_id, manufacturerId: e.manufacturer_id, status }, 'catalog-service');
  audit('user', req.user.id, 'evidence.' + status, 'evidence', e.id);
  res.json({ ok: true });
});

adminRouter.patch('/prices/:id', (req, res) => {
  const p = get('SELECT p.*, m.brand_name FROM prices p JOIN medicines m ON m.id = p.medicine_id WHERE p.id = ?', [req.params.id]);
  if (!p) throw new HttpError(404, 'Price not found');
  const price = Number(req.body?.price);
  if (!(price > 0)) throw new HttpError(400, 'Price must be more than zero');
  run('UPDATE prices SET price = ?, updated_at = ?, source = ? WHERE id = ?', [price, nowIso(), req.body?.source || p.source, p.id]);
  bus.publish('price.updated', { priceId: p.id, medicineId: p.medicine_id, medicine: p.brand_name, pharmacyId: p.pharmacy_id, price }, 'catalog-service');
  audit('user', req.user.id, 'price.updated', 'price', p.id, { price });
  res.json({ ok: true });
});

adminRouter.post('/medicines', (req, res) => {
  const b = req.body || {};
  for (const k of ['brand_name', 'generic_name', 'ingredient', 'strength', 'form', 'manufacturer_id', 'kind', 'pack_size', 'price']) {
    if (b[k] === undefined || b[k] === '') throw new HttpError(400, `Missing ${k}`);
  }
  const id = newId('med');
  run(`INSERT INTO medicines (id, brand_name, generic_name, molecule_id, ingredients, strength, form, release_type, route, pack_size, pack_unit, manufacturer_id, kind, uses, typical_doses_per_day)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [id, b.brand_name, b.generic_name, b.molecule_id || null, toJson([{ name: b.ingredient, strength: b.strength }]), b.strength, b.form, b.release_type || 'IR', 'oral',
    Number(b.pack_size), b.form === 'capsule' ? 'capsules' : 'tablets', b.manufacturer_id, b.kind, b.uses || null, Number(b.doses_per_day) || 1]);
  run('INSERT INTO prices (id, medicine_id, pharmacy_id, price, pack_size, in_stock, source, updated_at) VALUES (?,?,?,?,?,?,?,?)',
    [newId('pr'), id, null, Number(b.price), Number(b.pack_size), 1, b.price_source || 'Added by admin', nowIso()]);
  audit('user', req.user.id, 'medicine.created', 'medicine', id);
  res.status(201).json({ id });
});
