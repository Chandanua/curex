// Session = logged-in user + one Socket.IO connection + toasts + language + a clock synced to the server (IST).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api, tokenStore, prefs } from './api.js';
import { translate } from './i18n.js';

const Ctx = createContext(null);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [unread, setUnread] = useState(0);
  const [lang, setLangState] = useState(prefs.get('lang') || 'en');
  const [guideOpen, setGuideOpen] = useState(false);
  const offset = useRef(0); // server time minus browser time
  const guideActions = useRef({});

  const syncClock = useCallback(async () => {
    try {
      const t0 = Date.now();
      const h = await fetch('/api/health').then((r) => r.json());
      offset.current = h.time - (t0 + Date.now()) / 2;
    } catch { /* keep the previous offset */ }
  }, []);
  const serverNow = useCallback(() => Date.now() + offset.current, []);

  useEffect(() => {
    syncClock();
    const iv = setInterval(syncClock, 5 * 60000);
    return () => clearInterval(iv);
  }, [syncClock]);

  useEffect(() => {
    if (!tokenStore.get()) { setReady(true); return undefined; }
    api('/auth/me')
      .then((d) => { setUser(d.user); if (!prefs.get('lang')) setLangState(d.user.language || 'en'); })
      .catch(() => tokenStore.clear())
      .finally(() => setReady(true));
    const onLogout = () => setUser(null);
    window.addEventListener('trustmed:logout', onLogout);
    return () => window.removeEventListener('trustmed:logout', onLogout);
  }, []);

  const toast = useCallback((tt) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((l) => [...l.slice(-3), { id, kind: 'info', ...tt }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), tt.ttl || 5500);
  }, []);
  const dismissToast = useCallback((id) => setToasts((l) => l.filter((x) => x.id !== id)), []);

  useEffect(() => {
    if (!user) return undefined;
    const s = io({ auth: { token: tokenStore.get() }, transports: ['websocket', 'polling'] });
    setSocket(s);
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('hello', (h) => { offset.current = h.serverTime - Date.now(); });
    s.on('notification.created', (evt) => {
      const n = evt.payload.notification;
      setUnread((u) => u + 1);
      if (n.kind !== 'dose') toast({ title: n.title, body: n.body, kind: n.kind });
    });
    api('/notifications').then((d) => setUnread(d.unread)).catch(() => {});
    return () => { s.disconnect(); setSocket(null); setConnected(false); };
  }, [user?.id, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (email, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { email, password } });
    tokenStore.set(d.token);
    if (!prefs.get('lang')) setLangState(d.user.language || 'en');
    setUser(d.user);
    return d.user;
  }, []);
  const register = useCallback(async (body) => {
    const d = await api('/auth/register', { method: 'POST', body: { ...body, language: lang } });
    tokenStore.set(d.token);
    setUser(d.user);
    return d.user;
  }, [lang]);
  const logout = useCallback(() => { tokenStore.clear(); setUser(null); setGuideOpen(false); }, []);

  const setLang = useCallback((l) => {
    setLangState(l);
    prefs.set('lang', l);
    if (user) api('/auth/me', { method: 'PATCH', body: { language: l } }).catch(() => {});
  }, [user]);
  const t = useCallback((key, fallback) => translate(lang, key, fallback), [lang]);

  const value = useMemo(() => ({
    user, ready, socket, connected, login, register, logout, toasts, toast, dismissToast, unread, setUnread, lang, setLang, t,
    serverNow, guideOpen, setGuideOpen, guideActions,
  }), [user, ready, socket, connected, login, register, logout, toasts, toast, dismissToast, unread, lang, setLang, t, serverNow, guideOpen]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

// Subscribe to realtime events: useLive('dose.due', (payload, envelope, name) => ...)
export function useLive(events, handler) {
  const { socket } = useSession();
  const ref = useRef(handler);
  ref.current = handler;
  const key = Array.isArray(events) ? events.join('|') : events;
  useEffect(() => {
    if (!socket) return undefined;
    const fns = key.split('|').map((name) => {
      const fn = (evt) => ref.current(evt?.payload ?? evt, evt, name);
      socket.on(name, fn);
      return [name, fn];
    });
    return () => fns.forEach(([n, f]) => socket.off(n, f));
  }, [socket, key]);
}

// const { data, loading, error, reload } = useApi('/path')
export function useApi(path) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState(null);
  const reload = useCallback(async () => {
    if (!path) return null;
    try {
      const d = await api(path);
      setData(d); setError(null);
      return d;
    } catch (e) { setError(e.message); return null; } finally { setLoading(false); }
  }, [path]);
  useEffect(() => { setLoading(!!path); reload(); }, [reload]);
  return { data, setData, loading, error, reload };
}

// Dashboards register what the Guide's "Try it" buttons should do.
export function useGuideActions(actions) {
  const { guideActions } = useSession();
  useEffect(() => { guideActions.current = actions; return () => { guideActions.current = {}; }; });
}
