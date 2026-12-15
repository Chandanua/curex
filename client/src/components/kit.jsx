import { useEffect } from 'react';
import { X, LoaderCircle, Check, TriangleAlert, Info, CircleHelp, Ban, ShieldCheck, Hourglass, Flag } from 'lucide-react';
import { useSession } from '../lib/session.jsx';

export const cx = (...a) => a.filter(Boolean).join(' ');

// One colour family per meaning, so people learn it once and see it everywhere.
export const TONES = {
  violet: { soft: 'bg-violet-50 text-violet-700 ring-violet-200', solid: 'bg-violet-600 text-white hover:bg-violet-700', tile: 'from-violet-100 to-fuchsia-50', chip: 'bg-violet-600', text: 'text-violet-700', bar: 'bg-violet-500', ring: '#7c3aed' },
  emerald: { soft: 'bg-emerald-50 text-emerald-700 ring-emerald-200', solid: 'bg-emerald-600 text-white hover:bg-emerald-700', tile: 'from-emerald-100 to-lime-50', chip: 'bg-emerald-600', text: 'text-emerald-700', bar: 'bg-emerald-500', ring: '#059669' },
  amber: { soft: 'bg-amber-50 text-amber-800 ring-amber-200', solid: 'bg-amber-500 text-white hover:bg-amber-600', tile: 'from-amber-100 to-yellow-50', chip: 'bg-amber-500', text: 'text-amber-700', bar: 'bg-amber-400', ring: '#f59e0b' },
  rose: { soft: 'bg-rose-50 text-rose-700 ring-rose-200', solid: 'bg-rose-600 text-white hover:bg-rose-700', tile: 'from-rose-100 to-orange-50', chip: 'bg-rose-600', text: 'text-rose-700', bar: 'bg-rose-500', ring: '#e11d48' },
  sky: { soft: 'bg-sky-50 text-sky-700 ring-sky-200', solid: 'bg-sky-600 text-white hover:bg-sky-700', tile: 'from-sky-100 to-cyan-50', chip: 'bg-sky-600', text: 'text-sky-700', bar: 'bg-sky-500', ring: '#0284c7' },
  teal: { soft: 'bg-teal-50 text-teal-700 ring-teal-200', solid: 'bg-teal-600 text-white hover:bg-teal-700', tile: 'from-teal-100 to-emerald-50', chip: 'bg-teal-600', text: 'text-teal-700', bar: 'bg-teal-500', ring: '#0d9488' },
  pink: { soft: 'bg-pink-50 text-pink-700 ring-pink-200', solid: 'bg-pink-600 text-white hover:bg-pink-700', tile: 'from-pink-100 to-rose-50', chip: 'bg-pink-600', text: 'text-pink-700', bar: 'bg-pink-500', ring: '#db2777' },
  orange: { soft: 'bg-orange-50 text-orange-700 ring-orange-200', solid: 'bg-orange-500 text-white hover:bg-orange-600', tile: 'from-orange-100 to-amber-50', chip: 'bg-orange-500', text: 'text-orange-700', bar: 'bg-orange-400', ring: '#f97316' },
  slate: { soft: 'bg-slate-100 text-slate-600 ring-slate-200', solid: 'bg-slate-700 text-white hover:bg-slate-800', tile: 'from-slate-100 to-slate-50', chip: 'bg-slate-500', text: 'text-slate-600', bar: 'bg-slate-400', ring: '#64748b' },
};

export function Button({ tone = 'violet', variant = 'solid', size = 'md', icon: Icon, loading, className, children, ...p }) {
  const tn = TONES[tone];
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = { sm: 'px-3 py-1.5 text-[13px]', md: 'px-4 py-2.5 text-sm', lg: 'px-5 py-3 text-base' };
  const look = variant === 'solid' ? tn.solid : variant === 'soft' ? `${tn.soft} ring-1 hover:brightness-95` : 'text-slate-600 hover:bg-slate-100';
  return (
    <button type="button" {...p} disabled={p.disabled || loading} className={cx(base, sizes[size], look, className)}>
      {loading ? <LoaderCircle size={16} className="animate-spin" /> : Icon ? <Icon size={size === 'sm' ? 15 : 17} /> : null}
      {children}
    </button>
  );
}

export function Badge({ tone = 'slate', icon: Icon, children, className }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1', TONES[tone].soft, className)}>
      {Icon && <Icon size={12} />}{children}
    </span>
  );
}

// Evidence status: the PPT's three labels (plus flagged / expired for known problems).
export const STATUS = {
  verified: { tone: 'emerald', icon: ShieldCheck, key: 'status.verified', fb: 'Verified' },
  unverified: { tone: 'amber', icon: CircleHelp, key: 'status.unverified', fb: 'Unverified' },
  unavailable: { tone: 'slate', icon: Ban, key: 'status.unavailable', fb: 'Unavailable' },
  expired: { tone: 'rose', icon: Hourglass, key: 'status.expired', fb: 'Expired' },
  flagged: { tone: 'rose', icon: Flag, key: 'status.flagged', fb: 'Flagged' },
};
export function StatusPill({ status }) {
  const { t } = useSession();
  const s = STATUS[status] || STATUS.unavailable;
  return <Badge tone={s.tone} icon={s.icon}>{t(s.key, s.fb)}</Badge>;
}

