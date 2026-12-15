// Pharmacy refill service: when a patient's tablet count runs low, a refill request goes to the pharmacy the
// doctor recommended (or the nearest Jan Aushadhi store). When the patient collects it, their stock goes up.
import { all, get, run } from '../db/db.js';
import { bus, newId, nowIso } from '../core/bus.js';
import { HttpError } from '../core/auth.js';
import { audit } from '../core/audit.js';
import { notify } from './notifications.js';
import { addStock } from './doses.js';

const OPEN = "('requested','accepted','ready')";
const SOURCE = 'refill-service';
export const REFILL_FLOW = ['requested', 'accepted', 'ready', 'dispensed'];

export function initRefills() {
  bus.subscribe('plan.stock_low', 'refill-service', (evt) => {
    try { autoRefill(evt.payload); } catch (e) { console.error('[refill] auto refill failed', e); }
  });
}

function pickPharmacy(patientId, preferred) {
  if (preferred) return preferred;
  const fromReview = get(`SELECT cr.pharmacy_id FROM clinician_reviews cr JOIN review_requests rr ON rr.id = cr.request_id
                          WHERE rr.patient_id = ? AND cr.outcome = 'approved' AND cr.pharmacy_id IS NOT NULL
                          ORDER BY cr.created_at DESC LIMIT 1`, [patientId]);
  if (fromReview) return fromReview.pharmacy_id;
  return get("SELECT id FROM pharmacies WHERE kind = 'jan_aushadhi' ORDER BY distance_km LIMIT 1")?.id || null;
}

export function autoRefill({ planId, patientId, medicine, medicineId, remaining, pharmacyId, perDay }) {
  if (!patientId || get(`SELECT id FROM refill_requests WHERE plan_id = ? AND status IN ${OPEN}`, [planId])) return null;
  return createRefill({
    patientId, planId, medicine, medicineId, qty: Math.max(10, (perDay || 1) * 30), pharmacyId: pickPharmacy(patientId, pharmacyId),
    origin: 'auto_stock_low', note: `Only ${remaining} left`,
  });
}

export function createRefill({ patientId, planId = null, medicine, medicineId = null, qty = 30, pharmacyId, origin, note = '' }) {
  if (!pharmacyId) throw new HttpError(400, 'Choose a pharmacy');
  if (planId && get(`SELECT id FROM refill_requests WHERE plan_id = ? AND status IN ${OPEN}`, [planId])) throw new HttpError(409, 'A refill for this medicine is already open');
  const at = nowIso();
  const id = newId('rf');
  run(`INSERT INTO refill_requests (id, patient_id, plan_id, medicine, medicine_id, qty, pharmacy_id, status, origin, note, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [id, patientId, planId, medicine, medicineId, qty, pharmacyId, 'requested', origin, note, at, at]);
  const view = refillView(id);
  bus.publish('refill.created', { refill: view, patientId, pharmacyId }, SOURCE);
  const ph = get('SELECT user_id, name FROM pharmacies WHERE id = ?', [pharmacyId]);
  if (ph?.user_id) notify(ph.user_id, { kind: 'refill', title: `New refill: ${medicine}`, body: `${view.patientName} needs ${qty} tablets${origin === 'auto_stock_low' ? ' (requested automatically, stock is low)' : ''}.`, link: null });
  notify(patientId, { kind: 'refill', title: 'Refill requested', body: `${medicine} at ${ph?.name || 'your pharmacy'}${origin === 'auto_stock_low' ? ', because your tablets are running low' : ''}.`, link: null });
  audit(origin === 'auto_stock_low' ? 'system' : 'user', patientId, 'refill.created', 'refill', id, { origin, pharmacyId });
  return view;
}

export function refillView(id) {
  const r = get(`SELECT rf.*, u.name AS patient_name, u.phone AS patient_phone, ph.name AS pharmacy_name, ph.address AS pharmacy_address
                 FROM refill_requests rf JOIN users u ON u.id = rf.patient_id LEFT JOIN pharmacies ph ON ph.id = rf.pharmacy_id WHERE rf.id = ?`, [id]);
  if (!r) return null;
  return {
    id: r.id, status: r.status, origin: r.origin, medicine: r.medicine, medicineId: r.medicine_id, qty: r.qty, planId: r.plan_id,
    note: r.note, createdAt: r.created_at, updatedAt: r.updated_at,
    patientId: r.patient_id, patientName: r.patient_name, patientPhone: r.patient_phone,
    pharmacyId: r.pharmacy_id, pharmacyName: r.pharmacy_name, pharmacyAddress: r.pharmacy_address,
  };
}

export function listRefills(user) {
  let rows;
  if (user.role === 'pharmacy') rows = all('SELECT id FROM refill_requests WHERE pharmacy_id = ? ORDER BY created_at DESC LIMIT 100', [user.pharmacyId]);
  else if (user.role === 'patient') rows = all('SELECT id FROM refill_requests WHERE patient_id = ? ORDER BY created_at DESC LIMIT 50', [user.id]);
  else rows = all('SELECT id FROM refill_requests ORDER BY created_at DESC LIMIT 100');
  return rows.map((r) => refillView(r.id));
}

export function updateRefill(user, id, status) {
  const r = refillView(id);
  if (!r) throw new HttpError(404, 'Refill not found');
  if (![...REFILL_FLOW, 'cancelled'].includes(status)) throw new HttpError(400, 'Unknown status');
  if (user.role === 'pharmacy' && user.pharmacyId !== r.pharmacyId) throw new HttpError(403, 'Not your pharmacy');
  if (user.role === 'patient' && (user.id !== r.patientId || status !== 'cancelled')) throw new HttpError(403, 'Patients can only cancel');
  run('UPDATE refill_requests SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), id]);
  const view = refillView(id);
  bus.publish('refill.updated', { refill: view, patientId: view.patientId, pharmacyId: view.pharmacyId }, SOURCE);
  if (status === 'dispensed' && view.planId) addStock(view.planId, view.qty); // collected: the patient's tablet count goes up
  const msgs = {
    accepted: `${view.pharmacyName} accepted your refill for ${view.medicine}.`,
    ready: `${view.medicine} is ready to collect at ${view.pharmacyName}.`,
    dispensed: `Collected ${view.medicine}. Your tablet count was updated.`,
    cancelled: `Refill for ${view.medicine} was cancelled.`,
  };
  if (msgs[status] && user.id !== view.patientId) notify(view.patientId, { kind: 'refill', title: `Refill ${status}`, body: msgs[status], link: null });
  audit('user', user.id, 'refill.' + status, 'refill', id);
  return view;
}
