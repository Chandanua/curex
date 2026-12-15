export const inr = (n) => (n == null || Number.isNaN(Number(n)) ? '-' : `₹${Math.round(Number(n)).toLocaleString('en-IN')}`);
export const inr2 = (n) => (n == null ? '-' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

export function timeAgo(iso) {
  if (!iso) return '-';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? 's' : ''} ago`;
}

export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '-');
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '-');
export function fmtWhen(iso) {
  if (!iso) return '-';
  const day = (d) => new Date(new Date(d).getTime() + 330 * 60000).toISOString().slice(0, 10);
  if (day(iso) === day(Date.now())) return fmtTime(iso);
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}
export const fmtDateTime = (iso) => (iso ? `${fmtDate(iso)}, ${fmtTime(iso)}` : '-');

export function istNowHHMM(offsetMin = 0) {
  const d = new Date(Date.now() + (330 + offsetMin) * 60000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function greetingKey() {
  const h = new Date(Date.now() + 330 * 60000).getUTCHours();
  return h < 12 ? 'greetMorning' : h < 17 ? 'greetAfternoon' : 'greetEvening';
}

export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
