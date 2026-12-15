// Dose service (software reminders): a patient's medicine plans, the doses generated from them, the reminder
// engine (due -> snooze -> missed), adherence statistics, stock counting and the low-stock trigger for refills.
// Reminders reach the patient's open dashboard in real time (Socket.IO); no hardware is involved.
import { all, get, run, parseJson, toJson } from '../db/db.js';
import { bus, newId, nowIso } from '../core/bus.js';
import { HttpError } from '../core/auth.js';
import { audit } from '../core/audit.js';
import { config } from '../config.js';
import { istParts, istAt } from '@trustmed/shared/core.js';
import { notify } from './notifications.js';
import { maybeAwardAdherence } from './credits.js';

const SOURCE = 'dose-service';
const iso = (ms) => new Date(ms).toISOString();
const userName = (id) => (id ? get('SELECT name FROM users WHERE id = ?', [id])?.name : null);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function careTeam(patientId) {
  const rows = all(`
    SELECT DISTINCT cr.doctor_id AS id FROM clinician_reviews cr JOIN review_requests rr ON rr.id = cr.request_id WHERE rr.patient_id = ?
    UNION SELECT DISTINCT doctor_id AS id FROM med_plans WHERE patient_id = ? AND doctor_id IS NOT NULL`, [patientId, patientId]);
  return [...new Set(rows.map((r) => r.id).filter(Boolean))];
}

// ---------- plans ----------
export function planView(r) {
  if (!r) return null;
  const times = parseJson(r.times, []);
  const perDay = times.length * r.qty;
  const daysLeft = r.stock == null || !perDay ? null : Math.floor(r.stock / perDay);
  const openRefill = get("SELECT id, status FROM refill_requests WHERE plan_id = ? AND status IN ('requested','accepted','ready') ORDER BY created_at DESC LIMIT 1", [r.id]);
  return {
    id: r.id, patientId: r.patient_id, medicineId: r.medicine_id, name: r.name, strength: r.strength, form: r.form, times, qty: r.qty, stock: r.stock,
    perDay, daysLeft, low: r.stock != null && perDay > 0 && r.stock <= perDay * config.lowStockDays, food: r.food, startDate: r.start_date, endDate: r.end_date,
    doctor: r.doctor_id ? { id: r.doctor_id, name: userName(r.doctor_id) } : null, reviewId: r.review_id, pharmacyId: r.pharmacy_id,
    active: !!r.active, refill: openRefill || null,
  };
}

export const listPlans = (patientId) => all('SELECT * FROM med_plans WHERE patient_id = ? AND active = 1 ORDER BY created_at', [patientId]).map(planView);

function cleanTimes(times) {
  const t = [...new Set((Array.isArray(times) ? times : []).map(String))].sort();
  if (!t.length || t.length > 6 || !t.every((x) => HHMM.test(x))) throw new HttpError(400, 'Choose 1 to 6 dose times (HH:MM)');
  return t;
}

