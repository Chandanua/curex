import { useCallback, useEffect, useState } from 'react';
import { Check, AlarmClock, BellRing, Plus, Clock, Utensils, Bell } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession, useLive } from '../lib/session.jsx';
import { notifyState, askNotify } from '../lib/sound.js';
import { fmtTime } from '../lib/format.js';
import { Button, Ring, Badge, Empty, Spinner, TONES, cx } from './kit.jsx';

const DOSE_LOOK = {
  taken: ['emerald', 'dose.taken', 'Taken'], missed: ['rose', 'dose.missed', 'Missed'], skipped: ['slate', 'dose.skipped', 'Skipped'],
  due: ['orange', 'dose.due', 'Time now'], snoozed: ['amber', 'dose.snoozed', 'Snoozed'], pending: ['sky', 'dose.pending', 'Later'],
};

export function useToday() {
  const [data, setData] = useState(null);
  const reload = useCallback(() => api('/doses/today').then(setData).catch(() => {}), []);
  useEffect(() => { reload(); }, [reload]);
  useLive(['dose.due', 'dose.taken', 'dose.snoozed', 'dose.skipped', 'dose.missed', 'plan.updated', 'adherence.updated'], reload);
  return { data, reload };
}

export default function DosePanel({ today, reload, onAdd }) {
  const { t, toast } = useSession();
  const [busy, setBusy] = useState(null);
  const [perm, setPerm] = useState(notifyState());
  const act = async (id, action) => {
    setBusy(id + action);
    try { await api(`/doses/${id}/act`, { method: 'POST', body: { action } }); await reload(); } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(null); }
  };
  const test = async () => {
    try { await api('/doses/test', { method: 'POST', body: {} }); } catch (e) { toast({ kind: 'error', title: e.message }); }
  };
  if (!today) return <Spinner />;
  const real = today.doses.filter((d) => !d.test);
  const pct = today.total ? today.taken / today.total : 0;
  const st = today.stats;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-5 rounded-2xl bg-gradient-to-r from-orange-50 to-amber-50 p-4">
        <Ring pct={pct} size={92} tone="orange"><div><div className="tabular text-xl font-extrabold text-slate-800">{today.taken}/{today.total}</div><div className="text-[10px] font-semibold uppercase text-slate-500">{t('dose.today', 'today')}</div></div></Ring>
        <div className="min-w-0 flex-1 space-y-1.5">
          {today.next ? (
            <p className="text-[15px] text-slate-700">{t('dose.next', 'Next')}: <b>{today.next.medicine}</b><br /><span className="text-sm text-slate-500">{today.next.slot} · {today.next.qty} {t('dose.tablet', 'tablet')}{today.next.qty > 1 ? 's' : ''}{today.next.food ? ` · ${today.next.food}` : ''}</span></p>
          ) : <p className="text-[15px] font-semibold text-emerald-700">{today.total ? t('dose.allDone', 'All of today’s doses are done. Well done!') : t('dose.none', 'No doses planned today.')}</p>}
          {st && st.adherencePct != null && <div className="flex flex-wrap gap-1.5"><Badge tone={st.adherencePct >= 80 ? 'emerald' : 'amber'}>{st.adherencePct}% {t('dose.week', 'this week')}</Badge>{st.streak > 0 && <Badge tone="orange">🔥 {st.streak} {t('dose.streak', 'in a row')}</Badge>}</div>}
        </div>
      </div>

      {st?.daily && (
        <div className="flex items-end gap-1.5" aria-label="Last 7 days">
          {st.daily.map((d) => {
            const tot = d.taken + d.missed; const h = tot ? Math.max(14, (d.taken / tot) * 100) : 8;
            return (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`${d.date}: ${d.taken} taken, ${d.missed} missed`}>
                <div className="flex h-12 w-full items-end rounded-md bg-slate-100"><div className={cx('w-full rounded-md', d.missed ? 'bg-amber-400' : tot ? 'bg-emerald-400' : 'bg-slate-200')} style={{ height: `${h}%` }} /></div>
                <span className="text-[10px] text-slate-400">{d.label.slice(3)}</span>
              </div>
            );
          })}
        </div>
      )}

      {real.length === 0 ? (
        <Empty icon={AlarmClock} title={t('dose.noneTitle', 'No reminders yet')} hint={t('dose.noneHint', 'Add a medicine to get a pop-up and sound when it is time.')}>
          <Button tone="orange" icon={Plus} onClick={onAdd}>{t('dose.add', 'Add a medicine')}</Button>
        </Empty>
      ) : (
        <ul className="space-y-2">
          {today.doses.map((d) => {
            const [tone, k, fb] = DOSE_LOOK[d.status];
            const actionable = d.status === 'due' || d.status === 'snoozed';
            return (
              <li key={d.id} className={cx('flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1', actionable ? 'bg-orange-50 ring-orange-300' : 'bg-white ring-slate-100')}>
                <span className={cx('grid h-10 w-14 shrink-0 place-items-center rounded-lg text-sm font-extrabold text-white tabular', TONES[tone].chip)}>{d.test ? t('dose.test', 'TEST') : d.slot}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-slate-800">{d.medicine}{d.strength ? <span className="font-normal text-slate-500"> · {d.strength}</span> : null}</p>
                  <p className="flex items-center gap-2 text-xs text-slate-500"><span>{d.qty} {t('dose.tablet', 'tablet')}{d.qty > 1 ? 's' : ''}</span>{d.food && <span className="flex items-center gap-0.5"><Utensils size={11} />{d.food}</span>}{d.status === 'taken' && d.actedAt && <span className="flex items-center gap-0.5"><Check size={11} />{fmtTime(d.actedAt)}</span>}</p>
                </div>
                {actionable ? (
                  <div className="flex gap-1.5">
                    <Button size="sm" tone="emerald" icon={Check} loading={busy === d.id + 'taken'} onClick={() => act(d.id, 'taken')}>{t('dose.takenBtn', 'Taken')}</Button>
                    {d.snoozes < d.maxSnooze && <Button size="sm" tone="amber" variant="soft" icon={Clock} onClick={() => act(d.id, 'snooze')}>{t('dose.snoozeBtn', 'Snooze')}</Button>}
                  </div>
                ) : <Badge tone={tone}>{t(k, fb)}</Badge>}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <Button size="sm" tone="orange" variant="soft" icon={Plus} onClick={onAdd}>{t('dose.add', 'Add a medicine')}</Button>
        <Button size="sm" tone="slate" variant="soft" icon={BellRing} onClick={test}>{t('dose.testBtn', 'Ring a test reminder')}</Button>
        {perm === 'default' && <Button size="sm" tone="violet" variant="soft" icon={Bell} onClick={async () => setPerm(await askNotify())}>{t('dose.allow', 'Allow desktop alerts')}</Button>}
      </div>
    </div>
  );
}
