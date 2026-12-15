// AI explanation service.
// With GEMINI_API_KEY set, Gemini rephrases the deterministic comparison in plain language.
// Without a key (or if the call fails) a built-in explainer writes the same facts in
// English, Kannada or Hindi, so the demo never depends on the internet.
// Translations should be reviewed by a native speaker on the team before real use.
import { config } from '../config.js';
import { MOLECULE_I18N } from '../data/molecule-i18n.js';

const LANGS = {
  en: { name: 'English', script: 'Latin' },
  kn: { name: 'Kannada', script: 'Kannada' },
  hi: { name: 'Hindi', script: 'Devanagari' },
};

export function aiStatus() {
  return { gemini: !!config.geminiKey, model: config.geminiKey ? config.geminiModel : null, languages: Object.keys(LANGS) };
}

export async function explainComparison(result, { lang = 'en', senior = false } = {}) {
  if (!LANGS[lang]) lang = 'en';
  if (config.geminiKey) {
    try {
      const text = await geminiExplain(result, lang, senior);
      if (text) return { text, source: 'gemini', model: config.geminiModel, lang };
    } catch (e) {
      console.warn('[ai] Gemini unavailable, using offline explainer:', e.message);
    }
  }
  return { text: offlineExplain(result, lang, senior), source: 'offline', model: null, lang };
}

function compact(r) {
  const med = (m) => ({ name: m.brand_name, ingredients: m.ingredients, form: m.form, release: m.release_label, maker: m.manufacturer?.name });
  return {
    medicineA: med(r.a),
    medicineB: med(r.b),
    verdict: r.verdict,
    differences: r.attributes.filter((x) => x.critical && x.status === 'different').map((x) => ({ attribute: x.label, a: x.a, b: x.b })),
    price: r.price.missing ? 'price not available' : {
      currency: 'INR', costA: r.price.a.cost, costB: r.price.b.cost, period: r.price.period.label,
      saving: r.price.saving, yearlySaving: r.price.yearly, priceDataMayBeOutdated: r.price.stale,
    },
    evidenceForB: { ...r.evidence.b.counts, notAvailable: r.missing, warnings: r.evidence.b.warnings.map((w) => w.text) },
  };
}

async function geminiExplain(result, lang, senior) {
  return geminiCall(systemPrompt(lang, senior, 'comparison'), `Comparison data:\n${JSON.stringify(compact(result))}`);
}

function systemPrompt(lang, senior, kind) {
  const L = LANGS[lang];
  return [
    'You explain medicine information to patients in India for the TRUSTMED app.',
    `Write in ${L.name} using ${L.script} script. Use very simple words and short sentences${senior ? ' suitable for an elderly reader (age 60+)' : ''}.`,
    'Use ONLY the facts in the JSON. Never add medical facts, side effects or doses that are not in it.',
    'If any difference is listed (ingredient, strength, form, release type, route), say clearly that the two are NOT interchangeable.',
    'Mention the price difference in rupees (₹) and any evidence that is not available, unverified, expired or flagged.',
    'Never tell the patient to switch or stop a medicine. End by asking them to discuss it with their doctor.',
    kind === 'report' ? 'The JSON describes a scanned medicine pack: say what the medicine is for and how it is taken, mention any pack warning (expired, batch alert), then the cheaper option if there is one.' : '',
    'Maximum 130 words. Plain text, no markdown, no lists.',
  ].filter(Boolean).join(' ');
}

async function geminiCall(system, userText) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { maxOutputTokens: 2048 },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
  } finally {
    clearTimeout(timer);
  }
}

