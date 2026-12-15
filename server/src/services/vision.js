// Optional: when GEMINI_API_KEY is set, Gemini reads the pack photo directly (better on curved or glossy packs).
// If the key is missing or the call fails, the offline OCR result is used instead.
import { config } from '../config.js';

const PROMPT = [
  'You read photos of medicine packs for a patient-safety app. Return ONLY JSON with these keys (null when not visible, never guess):',
  '{"brand": string|null, "molecules": string[], "strengths": [{"value": number, "unit": "mg"|"mcg"|"g"|"ml"|"iu"}], "form": "tablet"|"capsule"|"syrup"|"other"|null,',
  '"maker": string|null, "licence": string|null, "batch": string|null, "mfg": "MM/YYYY"|null, "exp": "MM/YYYY"|null, "mrp": number|null, "packCount": number|null, "prescriptionOnly": boolean}',
].join(' ');

export const visionEnabled = () => !!config.geminiKey;

export async function visionExtract(buffer, mime = 'image/jpeg') {
  if (!config.geminiKey) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.geminiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: buffer.toString('base64') } }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 1024 },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
    return JSON.parse(text.replace(/^```json\s*|```$/g, ''));
  } catch (e) {
    console.warn('[vision] Gemini unavailable, using offline OCR:', e.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Turns the JSON into text that the same parser and matcher can read.
export function visionToText(v) {
  if (!v) return '';
  const lines = [];
  if (v.brand) lines.push(v.brand);
  if (v.molecules?.length) lines.push(`${v.molecules.join(' + ')} ${(v.strengths || []).map((s) => `${s.value} ${s.unit}`).join(' ')} ${v.form || 'tablet'}s`);
  if (v.packCount) lines.push(`${v.packCount} ${v.form || 'tablet'}s`);
  if (v.maker) lines.push(`Mfd. by: ${v.maker}`);
  if (v.licence) lines.push(`Mfg. Lic. No.: ${v.licence}`);
  if (v.batch) lines.push(`B. No.: ${v.batch}`);
  if (v.mfg) lines.push(`Mfg. Date: ${v.mfg}`);
  if (v.exp) lines.push(`Exp. Date: ${v.exp}`);
  if (v.mrp) lines.push(`M.R.P. Rs. ${v.mrp}`);
  if (v.prescriptionOnly) lines.push('Schedule H drug');
  return lines.join('\n');
}
