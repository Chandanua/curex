import { useEffect, useRef, useState } from 'react';
import { BookOpen, Bell, LogOut, Wifi, WifiOff, ShieldCheck, Check } from 'lucide-react';
import { useSession, useLive } from '../lib/session.jsx';
import { api } from '../lib/api.js';
import { LANGS } from '../lib/i18n.js';
import { timeAgo } from '../lib/format.js';
import { Badge, cx } from './kit.jsx';

export const ROLE_LOOK = {
  patient: { tone: 'violet', label: 'Patient' },
  doctor: { tone: 'sky', label: 'Doctor' },
  pharmacy: { tone: 'teal', label: 'Pharmacy' },
  admin: { tone: 'orange', label: 'Admin' },
};

export function Logo({ size = 40 }) {
  return (
    <span className="grid place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-teal-400 text-white shadow-md" style={{ width: size, height: size }}>
      <ShieldCheck size={size * 0.58} />
    </span>
  );
}

function Clock() {
  const { serverNow } = useSession();
  const [now, setNow] = useState(serverNow());
  useEffect(() => { const i = setInterval(() => setNow(serverNow()), 1000); return () => clearInterval(i); }, [serverNow]);
  const d = new Date(now);
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
  const date = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  return (
    <div className="hidden text-right leading-tight md:block" title="Live India time, synced from the server (no hardware clock needed)">
      <div className="tabular text-[15px] font-bold text-slate-800">{time}</div>
      <div className="text-[11px] font-medium text-slate-500">{date} · IST</div>
    </div>
  );
}

function Bell_() {
  const { unread, setUnread, t } = useSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const ref = useRef(null);
  const load = () => api('/notifications').then((d) => setItems(d.notifications.slice(0, 12))).catch(() => {});
  useLive('notification.created', () => { if (open) load(); });
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) { load(); if (unread) api('/notifications/read', { method: 'POST', body: {} }).then(() => setUnread(0)).catch(() => {}); }
  };
  return (
    <div ref={ref} className="relative">
      <button onClick={toggle} aria-label={t('top.alerts', 'Alerts')} className="relative grid h-10 w-10 place-items-center rounded-full text-slate-600 hover:bg-violet-50">
        <Bell size={20} />
        {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="anim-pop card absolute right-0 top-12 z-50 w-96 max-w-[90vw] overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3 font-bold text-slate-700">{t('top.alerts', 'Alerts')}</div>
          <div className="scroll-thin max-h-96 overflow-y-auto">
            {items.length === 0 && <p className="p-6 text-center text-sm text-slate-500">{t('top.noAlerts', 'No alerts yet')}</p>}
            {items.map((n) => (
              <div key={n.id} className="border-b border-slate-50 px-4 py-3 last:border-0">
                <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-800">{n.title}</p><span className="shrink-0 text-[11px] text-slate-400">{timeAgo(n.created_at)}</span></div>
                {n.body && <p className="mt-0.5 text-[13px] text-slate-500">{n.body}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TopBar() {
  const { user, logout, connected, lang, setLang, setGuideOpen, t } = useSession();
  const look = ROLE_LOOK[user.role];
  return (
    <header className="sticky top-0 z-30 border-b border-violet-100 bg-white/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 lg:px-6">
        <Logo size={38} />
        <div className="leading-tight">
          <div className="text-lg font-extrabold tracking-tight text-slate-800">TRUST<span className="text-violet-600">MED</span></div>
          <div className="hidden text-[11px] font-medium text-slate-500 lg:block">{t('top.tagline', 'Affordable medicines, made understandable and trustworthy')}</div>
        </div>
        <Badge tone={look.tone} className="ml-1">{t(`role.${user.role}`, look.label)}</Badge>
        <div className="flex-1" />
        <Clock />
        <span className={cx('hidden items-center gap-1 text-xs font-semibold sm:flex', connected ? 'text-emerald-600' : 'text-slate-400')} title={connected ? 'Live updates on' : 'Reconnecting…'}>
          {connected ? <Wifi size={15} /> : <WifiOff size={15} />}{connected ? t('top.live', 'Live') : '…'}
        </span>
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Language">
          {LANGS.map((l) => (
            <button key={l.id} onClick={() => setLang(l.id)} className={cx('rounded-lg px-2.5 py-1 text-[13px] font-bold transition', lang === l.id ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>{l.short}</button>
          ))}
        </div>
        <button onClick={() => setGuideOpen(true)} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-3.5 py-2 text-sm font-bold text-white shadow hover:brightness-105">
          <BookOpen size={17} /><span className="hidden sm:inline">{t('top.guide', 'Guide')}</span>
        </button>
        <Bell_ />
        <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
          <div className="hidden text-right leading-tight lg:block">
            <div className="max-w-40 truncate text-sm font-bold text-slate-800">{user.name}</div>
            <div className="text-[11px] text-slate-500">{user.city || ''}</div>
          </div>
          <button onClick={logout} title={t('top.logout', 'Log out')} className="grid h-10 w-10 place-items-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-rose-600"><LogOut size={19} /></button>
        </div>
      </div>
    </header>
  );
}