// ---------------- offline explainer ----------------
const T = {
  en: {
    same: '{A} and {B} have the same medicine inside: {ING}.',
    notSame: '{A} and {B} are NOT the same in an important way: {DIFFS}. Do not switch without your doctor.',
    different: '{A} and {B} are different medicines. They are not alternatives to each other.',
    form: 'Both are {FORMS} taken by mouth.',
    cheaper: '{B} costs about ₹{CB} {PERIOD}, while {A} costs about ₹{CA}. You could save about ₹{SAVE} {PERIOD}{YEAR}.',
    year: ' (₹{Y} a year)',
    costlier: '{B} costs more than {A} (₹{CB} vs ₹{CA} {PERIOD}).',
    noPrice: 'Price information is not available for one of these medicines.',
    stale: 'Some price information is old and may have changed.',
    evidence: 'Quality documents for {B}: {V} verified, {U} waiting for checking, {N} not available.',
    missing: 'Not available: {LIST}.',
    warn: 'Please note: {LIST}.',
    close: 'This information is to help you talk to your doctor. Please do not change your medicine on your own.',
    shortSame: 'In short: same medicine{CHEAP}. Ask your doctor before switching.',
    shortCheap: ', lower price',
    shortNot: 'In short: not the same. Do not switch without your doctor.',
    forms: { tablet: 'tablets', capsule: 'capsules', syrup: 'syrups' },
    attrs: { ingredients: 'active ingredient', strength: 'strength', form: 'form', release: 'release type (how fast the medicine works in the body)', route: 'how it is taken' },
    period: { month: 'a month', course: 'for the course' },
  },
  hi: {
    same: '{A} और {B} में एक ही दवा है: {ING}।',
    notSame: '{A} और {B} एक ज़रूरी बात में अलग हैं: {DIFFS}। डॉक्टर की सलाह के बिना दवा न बदलें।',
    different: '{A} और {B} अलग-अलग दवाएँ हैं। ये एक-दूसरे के विकल्प नहीं हैं।',
    form: 'दोनों {FORMS} हैं, जो मुँह से ली जाती हैं।',
    cheaper: '{B} का खर्च {PERIOD} लगभग ₹{CB} है, जबकि {A} का ₹{CA}। आप {PERIOD} लगभग ₹{SAVE} बचा सकते हैं{YEAR}।',
    year: ' (साल में ₹{Y})',
    costlier: '{B} की कीमत {A} से ज़्यादा है (₹{CB} बनाम ₹{CA}, {PERIOD})।',
    noPrice: 'इनमें से एक दवा की कीमत की जानकारी उपलब्ध नहीं है।',
    stale: 'कुछ कीमतें पुरानी हैं और बदल सकती हैं।',
    evidence: '{B} के गुणवत्ता दस्तावेज़: {V} सत्यापित, {U} जाँच बाकी, {N} उपलब्ध नहीं।',
    missing: 'उपलब्ध नहीं: {LIST}।',
    warn: 'ध्यान दें: {LIST}।',
    close: 'यह जानकारी डॉक्टर से बात करने में मदद के लिए है। कृपया अपनी दवा खुद से न बदलें।',
    shortSame: 'संक्षेप में: वही दवा{CHEAP}। बदलने से पहले डॉक्टर से पूछें।',
    shortCheap: ', कम कीमत',
    shortNot: 'संक्षेप में: ये एक जैसी नहीं हैं। डॉक्टर के बिना न बदलें।',
    forms: { tablet: 'गोलियाँ', capsule: 'कैप्सूल', syrup: 'सिरप' },
    attrs: { ingredients: 'सक्रिय दवा', strength: 'ताकत (मात्रा)', form: 'रूप', release: 'रिलीज़ का प्रकार (दवा शरीर में कितनी तेज़ी से काम करती है)', route: 'लेने का तरीका' },
    period: { month: 'हर महीने', course: 'पूरे कोर्स में' },
  },
  kn: {
    same: '{A} ಮತ್ತು {B} ಎರಡರಲ್ಲೂ ಒಂದೇ ಔಷಧವಿದೆ: {ING}.',
    notSame: '{A} ಮತ್ತು {B} ಒಂದು ಮುಖ್ಯ ವಿಷಯದಲ್ಲಿ ಬೇರೆ ಬೇರೆ: {DIFFS}. ವೈದ್ಯರ ಸಲಹೆ ಇಲ್ಲದೆ ಔಷಧ ಬದಲಾಯಿಸಬೇಡಿ.',
    different: '{A} ಮತ್ತು {B} ಬೇರೆ ಬೇರೆ ಔಷಧಗಳು. ಇವು ಒಂದಕ್ಕೊಂದು ಪರ್ಯಾಯವಲ್ಲ.',
    form: 'ಎರಡೂ ಬಾಯಿಯಿಂದ ತೆಗೆದುಕೊಳ್ಳುವ {FORMS}.',
    cheaper: '{B} ಬೆಲೆ {PERIOD} ಸುಮಾರು ₹{CB}, {A} ಬೆಲೆ ₹{CA}. ನೀವು {PERIOD} ಸುಮಾರು ₹{SAVE} ಉಳಿಸಬಹುದು{YEAR}.',
    year: ' (ವರ್ಷಕ್ಕೆ ₹{Y})',
    costlier: '{B} ಬೆಲೆ {A} ಗಿಂತ ಹೆಚ್ಚು (₹{CB} ಮತ್ತು ₹{CA}, {PERIOD}).',
    noPrice: 'ಈ ಔಷಧಗಳಲ್ಲಿ ಒಂದರ ಬೆಲೆ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ.',
    stale: 'ಕೆಲವು ಬೆಲೆ ಮಾಹಿತಿ ಹಳೆಯದು, ಬದಲಾಗಿರಬಹುದು.',
    evidence: '{B} ಗುಣಮಟ್ಟದ ದಾಖಲೆಗಳು: {V} ಪರಿಶೀಲಿಸಲಾಗಿದೆ, {U} ಪರಿಶೀಲನೆ ಬಾಕಿ, {N} ಲಭ್ಯವಿಲ್ಲ.',
    missing: 'ಲಭ್ಯವಿಲ್ಲ: {LIST}.',
    warn: 'ಗಮನಿಸಿ: {LIST}.',
    close: 'ಈ ಮಾಹಿತಿ ನಿಮ್ಮ ವೈದ್ಯರೊಂದಿಗೆ ಮಾತನಾಡಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮಷ್ಟಕ್ಕೆ ಔಷಧ ಬದಲಾಯಿಸಬೇಡಿ.',
    shortSame: 'ಸಂಕ್ಷಿಪ್ತವಾಗಿ: ಅದೇ ಔಷಧ{CHEAP}. ಬದಲಾಯಿಸುವ ಮೊದಲು ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
    shortCheap: ', ಕಡಿಮೆ ಬೆಲೆ',
    shortNot: 'ಸಂಕ್ಷಿಪ್ತವಾಗಿ: ಇವು ಒಂದೇ ಅಲ್ಲ. ವೈದ್ಯರಿಲ್ಲದೆ ಬದಲಾಯಿಸಬೇಡಿ.',
    forms: { tablet: 'ಮಾತ್ರೆಗಳು', capsule: 'ಕ್ಯಾಪ್ಸೂಲ್‌ಗಳು', syrup: 'ಸಿರಪ್‌ಗಳು' },
    attrs: { ingredients: 'ಸಕ್ರಿಯ ಘಟಕ', strength: 'ಪ್ರಮಾಣ (ಶಕ್ತಿ)', form: 'ರೂಪ', release: 'ಬಿಡುಗಡೆಯ ವಿಧ (ಔಷಧ ದೇಹದಲ್ಲಿ ಎಷ್ಟು ವೇಗವಾಗಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ)', route: 'ತೆಗೆದುಕೊಳ್ಳುವ ವಿಧಾನ' },
    period: { month: 'ತಿಂಗಳಿಗೆ', course: 'ಪೂರ್ತಿ ಕೋರ್ಸ್‌ಗೆ' },
  },
};

