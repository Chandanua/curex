import { useCallback, useEffect, useRef, useState } from 'react';
import { ScanLine, Database, Cpu, Send, Users, Pill, Stethoscope, AlarmClock, Package, Radio, Megaphone, BellRing, ShieldCheck, FileSearch } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession, useLive, useGuideActions } from '../lib/session.jsx';
import { timeAgo } from '../lib/format.js';
import { Panel, Stat, Badge, Button, Bar, Drawer, Field, Segmented, StatusPill, Spinner, TONES, cx } from '../components/kit.jsx';

const LAYERS = [
  ['Input', 'violet', ['scanner-service']],
  ['Data and Evidence', 'emerald', ['catalog-service']],
  ['AI and Comparison', 'pink', ['comparison-service', 'ai-service']],
  ['Output and Review', 'orange', ['review-service', 'credits-service', 'dose-service', 'refill-service', 'notification-service']],
];

function EvidenceDesk({ open, onClose }) {
  const { toast } = useSession();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('unverified');
  const [view, setView] = useState('evidence');
  const [audit, setAudit] = useState([]);
  useEffect(() => { if (open) { api('/admin/evidence').then((d) => setRows(d.evidence)); api('/admin/audit?limit=60').then((d) => setAudit(d.audit)); } }, [open]);
  const set = async (id, status) => { try { await api(`/admin/evidence/${id}`, { method: 'PATCH', body: { status } }); setRows((r) => r.map((x) => (x.id === id ? { ...x, status } : x))); } catch (e) { toast({ kind: 'error', title: e.message }); } };
  const list = (rows || []).filter((r) => filter === 'all' || r.status === filter);
  return (
    <Drawer open={open} onClose={onClose} width="max-w-4xl" title="Evidence desk" subtitle="Change a status and every patient and doctor screen updates live">
      <Segmented value={view} onChange={setView} options={[{ value: 'evidence', label: 'Evidence' }, { value: 'audit', label: 'Audit log' }]} />
      {view === 'evidence' ? (
        <>
          <Segmented size="sm" value={filter} onChange={setFilter} options={['unverified', 'flagged', 'expired', 'unavailable', 'verified', 'all'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} />
          {!rows ? <Spinner /> : (
            <ul className="space-y-2">
              {list.slice(0, 80).map((e) => (
                <li key={e.id} className="card flex flex-wrap items-center gap-3 p-3.5">
                  <div className="min-w-0 flex-1"><b className="block truncate text-slate-800">{e.owner}</b><span className="text-sm text-slate-500">{e.label} · {e.source}{e.reference ? ` · ${e.reference}` : ''}</span></div>
                  <StatusPill status={e.status} />
                  <select className="input !w-auto !py-1.5 text-sm" value={e.status} onChange={(ev) => set(e.id, ev.target.value)}>{['verified', 'unverified', 'unavailable', 'flagged', 'expired'].map((s) => <option key={s}>{s}</option>)}</select>
                </li>
              ))}
              {list.length === 0 && <p className="py-8 text-center text-slate-500">Nothing in this group.</p>}
            </ul>
          )}
        </>
      ) : (
        <ul className="space-y-1.5 text-sm">{audit.map((a) => <li key={a.id} className="flex gap-3 rounded-lg bg-white px-3 py-2 ring-1 ring-slate-100"><span className="w-40 shrink-0 font-semibold text-slate-700">{a.action}</span><span className="flex-1 truncate text-slate-500">{a.actor_type} {a.target_type ? `→ ${a.target_type}` : ''}</span><span className="text-xs text-slate-400">{timeAgo(a.created_at)}</span></li>)}</ul>
      )}
    </Drawer>
  );
}

export default function AdminDash() {
  const { toast } = useSession();
  const [o, setO] = useState(null);
  const [feed, setFeed] = useState([]);
  const [lit, setLit] = useState({});
  const [counts, setCounts] = useState({});
  const [deskOpen, setDeskOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [bc, setBc] = useState({ title: '', body: '', role: 'all' });
  const [target, setTarget] = useState('');
  const timers = useRef({});
  const testRef = useRef(null);

  const load = useCallback(() => api('/admin/overview').then((d) => { setO(d); setFeed(d.recentEvents); setCounts(d.eventCounts); }).catch(() => {}), []);
  useEffect(() => { load(); api('/admin/users').then((d) => { const p = d.users.filter((u) => u.role === 'patient'); setUsers(p); setTarget(p[0]?.id || ''); }); const iv = setInterval(load, 20000); return () => clearInterval(iv); }, [load]);

  useLive('system.event', (e) => {
    setFeed((f) => [e, ...f].slice(0, 60));
    setCounts((c) => ({ ...c, [e.type]: (c[e.type] || 0) + 1 }));
    setLit((l) => ({ ...l, [e.source]: Date.now() }));
    clearTimeout(timers.current[e.source]);
    timers.current[e.source] = setTimeout(() => setLit((l) => ({ ...l, [e.source]: 0 })), 1600);
  });

  const svcCount = (id) => Object.entries(counts).filter(([t]) => ({
    'scanner-service': /^scan\./, 'catalog-service': /^(price|evidence)\./, 'comparison-service': /^comparison\./, 'ai-service': /^ai\./,
    'review-service': /^review\./, 'credits-service': /^credits\./, 'dose-service': /^(dose|plan|adherence)\./, 'refill-service': /^refill\./, 'notification-service': /^(notification|admin)\./,
  }[id]).test(t)).reduce((s, [, n]) => s + n, 0);

  const broadcast = async () => { try { const r = await api('/admin/broadcast', { method: 'POST', body: bc }); toast({ kind: 'success', title: `Sent to ${r.recipients} people` }); setBc({ ...bc, title: '', body: '' }); } catch (e) { toast({ kind: 'error', title: e.message }); } };
  const ring = async () => { try { await api('/admin/test-dose', { method: 'POST', body: { patientId: target } }); toast({ kind: 'success', title: 'Reminder sent to the patient’s dashboard' }); } catch (e) { toast({ kind: 'error', title: e.message }); } };
  useGuideActions({ testDose: () => { testRef.current?.scrollIntoView({ behavior: 'smooth' }); ring(); }, evidence: () => setDeskOpen(true) });

  const c = o?.counts;
  return (
    <main className="mx-auto max-w-[1500px] space-y-5 px-4 py-6 lg:px-6">
      <div><h1 className="text-3xl font-extrabold text-slate-800">System monitor</h1><p className="text-slate-500">Every service, live. {o && `${o.clients.total} screen(s) connected · AI: ${o.ai.gemini ? o.ai.model : 'offline explainer'} · Photo reader: ${o.vision ? 'AI vision + OCR' : o.ocr}`}</p></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat tone="violet" icon={Users} label="People" value={c ? Object.values(c.users).reduce((a, b) => a + b, 0) : '–'} sub={c ? `${c.users.patient || 0} patients · ${c.users.doctor || 0} doctors` : ''} />
        <Stat tone="emerald" icon={ScanLine} label="Medicine checks" value={c?.scansTotal ?? '–'} sub={`${c?.scans24h ?? 0} in 24 h`} />
        <Stat tone="sky" icon={Stethoscope} label="Doctor requests" value={c?.reviewsTotal ?? '–'} sub={`${c?.reviewsPending ?? 0} waiting`} />
        <Stat tone="orange" icon={AlarmClock} label="Doses taken (24 h)" value={c?.dosesTaken24h ?? '–'} sub={`${c?.dosesMissed24h ?? 0} missed`} />
        <Stat tone="teal" icon={Package} label="Open refills" value={c?.refillsOpen ?? '–'} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Panel n={1} tone="violet" title="Live pipeline" sub="Four layers from the project plan. A service lights up when it handles something.">
          <div className="grid items-start gap-3 md:grid-cols-4">
            {LAYERS.map(([name, tone, ids], i) => (
              <div key={name} className={cx('rounded-2xl bg-gradient-to-b p-3', TONES[tone].tile)}>
                <p className={cx('mb-2 text-xs font-extrabold uppercase tracking-wide', TONES[tone].text)}>{i + 1}. {name}</p>
                <div className="space-y-2">
                  {ids.map((id) => {
                    const meta = o?.services.find((s) => s.id === id);
                    return (
                      <div key={id} className={cx('rounded-xl bg-white p-2.5 ring-1 ring-white transition', lit[id] && 'anim-flash ring-violet-300')}>
                        <div className="flex items-center gap-2"><span className={cx('h-2.5 w-2.5 rounded-full', lit[id] ? 'bg-emerald-500' : 'bg-slate-300')} /><b className="text-sm text-slate-800">{meta?.label || id}</b><span className="ml-auto tabular text-xs font-bold text-slate-500">{svcCount(id)}</span></div>
                        <p className="mt-0.5 text-[11px] text-slate-500">{meta?.hint}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel n={2} tone="emerald" title="Project targets" sub="From the presentation" >
          {!o ? <Spinner /> : (
            <div className="space-y-5">
              {o.targets.map((t) => (
                <div key={t.id}>
                  <div className="mb-1 flex items-center justify-between"><b className="text-sm text-slate-700">{t.label}</b><Badge tone={t.ok ? 'emerald' : 'amber'}>{t.value}{t.unit} / {t.target}{t.unit}</Badge></div>
                  <Bar pct={(t.value / t.target) * 100} tone={t.ok ? 'emerald' : 'amber'} />
                  {t.note && <p className="mt-1 text-xs text-slate-500">{t.note}</p>}
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2 text-center">{Object.entries(c.evidence).map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-2"><div className="tabular text-lg font-extrabold text-slate-800">{v}</div><StatusPill status={k} /></div>)}</div>
              <Button tone="emerald" variant="soft" icon={FileSearch} className="w-full" onClick={() => setDeskOpen(true)}>Open the evidence desk</Button>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Panel n={3} tone="sky" title="Live event feed" sub="The same stream that powers every dashboard">
          <ul className="scroll-thin max-h-[420px] space-y-1.5 overflow-y-auto">
            {feed.length === 0 && <p className="py-8 text-center text-slate-400">Waiting for activity… try a scan as a patient.</p>}
            {feed.map((e) => (
              <li key={e.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"><Badge tone="slate" className="w-40 shrink-0 justify-center font-mono !text-[11px]">{e.type}</Badge><span className="min-w-0 flex-1 truncate text-slate-700">{e.summary}</span><span className="text-xs text-slate-400">{e.source?.replace('-service', '')} · {timeAgo(e.at)}</span></li>
            ))}
          </ul>
        </Panel>
        <div ref={testRef}>
          <Panel n={4} tone="orange" title="Trigger requests" sub="Show live communication between services">
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="flex items-center gap-2 font-bold text-slate-700"><BellRing size={17} className="text-orange-500" />Ring a test dose reminder</p>
                <div className="flex gap-2"><select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><Button tone="orange" onClick={ring}>Ring</Button></div>
                <p className="text-xs text-slate-500">Open the patient dashboard in another window to watch the pop-up and sound.</p>
              </div>
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <p className="flex items-center gap-2 font-bold text-slate-700"><Megaphone size={17} className="text-violet-500" />Send an alert</p>
                <input className="input" placeholder="Title" value={bc.title} onChange={(e) => setBc({ ...bc, title: e.target.value })} />
                <input className="input" placeholder="Message (optional)" value={bc.body} onChange={(e) => setBc({ ...bc, body: e.target.value })} />
                <div className="flex gap-2"><select className="input" value={bc.role} onChange={(e) => setBc({ ...bc, role: e.target.value })}>{['all', 'patient', 'doctor', 'pharmacy'].map((r) => <option key={r}>{r}</option>)}</select><Button icon={Send} onClick={broadcast} disabled={bc.title.trim().length < 3}>Send</Button></div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
      <EvidenceDesk open={deskOpen} onClose={() => setDeskOpen(false)} />
    </main>
  );
}
