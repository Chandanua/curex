import { useEffect, useRef, useState } from 'react';
import { Upload, Camera, Search, ScanLine, LoaderCircle, Check, ImageIcon } from 'lucide-react';
import { api, uploadScan } from '../lib/api.js';
import { prepareImage } from '../lib/image.js';
import { useSession, useLive } from '../lib/session.jsx';
import { Button, Notice, Bar, cx } from './kit.jsx';

const STEPS = [
  ['upload', 'scan.s1', 'Photo received'],
  ['ocr', 'scan.s2', 'Reading the text on the pack'],
  ['match', 'scan.s3', 'Finding the medicine'],
  ['evidence', 'scan.s4', 'Checking evidence, batch and licence'],
  ['done', 'scan.s5', 'Report ready'],
];

export default function ScanPanel({ onDone, registerTrigger }) {
  const { t, toast } = useSession();
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [step, setStep] = useState(null);
  const [pct, setPct] = useState(0);
  const [name, setName] = useState('');
  const [samples, setSamples] = useState([]);
  const [error, setError] = useState('');
  const file = useRef(null);
  const cam = useRef(null);

  useEffect(() => { api('/samples').then((d) => setSamples(d.samples)).catch(() => {}); }, []);
  useLive('scan.progress', (p) => { setStep(p.step); setPct(p.pct ?? 0); });

  const finish = (scan) => { setBusy(false); setStep(null); setPct(0); onDone(scan); };
  const fail = (e) => { setBusy(false); setStep(null); setError(e.message); toast({ kind: 'error', title: t('scan.fail', 'Could not read that'), body: e.message }); };

  const sendBlob = async (blob, source = 'upload') => {
    setBusy(true); setError(''); setStep('upload'); setPct(5);
    try { finish((await uploadScan(blob, source)).scan); } catch (e) { fail(e); }
  };
  const sendFile = async (f) => {
    if (!f) return;
    try { await sendBlob(await prepareImage(f)); } catch (e) { fail(e); }
  };
  const sendSample = async (s) => {
    try { await sendBlob(await fetch(s.url).then((r) => r.blob()), 'sample'); } catch (e) { fail(e); }
  };
  const sendName = async () => {
    if (name.trim().length < 2) return;
    setBusy(true); setError('');
    try { finish((await api('/scans/text', { method: 'POST', body: { text: name.trim() } })).scan); setName(''); } catch (e) { fail(e); }
  };

  useEffect(() => { registerTrigger?.({ sample: () => samples[0] && sendSample(samples[0]) }); });

  const current = STEPS.findIndex((s) => s[0] === step);
  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); sendFile(e.dataTransfer.files?.[0]); }}
        className={cx('relative grid place-items-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition',
          drag ? 'border-violet-500 bg-violet-100' : 'border-violet-300 bg-gradient-to-br from-violet-50 to-fuchsia-50')}>
        {!busy ? (
          <div className="flex flex-col items-center gap-3">
            <span className="grid h-16 w-16 place-items-center rounded-2xl bg-violet-600 text-white shadow-lg shadow-violet-200"><ScanLine size={32} /></span>
            <div>
              <p className="text-lg font-extrabold text-slate-800">{t('scan.drop', 'Drop a photo of the medicine here')}</p>
              <p className="text-sm text-slate-500">{t('scan.dropHint', 'A clear photo of the strip or box front. JPG or PNG.')}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="lg" icon={Upload} onClick={() => file.current?.click()}>{t('scan.choose', 'Choose a photo')}</Button>
              <Button size="lg" tone="pink" variant="soft" icon={Camera} onClick={() => cam.current?.click()}>{t('scan.camera', 'Take a photo')}</Button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md space-y-3 py-2 text-left">
            <p className="flex items-center gap-2 text-lg font-extrabold text-violet-700"><LoaderCircle className="animate-spin" size={20} />{t('scan.working', 'Checking your medicine…')}</p>
            <Bar pct={pct} />
            <ul className="space-y-1.5">
              {STEPS.map(([id, key, fb], i) => (
                <li key={id} className={cx('flex items-center gap-2 text-sm', i < current ? 'text-emerald-600' : i === current ? 'font-bold text-violet-700' : 'text-slate-400')}>
                  {i < current ? <Check size={15} /> : i === current ? <LoaderCircle size={15} className="animate-spin" /> : <span className="h-[15px] w-[15px] rounded-full border border-slate-300" />}{t(key, fb)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { sendFile(e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { sendFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {error && <Notice tone="rose">{error}</Notice>}

      <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-slate-400"><span className="h-px flex-1 bg-slate-200" />{t('scan.or', 'or type the name')}<span className="h-px flex-1 bg-slate-200" /></div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); sendName(); }}>
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input !pl-10" placeholder={t('scan.namePh', 'e.g. Pyrexol 500, Metformin 500…')} value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
        </div>
        <Button tone="violet" variant="soft" loading={busy && !step} disabled={busy}>{t('scan.check', 'Check')}</Button>
      </form>

      {samples.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-600"><ImageIcon size={15} />{t('scan.samples', 'No photo handy? Try a sample pack')}</p>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
            {samples.map((s) => (
              <button key={s.id} disabled={busy} onClick={() => sendSample(s)} title={s.generic}
                className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:-translate-y-0.5 hover:border-violet-400 hover:shadow-md disabled:opacity-50">
                <img src={s.url} alt={s.brand} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                <span className="block truncate px-2 py-1.5 text-[12px] font-bold text-slate-700 group-hover:text-violet-700">{s.brand}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
