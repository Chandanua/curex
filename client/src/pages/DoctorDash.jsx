import { useCallback, useEffect, useState } from 'react';
import { Coins, Inbox, CheckCheck, Trophy, ThumbsUp, ThumbsDown, MessageCircleQuestion, Gift, Star, ChevronRight, Send, Medal } from 'lucide-react';
import { api, imageSrc } from '../lib/api.js';
import { useSession, useLive } from '../lib/session.jsx';
import { timeAgo, inr } from '../lib/format.js';
import { Panel, Stat, Badge, Button, Segmented, Empty, Bar, Drawer, Notice, Spinner, Field, CHECK_TONE, TONES, cx } from '../components/kit.jsx';
import ComparisonTable from '../components/ComparisonTable.jsx';
import { ScheduleFields } from '../components/PlanBuilder.jsx';

const OUT = { approved: ['emerald', ThumbsUp, 'Approve'], rejected: ['rose', ThumbsDown, 'Not recommended'], needs_info: ['amber', MessageCircleQuestion, 'Need more information'] };

function Workspace({ id, onClose, onDecided }) {
  const { toast } = useSession();
  const [r, setR] = useState(null);
  const [outcome, setOutcome] = useState('approved');
  const [notes, setNotes] = useState('');
  const [checked, setChecked] = useState(false);
  const [pharm, setPharm] = useState('');
  const [plan, setPlan] = useState(false);
  const [sch, setSch] = useState({ times: ['08:00', '20:00'], qty: 1, food: '', days: 30 });
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState(null);

  const load = useCallback(async () => {
    if (!id) return;
    const d = await api(`/reviews/${id}`);
    setR(d.review);
    return d.review;
  }, [id]);
  useEffect(() => {
    setR(null); setOutcome('approved'); setNotes(''); setChecked(false); setPharm(''); setPlan(false); setPop(null);
    load().then((rv) => { if (rv?.status === 'pending') api(`/reviews/${id}/claim`, { method: 'POST' }).then(() => { onDecided(); load(); }).catch(() => {}); });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useLive('review.replied', (p) => { if (p.requestId === id) load(); });

  const decided = r && !['pending', 'in_review'].includes(r.status);
  const submit = async () => {
    setBusy(true);
    try {
      const res = await api(`/reviews/${id}/decision`, { method: 'POST', body: { outcome, notes, evidenceChecked: checked, pharmacyId: outcome === 'approved' && pharm ? pharm : null, schedule: outcome === 'approved' && plan ? { ...sch, qty: Number(sch.qty), days: sch.days ? Number(sch.days) : null } : null } });
      setR(res.review);
      const c = res.review.creditsAwarded;
      if (c) { setPop(c.points); toast({ kind: 'credit', title: `+${c.points} credits`, body: c.items?.map((b) => `${b.reason} +${b.points}`).join(' · ') }); }
      onDecided();
    } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };

  const s = r?.scan;
  return (
    <Drawer open={!!id} onClose={onClose} width="max-w-5xl" title={r?.title || 'Review'} subtitle={r ? `${r.patient.name} · ${r.statusLabel}` : ''}>
      {!r ? <Spinner /> : (
        <>
          <Panel n={1} tone="sky" title="Patient and pack" sub={`${r.patient.name}, ${r.patient.meta?.age ? r.patient.meta.age + ' years' : ''} ${r.patient.city || ''}`}>
            <div className="flex flex-wrap gap-5">
              {s?.imageUrl && <img src={imageSrc(s.imageUrl)} alt="Pack" className="h-40 w-56 rounded-xl border border-slate-200 object-cover" />}
              <div className="min-w-[280px] flex-1 space-y-3">
                {r.patient.meta?.conditions?.length > 0 && <div className="flex flex-wrap gap-1.5">{r.patient.meta.conditions.map((c) => <Badge key={c} tone="violet">{c}</Badge>)}</div>}
                {r.thread.map((m, i) => <p key={i} className={cx('rounded-xl px-3 py-2 text-sm', m.from === 'patient' ? 'bg-violet-50' : 'bg-sky-50')}><b>{m.name}:</b> {m.text}</p>)}
                {s && <div className="grid gap-1.5 sm:grid-cols-2">{s.checks.map((c) => <div key={c.id} className={cx('rounded-lg px-2.5 py-1.5 text-[13px] ring-1', TONES[CHECK_TONE[c.status] || 'slate'].soft)}><b>{c.label}:</b> {c.detail}</div>)}</div>}
              </div>
            </div>
          </Panel>

          {r.comparison && <Panel n={2} tone="teal" title="Comparison and evidence" sub="Side by side. Anything not Verified is a gap, not a pass."><ComparisonTable cmp={r.comparison} gate="Clinician review required before any substitution" /></Panel>}

          <Panel n={r.comparison ? 3 : 2} tone="orange" title="Adherence and current medicines">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                {r.adherence?.adherencePct == null ? <p className="text-sm text-slate-500">No dose history yet.</p> : (
                  <>
                    <div className="mb-2 flex items-center gap-2"><Badge tone={r.adherence.adherencePct >= 80 ? 'emerald' : 'amber'}>{r.adherence.adherencePct}% in 7 days</Badge><Badge tone="slate">{r.adherence.taken} taken</Badge><Badge tone={r.adherence.missed ? 'rose' : 'slate'}>{r.adherence.missed} missed</Badge></div>
                    <div className="flex items-end gap-1.5">{r.adherence.daily.map((d) => <div key={d.date} className="flex flex-1 flex-col items-center gap-1"><div className="flex h-14 w-full items-end rounded bg-slate-100"><div className={cx('w-full rounded', d.missed ? 'bg-amber-400' : 'bg-emerald-400')} style={{ height: `${d.taken + d.missed ? Math.max(12, (d.taken / (d.taken + d.missed)) * 100) : 6}%` }} /></div><span className="text-[10px] text-slate-400">{d.label.slice(3)}</span></div>)}</div>
                  </>
                )}
              </div>
              <ul className="space-y-1.5 text-sm">
                {r.plans?.length ? r.plans.map((p) => <li key={p.id} className="rounded-lg bg-slate-50 px-3 py-2"><b>{p.name}</b> <span className="text-slate-500">{p.times.join(', ')} · {p.qty}/dose</span></li>) : <li className="text-slate-500">No active plans.</li>}
              </ul>
            </div>
          </Panel>

          <Panel n={r.comparison ? 4 : 3} tone="violet" title="Your decision" sub="Credits are the same whatever you decide">
            {decided ? (
              <div className="space-y-3">
                <Notice tone={r.status === 'approved' ? 'emerald' : 'amber'}><b>{r.decision?.outcomeLabel}</b> by {r.decision?.doctorName}{r.decision?.notes ? `: ${r.decision.notes}` : ''}</Notice>
                {r.decision?.schedule?.times && <Notice tone="orange">Dose plan sent to the patient: {r.decision.schedule.times.join(', ')}</Notice>}
                {pop != null && <p className="anim-float text-center text-3xl font-extrabold text-amber-500">+{pop} credits</p>}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {Object.entries(OUT).map(([k, [tone, Icon, label]]) => (
                    <button key={k} onClick={() => setOutcome(k)} className={cx('flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-bold transition', outcome === k ? `border-transparent ${TONES[tone].solid}` : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}><Icon size={18} />{label}</button>
                  ))}
                </div>
                <Field label={outcome === 'approved' ? 'Note for the patient (optional, earns +3)' : 'Note for the patient (required)'}><textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-700"><input type="checkbox" className="h-4 w-4 accent-violet-600" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I checked the evidence documents (+2)</label>
                {outcome === 'approved' && (
                  <div className="space-y-4 rounded-xl bg-orange-50/60 p-4">
                    <Field label="Where can the patient buy it? (+2)">
                      <select className="input" value={pharm} onChange={(e) => setPharm(e.target.value)}><option value="">Not specified</option>{r.pharmacies.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.distance_km} km{p.price ? ` · ${inr(p.price.price)}${p.price.inStock ? '' : ' (out of stock)'}` : ''}</option>)}</select>
                    </Field>
                    <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-700"><input type="checkbox" className="h-4 w-4 accent-orange-500" checked={plan} onChange={(e) => setPlan(e.target.checked)} />Set the patient’s dose reminders now</label>
                    {plan && <ScheduleFields value={sch} onChange={setSch} />}
                  </div>
                )}
                <Button size="lg" tone={OUT[outcome][0]} icon={Send} loading={busy} onClick={submit} disabled={outcome !== 'approved' && notes.trim().length < 5}>Submit decision</Button>
              </div>
            )}
          </Panel>
        </>
      )}
    </Drawer>
  );
}

export default function DoctorDash() {
  const { user, toast } = useSession();
  const [reviews, setReviews] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [board, setBoard] = useState([]);
  const [tab, setTab] = useState('waiting');
  const [openId, setOpenId] = useState(null);
  const [credTab, setCredTab] = useState('earn');

  const loadR = useCallback(() => api('/reviews').then((d) => setReviews(d.reviews)).catch(() => {}), []);
  const loadW = useCallback(() => { api('/credits/me').then(setWallet).catch(() => {}); api('/credits/leaderboard').then((d) => setBoard(d.leaderboard)).catch(() => {}); }, []);
  useEffect(() => { loadR(); loadW(); }, [loadR, loadW]);
  useLive(['review.requested', 'review.claimed', 'review.decided', 'review.replied'], loadR);
  useLive('credits.awarded', loadW);
  useLive('review.requested', (p) => toast({ kind: 'review', title: 'New request', body: `${p.patientName}: ${p.item?.title}` }));

  const waiting = (reviews || []).filter((r) => r.status === 'pending' || (r.status === 'in_review' && r.doctor?.id === user.id));
  const done = (reviews || []).filter((r) => !['pending', 'in_review'].includes(r.status));
  const list = tab === 'waiting' ? waiting : done;

  const redeem = async (itemId) => {
    try { await api('/credits/redeem', { method: 'POST', body: { itemId } }); toast({ kind: 'success', title: 'Reward claimed' }); loadW(); } catch (e) { toast({ kind: 'error', title: e.message }); }
  };

  return (
    <main className="mx-auto max-w-[1500px] space-y-5 px-4 py-6 lg:px-6">
      <div><h1 className="text-3xl font-extrabold text-slate-800">{user.name}</h1><p className="text-slate-500">Review requests, advise patients, earn credits.</p></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" icon={Coins} label="Credits" value={wallet?.balance ?? '–'} sub={wallet?.tier?.label} />
        <Stat tone="sky" icon={Inbox} label="Waiting for review" value={waiting.length} sub="live, no refresh needed" onClick={() => setTab('waiting')} />
        <Stat tone="emerald" icon={CheckCheck} label="Reviews completed" value={wallet?.reviews ?? '–'} onClick={() => setTab('done')} />
        <Stat tone="violet" icon={Trophy} label="Leaderboard rank" value={wallet?.rank ? `#${wallet.rank}` : '–'} sub={`of ${board.length} doctors`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Panel n={1} tone="sky" title="Review queue" sub="Open a request to see the pack, evidence and comparison"
          action={<Segmented size="sm" tone="sky" value={tab} onChange={setTab} options={[{ value: 'waiting', label: 'Waiting', count: waiting.length }, { value: 'done', label: 'Done', count: done.length }]} />}>
          {!reviews ? <Spinner /> : list.length === 0 ? <Empty icon={Inbox} title={tab === 'waiting' ? 'Nothing waiting' : 'No completed reviews yet'} hint="New patient requests appear here instantly." /> : (
            <ul className="space-y-2.5">
              {list.map((r) => (
                <li key={r.id}><button onClick={() => setOpenId(r.id)} className="flex w-full items-center gap-4 rounded-xl bg-white p-3.5 text-left ring-1 ring-slate-100 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-sky-300">
                  {r.scan?.imageUrl ? <img src={imageSrc(r.scan.imageUrl)} alt="" className="h-14 w-20 rounded-lg object-cover" /> : <span className="grid h-14 w-20 place-items-center rounded-lg bg-sky-50 text-sky-400"><Inbox /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-slate-800">{r.title}</span>
                    <span className="block truncate text-sm text-slate-500">{r.patient.name} · {timeAgo(r.createdAt)}{r.note ? ` · “${r.note}”` : ''}</span>
                    <span className="mt-1 flex flex-wrap gap-1.5">{r.flags > 0 && <Badge tone="rose">{r.flags} pack alert</Badge>}{r.saving > 0 && <Badge tone="teal">saves {inr(r.saving)} {r.period}</Badge>}<Badge tone={r.verdict === 'attributes_match' ? 'emerald' : 'amber'}>{r.verdict === 'attributes_match' ? 'attributes match' : 'check differences'}</Badge></span>
                  </span>
                  <Badge tone={r.status === 'approved' ? 'emerald' : r.status === 'rejected' ? 'rose' : r.status === 'needs_info' ? 'amber' : 'sky'}>{r.statusLabel}</Badge><ChevronRight className="text-slate-300" />
                </button></li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel n={2} tone="amber" title="My credits" sub={wallet ? `${wallet.tier.label}${wallet.tier.next ? ` · ${wallet.tier.toNext} to ${wallet.tier.next.label}` : ''}` : ''}
            action={<Segmented size="sm" tone="amber" value={credTab} onChange={setCredTab} options={[{ value: 'earn', label: 'Earn' }, { value: 'history', label: 'History' }, { value: 'rewards', label: 'Rewards' }]} />}>
            {!wallet ? <Spinner /> : (
              <>
                <div className="mb-4 flex items-center gap-4"><div className="tabular text-5xl font-extrabold text-amber-500">{wallet.balance}</div><div className="flex-1"><Bar pct={wallet.tier.progress} tone="amber" /><p className="mt-1 text-xs text-slate-500">{wallet.tier.label}</p></div></div>
                {credTab === 'earn' && <ul className="space-y-1.5">{wallet.rules.map((x) => <li key={x.id} className="flex items-center gap-3 rounded-lg bg-amber-50/60 px-3 py-2 text-sm"><Badge tone="amber">+{x.points}</Badge><span className="flex-1 font-semibold text-slate-700">{x.label}</span><span className="text-xs text-slate-500">{x.when}</span></li>)}<li className="pt-1 text-xs text-slate-500">{wallet.integrity}</li></ul>}
                {credTab === 'history' && <ul className="scroll-thin max-h-72 space-y-1.5 overflow-y-auto">{wallet.ledger.slice(0, 20).map((l) => <li key={l.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"><Badge tone={l.points > 0 ? 'emerald' : 'rose'}>{l.points > 0 ? '+' : ''}{l.points}</Badge><span className="flex-1 text-slate-700">{l.reason}</span><span className="text-xs text-slate-400">{timeAgo(l.created_at)}</span></li>)}</ul>}
                {credTab === 'rewards' && <ul className="space-y-2">{wallet.catalog.map((c) => <li key={c.id} className="flex items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-100"><Gift className="text-amber-500" /><span className="min-w-0 flex-1"><b className="block text-slate-800">{c.title}</b><span className="text-xs text-slate-500">{c.note}</span></span><Button size="sm" tone="amber" disabled={wallet.balance < c.cost} onClick={() => redeem(c.id)}>{c.cost}</Button></li>)}</ul>}
              </>
            )}
          </Panel>
          <Panel n={3} tone="violet" title="Leaderboard" sub="Live, updates when anyone earns credits">
            <ol className="space-y-2">
              {board.map((b, i) => (
                <li key={b.doctorId} className={cx('flex items-center gap-3 rounded-xl px-3 py-2.5', b.doctorId === user.id ? 'bg-violet-50 ring-1 ring-violet-200' : 'bg-slate-50')}>
                  <span className={cx('grid h-8 w-8 place-items-center rounded-full text-sm font-extrabold text-white', i === 0 ? 'bg-amber-400' : i === 1 ? 'bg-slate-400' : 'bg-orange-300')}>{i < 3 ? <Medal size={16} /> : i + 1}</span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-slate-800">{b.name}</b><span className="text-xs text-slate-500">{b.specialty} · {b.reviews} reviews</span></span>
                  <span className="tabular font-extrabold text-amber-600">{b.earned}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
      <Workspace id={openId} onClose={() => setOpenId(null)} onDecided={() => { loadR(); loadW(); }} />
    </main>
  );
}
