// Works out which medicine a pack (or a typed name) is, using the parsed pack details and the catalog.
// Levels: "product" (the exact brand is in our curated database), "molecule" (we recognise the medicine by its
// name or a common brand, but nothing is claimed about the brand itself) or "none".
// Photo text is messy ("Paractamo", "Pacimol500", "Tablets IP so0"), so matching forgives small misreads.
import { listMedicines, listMolecules, medicineSummary, normText, similarity } from './catalog.js';

const round2 = (n) => Math.round(n * 100) / 100;
const nums = (s) => (String(s || '').match(/\d+(?:\.\d+)?/g) || []).map(Number);

// Normalise photo text: lower case, letters and digits split apart ("pacimol500" -> "pacimol 500"),
// and the usual misreads of 500/250/650 fixed ("so0", "5oo" -> "500").
export function normLoose(s) {
  return normText(s)
    .replace(/([a-z]*?)(?<!\d)([5s])([0o])([0o])(?!\d)/g, (m, pre, a, b, c) => (/\d/.test(a + b + c) ? `${pre} 500` : m))
    .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ').trim();
}

// Words found on almost every pack: never evidence for a medicine on their own.
const COMMON = new Set(['tablet', 'tablets', 'capsule', 'capsules', 'strip', 'store', 'each', 'film', 'coated', 'dose', 'daily', 'keep', 'batch', 'price',
  'india', 'limited', 'pharma', 'healthcare', 'sodium', 'hydrochloride', 'calcium', 'acid', 'tabs', 'syrup', 'injection', 'cream', 'drops', 'vitamin',
  'potassium', 'phosphate', 'succinate', 'tartrate', 'besylate', 'axetil', 'carbonate', 'sulphate', 'ascorbate']);

// How well one name token appears in the photo tokens (0..1).
function tokenScore(tok, tokens, joined) {
  let best = 0;
  for (const t of tokens) {
    if (t === tok) return 1;
    if (tok.length >= 5 && t.length > tok.length && t.length - tok.length <= 3 && t.startsWith(tok)) best = Math.max(best, 0.95); // "pacimolso" = "pacimol" + misread
    if (Math.abs(t.length - tok.length) <= 2 && t.length >= 4) best = Math.max(best, similarity(tok, t));
  }
  // words split by the reader: "parace tamol"
  for (const j of joined) if (Math.abs(j.length - tok.length) <= 2) best = Math.max(best, similarity(tok, j));
  return best;
}
const needed = (tok) => (tok.length >= 9 ? 0.8 : tok.length >= 6 ? 0.84 : 0.99);

// Best-matching medicine. A brand printed on the pack (e.g. "Augmentin") outranks a single ingredient name, and a
// medicine supported by several names on the pack (a combination) outranks one supported by fewer.
function detectMolecule(text, tokens, joined) {
  const found = [];
  for (const mol of listMolecules()) {
    const brands = new Set((mol.brands || []).map(normText));
    let best = 0, support = 0, brand = null, brandScore = 0;
    for (const phrase of [...new Set([mol.name, ...mol.aliases].map(normText))]) {
      if (!phrase) continue;
      let score = 0;
      if (` ${text} `.includes(` ${phrase} `)) score = 1;
      else {
        const toks = phrase.split(' ').filter((t) => t.length >= 4 && !COMMON.has(t) && !/^\d+$/.test(t));
        if (!toks.length) continue;
        if (toks.length === 1 && toks[0].length < 5 && !tokens.includes(toks[0])) continue; // short names must match exactly
        const parts = toks.map((t) => ({ t, s: tokenScore(t, tokens, joined) }));
        if (parts.some((p) => p.s < needed(p.t))) continue;
        score = parts.reduce((a, p) => a + p.s, 0) / parts.length;
      }
      if (score < 0.8) continue;
      support++;
      const isBrand = brands.has(phrase);
      if (isBrand && score > brandScore) { brand = phrase; brandScore = score; }
      best = Math.max(best, score + (isBrand && score >= 0.95 ? 0.05 : 0));
    }
    if (best) found.push({ mol, score: Math.min(1, best), rank: best, support, brand: brandScore >= 0.9 ? brand : null });
  }
  found.sort((a, b) => b.rank - a.rank || b.support - a.support || b.mol.name.length - a.mol.name.length);
  return found[0] || null;
}