const DOCS = {
  en: { LICENCE: 'manufacturing licence', GMP: 'GMP certificate', WHO_GMP: 'WHO-GMP certificate', COA: 'batch test report (CoA)', BE_STUDY: 'bioequivalence study', NSQ_CHECK: 'quality alert check' },
  hi: { LICENCE: 'निर्माण लाइसेंस', GMP: 'जीएमपी प्रमाणपत्र', WHO_GMP: 'डब्ल्यूएचओ-जीएमपी प्रमाणपत्र', COA: 'बैच जाँच रिपोर्ट (CoA)', BE_STUDY: 'जैव-समतुल्यता अध्ययन', NSQ_CHECK: 'गुणवत्ता अलर्ट जाँच' },
  kn: { LICENCE: 'ತಯಾರಿಕಾ ಪರವಾನಗಿ', GMP: 'ಜಿಎಂಪಿ ಪ್ರಮಾಣಪತ್ರ', WHO_GMP: 'ಡಬ್ಲ್ಯೂಎಚ್‌ಒ-ಜಿಎಂಪಿ ಪ್ರಮಾಣಪತ್ರ', COA: 'ಬ್ಯಾಚ್ ಪರೀಕ್ಷಾ ವರದಿ (CoA)', BE_STUDY: 'ಜೈವಿಕ ಸಮಾನತೆ ಅಧ್ಯಯನ', NSQ_CHECK: 'ಗುಣಮಟ್ಟ ಎಚ್ಚರಿಕೆ ಪರಿಶೀಲನೆ' },
};

