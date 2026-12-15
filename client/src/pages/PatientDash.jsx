import { useCallback, useEffect, useState } from 'react';
import { ScanLine, AlarmClock, Gauge, Stethoscope, Pill, RefreshCw, Trash2, Plus, ChevronRight, X, Send, Package, FileText, Sparkles } from 'lucide-react';
import { api, imageSrc, prefs } from '../lib/api.js';
import { useSession, useLive, useGuideActions } from '../lib/session.jsx';
import { greetingKey, timeAgo, fmtWhen } from '../lib/format.js';
import { Panel, Stat, Badge, Button, Segmented, Empty, Bar, Drawer, Notice, Spinner, CHECK_TONE, TONES, cx } from '../components/kit.jsx';
import ScanPanel from '../components/ScanPanel.jsx';
import DosePanel, { useToday } from '../components/DosePanel.jsx';
import ReportDrawer from '../components/ReportDrawer.jsx';
import PlanBuilder from '../components/PlanBuilder.jsx';
import ReminderModal from '../components/ReminderModal.jsx';

function MyMedicines({ plans, reload, onAdd }) {
  const { t, toast } = useSession();
  const [busy, setBusy] = useState(null);
  const refill = async (p) => {
    setBusy(p.id);
    try {
      const ph = p.pharmacyId || (await api('/pharmacies')).pharmacies.find((x) => x.kind === 'jan_aushadhi')?.id;
      await api('/refills', { method: 'POST', body: { planId: p.id, medicine: p.name, medicineId: p.medicineId, qty: Math.max(10, p.perDay * 30), pharmacyId: ph } });
      toast({ kind: 'success', title: t('med.refillAsked', 'Refill requested') }); reload();
    } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(null); }
  };
  const remove = async (p) => {
    if (!window.confirm(`${t('med.removeAsk', 'Stop reminders for')} ${p.name}?`)) return;
    try { await api(`/plans/${p.id}`, { method: 'DELETE' }); reload(); } catch (e) { toast({ kind: 'error', title: e.message }); }
  };
  if (!plans) return <Spinner />;
  if (!plans.length) return <Empty icon={Pill} title={t('med.none', 'No medicines yet')} hint={t('med.noneHint', 'Medicines you add, or that a doctor sets up for you, appear here.')}><Button tone="teal" icon={Plus} onClick={onAdd}>{t('dose.add', 'Add a medicine')}</Button></Empty>;
  return (
    <ul className="space-y-3">
      {plans.map((p) => {
        const pct = p.stock != null && p.perDay ? Math.min(100, (p.stock / (p.perDay * 30)) * 100) : 0;
        return (
          <li key={p.id} className="rounded-xl bg-white p-3.5 ring-1 ring-slate-100">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-800">{p.name}{p.strength && <span className="font-normal text-slate-500"> · {p.strength}</span>}</p>
                <p className="text-xs text-slate-500"><span className="tabular">{p.times.join(', ')}</span> · {p.qty} {t('dose.tablet', 'tablet')}{p.qty > 1 ? 's' : ''}{p.food ? ` · ${p.food}` : ''}</p>
                {p.doctor && <Badge tone="sky" className="mt-1.5">{t('med.setBy', 'Set by')} {p.doctor.name}</Badge>}
              </div>
              <button onClick={() => remove(p)} className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500" title={t('med.remove', 'Remove')}><Trash2 size={16} /></button>
            </div>
            {p.stock != null && (
              <div className="mt-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">{p.stock} {t('med.left', 'tablets left')}</span><span className={cx('font-semibold', p.low ? 'text-rose-600' : 'text-slate-500')}>{p.daysLeft != null ? `${p.daysLeft} ${t('med.days', 'days')}` : ''}</span></div>
                  <Bar pct={pct} tone={p.low ? 'rose' : 'teal'} />
                </div>
                {p.refill ? <Badge tone="teal" icon={Package}>{t(`refill.${p.refill.status}`, p.refill.status)}</Badge>
                  : <Button size="sm" tone={p.low ? 'rose' : 'teal'} variant={p.low ? 'solid' : 'soft'} icon={RefreshCw} loading={busy === p.id} onClick={() => refill(p)}>{t('med.refill', 'Refill')}</Button>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RequestDrawer({ id, onClose }) {
  const { t, toast } = useSession();
  const [r, setR] = useState(null);
  const [reply, setReply] = useState('');
  const load = useCallback(() => id && api(`/reviews/${id}`).then((d) => setR(d.review)), [id]);
  useEffect(() => { setR(null); load(); }, [load]);
  useLive(['review.decided', 'review.claimed'], load);
  const send = async () => {
    try { await api(`/reviews/${id}/reply`, { method: 'POST', body: { note: reply } }); setReply(''); load(); } catch (e) { toast({ kind: 'error', title: e.message }); }
  };
  return (
    <Drawer open={!!id} onClose={onClose} width="max-w-2xl" title={r?.title || t('req.title', 'Doctor request')} subtitle={r?.statusLabel}>
      {!r ? <Spinner /> : (
        <>
          <Panel n={1} tone="sky" title={t('req.conv', 'Conversation')}>
            <ul className="space-y-3">
              {r.thread.map((m, i) => (
                <li key={i} className={cx('max-w-[85%] rounded-2xl px-4 py-2.5 text-[14px]', m.from === 'patient' ? 'ml-auto bg-violet-100 text-slate-800' : 'bg-sky-100 text-slate-800')}>
                  <p className="mb-0.5 text-xs font-bold opacity-70">{m.name} · {fmtWhen(m.at)}</p>{m.text}
                  {m.outcome && <Badge tone={m.outcome === 'approved' ? 'emerald' : 'amber'} className="ml-2">{m.outcome}</Badge>}
                </li>
              ))}
            </ul>
            {r.status === 'needs_info' && (
              <div className="mt-4 space-y-2"><textarea className="input" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('req.replyPh', 'Write your answer to the doctor')} /><Button tone="sky" icon={Send} onClick={send} disabled={!reply.trim()}>{t('req.reply', 'Send answer')}</Button></div>
            )}
          </Panel>
          {r.decision?.schedule?.times && <Notice tone="emerald">{t('req.planSet', 'The doctor set your reminders')}: {r.decision.schedule.times.join(', ')} · {r.decision.schedule.qty || 1} {t('dose.tablet', 'tablet')}</Notice>}
          {r.decision?.pharmacy && <Notice tone="teal">{t('req.store', 'Suggested store')}: <b>{r.decision.pharmacy.name}</b>, {r.decision.pharmacy.address}</Notice>}
        </>
      )}
    </Drawer>
  );
}

export default function PatientDash() {
  const { user, t, toast } = useSession();
  const { data: today, reload: reloadToday } = useToday();
  const [plans, setPlans] = useState(null);
  const [scans, setScans] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [reportId, setReportId] = useState(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [prefill, setPrefill] = useState(null);
  const [reqId, setReqId] = useState(null);
  const [tab, setTab] = useState('recent');
  const [trigger, setTrigger] = useState({});
  const [banner, setBanner] = useState(!prefs.get(`guide.${user.id}`));

  const loadPlans = useCallback(() => api('/plans').then((d) => setPlans(d.plans)).catch(() => {}), []);
  const loadScans = useCallback(() => api('/scans?limit=20').then((d) => setScans(d.scans)).catch(() => {}), []);
  const loadReviews = useCallback(() => api('/reviews').then((d) => setReviews(d.reviews)).catch(() => {}), []);
  useEffect(() => { loadPlans(); loadScans(); loadReviews(); }, [loadPlans, loadScans, loadReviews]);
  useLive(['plan.updated', 'refill.created', 'refill.updated'], loadPlans);
  useLive(['review.decided', 'review.claimed', 'review.replied', 'review.requested'], loadReviews);

  const reloadAll = () => { reloadToday(); loadPlans(); };
  const openPlan = (pf) => { setPrefill(pf || null); setPlanOpen(true); };

  useGuideActions({
    sample: () => trigger.sample?.(),
    testReminder: () => api('/doses/test', { method: 'POST', body: {} }).catch((e) => toast({ kind: 'error', title: e.message })),
  });

  const open = reviews.filter((r) => ['pending', 'in_review', 'needs_info'].includes(r.status));
  const st = today?.stats;
  const hello = t(greetingKey(), 'Hello');
  const dismiss = () => { prefs.set(`guide.${user.id}`, '1'); setBanner(false); };

  return (
    <main className="mx-auto max-w-[1500px] space-y-5 px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold text-slate-800">{hello}, {user.name.split(' ')[0]} 👋</h1><p className="text-slate-500">{t('home.sub', 'Check a medicine, follow your doses, and ask a doctor, all in one place.')}</p></div>
      </div>
      {banner && (
        <Notice tone="amber" icon={Sparkles}>
          <div className="flex flex-wrap items-center gap-3"><span className="font-semibold">{t('home.new', 'New here? A one-minute guide shows you how everything works.')}</span>
            <GuideButton onOpen={dismiss} /><button onClick={dismiss} className="ml-auto text-sm text-amber-800/70 hover:underline">{t('home.dismiss', 'Not now')}</button></div>
        </Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="violet" icon={ScanLine} label={t('stat.checked', 'Medicines checked')} value={scans.length} sub={scans[0] ? `${t('stat.last', 'last')}: ${scans[0].title}` : t('stat.none', 'none yet')} />
        <Stat tone="orange" icon={AlarmClock} label={t('stat.doses', 'Doses today')} value={today ? `${today.taken}/${today.total}` : '–'} sub={today?.next ? `${t('dose.next', 'Next')}: ${today.next.slot}` : t('stat.nonext', 'nothing pending')} />
        <Stat tone="emerald" icon={Gauge} label={t('stat.adherence', 'Adherence (7 days)')} value={st?.adherencePct != null ? `${st.adherencePct}%` : '–'} sub={st?.streak ? `🔥 ${st.streak} ${t('dose.streak', 'in a row')}` : ' '} />
        <Stat tone="sky" icon={Stethoscope} label={t('stat.requests', 'Doctor requests open')} value={open.length} sub={open[0] ? open[0].title : t('stat.noreq', 'none waiting')} onClick={() => { setTab('requests'); }} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <Panel n={1} tone="violet" title={t('p1.title', 'Check a medicine')} sub={t('p1.sub', 'Photo or name in, full report out')}>
          <ScanPanel onDone={(s) => { loadScans(); setReportId(s.id); }} registerTrigger={setTrigger} />
        </Panel>
        <Panel n={2} tone="orange" title={t('p2.title', 'Today’s doses')} sub={t('p2.sub', 'Pop-up and sound when it is time')}>
          <DosePanel today={today} reload={reloadAll} onAdd={() => openPlan(null)} />
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel n={3} tone="teal" title={t('p3.title', 'My medicines')} sub={t('p3.sub', 'Tablets left and refills')}
          action={<Button size="sm" tone="teal" variant="soft" icon={Plus} onClick={() => openPlan(null)}>{t('dose.add', 'Add a medicine')}</Button>}>
          <MyMedicines plans={plans} reload={reloadAll} onAdd={() => openPlan(null)} />
        </Panel>
        <Panel n={4} tone="sky" title={t('p4.title', 'My history')} sub={t('p4.sub', 'Past checks and doctor requests')}
          action={<Segmented size="sm" tone="sky" value={tab} onChange={setTab} options={[{ value: 'recent', label: t('p4.recent', 'Checks'), count: scans.length }, { value: 'requests', label: t('p4.requests', 'Doctor'), count: reviews.length }]} />}>
          {tab === 'recent' ? (
            scans.length === 0 ? <Empty icon={FileText} title={t('p4.noScans', 'Nothing checked yet')} hint={t('p4.noScansHint', 'Your reports will be saved here.')} /> : (
              <ul className="space-y-2">
                {scans.slice(0, 6).map((s) => (
                  <li key={s.id}><button onClick={() => setReportId(s.id)} className="flex w-full items-center gap-3 rounded-xl bg-white p-2.5 text-left ring-1 ring-slate-100 transition hover:ring-violet-300">
                    {s.imageUrl ? <img src={imageSrc(s.imageUrl)} alt="" className="h-12 w-16 rounded-lg object-cover" /> : <span className="grid h-12 w-16 place-items-center rounded-lg bg-violet-50 text-violet-400"><Pill size={22} /></span>}
                    <span className="min-w-0 flex-1"><span className="block truncate font-bold text-slate-800">{s.title}</span><span className="block truncate text-xs text-slate-500">{s.subtitle} · {timeAgo(s.createdAt)}</span></span>
                    {s.checks.some((c) => c.status === 'bad') && <Badge tone="rose">{t('p4.alert', 'Alert')}</Badge>}
                    <ChevronRight size={18} className="text-slate-300" />
                  </button></li>
                ))}
              </ul>
            )
          ) : reviews.length === 0 ? <Empty icon={Stethoscope} title={t('p4.noReq', 'No doctor requests')} hint={t('p4.noReqHint', 'Open a report and press “Ask a doctor to review”.')} /> : (
            <ul className="space-y-2">
              {reviews.map((r) => (
                <li key={r.id}><button onClick={() => setReqId(r.id)} className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-100 transition hover:ring-sky-300">
                  <span className="min-w-0 flex-1"><span className="block truncate font-bold text-slate-800">{r.title}</span><span className="block truncate text-xs text-slate-500">{r.doctor?.name || t('p4.waiting', 'Waiting for a doctor')} · {timeAgo(r.updatedAt)}</span></span>
                  <Badge tone={r.status === 'approved' ? 'emerald' : r.status === 'rejected' ? 'rose' : r.status === 'needs_info' ? 'amber' : 'sky'}>{r.statusLabel}</Badge><ChevronRight size={18} className="text-slate-300" />
                </button></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <ReportDrawer scanId={reportId} onClose={() => setReportId(null)} onPlan={(pf) => { openPlan(pf); }} onChanged={() => { loadScans(); loadReviews(); }} onOpen={(id) => setReportId(id)} />
      <RequestDrawer id={reqId} onClose={() => setReqId(null)} />
      <PlanBuilder open={planOpen} prefill={prefill} onClose={() => setPlanOpen(false)} onSaved={reloadAll} />
      <ReminderModal onChanged={reloadAll} />
    </main>
  );
}

function GuideButton({ onOpen }) {
  const { setGuideOpen, t } = useSession();
  return <Button size="sm" tone="amber" onClick={() => { setGuideOpen(true); onOpen?.(); }}>{t('top.guide', 'Guide')}</Button>;
}