export const CHECK_TONE = { ok: 'emerald', bad: 'rose', warn: 'amber', info: 'sky', unknown: 'slate' };

// A numbered, coloured section card: the building block of every dashboard.
export function Panel({ n, title, sub, tone = 'violet', action, children, className, bodyClass }) {
  const tn = TONES[tone];
  return (
    <section className={cx('card overflow-hidden', className)}>
      <header className={cx('flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r px-5 py-3.5', tn.tile)}>
        {n != null && <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold text-white', tn.chip)}>{n}</span>}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-bold leading-tight text-slate-800">{title}</h2>
          {sub && <p className="truncate text-[13px] text-slate-500">{sub}</p>}
        </div>
        {action}
      </header>
      <div className={cx('p-5', bodyClass)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, tone = 'violet', icon: Icon, onClick }) {
  const tn = TONES[tone];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cx('card flex items-center gap-4 bg-gradient-to-br p-4 text-left', tn.tile, onClick && 'transition hover:-translate-y-0.5 hover:shadow-lg')}>
      {Icon && <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white', tn.chip)}><Icon size={22} /></span>}
      <div className="min-w-0">
        <div className="tabular text-2xl font-extrabold leading-none text-slate-800">{value}</div>
        <div className="mt-1 text-[13px] font-semibold text-slate-600">{label}</div>
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
      </div>
    </Tag>
  );
}

export function Drawer({ open, onClose, title, subtitle, width = 'max-w-4xl', children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-violet-950/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside className={cx('anim-slide relative flex h-full w-full flex-col bg-slate-50 shadow-2xl', width)}>
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-extrabold text-slate-800">{title}</h2>
            {subtitle && <p className="truncate text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </header>
        <div className="scroll-thin flex-1 space-y-5 overflow-y-auto p-6">{children}</div>
        {footer && <footer className="border-t border-slate-200 bg-white px-6 py-3">{footer}</footer>}
      </aside>
    </div>
  );
}

export function Modal({ open, onClose, title, children, width = 'max-w-lg', dismissable = true }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-violet-950/40 backdrop-blur-[2px]" onClick={dismissable ? onClose : undefined} />
      <div className={cx('anim-pop card relative w-full p-6', width)}>
        {title && <h3 className="mb-4 text-xl font-extrabold text-slate-800">{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export function Segmented({ value, onChange, options, size = 'md', tone = 'violet' }) {
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cx('rounded-lg font-semibold transition', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm',
            value === o.value ? `bg-white shadow-sm ${TONES[tone].text}` : 'text-slate-500 hover:text-slate-700')}>
          {o.label}{o.count != null && <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 text-[11px] text-slate-600">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon: Icon, title, hint, children }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 px-6 py-8 text-center">
      {Icon && <span className="grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-400"><Icon size={24} /></span>}
      <p className="font-semibold text-slate-600">{title}</p>
      {hint && <p className="max-w-xs text-sm text-slate-500">{hint}</p>}
      {children}
    </div>
  );
}

export const Spinner = ({ label }) => (
  <div className="flex items-center justify-center gap-2 py-10 text-slate-500"><LoaderCircle className="animate-spin" size={20} />{label}</div>
);

export function Ring({ pct = 0, size = 96, tone = 'emerald', stroke = 10, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TONES[tone].ring} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0, pct)))} style={{ transition: 'stroke-dashoffset .6s ease' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export const Bar = ({ pct, tone = 'violet', className }) => (
  <div className={cx('h-2.5 overflow-hidden rounded-full bg-slate-100', className)}>
    <div className={cx('h-full rounded-full transition-all duration-500', TONES[tone].bar)} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
  </div>
);

export const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="mb-1 block text-sm font-semibold text-slate-700">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);

export const Notice = ({ tone = 'sky', icon, children, className }) => {
  const Icon = icon || (tone === 'rose' || tone === 'amber' ? TriangleAlert : tone === 'emerald' ? Check : Info);
  return (
    <div className={cx('flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-sm ring-1', TONES[tone].soft, className)}>
      <Icon size={17} className="mt-0.5 shrink-0" /><div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};

export function Toasts() {
  const { toasts, dismissToast } = useSession();
  const tone = { review: 'violet', refill: 'teal', missed: 'rose', credit: 'amber', success: 'emerald', error: 'rose', alert: 'orange', info: 'sky' };
  return (
    <div className="pointer-events-none fixed right-4 top-20 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((x) => (
        <div key={x.id} className={cx('anim-slide pointer-events-auto card flex items-start gap-3 p-3.5 ring-1', TONES[tone[x.kind] || 'sky'].soft)}>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{x.title}</p>
            {x.body && <p className="mt-0.5 text-[13px] opacity-90">{x.body}</p>}
          </div>
          <button onClick={() => dismissToast(x.id)} className="opacity-60 hover:opacity-100"><X size={15} /></button>
        </div>
      ))}
    </div>
  );
}
