// Demo data: users, catalog (from dataset/sample-data.json), a week of dose history for one patient,
// a pending review (with a pack photo) for the doctor queue and some credit history for the leaderboard.
// Run "npm run seed" to wipe and recreate the database.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { config } from '../config.js';
import { openDb, all, get, run, tx, toJson, closeDb } from './db.js';
import { hashPassword } from '../core/auth.js';
import { newId } from '../core/bus.js';
import { istAt, istParts } from '@trustmed/shared/core.js';
import { compareMedicines } from '../services/comparison.js';

export const DEMO_PASSWORD = 'demo123';
export const DEMO_USERS = [
  { id: 'u_patient1', name: 'Lakshmi Devi', email: 'patient@trustmed.demo', role: 'patient', phone: '+91 90000 11111', language: 'kn', city: 'Tumakuru', meta: { age: 62, conditions: ['Type 2 diabetes', 'High blood pressure'] } },
  { id: 'u_patient2', name: 'Ravi Kumar', email: 'patient2@trustmed.demo', role: 'patient', phone: '+91 90000 22222', language: 'en', city: 'Tumakuru', meta: { age: 54, conditions: ['High cholesterol'] } },
  { id: 'u_doctor1', name: 'Dr. Ananya Rao', email: 'doctor@trustmed.demo', role: 'doctor', phone: '+91 90000 33333', city: 'Tumakuru', meta: { specialty: 'General physician', regNo: 'KMC-DEMO-48213', clinic: 'Demo Family Clinic' } },
  { id: 'u_doctor2', name: 'Dr. Imran Shaikh', email: 'doctor2@trustmed.demo', role: 'doctor', city: 'Tumakuru', meta: { specialty: 'Diabetologist', regNo: 'KMC-DEMO-30177' } },
  { id: 'u_doctor3', name: 'Dr. Kavya Hegde', email: 'doctor3@trustmed.demo', role: 'doctor', city: 'Tumakuru', meta: { specialty: 'Cardiologist', regNo: 'KMC-DEMO-51920' } },
  { id: 'u_pharmacy1', name: 'Jan Aushadhi Kendra (demo store)', email: 'pharmacy@trustmed.demo', role: 'pharmacy', city: 'Tumakuru', meta: { pharmacyId: 'ph_jak' } },
  { id: 'u_admin', name: 'TRUSTMED Admin', email: 'admin@trustmed.demo', role: 'admin', meta: {} },
];

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();

export function seedIfEmpty() {
  if (get('SELECT COUNT(*) AS n FROM users').n > 0) { syncMolecules(); return false; }
  seedAll();
  return true;
}

// Keeps the general medicine information (names, brands, uses, side effects) up to date in an existing database,
// without touching users, scans, plans or reviews.
export function syncMolecules() {
  const data = JSON.parse(fs.readFileSync(config.datasetFile, 'utf8'));
  const cols = new Set(all('PRAGMA table_info(molecules)').map((c) => c.name));
  for (const [c, def] of [['side_effects', "TEXT DEFAULT '[]'"], ['rx', 'TEXT'], ['brands', "TEXT DEFAULT '[]'"]]) {
    if (!cols.has(c)) run(`ALTER TABLE molecules ADD COLUMN ${c} ${def}`);
  }
  for (const mol of data.molecules || []) {
    run(`INSERT INTO molecules (id, name, aliases, drug_class, uses, how_to_take, cautions, side_effects, rx, brands, source, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, aliases=excluded.aliases, drug_class=excluded.drug_class, uses=excluded.uses, how_to_take=excluded.how_to_take,
         cautions=excluded.cautions, side_effects=excluded.side_effects, rx=excluded.rx, brands=excluded.brands, source=excluded.source, status=excluded.status`,
      [mol.id, mol.name, toJson(mol.aliases), mol.drug_class, mol.uses, mol.how_to_take, toJson(mol.cautions), toJson(mol.side_effects || []), mol.rx || null, toJson(mol.brands || []), mol.source, mol.status]);
  }
}

