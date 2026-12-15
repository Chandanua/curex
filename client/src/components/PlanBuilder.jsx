import { useEffect, useState } from 'react';
import { X, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { Modal, Button, Field, Notice, cx } from './kit.jsx';

export const PRESETS = [['08:00', 'Morning'], ['13:00', 'Noon'], ['20:00', 'Evening'], ['22:00', 'Night']];
export const FOOD = [['', 'Any time'], ['Before food', 'Before food'], ['After food', 'After food'], ['With food', 'With food']];

// Times + tablets + food. Used by the patient (own plan) and re-used by the doctor's decision form.
export function ScheduleFields({ value, onChange }) {
  const { t } = useSession();
  const [custom, setCustom] = useState('');
  const toggle = (tm) => onChange({ ...value, times: value.times.includes(tm) ? value.times.filter((x) => x !== tm) : [...value.times, tm].sort() });
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-sm font-semibold text-slate-700">{t('plan.times', 'Dose times')}</p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map(([tm, l]) => (
            <button key={tm} type="button" onClick={() => toggle(tm)} className={cx('rounded-xl px-3.5 py-2 text-sm font-bold ring-1 transition', value.times.includes(tm) ? 'bg-orange-500 text-white ring-orange-500' : 'bg-white text-slate-600 ring-slate-200 hover:ring-orange-300')}>
              <span className="tabular">{tm}</span> <span className="font-normal opacity-80">{t(`plan.${l.toLowerCase()}`, l)}</span>
            </button>
          ))}
          {value.times.filter((x) => !PRESETS.some((p) => p[0] === x)).map((tm) => (
            <button key={tm} type="button" onClick={() => toggle(tm)} className="flex items-center gap-1 rounded-xl bg-orange-500 px-3.5 py-2 text-sm font-bold text-white"><span className="tabular">{tm}</span><X size={14} /></button>
          ))}
          <span className="flex items-center gap-1">
            <input type="time" className="input !w-auto !py-1.5" value={custom} onChange={(e) => setCustom(e.target.value)} />
            <Button size="sm" variant="soft" tone="orange" icon={Plus} disabled={!custom} onClick={() => { if (!value.times.includes(custom)) toggle(custom); setCustom(''); }}>{t('plan.add', 'Add')}</Button>
          </span>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('plan.qty', 'Tablets per dose')}><input type="number" min={1} max={10} className="input" value={value.qty} onChange={(e) => onChange({ ...value, qty: e.target.value })} /></Field>
        <Field label={t('plan.food', 'Food')}>
          <select className="input" value={value.food || ''} onChange={(e) => onChange({ ...value, food: e.target.value })}>{FOOD.map(([v, l]) => <option key={v} value={v}>{t(`plan.food_${v || 'any'}`, l)}</option>)}</select>
        </Field>
        <Field label={t('plan.days', 'For how many days')} hint={t('plan.daysHint', 'Leave empty for ongoing')}>
          <input type="number" min={1} max={365} className="input" value={value.days || ''} onChange={(e) => onChange({ ...value, days: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

export default function PlanBuilder({ open, onClose, prefill, onSaved }) {
  const { t, toast } = useSession();
  const [f, setF] = useState({ name: '', strength: '', times: ['08:00'], qty: 1, food: '', days: '', stock: '', pharmacyId: '' });
  const [pharm, setPharm] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setF({ name: prefill?.name || '', strength: prefill?.strength || '', times: ['08:00'], qty: 1, food: '', days: '', stock: '', pharmacyId: '', medicineId: prefill?.medicineId || null, form: prefill?.form || 'tablet' });
    api('/pharmacies').then((d) => setPharm(d.pharmacies)).catch(() => {});
  }, [open, prefill]);

  const save = async () => {
    setBusy(true); setError('');
    try {
      await api('/plans', { method: 'POST', body: { ...f, pharmacyId: f.pharmacyId || null, stock: f.stock === '' ? null : Number(f.stock), days: f.days ? Number(f.days) : null, qty: Number(f.qty) } });
      toast({ kind: 'success', title: t('plan.saved', 'Reminders are set') });
      onSaved?.(); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} width="max-w-2xl" title={t('plan.title', 'Add a medicine to my reminders')}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('plan.name', 'Medicine name')}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
          <Field label={t('plan.strength', 'Strength')}><input className="input" value={f.strength} onChange={(e) => setF({ ...f, strength: e.target.value })} placeholder="500 mg" /></Field>
        </div>
        <ScheduleFields value={f} onChange={(v) => setF({ ...f, ...v })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('plan.stock', 'Tablets in hand now')} hint={t('plan.stockHint', 'We ask the pharmacy for a refill when they run low')}>
            <input type="number" min={0} className="input" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} />
          </Field>
          <Field label={t('plan.pharmacy', 'Refill from')}>
            <select className="input" value={f.pharmacyId} onChange={(e) => setF({ ...f, pharmacyId: e.target.value })}>
              <option value="">{t('plan.nearest', 'Nearest Jan Aushadhi store')}</option>
              {pharm.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </div>
        {error && <Notice tone="rose">{error}</Notice>}
        <div className="flex justify-end gap-2 pt-1"><Button variant="ghost" onClick={onClose}>{t('cancel', 'Cancel')}</Button><Button tone="orange" loading={busy} onClick={save} disabled={!f.name.trim() || !f.times.length}>{t('plan.save', 'Save reminders')}</Button></div>
      </div>
    </Modal>
  );
}