const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const inr = (n) => Number(n).toLocaleString('en-IN');

export function offlineExplain(r, lang = 'en', senior = false) {
  const t = T[lang] || T.en;
  const A = r.a.brand_name;
  const B = r.b.brand_name;
  const out = [];
  const p = r.price;
  const cheaper = !p.missing && p.saving > 0;

  if (senior) out.push(r.verdict === 'attributes_match' ? fill(t.shortSame, { CHEAP: cheaper ? t.shortCheap : '' }) : t.shortNot);

  if (r.verdict === 'different_medicine') out.push(fill(t.different, { A, B }));
  else if (r.verdict === 'not_interchangeable') {
    const diffs = r.attributes.filter((x) => x.critical && x.status === 'different').map((x) => `${t.attrs[x.key]} (${x.a} / ${x.b})`).join(', ');
    out.push(fill(t.notSame, { A, B, DIFFS: diffs }));
  } else {
    const ING = r.a.ingredients.map((i) => `${i.name} ${i.strength}`).join(' + ');
    out.push(fill(t.same, { A, B, ING }));
    out.push(fill(t.form, { FORMS: t.forms[r.a.form] || r.a.form }));
  }

  if (p.missing) out.push(t.noPrice);
  else {
    const vars = { A, B, CA: inr(p.a.cost), CB: inr(p.b.cost), PERIOD: t.period[p.period.kind], SAVE: inr(Math.abs(p.saving)), YEAR: p.yearly ? fill(t.year, { Y: inr(p.yearly) }) : '' };
    out.push(fill(p.saving > 0 ? t.cheaper : t.costlier, vars));
    if (p.stale) out.push(t.stale);
  }

  const c = r.evidence.b.counts;
  out.push(fill(t.evidence, { B, V: c.verified, U: c.unverified, N: c.unavailable }));
  const docName = (i) => (DOCS[lang] || DOCS.en)[i.doc_type] || i.label;
  const missing = r.evidence.b.items.filter((i) => i.status === 'unavailable').map(docName);
  if (missing.length) out.push(fill(t.missing, { LIST: missing.join(', ') }));
  const warn = r.evidence.b.items.filter((i) => i.status === 'flagged' || i.status === 'expired').map(docName);
  if (warn.length) out.push(fill(t.warn, { LIST: warn.join(', ') }));
  out.push(t.close);
  return out.join(' ');
}