export function createPlan(patientId, body = {}, { doctorId = null, reviewId = null, replaceMedicineIds = [] } = {}) {
  const name = String(body.name || '').trim();
  if (!name) throw new HttpError(400, 'Which medicine is this?');
  const times = cleanTimes(body.times);
  const qty = Math.round(Number(body.qty) || 1);
  if (qty < 1 || qty > 10) throw new HttpError(400, 'Tablets per dose must be 1 to 10');
  let stock = body.stock == null || body.stock === '' ? null : Math.round(Number(body.stock));
  if (stock != null && (Number.isNaN(stock) || stock < 0 || stock > 5000)) throw new HttpError(400, 'Tablets left must be between 0 and 5000');
  const days = body.days ? Math.round(Number(body.days)) : null;
  const today = istParts().dateKey;
  const end = days && days > 0 ? istParts(Date.now() + (days - 1) * 86400000).dateKey : null;
  const at = nowIso();

  // A new plan for the same medicine (or one the doctor replaced) retires the old one but keeps its stock.
  const ids = [body.medicineId, ...replaceMedicineIds].filter(Boolean);
  let carry = null;
  if (ids.length) {
    const old = all(`SELECT * FROM med_plans WHERE patient_id = ? AND active = 1 AND medicine_id IN (${ids.map(() => '?').join(',')})`, [patientId, ...ids]);
    for (const o of old) {
      if (carry == null && o.stock != null) carry = o.stock;
      run('UPDATE med_plans SET active = 0, updated_at = ? WHERE id = ?', [at, o.id]);
      run("DELETE FROM dose_logs WHERE plan_id = ? AND status = 'pending'", [o.id]);
    }
  }
  if (stock == null) stock = carry;
  const id = newId('pl');
  run(`INSERT INTO med_plans (id, patient_id, medicine_id, name, strength, form, times, qty, stock, food, start_date, end_date, doctor_id, review_id, scan_id, pharmacy_id, active, low_notified, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,?,?)`,
  [id, patientId, body.medicineId || null, name, body.strength || null, body.form || 'tablet', toJson(times), qty, stock, body.food || null, today, end,
    doctorId, reviewId, body.scanId || null, body.pharmacyId || null, at, at]);
  ensureLogs();
  const view = planView(get('SELECT * FROM med_plans WHERE id = ?', [id]));
  bus.publish('plan.updated', { patientId, plan: view, byDoctor: !!doctorId }, SOURCE);
  audit(doctorId ? 'user' : 'user', doctorId || patientId, 'plan.created', 'plan', id, { name, times });
  return view;
}

export function updatePlan(user, id, body = {}) {
  const p = get('SELECT * FROM med_plans WHERE id = ?', [id]);
  if (!p || (user.role === 'patient' && p.patient_id !== user.id)) throw new HttpError(404, 'Plan not found');
  const times = body.times ? cleanTimes(body.times) : parseJson(p.times, []);
  const qty = body.qty != null ? Math.round(Number(body.qty)) : p.qty;
  if (qty < 1 || qty > 10) throw new HttpError(400, 'Tablets per dose must be 1 to 10');
  let stock = p.stock;
  if (body.stock !== undefined) stock = body.stock === null || body.stock === '' ? null : Math.max(0, Math.round(Number(body.stock)));
  const perDay = times.length * qty;
  const low = stock != null && perDay > 0 && stock <= perDay * config.lowStockDays;
  run('UPDATE med_plans SET times = ?, qty = ?, stock = ?, food = ?, low_notified = ?, updated_at = ? WHERE id = ?',
    [toJson(times), qty, stock, body.food ?? p.food, low ? p.low_notified : 0, nowIso(), id]);
  if (body.times) run("DELETE FROM dose_logs WHERE plan_id = ? AND status = 'pending'", [id]);
  ensureLogs();
  const view = planView(get('SELECT * FROM med_plans WHERE id = ?', [id]));
  bus.publish('plan.updated', { patientId: p.patient_id, plan: view }, SOURCE);
  return view;
}

export function removePlan(user, id) {
  const p = get('SELECT * FROM med_plans WHERE id = ?', [id]);
  if (!p || (user.role === 'patient' && p.patient_id !== user.id)) throw new HttpError(404, 'Plan not found');
  run('UPDATE med_plans SET active = 0, updated_at = ? WHERE id = ?', [nowIso(), id]);
  run("DELETE FROM dose_logs WHERE plan_id = ? AND status = 'pending'", [id]);
  bus.publish('plan.updated', { patientId: p.patient_id, plan: { id, active: false }, removed: true }, SOURCE);
  return { ok: true };
}

export function addStock(planId, qty) {
  const p = get('SELECT * FROM med_plans WHERE id = ?', [planId]);
  if (!p) return null;
  const stock = (p.stock || 0) + qty;
  run('UPDATE med_plans SET stock = ?, low_notified = 0, updated_at = ? WHERE id = ?', [stock, nowIso(), planId]);
  const view = planView(get('SELECT * FROM med_plans WHERE id = ?', [planId]));
  bus.publish('plan.updated', { patientId: p.patient_id, plan: view }, SOURCE);
  return view;
}

