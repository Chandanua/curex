import { useCallback, useEffect, useState } from 'react';
import { Volume2, VolumeX, Send, Download, AlarmClock, Check, Minus, Plus, ChevronDown, Factory, CircleHelp, Store, MapPin, Clock, Sparkles } from 'lucide-react';
import { api, imageSrc } from '../lib/api.js';
import { useSession, useLive } from '../lib/session.jsx';
import { speak, stopSpeaking, speechSupported } from '../lib/speech.js';
import { LANGS } from '../lib/i18n.js';
import { downloadReportPdf } from '../lib/pdf.js';
import { inr, timeAgo } from '../lib/format.js';
import { Drawer, Panel, Badge, Button, StatusPill, Segmented, Notice, Spinner, Bar, CHECK_TONE, TONES, cx } from './kit.jsx';
import ComparisonTable from './ComparisonTable.jsx';

const LEVEL = {
  product: ['emerald', 'report.lvProduct', 'Recognised'],
  molecule: ['amber', 'report.lvMolecule', 'Medicine recognised, brand not in our database'],
  none: ['rose', 'report.lvNone', 'Not recognised'],
};

export default function ReportDrawer({ scanId, onClose, onPlan, onChanged, onOpen }) {
  const { t, lang, setLang, toast } = useSession();
  const [rep, setRep] = useState(null);
  const [alt, setAlt] = useState(null);
  const [dpd, setDpd] = useState(null);
  const [loading, setLoading] = useState(true);
  const [explain, setExplain] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [request, setRequest] = useState(null);
  const [mfrOpen, setMfrOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(false);

  const load = useCallback(async () => {
    if (!scanId) return;
    try {
      const q = new URLSearchParams();
      if (alt) q.set('alt', alt);
      if (dpd) q.set('dpd', dpd);
      const d = await api(`/scans/${scanId}/report?${q}`);
      setRep(d.report);
      if (!dpd && d.report.comparison) setDpd(d.report.comparison.price.dosesPerDay);
    } finally { setLoading(false); }
  }, [scanId, alt, dpd]);

  useEffect(() => { setRep(null); setAlt(null); setDpd(null); setExplain(null); setAskOpen(false); setLoading(true); stopSpeaking(); }, [scanId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => stopSpeaking(), []);

  const loadRequest = useCallback(() => {
    if (!scanId) return;
    api('/reviews').then((d) => setRequest(d.reviews.find((r) => r.scan?.id === scanId) || null)).catch(() => {});
  }, [scanId]);
  useEffect(loadRequest, [loadRequest]);
  useLive(['review.decided', 'review.claimed', 'review.replied'], loadRequest);

  useEffect(() => {
    if (!scanId || !rep || rep.notRecognised) return undefined;
    let live = true;
    api(`/scans/${scanId}/explain`, { method: 'POST', body: { lang, altId: alt || rep.selectedAlt, dosesPerDay: dpd } })
      .then((d) => { if (live) setExplain(d); }).catch(() => {});
    return () => { live = false; };
  }, [scanId, lang, alt, dpd, rep?.scan.id, rep?.selectedAlt]); // eslint-disable-line react-hooks/exhaustive-deps

  const relink = async (id) => {
    try { await api(`/scans/${scanId}/relink`, { method: 'POST', body: { medicineId: id } }); setPicking(false); setAlt(null); setDpd(null); await load(); onChanged?.(); toast({ kind: 'success', title: t('report.updated', 'Updated') }); }
    catch (e) { toast({ kind: 'error', title: e.message }); }
  };
  const checkTyped = async (e) => {
    e?.preventDefault();
    if (!typed.trim()) return;
    setTyping(true);
    try { const d = await api('/scans/text', { method: 'POST', body: { text: typed.trim() } }); setTyped(''); onChanged?.(); onOpen?.(d.scan.id); }
    catch (err) { toast({ kind: 'error', title: err.message }); }
    finally { setTyping(false); }
  };
  // Only show text that reads like words (never a jumble of misread symbols).
  const readable = (txt) => {
    const words = String(txt || '').split(/\s+/).filter((w) => /^[A-Za-z][A-Za-z.\-]{2,}$/.test(w) && /[aeiou]/i.test(w));
    return words.length >= 3 ? words.slice(0, 18).join(' ') : '';
  };
  const listen = () => {
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    if (explain && speak(explain.text, lang, { onEnd: () => setSpeaking(false) })) setSpeaking(true);
  };
  const ask = async () => {
    setSending(true);
    try {
      await api('/reviews', { method: 'POST', body: { scanId, altMedicineId: rep.comparison ? (alt || rep.selectedAlt) : null, note: note.trim(), dosesPerDay: dpd } });
      toast({ kind: 'success', title: t('report.sent', 'Sent to a doctor'), body: t('report.sentHint', 'You will get an alert when they reply.') });
      setAskOpen(false); setNote(''); loadRequest(); onChanged?.();
    } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setSending(false); }
  };

  const m = rep?.medicine;
  const cmp = rep?.comparison;
  const [lvTone, lvKey, lvFb] = LEVEL[rep?.scan.level] || LEVEL.none;
  const info = explain?.info;

  return (
    <Drawer open={!!scanId} onClose={onClose} width="max-w-4xl"
      title={rep ? (m?.brand_name || rep.molecule?.name || t('report.unknown', 'Medicine report')) : t('report.title', 'Medicine report')}
      subtitle={rep ? rep.scan.subtitle : ''}>
      {loading && !rep && <Spinner label={t('report.loading', 'Preparing your report…')} />}
      {rep && (
        <>
          {/* header: photo, recognition, pack checks */}
          <div className="card flex flex-wrap gap-5 p-5">
            {rep.scan.imageUrl && <img src={imageSrc(rep.scan.imageUrl)} alt="Pack" className="h-36 w-48 rounded-xl border border-slate-200 object-cover" />}
            <div className="min-w-[260px] flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={lvTone}>{t(lvKey, lvFb)}</Badge>
                {rep.scan.level !== 'none' && <Badge tone="slate">{Math.round(rep.scan.confidence * 100)}% {t('report.match', 'match')}</Badge>}
                <Badge tone="slate">{rep.scan.source === 'typed' ? t('report.typed', 'Typed name') : rep.scan.engine === 'vision' ? 'AI vision' : t('report.ocr', 'Read from photo')}</Badge>
                <button onClick={() => setPicking(!picking)} className="ml-auto flex items-center gap-1 text-[13px] font-semibold text-violet-600 hover:underline"><CircleHelp size={14} />{t('report.notThis', 'Not this? Choose another match')}</button>
              </div>
              {picking && (
                <div className="anim-pop space-y-1.5 rounded-xl bg-violet-50 p-3">
                  {rep.candidates.length === 0 && <p className="text-sm text-slate-500">{t('report.noCand', 'No other close matches. Try a clearer photo or type the name.')}</p>}
                  {rep.candidates.map((c) => (
                    <button key={c.id} onClick={() => relink(c.id)} className="flex w-full items-center justify-between rounded-lg bg-white px-3 py-2 text-left text-sm font-semibold hover:ring-2 hover:ring-violet-300">
                      {c.brand_name}<span className="text-xs font-normal text-slate-500">{c.generic_name}</span>
                    </button>
                  ))}
                </div>
              )}
              {!rep.notRecognised && <div className="grid gap-2 sm:grid-cols-2">
                {rep.checks.map((c) => (
                  <div key={c.id} className={cx('flex items-start gap-2 rounded-xl px-3 py-2 text-[13px] ring-1', TONES[CHECK_TONE[c.status] || 'slate'].soft)}>
                    <span className="mt-0.5 font-extrabold">{c.status === 'ok' ? '✓' : c.status === 'bad' ? '✕' : c.status === 'warn' ? '!' : 'i'}</span>
                    <span><b>{c.label}:</b> {c.detail}</span>
                  </div>
                ))}
              </div>}
            </div>
          </div>

          {rep.notRecognised && (
            <Notice tone="rose">
              <p>{t('report.notRec', 'We could not recognise this medicine. Try a clearer photo of the front of the pack, or type the name.')}</p>
              {readable(rep.ocrText) && <p className="mt-2 text-[12px] opacity-80"><b>{t('report.weRead', 'Words we could read')}:</b> {readable(rep.ocrText)}</p>}
              <form onSubmit={checkTyped} className="mt-3 flex flex-wrap gap-2">
                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('report.typeName', 'Type the name on the pack, e.g. Pacimol 500')} className="input min-w-[220px] flex-1 bg-white" />
                <Button type="submit" tone="violet" disabled={typing || !typed.trim()}>{typing ? '…' : t('report.checkName', 'Check this name')}</Button>
              </form>
              <ul className="mt-2 list-disc pl-5 text-[13px]"><li>{t('report.tipLight', 'Use daylight and keep the strip flat.')}</li><li>{t('report.tipFront', 'Photograph the side that shows the medicine name and strength.')}</li></ul>
            </Notice>
          )}
          {rep.moleculeOnly && <Notice tone="amber">{t('report.brandUnknown', 'This brand is not in our database. We show general facts about the medicine and make no claim about this brand’s quality.')}</Notice>}

          {!rep.notRecognised && (<>
            {/* 1 Identity */}
            <Panel n={1} tone="violet" title={t('report.s1', 'What it is')} sub={t('report.s1sub', 'Read from the pack and our medicine list')}>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                {[
                  [t('cmp.ingredient', 'Active ingredient'), m ? m.ingredients.map((i) => i.name).join(' + ') : rep.molecule?.name],
                  [t('report.strength', 'Strength'), m ? m.strength : rep.fields.strengths?.map((s) => s.raw).join(', ')],
                  [t('report.form', 'Form'), m ? `${m.form}${m.pack_size ? ` · ${m.pack_size} per strip` : ''}` : rep.fields.form],
                  [t('report.maker', 'Maker'), rep.manufacturer?.name || rep.fields.maker || t('cmp.notOnFile', 'Not on file')],
                  [t('report.mrp', 'Price on pack'), rep.fields.mrp ? inr(rep.fields.mrp) : '-'],
                  [t('report.rx', 'Needs prescription?'), m?.rx_schedule && m.rx_schedule !== 'OTC' ? `${t('yes', 'Yes')} (${m.rx_schedule})` : rep.fields.prescriptionOnly ? t('yes', 'Yes') : t('report.otc', 'Not marked')],
                ].map(([k, v]) => (<div key={k}><dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{k}</dt><dd className="font-semibold text-slate-800">{v || '-'}</dd></div>))}
              </dl>
              {(info?.uses || rep.molecule?.uses) && (
                <p className="mt-4 rounded-xl bg-violet-50 px-4 py-3 text-[14px] text-slate-700"><b className="text-violet-700">{t('report.usedFor', 'Used for')}:</b> {info?.uses || rep.molecule.uses}</p>
              )}
              {rep.molecule && (
                <div className="mt-4 space-y-3">
                  {rep.molecule.drug_class && <p className="text-[13px] text-slate-500"><b className="text-slate-700">{t('report.class', 'Type of medicine')}:</b> {rep.molecule.drug_class}{rep.molecule.rx ? ` · ${rep.molecule.rx === 'rx' ? t('report.usuallyRx', 'usually sold on prescription') : t('report.usuallyOtc', 'often available without prescription')}` : ''}</p>}
                  <div className="grid gap-3 md:grid-cols-3">
                    {[
                      ['sky', t('report.howTake', 'How it is usually taken'), [info?.how_to_take || rep.molecule.how_to_take]],
                      ['amber', t('report.sideFx', 'Possible side effects'), rep.molecule.side_effects],
                      ['rose', t('report.careful', 'Be careful if'), info?.cautions || rep.molecule.cautions],
                    ].filter(([, , items]) => items?.some(Boolean)).map(([tone, title, items]) => (
                      <div key={title} className={cx('rounded-xl p-3 text-[13px] ring-1', TONES[tone].soft)}>
                        <p className="mb-1 font-bold">{title}</p>
                        <ul className="list-disc space-y-1 pl-4 text-slate-700">{items.filter(Boolean).map((x) => <li key={x}>{x}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                  <p className="text-[12px] text-slate-400">{rep.molecule.source} · {t('report.followLabel', 'Always follow your doctor and the pack label.')}</p>
                </div>
              )}
            </Panel>

            {/* 2 Evidence */}
            <Panel n={2} tone="emerald" title={t('report.s2', 'How trustworthy is it?')} sub={t('report.s2sub', 'Every claim shows its source')}
              action={<Badge tone="emerald">{rep.traceability.pct}% {t('report.traced', 'traceable')}</Badge>}>
              {rep.moleculeOnly ? (
                <p className="text-sm text-slate-600">{t('report.noBrandEv', 'No quality documents are held for this brand, so every item below is Unavailable. We do not guess.')}</p>
              ) : null}
              <div className="mb-3 flex flex-wrap gap-2">
                {['verified', 'unverified', 'unavailable', 'flagged', 'expired'].filter((s) => rep.evidence.counts[s] > 0).map((s) => (
                  <span key={s} className="flex items-center gap-1.5"><StatusPill status={s} /><b className="text-sm text-slate-700">{rep.evidence.counts[s]}</b></span>
                ))}
              </div>
              <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-100">
                {rep.evidence.items.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                    <span className="w-48 shrink-0 text-sm font-semibold text-slate-700">{e.label}</span>
                    <StatusPill status={e.status} />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-slate-500">{e.status === 'unavailable' ? t('report.noClaim', 'No source, so no claim is made') : `${e.source}${e.reference ? ' · ' + e.reference : ''}`}</span>
                    {e.verified_at && <span className="text-xs text-slate-400">{e.verified_at}</span>}
                  </li>
                ))}
              </ul>
              {rep.evidence.warnings.length > 0 && <div className="mt-3 space-y-2">{rep.evidence.warnings.map((w, i) => <Notice key={i} tone="rose">{w.text}</Notice>)}</div>}
              {rep.manufacturer && (
                <div className="mt-4">
                  <button onClick={() => setMfrOpen(!mfrOpen)} className="flex items-center gap-2 text-sm font-bold text-emerald-700"><Factory size={16} />{t('report.mfrProfile', 'Manufacturer profile')}: {rep.manufacturer.name}<ChevronDown size={15} className={cx('transition', mfrOpen && 'rotate-180')} /></button>
                  {mfrOpen && (
                    <div className="anim-pop mt-2 rounded-xl bg-emerald-50 p-4 text-sm text-slate-700">
                      <p>{rep.manufacturer.city}, {rep.manufacturer.country} · {t('report.since', 'since')} {rep.manufacturer.established}</p>
                      <p className="mt-1">{t('report.licenceNo', 'Licence')}: <b>{rep.manufacturer.licence_no}</b> ({rep.manufacturer.licence_authority}), {t('report.validTo', 'valid until')} {rep.manufacturer.licence_valid_until}</p>
                      <div className="mt-2 flex flex-wrap gap-3">{rep.manufacturer.evidence.map((e) => <span key={e.id} className="flex items-center gap-1.5"><b>{e.label}</b><StatusPill status={e.status} /></span>)}</div>
                    </div>
                  )}
                </div>
              )}
            </Panel>

            {/* 3 Save money */}
            <Panel n={3} tone="teal" title={t('report.s3', 'How to save money')} sub={t('report.s3sub', 'Equivalent medicines, with the evidence side by side')}>
              {rep.options.length === 0 && <Notice tone="sky">{t('report.noOptions', 'No cheaper equivalent is on file for this medicine.')}</Notice>}
              {rep.options.length > 0 && (
                <div className="mb-4 grid gap-2.5 sm:grid-cols-2">
                  {rep.options.map((o) => {
                    const sel = (alt || rep.selectedAlt) === o.medicine.id;
                    return (
                      <button key={o.medicine.id} onClick={() => setAlt(o.medicine.id)} className={cx('rounded-xl border-2 p-3 text-left transition', sel ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-white hover:border-teal-300')}>
                        <div className="flex items-center justify-between gap-2"><span className="truncate font-bold text-slate-800">{o.medicine.brand_name}</span>{sel && <Check size={17} className="text-teal-600" />}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge tone={o.match === 'exact' ? 'emerald' : 'amber'}>{o.match === 'exact' ? t('report.exact', 'Same ingredient and strength') : t('report.differs', 'Differs')}</Badge>
                          {o.savingPct > 0 && <Badge tone="teal">−{o.savingPct}%</Badge>}
                          {o.warnings > 0 && <Badge tone="rose">{o.warnings} ⚠</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{o.medicine.manufacturer?.name} · {o.evidence.verified} {t('status.verified', 'Verified').toLowerCase()}</p>
                      </button>
                    );
                  })}
                </div>
              )}
              {cmp && (
                <>
                  <ComparisonTable cmp={cmp} gate={rep.gate} />
                  <div className="mt-4 rounded-2xl bg-gradient-to-br from-teal-50 to-emerald-50 p-4">
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                      <div>
                        <p className="text-sm font-bold text-teal-800">{t('calc.title', 'Savings calculator')}</p>
                        <p className="text-xs text-slate-500">{t('calc.hint', 'Doses per day')}</p>
                        <div className="mt-1 inline-flex items-center gap-2 rounded-xl bg-white px-1 py-1 ring-1 ring-teal-200">
                          <button onClick={() => setDpd(Math.max(1, (dpd || 1) - 1))} className="grid h-8 w-8 place-items-center rounded-lg text-teal-700 hover:bg-teal-50"><Minus size={16} /></button>
                          <span className="tabular w-6 text-center text-lg font-extrabold">{dpd || cmp.price.dosesPerDay}</span>
                          <button onClick={() => setDpd(Math.min(6, (dpd || 1) + 1))} className="grid h-8 w-8 place-items-center rounded-lg text-teal-700 hover:bg-teal-50"><Plus size={16} /></button>
                        </div>
                      </div>
                      {!cmp.price.missing && cmp.price.a && cmp.price.b && (
                        <div className="min-w-[240px] flex-1">
                          <div className="flex items-end justify-between text-sm"><span className="text-slate-500">{cmp.a.brand_name}</span><b className="tabular text-slate-800">{inr(cmp.price.a.cost)}</b></div>
                          <Bar pct={100} tone="slate" className="my-1" />
                          <div className="flex items-end justify-between text-sm"><span className="text-slate-500">{cmp.b.brand_name}</span><b className="tabular text-teal-700">{inr(cmp.price.b.cost)}</b></div>
                          <Bar pct={cmp.price.a.cost ? (cmp.price.b.cost / cmp.price.a.cost) * 100 : 0} tone="teal" className="my-1" />
                          <p className="mt-1 text-[13px] text-slate-600">{cmp.price.period.label}{cmp.price.yearly ? ` · ${t('calc.year', 'about')} ${inr(cmp.price.yearly)} ${t('calc.perYear', 'a year')}` : ''}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
              {rep.whereToBuy?.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-700"><Store size={15} />{t('report.where', 'Where to buy nearby')}</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {rep.whereToBuy.map((p) => (
                      <div key={p.id} className="rounded-xl bg-slate-50 p-3 text-[13px]">
                        <p className="truncate font-bold text-slate-800">{p.name}</p>
                        <p className="flex items-center gap-1 text-slate-500"><MapPin size={12} />{p.distance_km} km · <Clock size={12} />{p.hours}</p>
                        {p.price && <p className="mt-1 font-bold text-teal-700">{inr(p.price.price)} <span className="font-normal text-slate-500">{p.price.inStock ? '' : `· ${t('report.out', 'out of stock')}`}</span></p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Panel>

            {/* 4 Explain */}
            <Panel n={4} tone="pink" title={t('report.s4', 'Explained simply')} sub={t('guide.ai', 'AI explains, never decides.')}
              action={<Segmented size="sm" tone="pink" value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l.id, label: l.short }))} />}>
              {!explain ? <Spinner /> : (
                <>
                  <p className="text-[16px] leading-relaxed text-slate-800">{explain.text}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {speechSupported() && <Button tone="pink" variant="soft" size="sm" icon={speaking ? VolumeX : Volume2} onClick={listen}>{speaking ? t('report.stop', 'Stop') : t('report.listen', 'Listen')}</Button>}
                    <Badge tone="pink" icon={Sparkles}>{explain.source === 'gemini' ? `AI · ${explain.model}` : t('report.offline', 'Offline explainer')}</Badge>
                  </div>
                  {info?.how_to_take && <p className="mt-3 rounded-xl bg-pink-50 px-4 py-3 text-sm text-slate-700"><b className="text-pink-700">{t('report.how', 'How to take it')}:</b> {info.how_to_take}</p>}
                  {info?.cautions?.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-slate-600">{info.cautions.map((c, i) => <li key={i}>{c}</li>)}</ul>
                  )}
                  <p className="mt-2 text-xs text-slate-400">{t('report.general', 'General label information, marked Unverified in the evidence list. Follow your doctor’s advice.')}</p>
                </>
              )}
            </Panel>

            {/* 5 Next */}
            <Panel n={5} tone="orange" title={t('report.s5', 'What to do next')} sub={t('report.s5sub', 'You decide. A doctor reviews any change.')}>
              {request ? (
                <div className="mb-4 rounded-xl bg-sky-50 p-4 ring-1 ring-sky-200">
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={request.status === 'approved' ? 'emerald' : request.status === 'pending' || request.status === 'in_review' ? 'sky' : 'amber'}>{request.statusLabel}</Badge><span className="text-sm text-slate-600">{t('report.reqSent', 'Request sent')} {timeAgo(request.createdAt)}</span></div>
                  {request.doctor && <p className="mt-1 text-sm text-slate-700">{request.doctor.name}</p>}
                </div>
              ) : null}
              {askOpen ? (
                <div className="anim-pop space-y-3 rounded-xl bg-sky-50 p-4">
                  <label className="block text-sm font-semibold text-slate-700">{t('report.noteLabel', 'Anything the doctor should know? (optional)')}
                    <textarea className="input mt-1.5" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('report.notePh', 'e.g. My doctor wrote this brand in my prescription.')} />
                  </label>
                  <div className="flex gap-2"><Button tone="sky" icon={Send} loading={sending} onClick={ask}>{t('report.sendDoctor', 'Send to a doctor')}</Button><Button variant="ghost" onClick={() => setAskOpen(false)}>{t('cancel', 'Cancel')}</Button></div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Button tone="sky" size="lg" icon={Send} disabled={request && ['pending', 'in_review'].includes(request.status)} onClick={() => setAskOpen(true)}>{t('report.askDoctor', 'Ask a doctor to review')}</Button>
                  <Button tone="orange" size="lg" variant="soft" icon={AlarmClock} onClick={() => onPlan?.({ name: m?.brand_name || rep.molecule?.name, strength: m?.strength, medicineId: m?.id, form: m?.form })}>{t('report.addPlan', 'Add to my dose plan')}</Button>
                  <Button tone="slate" size="lg" variant="soft" icon={Download} onClick={() => downloadReportPdf(rep)}>{t('report.pdf', 'Download PDF')}</Button>
                </div>
              )}
            </Panel>
          </>)}
          <p className="pb-2 text-center text-xs text-slate-400">{rep.disclaimer}</p>
        </>
      )}
    </Drawer>
  );
}