// ---------------- scan report explainer ----------------
const R = {
  en: {
    intro: '{BRAND} contains {MOL} {STR}. It is used for: {USES}',
    how: 'How to take it: {HOW}',
    care: 'Please remember: {LIST}',
    expired: 'Warning: this pack has expired. Do not use it.',
    batch: 'Warning: the batch on this pack is on a quality alert list. Ask a pharmacist or doctor before using it.',
    unknownBrand: 'This brand is not in our database, so we cannot show quality evidence for it. The medicine details come from the label you scanned.',
    askDoctor: 'Ask your doctor before changing anything.',
    save: '{ALT} is an equivalent with the same ingredient and strength. It costs about ₹{B} against ₹{A} for {DAYS} days, so you could save about ₹{S}. A doctor should review any change first.',
    differs: '{ALT} is NOT an exact match for this medicine (some details differ), so it should not be swapped without a doctor.',
    notRecognised: 'We could not recognise this medicine. Please try a clearer photo of the front of the pack, or type the name.',
  },
  hi: {
    intro: '{BRAND} में {MOL} {STR} है। इसका उपयोग: {USES}',
    how: 'कैसे लें: {HOW}',
    care: 'याद रखें: {LIST}',
    expired: 'चेतावनी: यह पैक एक्सपायर हो चुका है। इसे इस्तेमाल न करें।',
    batch: 'चेतावनी: इस पैक का बैच गुणवत्ता अलर्ट सूची में है। इस्तेमाल से पहले फ़ार्मासिस्ट या डॉक्टर से पूछें।',
    unknownBrand: 'यह ब्रांड हमारे डेटाबेस में नहीं है, इसलिए इसके गुणवत्ता प्रमाण नहीं दिखा सकते। दवा की जानकारी आपके स्कैन किए लेबल से है।',
    askDoctor: 'कुछ भी बदलने से पहले अपने डॉक्टर से पूछें।',
    save: '{ALT} में वही घटक और मात्रा है। {DAYS} दिन के लिए इसकी लागत लगभग ₹{B} है, जबकि अभी ₹{A} है, यानी लगभग ₹{S} की बचत। कोई भी बदलाव पहले डॉक्टर से जँचवाएँ।',
    differs: '{ALT} इस दवा से पूरी तरह मेल नहीं खाती (कुछ बातें अलग हैं), इसलिए डॉक्टर के बिना न बदलें।',
    notRecognised: 'हम इस दवा को पहचान नहीं पाए। कृपया पैक के आगे के हिस्से की साफ़ फ़ोटो लें या नाम लिखें।',
  },
  kn: {
    intro: '{BRAND} ನಲ್ಲಿ {MOL} {STR} ಇದೆ. ಇದರ ಬಳಕೆ: {USES}',
    how: 'ತೆಗೆದುಕೊಳ್ಳುವ ವಿಧಾನ: {HOW}',
    care: 'ನೆನಪಿಡಿ: {LIST}',
    expired: 'ಎಚ್ಚರಿಕೆ: ಈ ಪ್ಯಾಕ್‌ನ ಅವಧಿ ಮುಗಿದಿದೆ. ಇದನ್ನು ಬಳಸಬೇಡಿ.',
    batch: 'ಎಚ್ಚರಿಕೆ: ಈ ಪ್ಯಾಕ್‌ನ ಬ್ಯಾಚ್ ಗುಣಮಟ್ಟ ಎಚ್ಚರಿಕೆ ಪಟ್ಟಿಯಲ್ಲಿದೆ. ಬಳಸುವ ಮೊದಲು ಔಷಧಿಕಾರ ಅಥವಾ ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
    unknownBrand: 'ಈ ಬ್ರ್ಯಾಂಡ್ ನಮ್ಮ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಇಲ್ಲ, ಆದ್ದರಿಂದ ಇದರ ಗುಣಮಟ್ಟದ ಪುರಾವೆ ತೋರಿಸಲು ಆಗುವುದಿಲ್ಲ. ಔಷಧದ ಮಾಹಿತಿ ನೀವು ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ಲೇಬಲ್‌ನಿಂದ ಬಂದಿದೆ.',
    askDoctor: 'ಏನನ್ನಾದರೂ ಬದಲಾಯಿಸುವ ಮೊದಲು ನಿಮ್ಮ ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
    save: '{ALT} ಅದೇ ಘಟಕ ಮತ್ತು ಸಾಮರ್ಥ್ಯ ಹೊಂದಿದ ಸಮಾನ ಔಷಧ. {DAYS} ದಿನಕ್ಕೆ ಇದರ ವೆಚ್ಚ ಸುಮಾರು ₹{B}, ಈಗಿನದು ₹{A}; ಅಂದರೆ ಸುಮಾರು ₹{S} ಉಳಿತಾಯ. ಯಾವುದೇ ಬದಲಾವಣೆಯನ್ನು ಮೊದಲು ವೈದ್ಯರು ಪರಿಶೀಲಿಸಬೇಕು.',
    differs: '{ALT} ಈ ಔಷಧಕ್ಕೆ ಸಂಪೂರ್ಣ ಹೊಂದಾಣಿಕೆಯಲ್ಲ (ಕೆಲವು ವಿವರಗಳು ಬೇರೆ), ಆದ್ದರಿಂದ ವೈದ್ಯರಿಲ್ಲದೆ ಬದಲಾಯಿಸಬೇಡಿ.',
    notRecognised: 'ಈ ಔಷಧವನ್ನು ಗುರುತಿಸಲು ಆಗಲಿಲ್ಲ. ಪ್ಯಾಕ್‌ನ ಮುಂಭಾಗದ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ ಹೆಸರು ಟೈಪ್ ಮಾಡಿ.',
  },
};