// ---------- doses ----------
// Makes sure today's and tomorrow's upcoming slots exist. Past slots are never invented.
export function ensureLogs(now = Date.now()) {
  const days = [istParts(now).dateKey, istParts(now + 86400000).dateKey];
  for (const p of all('SELECT * FROM med_plans WHERE active = 1')) {
    for (const date of days) {
      if (date < p.start_date || (p.end_date && date > p.end_date)) continue;
      for (const slot of parseJson(p.times, [])) {
        const due = istAt(date, slot);
        if (due < now - 60000) continue;
        run('INSERT OR IGNORE INTO dose_logs (id, plan_id, patient_id, date, slot, due_at, status, snoozes, is_test, created_at) VALUES (?,?,?,?,?,?,?,0,0,?)',
          [newId('dl'), p.id, p.patient_id, date, slot, iso(due), 'pending', iso(now)]);
      }
    }
  }
}

export function logView(l, p = null) {
  p = p || get('SELECT * FROM med_plans WHERE id = ?', [l.plan_id]);
  return {
    id: l.id, planId: l.plan_id, patientId: l.patient_id, patientName: userName(l.patient_id), date: l.date, slot: l.slot, test: !!l.is_test,
    dueAt: l.due_at, status: l.status, actedAt: l.acted_at, snoozeUntil: l.snooze_until, snoozes: l.snoozes, maxSnooze: config.timing.maxSnooze,
    medicine: p?.name, strength: p?.strength, form: p?.form || 'tablet', qty: p?.qty || 1, food: p?.food || null,
  };
}

const deadline = (l) => Date.parse(l.due_at) + config.timing.missAfterMin * 60000 + (l.snoozes || 0) * config.timing.snoozeMin * 60000;

// Runs every few seconds: pending -> due (alert), snoozed -> due again, due -> missed (alert the care team).
export function tick(now = Date.now()) {
  ensureLogs(now);
  for (const l of all("SELECT * FROM dose_logs WHERE status = 'pending' AND due_at <= ?", [iso(now)])) {
    run("UPDATE dose_logs SET status = 'due' WHERE id = ?", [l.id]);
    const v = logView({ ...l, status: 'due' });
    bus.publish('dose.due', v, SOURCE);
    notify(l.patient_id, { kind: 'dose', title: `Time for ${v.medicine}`, body: `${v.qty} ${v.form}${v.qty > 1 ? 's' : ''}${v.food ? ' · ' + v.food : ''}`, link: null });
  }
  for (const l of all("SELECT * FROM dose_logs WHERE status = 'snoozed' AND snooze_until <= ?", [iso(now)])) {
    if (now > deadline(l)) continue; // will be marked missed below
    run("UPDATE dose_logs SET status = 'due' WHERE id = ?", [l.id]);
    bus.publish('dose.due', { ...logView({ ...l, status: 'due' }), reminder: l.snoozes }, SOURCE);
  }
  for (const l of all("SELECT * FROM dose_logs WHERE status IN ('due','snoozed') AND is_test = 0")) {
    if (now <= deadline(l)) continue;
    run("UPDATE dose_logs SET status = 'missed', acted_at = ? WHERE id = ?", [iso(now), l.id]);
    const v = logView({ ...l, status: 'missed' });
    bus.publish('dose.missed', v, SOURCE);
    publishAdherence(l.patient_id);
    notify(l.patient_id, { kind: 'missed', title: `Missed dose: ${v.medicine}`, body: `The ${v.slot} dose was not marked as taken. Take it only if your doctor allows, or ask them.`, link: null });
    for (const d of careTeam(l.patient_id)) notify(d, { kind: 'missed', title: `${v.patientName} missed a dose`, body: `${v.medicine} at ${v.slot}`, link: null });
  }
  // test reminders just expire
  for (const l of all("SELECT * FROM dose_logs WHERE status IN ('due','snoozed') AND is_test = 1")) {
    if (now > deadline(l)) run("UPDATE dose_logs SET status = 'skipped', acted_at = ? WHERE id = ?", [iso(now), l.id]);
  }
}