export function identify(parsed, rawText) {
  const text = normLoose(rawText);
  const tokens = [...new Set(text.split(' ').filter((t) => t.length >= 3))];
  const words = text.split(' ').filter((t) => /^[a-z]+$/.test(t));
  const joined = [];
  for (let i = 0; i + 1 < words.length; i++) if (words[i].length >= 3 && words[i + 1].length >= 3) joined.push(words[i] + words[i + 1]);
  const numbers = new Set([...nums(text), ...(parsed?.strengths || []).map((s) => s.value)]);
  const packStrengths = (parsed?.strengths || []).map((s) => s.value);
  const det = detectMolecule(text, tokens, joined);
  const meds = listMedicines();

  const scored = meds.map((m) => {
    const alpha = normText(m.brand_name).split(' ').filter((t) => t.length >= 3 && !/^\d+$/.test(t));
    const digits = normText(m.brand_name).split(' ').filter((t) => /^\d+$/.test(t));
    const alphaScore = alpha.length ? alpha.reduce((a, t) => a + tokenScore(t, tokens, joined), 0) / alpha.length : 0;
    const numOk = digits.every((d) => numbers.has(Number(d)));
    const prodNums = [...nums(m.strength), ...m.ingredients.flatMap((i) => nums(i.strength))];
    const strengthKnown = packStrengths.length > 0;
    const strengthOk = prodNums.some((n) => packStrengths.includes(n) || numbers.has(n));
    const molOk = det ? (m.molecule_id === det.mol.id ? 1 : 0.5) : 0.95;
    const maker = m.manufacturer ? normText(m.manufacturer.name).split(' ').filter((t) => t.length >= 4) : [];
    const makerBonus = maker.length && maker.every((t) => tokenScore(t, tokens, joined) >= 0.85) ? 0.03 : 0;
    const score = alphaScore * (numOk ? 1 : 0.7) * molOk * (strengthKnown ? (strengthOk ? 1 : 0.75) : 0.95) + makerBonus;
    return { m, alphaScore, score: Math.min(1, score), strengthOk, why: [] };
  }).sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (top && top.alphaScore >= 0.82 && top.score >= 0.72) {
    const alt = scored.slice(1, 5).filter((x) => x.score >= 0.5);
    return {
      level: 'product',
      medicineId: top.m.id,
      confidence: round2(Math.min(0.99, top.score)),
      moleculeId: top.m.molecule_id,
      candidates: [top, ...alt].map((x) => ({ ...medicineSummary(x.m), score: round2(x.score) })),
    };
  }

  if (det) {
    const sameMol = scored.filter((x) => x.m.molecule_id === det.mol.id);
    const withStrength = sameMol.filter((x) => x.strengthOk);
    const pool = (withStrength.length ? withStrength : sameMol).sort((a, b) => (a.m.kind === b.m.kind ? 0 : a.m.kind === 'branded' ? -1 : 1));
    const known = packStrengths.length > 0;
    return {
      level: 'molecule',
      medicineId: null,
      confidence: round2(Math.min(0.9, 0.55 + 0.35 * det.score * (known && withStrength.length ? 1 : 0.75))),
      moleculeId: det.mol.id,
      brandHint: det.brand,
      candidates: pool.slice(0, 6).map((x) => ({ ...medicineSummary(x.m), score: round2(x.score) })),
    };
  }
  return { level: 'none', medicineId: null, confidence: 0, moleculeId: null, candidates: [] };
}
