// Clinician review service: patient request -> doctor decision -> credits and the patient's dose plan.
// Two kinds of request: "substitution" (is this cheaper option OK for me?) and "verify" (please check this pack).
import { all, get, run, parseJson, toJson } from '../db/db.js';
import { bus, newId, nowIso } from '../core/bus.js';
import { HttpError, canAccessPatient } from '../core/auth.js';
import { audit } from '../core/audit.js';
import { notify, notifyRole } from './notifications.js';
import { pricesFor, getMedicine } from './catalog.js';
import { awardForReview } from './credits.js';
import { createPlan, listPlans, adherenceStats } from './doses.js';
import { scanRow, scanView, virtualMedicine } from './scan.js';
import { compareMedicines } from './comparison.js';

const SOURCE = 'review-service';
export const OUTCOMES = { approved: 'Approved', rejected: 'Not recommended', needs_info: 'More information needed' };
const STATUS_LABELS = { ...OUTCOMES, pending: 'Waiting for a doctor', in_review: 'Doctor reviewing', cancelled: 'Cancelled' };
const userName = (id) => (id ? get('SELECT name FROM users WHERE id = ?', [id])?.name : null);

function comparisonRow(id) {
  const c = id ? get('SELECT * FROM comparisons WHERE id = ?', [id]) : null;
  return c ? { ...c, result: parseJson(c.result, null) } : null;
}

function listItem(r) {
  const res = comparisonRow(r.comparison_id)?.result;
  const scan = r.scan_id ? scanRow(r.scan_id) : null;
  const sv = scan ? scanView(r.scan_id) : null;
  const flags = (sv?.flags || 0) + (res?.evidence?.b?.warnings?.filter((w) => w.level !== 'info').length || 0);
  return {
    id: r.id, kind: r.kind, status: r.status, statusLabel: STATUS_LABELS[r.status] || r.status, createdAt: r.created_at, updatedAt: r.updated_at, note: r.patient_note,
    patient: { id: r.patient_id, name: userName(r.patient_id) },
    doctor: r.doctor_id ? { id: r.doctor_id, name: userName(r.doctor_id) } : null,
    a: res?.a ? { id: res.a.id, brand_name: res.a.brand_name, generic_name: res.a.generic_name } : null,
    b: res?.b ? { id: res.b.id, brand_name: res.b.brand_name, generic_name: res.b.generic_name, manufacturer: res.b.manufacturer } : null,
    title: res ? `${res.a.brand_name} → ${res.b.brand_name}` : `Check: ${sv?.title || 'medicine pack'}`,
    scan: sv ? { id: sv.id, title: sv.title, imageUrl: sv.imageUrl, flags: sv.flags } : null,
    verdict: res?.verdict, headline: res?.headline, saving: res?.price?.saving ?? null, period: res?.price?.period?.label, flags,
  };
}