export function actOnDose(user, logId, action) {
  const l = get('SELECT * FROM dose_logs WHERE id = ?', [logId]);
  if (!l || (user.role === 'patient' && l.patient_id !== user.id)) throw new HttpError(404, 'Dose not found');
  const p = get('SELECT * FROM med_plans WHERE id = ?', [l.plan_id]);
  const now = Date.now();
  if (!['taken', 'snooze', 'skip'].includes(action)) throw new HttpError(400, 'Choose taken, snooze or skip');
  if (['taken', 'skipped'].includes(l.status) && action !== 'taken') throw new HttpError(409, 'This dose is already done');
  if (l.status === 'taken') throw new HttpError(409, 'Already marked as taken');
  if (l.status === 'pending' && Date.parse(l.due_at) - now > 30 * 60000) throw new HttpError(409, 'It is not time for this dose yet');

  if (action === 'snooze') {
    if (!['due', 'pending', 'snoozed'].includes(l.status)) throw new HttpError(409, 'This dose cannot be snoozed now');
    if ((l.snoozes || 0) >= config.timing.maxSnooze) throw new HttpError(409, `You can snooze at most ${config.timing.maxSnooze} times`);
    const until = iso(now + config.timing.snoozeMin * 60000);
    run("UPDATE dose_logs SET status = 'snoozed', snooze_until = ?, snoozes = snoozes + 1 WHERE id = ?", [until, logId]);
    const v = logView(get('SELECT * FROM dose_logs WHERE id = ?', [logId]), p);
    bus.publish('dose.snoozed', v, SOURCE);
    return v;
  }
  if (action === 'skip') {
    run("UPDATE dose_logs SET status = 'skipped', acted_at = ? WHERE id = ?", [iso(now), logId]);
    const v = logView(get('SELECT * FROM dose_logs WHERE id = ?', [logId]), p);
    bus.publish('dose.skipped', v, SOURCE);
    if (!l.is_test) publishAdherence(l.patient_id);
    return v;
  }
  run("UPDATE dose_logs SET status = 'taken', acted_at = ? WHERE id = ?", [iso(now), logId]);
  const v = logView(get('SELECT * FROM dose_logs WHERE id = ?', [logId]), p);
  bus.publish('dose.taken', v, SOURCE);
  if (!l.is_test) {
    if (p?.stock != null) {
      const stock = Math.max(0, p.stock - p.qty);
      run('UPDATE med_plans SET stock = ?, updated_at = ? WHERE id = ?', [stock, nowIso(), p.id]);
      const view = planView(get('SELECT * FROM med_plans WHERE id = ?', [p.id]));
      bus.publish('plan.updated', { patientId: p.patient_id, plan: view }, SOURCE);
      if (view.low && !p.low_notified) {
        run('UPDATE med_plans SET low_notified = 1 WHERE id = ?', [p.id]);
        bus.publish('plan.stock_low', { planId: p.id, patientId: p.patient_id, medicine: p.name, medicineId: p.medicine_id, remaining: stock, daysLeft: view.daysLeft, pharmacyId: p.pharmacy_id, perDay: view.perDay }, SOURCE);
      }
    }
    const stats = publishAdherence(l.patient_id);
    maybeAwardAdherence({ patientId: l.patient_id, patientName: v.patientName, streak: stats.streak, lastId: logId });
  }
  return v;
}

