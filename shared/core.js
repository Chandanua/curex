// Small helpers and constants shared by the server and the web app.
export const IST_OFFSET_MIN = 330;
export const LANGS = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

// Backend services that talk to each other in real time (shown live on the admin dashboard).
export const SERVICES = [
  { id: 'scanner-service', label: 'Scanner', hint: 'Photo to text (OCR / vision)' },
  { id: 'catalog-service', label: 'Evidence', hint: 'Medicines, evidence, prices' },
  { id: 'comparison-service', label: 'Compare', hint: 'Brand vs generic engine' },
  { id: 'ai-service', label: 'AI explainer', hint: 'Plain words, 3 languages' },
  { id: 'review-service', label: 'Doctor review', hint: 'Clinician gate' },
  { id: 'credits-service', label: 'Credits', hint: 'Doctor rewards' },
  { id: 'dose-service', label: 'Reminders', hint: 'Dose times and adherence' },
  { id: 'refill-service', label: 'Refills', hint: 'Pharmacy requests' },
  { id: 'notification-service', label: 'Alerts', hint: 'Per-user notifications' },
];

// IST helpers (independent of the computer's own time zone)
export function istParts(ms = Date.now()) {
  const d = new Date(ms + IST_OFFSET_MIN * 60000);
  return {
    y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(),
    h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(),
    dateKey: d.toISOString().slice(0, 10),
  };
}

// Epoch ms of HH:MM on the IST day that contains `ms`
export function istTodayAt(time, ms = Date.now()) {
  const [hh, mm] = String(time).split(':').map(Number);
  const p = istParts(ms);
  return Date.UTC(p.y, p.mo, p.d, hh, mm) - IST_OFFSET_MIN * 60000;
}

export function istHHMM(ms = Date.now()) {
  const p = istParts(ms);
  return String(p.h).padStart(2, '0') + ':' + String(p.mi).padStart(2, '0');
}

// Epoch ms of HH:MM on a given IST date key (YYYY-MM-DD)
export function istAt(dateKey, time) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MIN * 60000;
}