export function localizedMolecule(mol, lang) {
  if (!mol) return null;
  const tr = MOLECULE_I18N[mol.id]?.[lang];
  return tr ? { uses: tr.uses, how_to_take: tr.how, cautions: tr.cautions } : { uses: mol.uses, how_to_take: mol.how_to_take, cautions: mol.cautions };
}

function compactReport(r) {
  const mol = r.molecule;
  return {
    medicine: r.medicine ? { name: r.medicine.brand_name, ingredients: r.medicine.ingredients, form: r.medicine.form, inOurDatabase: r.identified } : null,
    moleculeInfo: mol ? { uses: mol.uses, howToTake: mol.how_to_take, cautions: mol.cautions } : null,
    packWarnings: r.checks.filter((c) => c.status === 'bad' || c.status === 'warn').map((c) => c.detail),
    cheaperOption: r.comparison && !r.comparison.price.missing && r.comparison.price.saving > 0 ? compact(r.comparison) : (r.comparison ? { verdict: r.comparison.verdict, headline: r.comparison.headline } : null),
  };
}

export async function explainReport(report, { lang = 'en', senior = false } = {}) {
  if (!LANGS[lang]) lang = 'en';
  if (report.notRecognised) return { text: R[lang].notRecognised, source: 'offline', model: null, lang };
  if (config.geminiKey) {
    try {
      const text = await geminiCall(systemPrompt(lang, senior, 'report'), `Data:\n${JSON.stringify(compactReport(report))}`);
      if (text) return { text, source: 'gemini', model: config.geminiModel, lang };
    } catch (e) {
      console.warn('[ai] Gemini unavailable, using offline explainer:', e.message);
    }
  }
  return { text: offlineReport(report, lang, senior), source: 'offline', model: null, lang };
}

function offlineReport(r, lang, senior) {
  const t = R[lang] || R.en;
  const out = [];
  const m = r.medicine;
  const info = localizedMolecule(r.molecule, lang);
  const st = m.ingredients.map((i) => i.strength).join(' + ');
  const ing = m.ingredients.map((i) => i.name).join(' + ');
  if (info) out.push(fill(t.intro, { BRAND: m.brand_name, MOL: ing, STR: st, USES: info.uses }));
  for (const c of r.checks) {
    if (c.id === 'expiry' && c.status === 'bad') out.push(t.expired);
    if (c.id === 'batch' && c.status === 'bad') out.push(t.batch);
  }
  if (r.moleculeOnly) out.push(t.unknownBrand);
  const c = r.comparison;
  if (c && !c.price.missing && c.price.a && c.price.b) {
    if (c.verdict === 'attributes_match' && c.price.saving > 0) {
      out.push(fill(t.save, { ALT: c.b.brand_name, A: c.price.a.cost, B: c.price.b.cost, S: c.price.saving, DAYS: c.price.period.days || 30 }));
    } else if (c.verdict !== 'attributes_match') out.push(fill(t.differs, { ALT: c.b.brand_name }));
    else out.push(t.askDoctor);
  } else out.push(t.askDoctor);
  return out.join(' ');
}
