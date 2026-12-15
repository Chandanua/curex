import { Router } from 'express';
import { all, get, run } from '../db/db.js';
import { requireAuth, HttpError } from '../core/auth.js';
import { bus, nowIso } from '../core/bus.js';
import { audit } from '../core/audit.js';
import { listRefills, createRefill, updateRefill } from '../services/refills.js';
import { isStale } from '../services/catalog.js';

export const pharmacyRouter = Router();

pharmacyRouter.get('/refills', requireAuth(), (req, res) => res.json({ refills: listRefills(req.user) }));

pharmacyRouter.post('/refills', requireAuth('patient'), (req, res) => {
  const { planId = null, medicine, medicineId = null, qty = 30, pharmacyId, note = '' } = req.body || {};
  if (!medicine) throw new HttpError(400, 'Which medicine?');
  if (planId && !get('SELECT 1 AS x FROM med_plans WHERE id = ? AND patient_id = ?', [planId, req.user.id])) throw new HttpError(403, 'Not your medicine plan');
  res.status(201).json({ refill: createRefill({ patientId: req.user.id, planId, medicine, medicineId, qty: Math.max(1, Math.min(Number(qty) || 30, 500)), pharmacyId, origin: 'patient', note }) });
});

pharmacyRouter.patch('/refills/:id', requireAuth('pharmacy', 'patient', 'admin'), (req, res) => {
  res.json({ refill: updateRefill(req.user, req.params.id, req.body?.status) });
});

pharmacyRouter.get('/pharmacy/me', requireAuth('pharmacy'), (req, res) => {
  const ph = get('SELECT * FROM pharmacies WHERE id = ?', [req.user.pharmacyId]);
  if (!ph) throw new HttpError(404, 'Pharmacy not linked to this account');
  const prices = all(`SELECT p.*, m.brand_name, m.generic_name, m.kind FROM prices p JOIN medicines m ON m.id = p.medicine_id
                      WHERE p.pharmacy_id = ? ORDER BY m.generic_name`, [ph.id]).map((p) => ({ ...p, in_stock: !!p.in_stock, stale: isStale(p.updated_at) }));
  res.json({ pharmacy: ph, prices });
});

// Pharmacy (or admin) updates its own price / stock; every patient and doctor screen updates live
pharmacyRouter.put('/pharmacy/prices/:id', requireAuth('pharmacy', 'admin'), (req, res) => {
  const p = get('SELECT p.*, m.brand_name FROM prices p JOIN medicines m ON m.id = p.medicine_id WHERE p.id = ?', [req.params.id]);
  if (!p) throw new HttpError(404, 'Price not found');
  if (req.user.role === 'pharmacy' && p.pharmacy_id !== req.user.pharmacyId) throw new HttpError(403, 'Not your listing');
  const price = req.body?.price != null ? Number(req.body.price) : p.price;
  if (!(price > 0)) throw new HttpError(400, 'Price must be more than zero');
  const inStock = req.body?.inStock != null ? (req.body.inStock ? 1 : 0) : p.in_stock;
  run('UPDATE prices SET price = ?, in_stock = ?, updated_at = ?, source = ? WHERE id = ?', [price, inStock, nowIso(), req.user.role === 'pharmacy' ? 'Pharmacy listing (updated by store)' : p.source, p.id]);
  bus.publish('price.updated', { priceId: p.id, medicineId: p.medicine_id, medicine: p.brand_name, pharmacyId: p.pharmacy_id, price, inStock: !!inStock }, 'catalog-service');
  audit('user', req.user.id, 'price.updated', 'price', p.id, { price, inStock });
  res.json({ ok: true });
});
