// Doctor credits.
// Integrity rule: credits reward careful, timely review and good patient outcomes.
// The points are the same whether the doctor approves, rejects or asks for more information,
// and the same for any pharmacy recommended, so there is no incentive to push a switch or a store.
import { all, get, run } from '../db/db.js';
import { bus, newId, nowIso } from '../core/bus.js';
import { HttpError } from '../core/auth.js';
import { config } from '../config.js';
import { notify } from './notifications.js';

export const CREDIT_RULES = [
  { id: 'review', points: 10, label: 'Completed a review', when: 'Once per request, whatever the outcome (approve, reject or ask for more information)' },
  { id: 'evidence', points: 2, label: 'Checked the evidence', when: 'Evidence checklist confirmed before deciding' },
  { id: 'notes', points: 3, label: 'Clear note for the patient', when: 'Explanation of at least 60 characters' },
  { id: 'quick', points: 5, label: 'Quick response', when: `Answered within ${config.quickReviewMin} minutes of the request` },
  { id: 'pharmacy', points: 2, label: 'Guided the patient where to buy', when: 'Recommended where to buy (same credit for any pharmacy)' },
  { id: 'adherence', points: 5, label: 'Patient outcome: doses taken', when: `Patient took ${config.adherenceStreak} doses in a row on the plan you set` },
];
const RULE = Object.fromEntries(CREDIT_RULES.map((r) => [r.id, r]));

export const TIERS = [
  { id: 'bronze', label: 'Bronze reviewer', min: 0 },
  { id: 'silver', label: 'Silver reviewer', min: 100 },
  { id: 'gold', label: 'Gold reviewer', min: 300 },
  { id: 'platinum', label: 'Platinum reviewer', min: 700 },
];

export const CATALOG = [
  { id: 'cme', title: 'CME webinar pass', cost: 150, note: 'Continuing medical education session (demo reward)' },
  { id: 'journal', title: 'Journal access, 1 month', cost: 200, note: 'Medical journal subscription (demo reward)' },
  { id: 'camp', title: 'Sponsor a free health-camp kit', cost: 300, note: 'Donated to a community health camp (demo reward)' },
];

export function earned(doctorId) {
  return get('SELECT COALESCE(SUM(points), 0) AS n FROM credit_ledger WHERE doctor_id = ? AND points > 0', [doctorId]).n;
}
export function balance(doctorId) {
  return get('SELECT COALESCE(SUM(points), 0) AS n FROM credit_ledger WHERE doctor_id = ?', [doctorId]).n;
}

export function tierFor(points) {
  let idx = 0;
  TIERS.forEach((t, i) => { if (points >= t.min) idx = i; });
  const tier = TIERS[idx];
  const next = TIERS[idx + 1] || null;
  const progress = next ? Math.round(((points - tier.min) / (next.min - tier.min)) * 100) : 100;
  return { ...tier, next, progress, toNext: next ? next.min - points : 0 };
}

