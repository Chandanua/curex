// End-to-end test of the whole system, software only: REST + Socket.IO dashboards + photo scan (real OCR)
// + doctor review and credits + dose reminders + stock-low auto refill + pharmacy + admin monitor.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io as ioc } from 'socket.io-client';
import { startServer } from '../src/app.js';
import { tick } from '../src/services/doses.js';
import { istHHMM } from '@trustmed/shared/core.js';

const samples = path.join(path.dirname(fileURLToPath(import.meta.url)), '../samples');
let srv; let base;
const tok = {}; const sock = {}; const me = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(p, { method = 'GET', body, as, raw } = {}) {
  const res = await fetch(`${base}/api${p}`, {
    method,
    headers: { ...(raw ? { 'Content-Type': 'image/jpeg' } : { 'Content-Type': 'application/json' }), ...(as ? { Authorization: `Bearer ${tok[as]}` } : {}) },
    body: raw || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${data.error}`);
  return data;
}
function waitFor(socket, event, pred = () => true, ms = 6000) {
  return new Promise((resolve, reject) => {
    const h = (evt) => { const p = evt?.payload ?? evt; if (pred(p)) { clearTimeout(t); socket.off(event, h); resolve(p); } };
    const t = setTimeout(() => { socket.off(event, h); reject(new Error(`timeout waiting for ${event}`)); }, ms);
    socket.on(event, h);
  });
}

before(async () => {
  srv = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:', quiet: true, warmOcr: false });
  base = `http://127.0.0.1:${srv.port}`;
  for (const [k, email] of [['patient', 'patient2@trustmed.demo'], ['doctor', 'doctor@trustmed.demo'], ['doctor2', 'doctor2@trustmed.demo'], ['pharmacy', 'pharmacy@trustmed.demo'], ['admin', 'admin@trustmed.demo']]) {
    const r = await api('/auth/login', { method: 'POST', body: { email, password: 'demo123' } });
    tok[k] = r.token; me[k] = r.user;
    sock[k] = ioc(base, { auth: { token: r.token }, transports: ['websocket'] });
    await waitFor(sock[k], 'hello');
  }
});
after(async () => { for (const s of Object.values(sock)) s.close(); await srv.close(); });

let scanId; let report; let reviewId; let planId; let refillId;

test('login: wrong password rejected, demo accounts listed, register works', async () => {
  await assert.rejects(api('/auth/login', { method: 'POST', body: { email: 'patient@trustmed.demo', password: 'nope' } }));
  const d = await api('/auth/demo-accounts');
  assert.ok(d.accounts.length >= 5);
  const r = await api('/auth/register', { method: 'POST', body: { name: 'New Person', email: 'new@example.com', password: 'secret1', language: 'hi' } });
  assert.equal(r.user.role, 'patient');
});

test('photo upload: live progress, recognition, report, image served', async () => {
  const progress = []; sock.patient.on('scan.progress', (e) => progress.push((e.payload ?? e).step));
  const done = waitFor(sock.patient, 'scan.completed');
  const adminSees = waitFor(sock.admin, 'system.event', (p) => p.type === 'scan.completed');
  const { scan } = await api('/scans?source=sample', { method: 'POST', as: 'patient', raw: fs.readFileSync(path.join(samples, 'statora10.jpg')) });
  scanId = scan.id;
  assert.equal(scan.level, 'product');
  assert.equal((await done).level, 'product');
  assert.ok((await adminSees).summary.includes('scanned'));
  assert.ok(progress.length >= 3, `got progress steps: ${progress}`);
  report = (await api(`/scans/${scanId}/report`, { as: 'patient' })).report;
  assert.equal(report.medicine.id, 'med_statora10');
  assert.equal(report.checks.find((c) => c.id === 'batch').status, 'bad');
  assert.ok(report.options.length >= 1);
  const img = await fetch(`${base}/api/scans/${scanId}/image?t=${tok.patient}`);
  assert.equal(img.status, 200);
  assert.equal((await fetch(`${base}/api/scans/${scanId}/image`)).status, 401);
  assert.equal((await fetch(`${base}/api/scans/${scanId}/image?t=${tok.pharmacy}`)).status, 403);
});

test('typed name search works and AI explains in Kannada', async () => {
  const { scan } = await api('/scans/text', { method: 'POST', as: 'patient', body: { text: 'Pyrexol 500' } });
  assert.equal(scan.level, 'product');
  const e = await api(`/scans/${scan.id}/explain`, { method: 'POST', as: 'patient', body: { lang: 'kn' } });
  assert.equal(e.lang, 'kn');
  assert.match(e.text, /[ಀ-೿]/);
});

test('ask a doctor -> doctor sees it live -> approves with dose plan -> credits -> patient plan', async () => {
  const seen = waitFor(sock.doctor, 'review.requested');
  const { review } = await api('/reviews', { method: 'POST', as: 'patient', body: { scanId, altMedicineId: report.options[0].id, note: 'Is the cheaper one fine?' } });
  reviewId = review.id;
  assert.equal((await seen).requestId, reviewId);

  await api(`/reviews/${reviewId}/claim`, { method: 'POST', as: 'doctor' });
  await assert.rejects(api(`/reviews/${reviewId}/decision`, { method: 'POST', as: 'doctor2', body: { outcome: 'approved' } }), /Another doctor/);
  const before = (await api('/credits/me', { as: 'doctor' })).balance;
  const patientGets = waitFor(sock.patient, 'review.decided');
  const credit = waitFor(sock.doctor2, 'credits.awarded');
  const res = await api(`/reviews/${reviewId}/decision`, {
    method: 'POST', as: 'doctor',
    body: { outcome: 'approved', notes: 'Same molecule and strength; fine to switch.', evidenceChecked: true, pharmacyId: 'ph_jak', schedule: { times: ['09:00', '21:00'], qty: 1, food: 'After food', days: 30 } },
  });
  assert.ok(res.review.creditsAwarded.points >= 10);
  assert.equal((await patientGets).outcome, 'approved');
  assert.ok((await credit).points >= 10);
  assert.equal((await api('/credits/me', { as: 'doctor' })).balance, before + res.review.creditsAwarded.points);
  const plans = (await api('/plans', { as: 'patient' })).plans;
  const dp = plans.find((p) => p.doctor?.id === me.doctor.id);
  assert.ok(dp, 'doctor-created plan is on the patient dashboard');
  assert.deepEqual(dp.times, ['09:00', '21:00']);
});

test('dose reminder -> snooze -> taken -> stock low -> automatic refill -> pharmacy dispenses -> stock up', async () => {
  const at = istHHMM(Date.now() + 90000);
  const { plan } = await api('/plans', { method: 'POST', as: 'patient', body: { name: 'Test Metformin', strength: '500 mg', times: [at], qty: 1, stock: 4, pharmacyId: 'ph_jak' } });
  planId = plan.id;
  const due = waitFor(sock.patient, 'dose.due', (p) => p.planId === planId);
  tick(Date.now() + 100000);
  const d = await due;
  const snoozed = waitFor(sock.patient, 'dose.snoozed');
  await api(`/doses/${d.id}/act`, { method: 'POST', as: 'patient', body: { action: 'snooze' } });
  await snoozed;
  const taken = waitFor(sock.doctor, 'dose.taken', (p) => p.id === d.id);
  const stockLow = waitFor(sock.admin, 'plan.stock_low');
  const refillSeen = waitFor(sock.pharmacy, 'refill.created');
  await api(`/doses/${d.id}/act`, { method: 'POST', as: 'patient', body: { action: 'taken' } });
  assert.equal((await taken).status, 'taken');
  assert.equal((await stockLow).remaining, 3);
  const rf = await refillSeen;
  refillId = rf.refill.id;
  assert.equal(rf.refill.origin, 'auto_stock_low');
  for (const status of ['accepted', 'ready', 'dispensed']) await api(`/refills/${refillId}`, { method: 'PATCH', as: 'pharmacy', body: { status } });
  const p2 = (await api('/plans', { as: 'patient' })).plans.find((p) => p.id === planId);
  assert.ok(p2.stock > 3, `stock should go up after dispensing, got ${p2.stock}`);
});

test('a dose nobody answers becomes missed and alerts the care team', async () => {
  const at = istHHMM(Date.now() + 60000);
  const { plan } = await api('/plans', { method: 'POST', as: 'patient', body: { name: 'Missed Test', times: [at], qty: 1, stock: 50 } });
  const t0 = Date.now() + 70000;
  tick(t0);
  const missed = waitFor(sock.patient, 'dose.missed', (p) => p.planId === plan.id);
  tick(t0 + 5 * 60000);
  assert.equal((await missed).status, 'missed');
  const today = await api('/doses/today', { as: 'patient' });
  assert.ok(today.stats);
});

test('test reminder trigger rings on the patient dashboard (request triggering)', async () => {
  const ring = waitFor(sock.patient, 'dose.due', (p) => p.test);
  await api('/admin/test-dose', { method: 'POST', as: 'admin', body: { patientId: me.patient.id } });
  assert.equal((await ring).test, true);
});

test('admin: overview with PPT targets, broadcast reaches users, role guard works', async () => {
  const o = await api('/admin/overview', { as: 'admin' });
  assert.ok(o.targets.find((t) => t.id === 'products').ok);
  assert.equal(o.targets.find((t) => t.id === 'traceability').value, 100);
  assert.ok(o.recentEvents.length > 5);
  const got = waitFor(sock.patient, 'notification.created', (p) => /Maintenance/.test(p.notification.title));
  await api('/admin/broadcast', { method: 'POST', as: 'admin', body: { title: 'Maintenance tonight', body: 'Short break at 11pm', role: 'all' } });
  await got;
  await assert.rejects(api('/admin/overview', { as: 'patient' }), /403|Not allowed|permission/i);
  await assert.rejects(api('/credits/me', { as: 'patient' }));
});
