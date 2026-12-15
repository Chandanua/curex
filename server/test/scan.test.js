// Real offline OCR over the six sample pack photos: the "upload a photo, get everything" model.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, closeDb } from '../src/db/db.js';
import { seedAll } from '../src/db/seed.js';
import { runScan, buildReport } from '../src/services/scan.js';
import { explainReport } from '../src/services/ai.js';
import { stopOcr } from '../src/services/ocr.js';

const samples = path.join(path.dirname(fileURLToPath(import.meta.url)), '../samples');
const user = { id: 'u_patient1', name: 'Lakshmi Devi', role: 'patient', language: 'en' };
const scanSample = (name) => runScan({ user, buffer: fs.readFileSync(path.join(samples, `${name}.jpg`)), mime: 'image/jpeg', source: 'sample' });
const status = (r, id) => r.checks.find((c) => c.id === id)?.status;

before(async () => { await openDb(':memory:'); seedAll(); });
after(async () => { await stopOcr(); closeDb(); });

test('Pyrexol 500: recognised as a product with a cheaper generic (PPT example: Rs 32 vs Rs 12)', async () => {
  const s = await scanSample('pyrexol500');
  assert.equal(s.level, 'product');
  const r = buildReport(user, s.id, {});
  assert.equal(r.medicine.brand_name, 'Pyrexol 500');
  assert.ok(r.options.length >= 1);
  assert.equal(r.comparison.price.a.cost > r.comparison.price.b.cost, true);
  assert.equal(status(r, 'expiry'), 'ok');
  assert.match(r.gate, /Clinician review is required/);
});

test('Statora 10: flagged batch ST-2603 is reported as a bad check', async () => {
  const s = await scanSample('statora10');
  const r = buildReport(user, s.id, {});
  assert.equal(r.medicine.id, 'med_statora10');
  assert.equal(status(r, 'batch'), 'bad');
});

test('Cetrova 10: expired pack is flagged', async () => {
  const s = await scanSample('cetrova10');
  assert.equal(status(buildReport(user, s.id, {}), 'expiry'), 'bad');
});

test('Zentrix 650: unknown brand -> molecule-level only, nothing claimed about the brand', async () => {
  const s = await scanSample('zentrix650');
  assert.equal(s.level, 'molecule');
  const r = buildReport(user, s.id, {});
  assert.equal(r.molecule.id, 'paracetamol');
  assert.equal(r.moleculeOnly, true);
  assert.ok(!r.evidence.items.some((e) => e.status === 'verified'), 'no verified claims for an unknown brand');
});

test('JanCare Metformin and Amlorae are recognised', async () => {
  assert.equal((await scanSample('jancare-metformin500')).level, 'product');
  assert.equal((await scanSample('amlorae5')).level, 'product');
});

test('AI explanation exists in all three languages', async () => {
  const s = await scanSample('pyrexol500');
  const r = buildReport(user, s.id, {});
  for (const lang of ['en', 'kn', 'hi']) {
    const e = await explainReport(r, { lang });
    assert.ok(e.text.length > 60, lang);
  }
});

// Shiny foil strips with grey print, glare and low resolution (generated test photos; brand names as text only).
const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const scanFixture = (name) => runScan({ user, buffer: fs.readFileSync(path.join(fixtures, name)), mime: 'image/jpeg', source: 'upload' });

test('Foil strip photos: medicine and printed brand recognised (Dolo 650, Augmentin 625 combination, sideways Voveran 50)', async () => {
  const cases = [['foil-dolo650.jpg', 'paracetamol', /^Dolo 650/], ['foil-augmentin625.jpg', 'amoxicillin_clavulanate', /^Augmentin/], ['foil-voveran50-sideways.jpg', 'diclofenac', /^Voveran 50/]];
  for (const [file, mol, brand] of cases) {
    const s = await scanFixture(file);
    const r = buildReport(user, s.id, {});
    assert.equal(r.molecule?.id, mol, file);
    assert.match(r.medicine.brand_name, brand, file);
    assert.ok(r.molecule.side_effects.length && r.molecule.how_to_take, `${file} has medicine information`);
  }
});

test('A photo that is not a medicine is reported as not recognised', async () => {
  const s = await runScan({ user, text: 'HACKATHON SERIES 2026-27 PARTICIPANT Chandan I participated in the LEAP Hackathon Mysuru', source: 'text' });
  assert.equal(s.level, 'none');
});
