// Deterministic comparison engine. No AI here: every verdict comes from structured attributes,
// so the result is explainable and repeatable. The AI layer only rephrases this result.
import { getMedicine, medicineSummary, evidenceFor, priceSummary, ingredientNames, ingredientStrengths, unknownProductEvidence, isStale } from './catalog.js';
import { HttpError } from '../core/auth.js';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const round = (n) => Math.round(n);

export const DISCLAIMER = 'This comparison is information to support a conversation with your doctor. It is not a prescription. Do not switch medicines without your doctor\'s advice.';

// "a" may be a real medicine id or a "virtual" medicine built from a pack photo whose brand is not in our database.
export function compareMedicines(aRef, bId, { dosesPerDay } = {}) {
  const a = aRef && typeof aRef === 'object' ? aRef : getMedicine(aRef);
  const b = getMedicine(bId);
  if (!a || !b) throw new HttpError(404, 'Medicine not found');

  const sameIngredients = ingredientNames(a) === ingredientNames(b);
  const sameStrength = ingredientStrengths(a) === ingredientStrengths(b);
  const ingText = (m) => m.ingredients.map((i) => i.name).join(' + ');
  const strText = (m) => m.ingredients.map((i) => i.strength).join(' + ');

  const attributes = [
    {
      key: 'ingredients', label: 'Active ingredient', a: ingText(a), b: ingText(b), critical: true,
      status: sameIngredients ? 'match' : 'different',
      note: sameIngredients ? null : 'Different medicines. These are not alternatives.',
    },
    {
      key: 'strength', label: 'Strength', a: strText(a), b: strText(b), critical: true,
      status: !sameIngredients ? 'na' : sameStrength ? 'match' : 'different',
      note: sameIngredients && !sameStrength ? 'Different amount of medicine per tablet. Only a doctor can change the dose.' : null,
    },
    {
      key: 'form', label: 'Dosage form', a: cap(a.form), b: cap(b.form), critical: true,
      status: a.form === b.form ? 'match' : 'different',
    },
    {
      key: 'release', label: 'Release type', a: a.release_label, b: b.release_label, critical: true,
      status: a.release_type === 'unknown' ? 'info' : a.release_type === b.release_type ? 'match' : 'different',
      note: a.release_type === 'unknown' ? 'Not stated on your pack. A doctor or pharmacist should confirm this.' : a.release_type === b.release_type ? null : 'The medicine is released into the body at a different speed. Not interchangeable without a doctor.',
    },
    {
      key: 'route', label: 'Route', a: cap(a.route), b: cap(b.route), critical: true,
      status: a.route === b.route ? 'match' : 'different',
    },
    { key: 'pack', label: 'Pack size', a: `${a.pack_size} ${a.pack_unit}`, b: `${b.pack_size} ${b.pack_unit}`, critical: false, status: 'info' },
    { key: 'storage', label: 'Storage', a: a.storage, b: b.storage, critical: false, status: a.storage === b.storage ? 'match' : 'info' },
    { key: 'manufacturer', label: 'Manufacturer', a: a.manufacturer?.name, b: b.manufacturer?.name, critical: false, status: 'info' },
  ];

  const criticalDiffs = attributes.filter((x) => x.critical && x.status === 'different');
  let verdict;
  let headline;
  if (!sameIngredients) {
    verdict = 'different_medicine';
    headline = 'These are different medicines';
  } else if (criticalDiffs.length) {
    verdict = 'not_interchangeable';
    headline = `Same ingredient, but the ${criticalDiffs.map((d) => d.label.toLowerCase()).join(' and ')} ${criticalDiffs.length > 1 ? 'are' : 'is'} different`;
  } else if (a.release_type === 'unknown') {
    verdict = 'attributes_match';
    headline = 'Same ingredient, strength and form (release type is not stated on your pack)';
  } else {
    verdict = 'attributes_match';
    headline = 'Same ingredient, strength, form and release type';
  }

  const evA = a.virtual ? unknownProductEvidence(a.kind) : evidenceFor(a.id);
  const evB = evidenceFor(b.id);
  const pA = a.virtual ? a.packPrice : priceSummary(a.id).best;
  const pB = priceSummary(b.id).best;

  const dpd = Number(dosesPerDay) || b.typical_doses_per_day || a.typical_doses_per_day || 1;
  const courseDays = a.course_days || b.course_days;
  const period = courseDays
    ? { kind: 'course', days: courseDays, label: `per ${courseDays}-day course` }
    : { kind: 'month', days: 30, label: 'per month' };
  const units = dpd * period.days;
  const side = (p) => (p ? {
    perUnit: p.per_unit, cost: round(p.per_unit * units), packPrice: p.price, packSize: p.pack_size,
    pharmacy: p.pharmacy_name || null, pharmacyId: p.pharmacy_id || null, source: p.source,
    updatedAt: p.updated_at, stale: p.stale, ageDays: p.age_days,
  } : null);
  const priceA = side(pA);
  const priceB = side(pB);
  const saving = priceA && priceB ? priceA.cost - priceB.cost : null;

  const price = {
    dosesPerDay: dpd,
    period,
    units,
    a: priceA,
    b: priceB,
    saving,
    savingPct: saving != null && priceA.cost ? Math.round((saving / priceA.cost) * 100) : null,
    yearly: saving != null && period.kind === 'month' ? saving * 12 : null,
    stale: !!(priceA?.stale || priceB?.stale),
    missing: !priceA || !priceB,
  };

  const missing = evB.items.filter((i) => i.status === 'unavailable').map((i) => i.label);

  return {
    a: { ...medicineSummary(a), virtual: !!a.virtual },
    b: medicineSummary(b),
    verdict,
    headline,
    attributes,
    criticalDiffs: criticalDiffs.map((d) => d.key),
    evidence: { a: evA, b: evB },
    price,
    missing,
    generatedAt: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
}
