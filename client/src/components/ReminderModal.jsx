import { useEffect, useRef, useState } from 'react';
import { BellRing, Check, Clock, SkipForward } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession, useLive } from '../lib/session.jsx';
import { beep, desktopNotify } from '../lib/sound.js';
import { Modal, Button } from './kit.jsx';

// The software replacement for the device's buzzer and screen: a pop-up with a sound, on the patient's dashboard.
export default function ReminderModal({ onChanged }) {
  const { t, user, toast } = useSession();
  const [queue, setQueue] = useState([]);
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  const cur = queue[0];

  useLive('dose.due', (d) => {
    if (d.patientId !== user.id) return;
    setQueue((q) => (q.some((x) => x.id === d.id) ? q.map((x) => (x.id === d.id ? d : x)) : [...q, d]));
    desktopNotify(`${t('rem.time', 'Time for')} ${d.medicine}`, `${d.qty} ${d.form}${d.food ? ' · ' + d.food : ''}`);
    onChanged?.();
  });
  useLive(['dose.taken', 'dose.skipped', 'dose.snoozed', 'dose.missed'], (d) => setQueue((q) => q.filter((x) => x.id !== d.id)));

  useEffect(() => {
    clearInterval(timer.current);
    if (!cur) return undefined;
    beep(3);
    timer.current = setInterval(() => beep(2), 12000);
    return () => clearInterval(timer.current);
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (action) => {
    setBusy(true);
    try { await api(`/doses/${cur.id}/act`, { method: 'POST', body: { action } }); setQueue((q) => q.slice(1)); onChanged?.(); }
    catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };

  return (
    <Modal open={!!cur} dismissable={false} width="max-w-md">
      {cur && (
        <div className="text-center">
          <span className="anim-ring mx-auto grid h-20 w-20 place-items-center rounded-full bg-orange-500 text-white shadow-lg shadow-orange-200"><BellRing size={40} /></span>
          <p className="mt-4 text-sm font-bold uppercase tracking-wider text-orange-600">{cur.test ? t('rem.test', 'Test reminder') : t('rem.time', 'Time for your medicine')}</p>
          <h3 className="mt-1 text-3xl font-extrabold text-slate-800">{cur.medicine}</h3>
          <p className="mt-1 text-lg text-slate-600">{cur.qty} {t('dose.tablet', 'tablet')}{cur.qty > 1 ? 's' : ''}{cur.strength ? ` · ${cur.strength}` : ''}{cur.food ? ` · ${cur.food}` : ''}</p>
          {queue.length > 1 && <p className="mt-1 text-sm text-slate-500">+{queue.length - 1} {t('rem.more', 'more waiting')}</p>}
          <div className="mt-6 grid gap-2.5">
            <Button size="lg" tone="emerald" icon={Check} loading={busy} onClick={() => act('taken')}>{t('rem.taken', 'I have taken it')}</Button>
            <div className="grid grid-cols-2 gap-2.5">
              {cur.snoozes < cur.maxSnooze
                ? <Button tone="amber" variant="soft" icon={Clock} disabled={busy} onClick={() => act('snooze')}>{t('rem.snooze', 'Remind me again soon')}</Button>
                : <Button tone="slate" variant="soft" disabled>{t('rem.noSnooze', 'No more snoozes')}</Button>}
              <Button tone="slate" variant="soft" icon={SkipForward} disabled={busy} onClick={() => act('skip')}>{t('rem.skip', 'Skip this dose')}</Button>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-400">{cur.snoozes}/{cur.maxSnooze} {t('rem.snoozeUsed', 'snoozes used')}</p>
        </div>
      )}
    </Modal>
  );
}
