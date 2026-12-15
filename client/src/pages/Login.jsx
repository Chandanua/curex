import { useEffect, useState } from 'react';
import { Pill, Stethoscope, Store, Activity, ScanLine, ShieldCheck, Languages, ArrowRight, LoaderCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { LANGS } from '../lib/i18n.js';
import { Logo } from '../components/TopBar.jsx';
import { Button, Field, Notice, TONES, cx, Segmented } from '../components/kit.jsx';

const ROLE_CARDS = {
  patient: { icon: Pill, tone: 'violet', key: 'role.patient', fb: 'Patient' },
  doctor: { icon: Stethoscope, tone: 'sky', key: 'role.doctor', fb: 'Doctor' },
  pharmacy: { icon: Store, tone: 'teal', key: 'role.pharmacy', fb: 'Pharmacy' },
  admin: { icon: Activity, tone: 'orange', key: 'role.admin', fb: 'Admin' },
};

export default function Login() {
  const { login, register, t, lang, setLang } = useSession();
  const [accounts, setAccounts] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState(null); // null | 'signin' | 'register'
  const [f, setF] = useState({ name: '', email: '', password: '', city: '' });

  useEffect(() => { api('/auth/demo-accounts').then((d) => setAccounts(d.accounts)).catch(() => setError('Cannot reach the server. Is it running?')); }, []);

  const go = async (key, fn) => {
    setBusy(key); setError('');
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(null); }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3"><Logo size={46} /><div className="text-2xl font-extrabold tracking-tight text-slate-800">TRUST<span className="text-violet-600">MED</span></div></div>
        <div className="flex items-center gap-2 text-slate-500"><Languages size={18} />
          <Segmented size="sm" value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l.id, label: l.short }))} />
        </div>
      </div>

      <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-800"><ShieldCheck size={15} />{t('login.badge', 'No source, no claim')}</p>
          <h1 className="text-4xl font-extrabold leading-tight text-slate-900 md:text-5xl">{t('login.h1a', 'Photograph a medicine.')}<br /><span className="bg-gradient-to-r from-violet-600 via-fuchsia-500 to-teal-500 bg-clip-text text-transparent">{t('login.h1b', 'Know what it is and whether to trust it.')}</span></h1>
          <p className="mt-4 max-w-lg text-lg text-slate-600">{t('login.sub', 'Making affordable medicines understandable and trustworthy: evidence, cheaper equivalents, a doctor’s review, and dose reminders in English, Kannada and Hindi.')}</p>
          <div className="mt-6 grid max-w-lg grid-cols-3 gap-3 text-center">
            {[['violet', ScanLine, t('login.f1', 'Scan a pack')], ['emerald', ShieldCheck, t('login.f2', 'See the evidence')], ['orange', Pill, t('login.f3', 'Never miss a dose')]].map(([tone, Icon, label]) => (
              <div key={label} className={cx('rounded-2xl bg-gradient-to-br p-4', TONES[tone].tile)}>
                <Icon className={cx('mx-auto', TONES[tone].text)} size={26} /><p className="mt-1.5 text-sm font-bold text-slate-700">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-xl font-extrabold text-slate-800">{t('login.who', 'Who is using TRUSTMED?')}</h2>
          <p className="mb-4 text-sm text-slate-500">{t('login.one', 'Tap a card to try the demo with one click.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {accounts.map((a) => {
              const c = ROLE_CARDS[a.role];
              const Icon = c.icon;
              return (
                <button key={a.email} disabled={!!busy} onClick={() => go(a.email, () => login(a.email, 'demo123'))}
                  className={cx('group flex items-center gap-3 rounded-2xl bg-gradient-to-br p-4 text-left ring-1 ring-white transition hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-60', TONES[c.tone].tile)}>
                  <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white', TONES[c.tone].chip)}>
                    {busy === a.email ? <LoaderCircle className="animate-spin" size={22} /> : <Icon size={24} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-extrabold text-slate-800">{t(c.key, c.fb)}</span>
                    <span className="block truncate text-[13px] font-semibold text-slate-600">{a.name}</span>
                    <span className="block truncate text-xs text-slate-500">{a.hint}</span>
                  </span>
                  <ArrowRight size={18} className="text-slate-400 transition group-hover:translate-x-1" />
                </button>
              );
            })}
          </div>

          {error && <Notice tone="rose" className="mt-4">{error}</Notice>}

          <div className="mt-5 border-t border-slate-100 pt-4">
            {!mode && (
              <div className="flex flex-wrap gap-2">
                <Button variant="soft" size="sm" onClick={() => setMode('signin')}>{t('login.signin', 'Sign in with email')}</Button>
                <Button variant="ghost" size="sm" onClick={() => setMode('register')}>{t('login.register', 'Create a patient account')}</Button>
              </div>
            )}
            {mode && (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); go('form', () => (mode === 'signin' ? login(f.email, f.password) : register(f))); }}>
                <Segmented size="sm" value={mode} onChange={setMode} options={[{ value: 'signin', label: t('login.signin', 'Sign in with email') }, { value: 'register', label: t('login.register', 'Create a patient account') }]} />
                {mode === 'register' && <Field label={t('login.name', 'Your name')}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>}
                <Field label="Email"><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
                <Field label={t('login.password', 'Password')}><input type="password" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={6} /></Field>
                {mode === 'register' && <Field label={t('login.city', 'Town or city')}><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>}
                <Button type="submit" loading={busy === 'form'}>{mode === 'signin' ? t('login.signinBtn', 'Sign in') : t('login.registerBtn', 'Create account')}</Button>
              </form>
            )}
          </div>
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">{t('login.foot', 'Prototype with fictional demo data. TRUSTMED explains and compares; it never prescribes or replaces a doctor.')}</p>
    </div>
  );
}