function addEntries(doctorId, entries, meta = {}) {
  if (!entries.length) return null;
  const at = nowIso();
  for (const e of entries) {
    run('INSERT INTO credit_ledger (id, doctor_id, points, reason, rule, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [newId('cr'), doctorId, e.points, e.reason, e.rule || null, e.refType || null, e.refId || null, at]);
  }
  const doctor = get('SELECT name FROM users WHERE id = ?', [doctorId]);
  const total = entries.reduce((s, e) => s + e.points, 0);
  const e = earned(doctorId);
  const payload = {
    doctorId, doctorName: doctor?.name, points: total, items: entries.map(({ rule, points, reason }) => ({ rule, points, reason })),
    balance: balance(doctorId), earned: e, tier: tierFor(e), ...meta,
  };
  bus.publish('credits.awarded', payload, 'credits-service');
  return payload;
}

export function awardForReview({ doctorId, reviewId, notes, evidenceChecked, pharmacyId, responseSeconds, patientName }) {
  const items = [{ rule: 'review', points: RULE.review.points, reason: `${RULE.review.label}${patientName ? ' for ' + patientName : ''}` }];
  if (evidenceChecked) items.push({ rule: 'evidence', points: RULE.evidence.points, reason: RULE.evidence.label });
  if ((notes || '').trim().length >= 60) items.push({ rule: 'notes', points: RULE.notes.points, reason: RULE.notes.label });
  if (responseSeconds != null && responseSeconds <= config.quickReviewMin * 60) items.push({ rule: 'quick', points: RULE.quick.points, reason: `${RULE.quick.label} (${Math.max(1, Math.round(responseSeconds / 60))} min)` });
  if (pharmacyId) items.push({ rule: 'pharmacy', points: RULE.pharmacy.points, reason: RULE.pharmacy.label });
  return addEntries(doctorId, items.map((i) => ({ ...i, refType: 'review', refId: reviewId })), { reviewId, kind: 'review' });
}

// Called by the dose service after every "taken" dose.
export function maybeAwardAdherence({ patientId, patientName, streak, lastId }) {
  if (!streak || streak % config.adherenceStreak !== 0 || !lastId) return null;
  const plan = get('SELECT doctor_id FROM med_plans WHERE patient_id = ? AND active = 1 AND doctor_id IS NOT NULL ORDER BY created_at DESC LIMIT 1', [patientId]);
  if (!plan?.doctor_id) return null;
  const refId = `${patientId}:${lastId}`;
  if (get('SELECT 1 AS x FROM credit_ledger WHERE ref_type = ? AND ref_id = ?', ['adherence', refId])) return null;
  const res = addEntries(plan.doctor_id, [{
    rule: 'adherence', points: RULE.adherence.points,
    reason: `${patientName || 'Your patient'} took ${streak} doses in a row`, refType: 'adherence', refId,
  }], { kind: 'adherence', patientId });
  notify(plan.doctor_id, { kind: 'credits', title: `+${RULE.adherence.points} credits: patient outcome`, body: `${patientName} took ${streak} doses in a row on your plan.`, link: null });
  return res;
}

export function redeem(doctorId, itemId) {
  const item = CATALOG.find((c) => c.id === itemId);
  if (!item) throw new HttpError(404, 'Reward not found');
  if (balance(doctorId) < item.cost) throw new HttpError(400, 'Not enough credits yet');
  return addEntries(doctorId, [{ rule: 'redeem', points: -item.cost, reason: `Redeemed: ${item.title}`, refType: 'reward', refId: item.id }], { kind: 'redeem', item });
}

export function wallet(doctorId) {
  const e = earned(doctorId);
  const board = leaderboard();
  return {
    balance: balance(doctorId),
    earned: e,
    tier: tierFor(e),
    rank: board.findIndex((d) => d.doctorId === doctorId) + 1 || null,
    ledger: all('SELECT * FROM credit_ledger WHERE doctor_id = ? ORDER BY created_at DESC LIMIT 60', [doctorId]),
    reviews: get("SELECT COUNT(*) AS n FROM credit_ledger WHERE doctor_id = ? AND rule = 'review'", [doctorId]).n,
    rules: CREDIT_RULES,
    tiers: TIERS,
    catalog: CATALOG,
    integrity: 'Credits are the same for approve, reject or "need more information", and the same for any pharmacy. They reward careful review and patient outcomes, not switching.',
  };
}

export function leaderboard() {
  return all(`
    SELECT u.id AS doctorId, u.name, u.meta,
      COALESCE((SELECT SUM(points) FROM credit_ledger l WHERE l.doctor_id = u.id AND l.points > 0), 0) AS earned,
      (SELECT COUNT(*) FROM credit_ledger r WHERE r.doctor_id = u.id AND r.rule = 'review') AS reviews
    FROM users u WHERE u.role = 'doctor' ORDER BY earned DESC`).map((d) => {
    let meta = {};
    try { meta = JSON.parse(d.meta || '{}'); } catch { /* ignore */ }
    return { doctorId: d.doctorId, name: d.name, specialty: meta.specialty || '', earned: d.earned, reviews: d.reviews, tier: tierFor(d.earned) };
  });
}