export function createReviewRequest(user, { scanId, altMedicineId = null, note = '', doctorId = null, dosesPerDay = null } = {}) {
  const s = scanRow(scanId);
  if (!s) throw new HttpError(404, 'Scan a medicine first');
  if (s.user_id !== user.id) throw new HttpError(403, 'You can only send your own scans');
  if (get("SELECT id FROM review_requests WHERE scan_id = ? AND status IN ('pending','in_review','needs_info')", [scanId])) throw new HttpError(409, 'This medicine is already waiting for a doctor');
  const at = nowIso();
  let comparisonId = null;
  let kind = 'verify';
  const base = s.medicine_id ? getMedicine(s.medicine_id) : virtualMedicine(s);
  if (altMedicineId && base) {
    const result = compareMedicines(base, altMedicineId, { dosesPerDay: dosesPerDay || undefined });
    comparisonId = newId('cp');
    run('INSERT INTO comparisons (id, patient_id, scan_id, medicine_a, medicine_b, doses_per_day, result, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [comparisonId, user.id, scanId, base.virtual ? 'virtual' : base.id, altMedicineId, result.price.dosesPerDay, toJson(result), at]);
    bus.publish('comparison.created', { patientId: user.id, comparisonId, a: result.a.brand_name, b: result.b.brand_name, verdict: result.verdict }, 'comparison-service');
    kind = 'substitution';
  }
  const id = newId('rv');
  run('INSERT INTO review_requests (id, kind, comparison_id, scan_id, patient_id, doctor_id, status, patient_note, thread, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [id, kind, comparisonId, scanId, user.id, doctorId, 'pending', note, toJson(note ? [{ from: 'patient', name: user.name, text: note, at }] : []), at, at]);
  const item = listItem(get('SELECT * FROM review_requests WHERE id = ?', [id]));
  bus.publish('review.requested', { requestId: id, patientId: user.id, patientName: user.name, doctorId, item }, SOURCE);
  const msg = { kind: 'review', title: `New review request from ${user.name}`, body: item.title, link: null };
  if (doctorId) notify(doctorId, msg); else notifyRole('doctor', msg);
  audit('user', user.id, 'review.requested', 'review', id);
  return item;
}

export function listReviews(user, { status } = {}) {
  let rows;
  if (user.role === 'patient') rows = all('SELECT * FROM review_requests WHERE patient_id = ? ORDER BY updated_at DESC LIMIT 50', [user.id]);
  else if (user.role === 'doctor') {
    rows = all(`SELECT * FROM review_requests WHERE (doctor_id IS NULL OR doctor_id = ?)
                ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'in_review' THEN 1 WHEN 'needs_info' THEN 2 ELSE 3 END, updated_at DESC LIMIT 100`, [user.id]);
  } else rows = all('SELECT * FROM review_requests ORDER BY updated_at DESC LIMIT 200');
  if (status) rows = rows.filter((r) => status.split(',').includes(r.status));
  return rows.map(listItem);
}

export function reviewDetail(user, id) {
  const r = get('SELECT * FROM review_requests WHERE id = ?', [id]);
  if (!r) throw new HttpError(404, 'Review not found');
  if (!canAccessPatient(user, r.patient_id)) throw new HttpError(403, 'Not allowed');
  const cmp = comparisonRow(r.comparison_id);
  const decision = get('SELECT * FROM clinician_reviews WHERE request_id = ? ORDER BY created_at DESC LIMIT 1', [id]);
  const patient = get('SELECT id, name, phone, city, language, meta FROM users WHERE id = ?', [r.patient_id]);
  const s = r.scan_id ? scanRow(r.scan_id) : null;
  const targetId = cmp?.result?.b?.id || s?.medicine_id || null;
  const pharmacies = all('SELECT * FROM pharmacies ORDER BY distance_km').map((ph) => {
    const p = targetId ? pricesFor(targetId).find((x) => x.pharmacy_id === ph.id) : null;
    return { ...ph, price: p ? { price: p.price, packSize: p.pack_size, perUnit: p.per_unit, inStock: p.in_stock, updatedAt: p.updated_at, stale: p.stale } : null };
  });
  const ph = decision?.pharmacy_id ? get('SELECT * FROM pharmacies WHERE id = ?', [decision.pharmacy_id]) : null;
  const doctorView = user.role === 'doctor' || user.role === 'admin';
  return {
    ...listItem(r),
    thread: parseJson(r.thread, []),
    comparison: cmp?.result || null,
    scan: s ? { ...scanView(s.id), fields: { ...s.fields, lines: undefined }, ocrText: doctorView ? s.ocr_text : undefined } : null,
    patient: { ...patient, meta: parseJson(patient.meta, {}) },
    plans: doctorView ? listPlans(r.patient_id) : undefined,
    adherence: doctorView ? adherenceStats(r.patient_id) : null,
    pharmacies,
    decision: decision ? {
      ...decision, considerations: parseJson(decision.considerations, {}), schedule: parseJson(decision.schedule, null),
      evidence_checked: !!decision.evidence_checked, outcomeLabel: OUTCOMES[decision.outcome], doctorName: userName(decision.doctor_id), pharmacy: ph,
    } : null,
  };
}

export function claimReview(user, id) {
  const r = get('SELECT * FROM review_requests WHERE id = ?', [id]);
  if (!r) throw new HttpError(404, 'Review not found');
  if (r.status !== 'pending') return listItem(r);
  if (r.doctor_id && r.doctor_id !== user.id) throw new HttpError(409, 'Another doctor is handling this');
  run("UPDATE review_requests SET doctor_id = ?, status = 'in_review', updated_at = ? WHERE id = ?", [user.id, nowIso(), id]);
  const item = listItem(get('SELECT * FROM review_requests WHERE id = ?', [id]));
  bus.publish('review.claimed', { requestId: id, patientId: r.patient_id, doctorId: user.id, doctorName: user.name, item }, SOURCE);
  notify(r.patient_id, { kind: 'review', title: `${user.name} is reviewing your request`, body: item.title, link: null });
  return item;
}

export function decideReview(user, id, body = {}) {
  const r = get('SELECT * FROM review_requests WHERE id = ?', [id]);
  if (!r) throw new HttpError(404, 'Review not found');
  if (!['pending', 'in_review'].includes(r.status)) throw new HttpError(409, 'This request is not waiting for a decision');
  if (r.doctor_id && r.doctor_id !== user.id) throw new HttpError(409, 'Another doctor is handling this');
  const outcome = body.outcome;
  if (!OUTCOMES[outcome]) throw new HttpError(400, 'Choose approve, reject or need more information');
  const notes = String(body.notes || '').trim();
  if (outcome !== 'approved' && notes.length < 5) throw new HttpError(400, 'Please add a short note for the patient');

  const cmp = comparisonRow(r.comparison_id)?.result || null;
  const s = r.scan_id ? scanRow(r.scan_id) : null;
  const patientName = userName(r.patient_id);
  const at = nowIso();
  const responseSeconds = Math.round((Date.now() - Date.parse(r.created_at)) / 1000);
  const pharmacyId = outcome === 'approved' ? body.pharmacyId || null : null;
  const reviewId = newId('cr');

  // Dose plan for the patient (only when approved and the doctor filled in dose times)
  let plan = null;
  const sch = body.schedule;
  if (outcome === 'approved' && Array.isArray(sch?.times) && sch.times.length) {
    const target = cmp ? getMedicine(cmp.b.id) : s?.medicine_id ? getMedicine(s.medicine_id) : null;
    const name = target?.brand_name || s?.fields?.brand || 'Medicine';
    plan = createPlan(r.patient_id, {
      name, strength: target?.strength || s?.fields?.strengths?.[0]?.raw || null, form: target?.form || 'tablet', medicineId: target?.id || null, times: sch.times, qty: sch.qty || 1,
      food: sch.food || null, days: sch.days || null, scanId: r.scan_id, pharmacyId,
    }, { doctorId: user.id, reviewId, replaceMedicineIds: cmp?.a?.id ? [cmp.a.id] : [] });
  }

  run(`INSERT INTO clinician_reviews (id, request_id, doctor_id, outcome, notes, considerations, evidence_checked, pharmacy_id, schedule, response_seconds, credits, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  [reviewId, id, user.id, outcome, notes, toJson(body.considerations || {}), body.evidenceChecked ? 1 : 0, pharmacyId, toJson(sch?.times?.length ? sch : null), responseSeconds, 0, at]);
  const thread = parseJson(r.thread, []);
  thread.push({ from: 'doctor', name: user.name, text: notes || OUTCOMES[outcome], outcome, at });
  run('UPDATE review_requests SET status = ?, doctor_id = ?, thread = ?, updated_at = ? WHERE id = ?', [outcome, user.id, toJson(thread), at, id]);

  // Credits once per request: asking for more information and deciding later earns nothing extra.
  const already = get('SELECT 1 AS x FROM clinician_reviews WHERE request_id = ? AND doctor_id = ? AND id <> ? AND credits > 0', [id, user.id, reviewId]);
  const credits = already ? null : awardForReview({ doctorId: user.id, reviewId, notes, evidenceChecked: !!body.evidenceChecked, pharmacyId, responseSeconds, patientName });
  run('UPDATE clinician_reviews SET credits = ? WHERE id = ?', [credits?.points || 0, reviewId]);

  const ph = pharmacyId ? get('SELECT id, name, address FROM pharmacies WHERE id = ?', [pharmacyId]) : null;
  const item = listItem(get('SELECT * FROM review_requests WHERE id = ?', [id]));
  bus.publish('review.decided', {
    requestId: id, patientId: r.patient_id, patientName, doctorId: user.id, doctorName: user.name, outcome, outcomeLabel: OUTCOMES[outcome],
    notes, pharmacy: ph, credits: credits?.points || 0, plan: plan ? { id: plan.id, name: plan.name, times: plan.times } : null, item,
  }, SOURCE);
  const text = outcome === 'approved'
    ? `${cmp ? `${cmp.b.brand_name} can be used instead of ${cmp.a.brand_name}.` : 'Your medicine looks fine to use.'}${ph ? ` Suggested store: ${ph.name}.` : ''}${plan ? ' Your reminders are set.' : ''}`
    : notes;
  notify(r.patient_id, { kind: 'review', title: `${user.name}: ${OUTCOMES[outcome]}`, body: text, link: null });
  audit('user', user.id, 'review.decided', 'review', id, { outcome, credits: credits?.points });
  return { ...reviewDetail(user, id), creditsAwarded: credits };
}

export function replyToReview(user, id, { note }) {
  const r = get('SELECT * FROM review_requests WHERE id = ?', [id]);
  if (!r) throw new HttpError(404, 'Review not found');
  if (r.patient_id !== user.id) throw new HttpError(403, 'Not your request');
  if (r.status !== 'needs_info') throw new HttpError(409, 'The doctor has not asked for more information');
  if (!note || !note.trim()) throw new HttpError(400, 'Please write your answer');
  const thread = parseJson(r.thread, []);
  const at = nowIso();
  thread.push({ from: 'patient', name: user.name, text: note.trim(), at });
  run("UPDATE review_requests SET status = 'pending', thread = ?, updated_at = ? WHERE id = ?", [toJson(thread), at, id]);
  const item = listItem(get('SELECT * FROM review_requests WHERE id = ?', [id]));
  bus.publish('review.replied', { requestId: id, patientId: user.id, patientName: user.name, doctorId: r.doctor_id, item }, SOURCE);
  if (r.doctor_id) notify(r.doctor_id, { kind: 'review', title: `${user.name} answered your question`, body: note.trim().slice(0, 120), link: null });
  return item;
}