export function seedAll() {
  const data = JSON.parse(fs.readFileSync(config.datasetFile, 'utf8'));
  const now = Date.now();
  const pw = hashPassword(DEMO_PASSWORD);

  tx(() => {
    for (const u of DEMO_USERS) {
      run('INSERT INTO users (id, name, email, password_hash, role, phone, language, city, meta, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [u.id, u.name, u.email, pw, u.role, u.phone || null, u.language || 'en', u.city || null, toJson(u.meta || {}), iso(now - 40 * DAY)]);
    }
    for (const m of data.manufacturers) {
      run('INSERT INTO manufacturers (id, name, city, country, established, licence_no, licence_authority, licence_valid_until, about) VALUES (?,?,?,?,?,?,?,?,?)',
        [m.id, m.name, m.city, m.country, m.established, m.licence_no, m.licence_authority, m.licence_valid_until, m.about]);
      for (const [type, e] of Object.entries(m.evidence || {})) addEvidence({ manufacturerId: m.id, type, e, owner: m.name });
    }
    for (const mol of data.molecules || []) {
      run('INSERT INTO molecules (id, name, aliases, drug_class, uses, how_to_take, cautions, side_effects, rx, brands, source, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        [mol.id, mol.name, toJson(mol.aliases), mol.drug_class, mol.uses, mol.how_to_take, toJson(mol.cautions), toJson(mol.side_effects || []), mol.rx || null, toJson(mol.brands || []), mol.source, mol.status]);
    }
    for (const p of data.pharmacies) {
      const owner = DEMO_USERS.find((u) => u.meta?.pharmacyId === p.id);
      run('INSERT INTO pharmacies (id, name, kind, address, city, phone, hours, distance_km, user_id) VALUES (?,?,?,?,?,?,?,?,?)',
        [p.id, p.name, p.kind, p.address, p.city, p.phone, p.hours, p.distance_km, owner?.id || null]);
    }
    for (const m of data.medicines) {
      run(`INSERT INTO medicines (id, brand_name, generic_name, molecule_id, ingredients, strength, form, release_type, route, pack_size, pack_unit,
           manufacturer_id, kind, rx_schedule, storage, uses, jan_aushadhi, typical_doses_per_day, course_days) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [m.id, m.brand_name, m.generic_name, m.molecule_id || null, toJson(m.ingredients), m.strength, m.form, m.release_type || 'IR', m.route || 'oral', m.pack_size,
        m.pack_unit || 'tablets', m.manufacturer_id, m.kind, m.rx_schedule || null, m.storage || null, m.uses || null, m.jan_aushadhi ? 1 : 0,
        m.typical_doses_per_day || 1, m.course_days || null]);
      for (const [type, e] of Object.entries(m.evidence || {})) addEvidence({ medicineId: m.id, type, e, owner: m.brand_name });
      for (const p of m.prices || []) {
        run('INSERT INTO prices (id, medicine_id, pharmacy_id, price, mrp, pack_size, in_stock, source, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
          [newId('pr'), m.id, p.pharmacy_id, p.price, p.mrp || null, p.pack_size || m.pack_size, p.in_stock === false ? 0 : 1, p.source, p.updated_at]);
      }
    }
    for (const a of data.batch_alerts || []) {
      run('INSERT INTO batch_alerts (id, medicine_id, batch, source, listed_on, reason) VALUES (?,?,?,?,?,?)', [newId('ba'), a.medicine_id, a.batch, a.source, a.listed_on, a.reason]);
    }
  });

  seedHistory(now);
  run("INSERT INTO audit_logs (actor_type, actor_id, event, entity, entity_id, detail, created_at) VALUES ('system', NULL, 'seed', NULL, NULL, NULL, ?)", [iso(now)]);
}

function addEvidence({ medicineId = null, manufacturerId = null, type, e, owner }) {
  const titles = { LICENCE: 'Manufacturing licence', GMP: 'GMP certificate', WHO_GMP: 'WHO-GMP certificate', COA: 'Certificate of analysis', BE_STUDY: 'Bioequivalence study report', NSQ_CHECK: 'Quality alert list check' };
  const sources = { LICENCE: 'State drug controller register (demo)', GMP: 'State drug controller (demo)', WHO_GMP: 'CDSCO WHO-GMP list (demo)', COA: 'Manufacturer QC lab (demo)', BE_STUDY: 'CRO study report (demo)', NSQ_CHECK: 'Monthly quality alert list (demo)' };
  run('INSERT INTO evidence_documents (id, medicine_id, manufacturer_id, doc_type, title, source, reference, status, verified_at, verified_by, valid_until, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    [newId('ev'), medicineId, manufacturerId, type, `${titles[type] || type} - ${owner}`, e.status === 'unavailable' ? null : sources[type] || 'Submitted document',
      e.ref || null, e.status, ['verified', 'flagged', 'expired'].includes(e.status) ? '2026-11-20' : null,
      ['verified', 'flagged', 'expired'].includes(e.status) ? 'TRUSTMED evidence team (demo)' : null, e.valid_until || null, e.notes || null]);
}

function seedHistory(now) {
  const today = istParts(now).dateKey;
  const dayKey = (k) => istParts(now - k * DAY).dateKey;

  // 1) Lakshmi's earlier approved review: Glucora 500 -> JanCare Metformin 500, by Dr. Ananya, 9 days ago
  const created = now - 9 * DAY;
  const cmp = compareMedicines('med_glucora500', 'med_metf500_jc', {});
  run('INSERT INTO comparisons (id, patient_id, medicine_a, medicine_b, doses_per_day, result, created_at) VALUES (?,?,?,?,?,?,?)',
    ['cp_seed1', 'u_patient1', 'med_glucora500', 'med_metf500_jc', 2, toJson(cmp), iso(created)]);
  const thread = [
    { from: 'patient', name: 'Lakshmi Devi', text: 'Can I take the Jan Aushadhi metformin instead? It is much cheaper.', at: iso(created) },
    { from: 'doctor', name: 'Dr. Ananya Rao', text: 'Same medicine, strength and release type, and the batch report is verified. Take one tablet after breakfast and one after dinner.', outcome: 'approved', at: iso(created + 18 * 60000) },
  ];
  run('INSERT INTO review_requests (id, kind, comparison_id, patient_id, doctor_id, status, patient_note, thread, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    ['rv_seed1', 'substitution', 'cp_seed1', 'u_patient1', 'u_doctor1', 'approved', thread[0].text, toJson(thread), iso(created), iso(created + 18 * 60000)]);
  run(`INSERT INTO clinician_reviews (id, request_id, doctor_id, outcome, notes, considerations, evidence_checked, pharmacy_id, schedule, response_seconds, credits, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ['cr_seed1', 'rv_seed1', 'u_doctor1', 'approved', thread[1].text, toJson({ allergies: true, interactions: true, kidney: true }), 1, 'ph_jak',
    toJson({ times: ['08:00', '20:00'], qty: 1 }), 18 * 60, 22, iso(created + 18 * 60000)]);

  // 2) Dose plans: metformin (set by the doctor's review) and her amlodipine brand (added by herself)
  const plans = [
    { id: 'pl_seed1', medicineId: 'med_metf500_jc', name: 'JanCare Metformin 500', strength: '500 mg', times: ['08:00', '20:00'], stock: 23, food: 'After meals', doctor: 'u_doctor1', review: 'cr_seed1', pharmacy: 'ph_jak' },
    { id: 'pl_seed2', medicineId: 'med_amlorae5', name: 'Amlorae 5', strength: '5 mg', times: ['09:00'], stock: 9, food: 'Any time', doctor: null, review: null, pharmacy: null },
  ];
  for (const p of plans) {
    run(`INSERT INTO med_plans (id, patient_id, medicine_id, name, strength, form, times, qty, stock, food, start_date, end_date, doctor_id, review_id, scan_id, pharmacy_id, active, low_notified, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,?,?)`,
    [p.id, 'u_patient1', p.medicineId, p.name, p.strength, 'tablet', toJson(p.times), 1, p.stock, p.food, dayKey(9), null, p.doctor, p.review, null, p.pharmacy, iso(created + 18 * 60000), iso(created + 18 * 60000)]);
  }
  // A week of doses (two missed), plus today's slots that have already passed
  const missed = new Set(['4:pl_seed1:20:00', '2:pl_seed2:09:00']);
  let n = 0;
  for (let k = 6; k >= 0; k--) {
    for (const p of plans) {
      for (const slot of p.times) {
        const date = dayKey(k);
        const due = istAt(date, slot);
        if (due > now - 5 * 60000) continue;
        const wasMissed = missed.has(`${k}:${p.id}:${slot}`);
        const latency = (30 + ((k * 37 + slot.length * 13 + n++ * 7) % 540)) * 1000;
        run('INSERT INTO dose_logs (id, plan_id, patient_id, date, slot, due_at, status, acted_at, snoozes, is_test, created_at) VALUES (?,?,?,?,?,?,?,?,0,0,?)',
          [newId('dl'), p.id, 'u_patient1', date, slot, iso(due), wasMissed ? 'missed' : 'taken', iso(wasMissed ? due + 3 * 60000 : due + latency), iso(due - 60000)]);
      }
    }
  }
  run(`INSERT INTO refill_requests (id, patient_id, plan_id, medicine, medicine_id, qty, pharmacy_id, status, origin, note, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ['rf_seed1', 'u_patient1', 'pl_seed1', 'JanCare Metformin 500', 'med_metf500_jc', 60, 'ph_jak', 'dispensed', 'auto_stock_low', 'Stock was running low', iso(now - 6 * DAY), iso(now - 5 * DAY)]);

  // 3) Ravi's request waiting in the doctor queue: a photo of Statora 10 (the batch is on the demo alert list)
  const cmp2 = compareMedicines('med_statora10', 'med_atorva10_jc', {});
  const at2 = now - 25 * 60000;
  const fields = { brand: 'Statora 10', strengths: [{ value: 10, unit: 'mg', raw: '10 mg' }], form: 'tablet', packCount: 10, batch: 'ST-2603', exp: { month: 2, year: 2028, iso: '2028-02' }, mrp: 112, licence: 'KA/DEMO/2045', maker: 'Medivista Healthcare', prescriptionOnly: true };
  const checks = [
    { id: 'expiry', label: 'Expiry date', status: 'ok', detail: 'Expires 02/2028' },
    { id: 'batch', label: 'Batch alert check', status: 'bad', detail: 'Batch ST-2603 is on the demo quality alert list (listed 2026-11-18)' },
    { id: 'licence', label: 'Maker licence', status: 'ok', detail: 'Licence on the pack matches the maker record' },
    { id: 'price', label: 'Price on pack', status: 'ok', detail: 'M.R.P. Rs 112 matches the reference list' },
  ];
  run(`INSERT INTO scans (id, user_id, source, image_path, ocr_text, ocr_conf, fields, level, medicine_id, confidence, candidates, checks, engine, ms, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ['sc_seed2', 'u_patient2', 'sample', 'samples/statora10.jpg', 'Statora 10 Atorvastatin Calcium Tablets IP 10 mg ... B. No.: ST-2603 Exp. Date: 02/2028', 93, toJson(fields), 'product', 'med_statora10', 0.97, '[]', toJson(checks), 'ocr', 1400, iso(at2)]);
  run('INSERT INTO comparisons (id, patient_id, scan_id, medicine_a, medicine_b, doses_per_day, result, created_at) VALUES (?,?,?,?,?,?,?,?)',
    ['cp_seed2', 'u_patient2', 'sc_seed2', 'med_statora10', 'med_atorva10_jc', 1, toJson(cmp2), iso(at2)]);
  const note2 = 'My prescription says Statora 10. Is the Jan Aushadhi atorvastatin okay for me?';
  run('INSERT INTO review_requests (id, kind, comparison_id, scan_id, patient_id, doctor_id, status, patient_note, thread, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    ['rv_seed2', 'substitution', 'cp_seed2', 'sc_seed2', 'u_patient2', null, 'pending', note2, toJson([{ from: 'patient', name: 'Ravi Kumar', text: note2, at: iso(at2) }]), iso(at2), iso(at2)]);

  // 4) Credit history so the leaderboard has a race (Ananya 186, Imran 243, Kavya 94)
  const plan = {
    u_doctor1: { review: 12, evidence: 8, notes: 4, quick: 2, pharmacy: 3 },
    u_doctor2: { review: 18, evidence: 10, notes: 6, quick: 4, adherence: 1 },
    u_doctor3: { review: 7, evidence: 5, notes: 3, quick: 1 },
  };
  const pts = { review: 10, evidence: 2, notes: 3, quick: 5, pharmacy: 2, adherence: 5 };
  const reasons = { review: 'Completed a review', evidence: 'Checked the evidence', notes: 'Clear note for the patient', quick: 'Quick response', pharmacy: 'Guided the patient where to buy', adherence: 'Patient took doses in a row' };
  let i = 0;
  for (const [doc, rules] of Object.entries(plan)) {
    for (const [rule, count] of Object.entries(rules)) {
      for (let c = 0; c < count; c++) {
        run('INSERT INTO credit_ledger (id, doctor_id, points, reason, rule, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
          [newId('cr'), doc, pts[rule], reasons[rule], rule, 'history', null, iso(now - (30 - (i++ % 28)) * DAY)]);
      }
    }
  }
  for (const [rule, p, reason] of [['review', 10, 'Completed a review for Lakshmi Devi'], ['evidence', 2, 'Checked the evidence'], ['notes', 3, 'Clear note for the patient'], ['quick', 5, 'Quick response (18 min)'], ['pharmacy', 2, 'Guided the patient where to buy']]) {
    run('INSERT INTO credit_ledger (id, doctor_id, points, reason, rule, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [newId('cr'), 'u_doctor1', p, reason, rule, 'review', 'cr_seed1', iso(created + 18 * 60000)]);
  }

  // 5) A couple of notifications
  run('INSERT INTO notifications (id, user_id, kind, title, body, link, is_read, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [newId('nt'), 'u_patient1', 'review', 'Dr. Ananya Rao: Approved', 'JanCare Metformin 500 can be discussed as an alternative to Glucora 500. Suggested store: Jan Aushadhi Kendra (demo store).', null, 1, iso(created + 18 * 60000)]);
  run('INSERT INTO notifications (id, user_id, kind, title, body, link, is_read, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [newId('nt'), 'u_doctor1', 'review', 'New review request from Ravi Kumar', 'Statora 10 to JanCare Atorvastatin 10', null, 0, iso(at2)]);
  void today;
}

// CLI: node src/db/seed.js --reset
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reset = process.argv.includes('--reset');
  if (reset && config.dbFile !== ':memory:' && fs.existsSync(config.dbFile)) fs.rmSync(config.dbFile);
  await openDb(config.dbFile);
  const did = seedIfEmpty();
  closeDb();
  console.log(did ? `Seeded demo data into ${config.dbFile}` : 'Database already has data (use --reset to recreate).');
}