// A one-off reminder that rings right now (request triggering for demos and for testing the browser alert).
export function triggerTest(patientId, planId = null) {
  let plan = planId ? get('SELECT * FROM med_plans WHERE id = ? AND patient_id = ?', [planId, patientId]) : null;
  plan = plan || get('SELECT * FROM med_plans WHERE patient_id = ? AND active = 1 ORDER BY created_at LIMIT 1', [patientId]);
  if (!plan) {
    const id = `pl_test_${patientId}`;
    if (!get('SELECT 1 AS x FROM med_plans WHERE id = ?', [id])) {
      run(`INSERT INTO med_plans (id, patient_id, name, strength, form, times, qty, stock, start_date, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,0,?,?)`,
        [id, patientId, 'Test reminder', null, 'tablet', '["00:00"]', 1, null, istParts().dateKey, nowIso(), nowIso()]);
    }
    plan = get('SELECT * FROM med_plans WHERE id = ?', [id]);
  }
  const now = Date.now();
  const id = newId('dl');
  run('INSERT INTO dose_logs (id, plan_id, patient_id, date, slot, due_at, status, snoozes, is_test, created_at) VALUES (?,?,?,?,?,?,?,0,1,?)',
    [id, plan.id, patientId, istParts(now).dateKey, `TEST${now % 100000}`, iso(now), 'due', iso(now)]);
  const v = logView(get('SELECT * FROM dose_logs WHERE id = ?', [id]), plan);
  bus.publish('dose.due', { ...v, slot: 'Now' }, SOURCE);
  return v;
}

// ---------- today and statistics ----------
export function todayView(patientId, now = Date.now()) {
  const today = istParts(now).dateKey;
  const rows = all(`SELECT l.*, p.name, p.strength, p.form, p.qty, p.food FROM dose_logs l JOIN med_plans p ON p.id = l.plan_id
                    WHERE l.patient_id = ? AND l.date = ? AND (l.is_test = 0 OR l.status IN ('due','snoozed')) ORDER BY l.due_at`, [patientId, today]);
  const doses = rows.map((r) => logView(r, { name: r.name, strength: r.strength, form: r.form, qty: r.qty, food: r.food }));
  const total = doses.filter((d) => !d.test).length;
  const taken = doses.filter((d) => d.status === 'taken' && !d.test).length;
  const next = doses.find((d) => ['pending', 'due', 'snoozed'].includes(d.status)) || null;
  return { doses, total, taken, missed: doses.filter((d) => ['missed', 'skipped'].includes(d.status)).length, left: doses.filter((d) => ['pending', 'due', 'snoozed'].includes(d.status) && !d.test).length, next, serverTime: now };
}

export function adherenceStats(patientId, now = Date.now()) {
  const since = istParts(now - 6 * 86400000).dateKey;
  const logs = all("SELECT * FROM dose_logs WHERE patient_id = ? AND date >= ? AND is_test = 0 AND status IN ('taken','missed','skipped') ORDER BY due_at", [patientId, since]);
  const taken = logs.filter((l) => l.status === 'taken');
  const missed = logs.length - taken.length;
  const onTime = taken.filter((l) => Date.parse(l.acted_at) - Date.parse(l.due_at) <= 15 * 60000).length;
  const recent = all("SELECT status FROM dose_logs WHERE patient_id = ? AND is_test = 0 AND status IN ('taken','missed','skipped') ORDER BY due_at DESC LIMIT 100", [patientId]);
  let streak = 0;
  for (const r of recent) { if (r.status === 'taken') streak++; else break; }
  const daily = [];
  for (let i = 6; i >= 0; i--) {
    const date = istParts(now - i * 86400000).dateKey;
    const day = logs.filter((l) => l.date === date);
    daily.push({ date, label: date.slice(5), taken: day.filter((l) => l.status === 'taken').length, missed: day.filter((l) => l.status !== 'taken').length });
  }
  return { window: 7, taken: taken.length, missed, adherencePct: logs.length ? Math.round((taken.length / logs.length) * 100) : null, onTimePct: taken.length ? Math.round((onTime / taken.length) * 100) : null, streak, daily };
}

function publishAdherence(patientId) {
  const stats = adherenceStats(patientId);
  bus.publish('adherence.updated', { patientId, stats }, SOURCE);
  return stats;
}

// ---------- engine ----------
let timer = null;
export function startDoseEngine() {
  if (timer) return;
  ensureLogs();
  timer = setInterval(() => { try { tick(); } catch (e) { console.error('[dose] tick failed', e); } }, 5000);
  timer.unref?.();
}
export function stopDoseEngine() {
  if (timer) clearInterval(timer);
  timer = null;
}
