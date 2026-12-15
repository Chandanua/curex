import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { get } from '../db/db.js';
import { requireAuth, verifyToken, HttpError, canAccessPatient } from '../core/auth.js';
import { bus } from '../core/bus.js';
import { config } from '../config.js';
import { runScan, buildReport, listScans, relinkScan, scanRow } from '../services/scan.js';
import { explainReport, localizedMolecule } from '../services/ai.js';
import { MOLECULE_I18N } from '../data/molecule-i18n.js';

export const scansRouter = Router();
const raw = express.raw({ type: ['image/*', 'application/octet-stream'], limit: `${config.maxUploadMb}mb` });

scansRouter.get('/samples', (_req, res) => {
  const f = path.join(config.samplesDir, 'index.json');
  res.json({ samples: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).map((s) => ({ ...s, url: `/samples/${s.id}.jpg` })) : [] });
});

// Upload a photo as the raw request body (Content-Type: image/jpeg)
scansRouter.post('/scans', requireAuth('patient'), raw, async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'No photo received');
  const source = req.query.source === 'sample' ? 'sample' : 'upload';
  res.status(201).json({ scan: await runScan({ user: req.user, buffer: req.body, mime: req.headers['content-type']?.split(';')[0] || 'image/jpeg', source }) });
});

scansRouter.post('/scans/text', requireAuth('patient'), async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 200);
  if (text.length < 2) throw new HttpError(400, 'Type the medicine name');
  res.status(201).json({ scan: await runScan({ user: req.user, text, source: 'typed' }) });
});

scansRouter.get('/scans', requireAuth('patient'), (req, res) => res.json({ scans: listScans(req.user.id, Math.min(Number(req.query.limit) || 6, 20)) }));

scansRouter.get('/scans/:id/report', requireAuth(), (req, res) => {
  const report = buildReport(req.user, req.params.id, { altId: req.query.alt || null, dosesPerDay: Number(req.query.dpd) || null });
  report.moleculeI18n = report.molecule ? MOLECULE_I18N[report.molecule.id] || null : null;
  res.json({ report });
});

scansRouter.post('/scans/:id/explain', requireAuth(), async (req, res) => {
  const { lang = 'en', senior = false, altId = null, dosesPerDay = null } = req.body || {};
  const report = buildReport(req.user, req.params.id, { altId, dosesPerDay: Number(dosesPerDay) || null });
  const out = await explainReport(report, { lang, senior: !!senior });
  bus.publish('ai.explained', { userId: req.user.id, scanId: req.params.id, lang: out.lang, source: out.source }, 'ai-service');
  res.json({ ...out, info: localizedMolecule(report.molecule, out.lang) });
});

scansRouter.post('/scans/:id/relink', requireAuth('patient'), (req, res) => {
  res.json({ scan: relinkScan(req.user, req.params.id, req.body?.medicineId) });
});

// <img> tags cannot send an Authorization header, so the token may come as ?t=
scansRouter.get('/scans/:id/image', (req, res) => {
  let user;
  try {
    const h = req.headers.authorization || '';
    user = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : String(req.query.t || ''));
  } catch { throw new HttpError(401, 'Please log in'); }
  const s = scanRow(req.params.id);
  if (!s || !s.image_path) throw new HttpError(404, 'No photo');
  if (!(s.user_id === user.id || user.role === 'admin' || canAccessPatient(user, s.user_id) || get('SELECT 1 AS x FROM review_requests WHERE scan_id = ?', [s.id]) && user.role === 'doctor')) throw new HttpError(403, 'Not allowed');
  const file = s.image_path.startsWith('samples/') ? path.join(config.samplesDir, path.basename(s.image_path)) : path.join(config.uploadDir, path.basename(s.image_path));
  if (!fs.existsSync(file)) throw new HttpError(404, 'Photo not found');
  res.type('jpg').set('Cache-Control', 'private, max-age=3600').sendFile(file);
});
