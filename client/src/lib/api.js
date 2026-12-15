const TOKEN_KEY = 'trustmed.token';
const safe = (fn) => { try { return fn(); } catch { return null; } };

export const tokenStore = {
  get: () => safe(() => localStorage.getItem(TOKEN_KEY)),
  set: (t) => safe(() => localStorage.setItem(TOKEN_KEY, t)),
  clear: () => safe(() => localStorage.removeItem(TOKEN_KEY)),
};
export const prefs = {
  get: (k) => safe(() => localStorage.getItem(`trustmed.${k}`)),
  set: (k, v) => safe(() => localStorage.setItem(`trustmed.${k}`, v)),
};

async function handle(res, path, token) {
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && token && path !== '/auth/login') {
    tokenStore.clear();
    window.dispatchEvent(new Event('trustmed:logout'));
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

export async function api(path, { method = 'GET', body } = {}) {
  const token = tokenStore.get();
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return handle(res, path, token);
}

// Photo upload: the image is the raw request body.
export async function uploadScan(blob, source = 'upload') {
  const token = tokenStore.get();
  const res = await fetch(`/api/scans?source=${source}`, {
    method: 'POST',
    headers: { 'Content-Type': blob.type || 'image/jpeg', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: blob,
  });
  return handle(res, '/scans', token);
}

// <img> cannot send headers, so the token goes in the query string for protected photos.
export const imageSrc = (url) => (url ? `${url}${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(tokenStore.get() || '')}` : null);
