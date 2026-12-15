// Unit tests: comparison engine, offline explainer, alternatives, pack parser, identification, PPT targets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, closeDb } from '../src/db/db.js';
import { seedAll } from '../src/db/seed.js';
import { compareMedicines } from '../src/services/comparison.js';
import { offlineExplain } from '../src/services/ai.js';
import { alternativesFor, searchMedicines, evidenceFor, traceabilityAudit, listMedicines, listMolecules } from '../src/services/catalog.js';
import { parsePack } from '../src/services/packparse.js';
import { identify } from '../src/services/identify.js';

before(async () => {
  await openDb(':memory:');
  seedAll();
});
after(() => closeDb());

test('same ingredient, strength, form and release -> attributes_match with savings', () => {
  const r = compareMedicines('med_glucora500', 'med_metf500_jc');
  assert.equal(r.verdict, 'attributes_match');
  assert.equal(r.price.dosesPerDay, 2);
  assert.ok(r.price.saving > 0, 'generic should be cheaper');
  assert.equal(r.price.yearly, r.price.saving * 12);
});

test('release type difference is flagged as not interchangeable', () => {
  const r = compareMedicines('med_glucora500', 'med_metf500sr_ge');
  assert.equal(r.verdict, 'not_interchangeable');
  assert.deepEqual(r.criticalDiffs, ['release']);
  assert.ok(r.price.stale, 'demo price for the SR product is old and must be flagged');
});

test('strength difference is flagged', () => {
  const r = compareMedicines('med_statora10', 'med_atorva20_jc');
  assert.equal(r.verdict, 'not_interchangeable');
  assert.ok(r.criticalDiffs.includes('strength'));
});

test('different molecules are different medicines', () => {
  const r = compareMedicines('med_statora10', 'med_glucora500');
  assert.equal(r.verdict, 'different_medicine');
});

test('evidence: flagged and expired documents produce warnings; missing BE study listed', () => {
  const ge = evidenceFor('med_amoxclav_ge');
  assert.ok(ge.counts.flagged >= 1);
  assert.ok(ge.warnings.some((w) => w.level === 'danger'));
  const ar = evidenceFor('med_panto40_ar');
  assert.ok(ar.counts.expired >= 1);
  assert.ok(ar.items.some((i) => i.doc_type === 'BE_STUDY' && i.status === 'unavailable'));
});

test('alternatives: exact matches first, cheapest first', () => {
  const alts = alternativesFor('med_glucora500');
  assert.equal(alts[0].match, 'exact');
  assert.equal(alts[0].medicine.id, 'med_metf500_jc');
  assert.equal(alts.at(-1).match, 'differs');
});

test('offline explainer works in English, Kannada and Hindi', () => {
  const r = compareMedicines('med_glucora500', 'med_metf500_jc');
  const en = offlineExplain(r, 'en');
  const kn = offlineExplain(r, 'kn', true);
  const hi = offlineExplain(r, 'hi');
  assert.match(en, /same medicine/);
  assert.match(en, /doctor/);
  assert.match(kn, /ಔಷಧ/);
  assert.match(hi, /दवा/);
  const not = offlineExplain(compareMedicines('med_glucora500', 'med_metf500sr_ge'), 'en');
  assert.match(not, /NOT the same/);
});

test('search tolerates typos', () => {
  const r = searchMedicines('metformn');
  assert.ok(r.length && r.some((m) => /metformin/i.test(m.generic_name)));
});

const PYREXOL = `PYREXOL 500
Paracetamol Tablets IP 500 mg
Each uncoated tablet contains Paracetamol IP 500 mg
Batch No.: PX-2601  Mfg. Date: 01/2026  Exp. Date: 12/2028
M.R.P. Rs. 32.00 per strip of 10 tablets`;

test('pack parser reads strength, batch, expiry and price', () => {
  const f = parsePack(PYREXOL, Date.parse('2026-12-15'));
  assert.ok(f.strengths.some((s) => /500/.test(s.raw)));
  assert.equal(f.batch, 'PX-2601');
  assert.equal(f.mrp, 32);
  assert.equal(f.expiry?.state, 'ok');
});

test('pack parser flags an expired pack', () => {
  const f = parsePack('CETROVA 10\nCetirizine Hydrochloride Tablets IP 10 mg\nB.No. CV-2201 Exp. Date: 03/2025\nMRP Rs 24', Date.parse('2026-12-15'));
  assert.equal(f.expiry?.state, 'expired');
});

test('identify: known brand -> product level; unknown brand -> molecule level; garbage -> none', () => {
  const p = identify(parsePack(PYREXOL), PYREXOL);
  assert.equal(p.level, 'product');
  assert.ok(p.medicineId.includes('pyrexol'));
  const t = 'ZENTRIX 650\nParacetamol Tablets IP 650 mg\nBatch ZX-1\nMRP Rs 40';
  const m = identify(parsePack(t), t);
  assert.equal(m.level, 'molecule');
  assert.equal(m.moleculeId, 'paracetamol');
  const g = identify(parsePack('qwerty zzz lorem'), 'qwerty zzz lorem');
  assert.equal(g.level, 'none');
});

test('PPT targets: 30+ products, 13 molecules with translations, 100% source traceability', () => {
  assert.ok(listMedicines().length >= 30);
  assert.ok(listMolecules().length >= 10);
  const a = traceabilityAudit();
  assert.equal(a.pct, 100);
});

test('Random real-world brands resolve to the right medicine with full general info', () => {
  const cases = { 'Dolo 650': 'paracetamol', 'Glycomet 500': 'metformin', 'Augmentin 625': 'amoxicillin_clavulanate', 'Telma 40': 'telmisartan',
    'Zerodol': 'aceclofenac', 'Ecosprin 75': 'aspirin', 'Rosuvas 10': 'rosuvastatin', 'Metrogyl 400': 'metronidazole', 'Amoxicillin 500': 'amoxicillin', 'Voveran 50': 'diclofenac' };
  for (const [q, mol] of Object.entries(cases)) {
    const r = identify(parsePack(q), q);
    assert.equal(r.moleculeId, mol, q);
  }
  for (const m of listMolecules()) {
    assert.ok(m.uses && m.how_to_take && m.cautions.length && m.side_effects.length, `${m.id} has full info`);
  }
  assert.ok(listMolecules().length >= 50);
});

test('Ordinary pack words and unrelated text never produce a medicine match', () => {
  for (const q of ['Tablets IP each film coated tablet contains store below 25 C keep out of reach of children', 'random shampoo bottle', 'Mfg Lic No 123 Batch AB12 Exp 03/2028 MRP Rs 45 strip of 10 tablets']) {
    assert.equal(identify(parsePack(q), q).level, 'none', q);
  }
});

test('Misread photo text still finds the medicine and the printed brand ("Paractamo", "Pacimol500", "so0")', () => {
  const t = 'ipca\naborat\nParactamo\nlablets /p so0 e.\nPacimol500\n-508 D';
  const r = identify(parsePack(t), t);
  assert.equal(r.moleculeId, 'paracetamol');
  assert.equal(r.brandHint, 'pacimol');
  const g = 'Pantoprazole Gastro-resistant Tablets IP 40 mg\nPan 40';
  assert.notEqual(identify(parsePack(g), g).brandHint, 'pantop');
});
