import { useState } from 'react';
import { ArrowLeftRight, ChevronDown, ShieldAlert } from 'lucide-react';
import { useSession } from '../lib/session.jsx';
import { inr } from '../lib/format.js';
import { Badge, StatusPill, cx, TONES } from './kit.jsx';

const worst = (counts) => (!counts ? 'unavailable' : counts.flagged || counts.expired ? 'flagged' : counts.unverified ? 'unverified' : counts.verified ? 'verified' : 'unavailable');

function licenceStatus(ev) {
  const lic = ev?.items?.find((i) => i.doc_type === 'LICENCE');
  return lic ? lic.status : 'unavailable';
}
function qualityStatus(ev) {
  const q = ev?.items?.filter((i) => ['COA', 'BE', 'DISSOLUTION', 'STABILITY'].includes(i.doc_type)) || [];
  if (!q.length) return 'unavailable';
  if (q.some((i) => i.status === 'flagged' || i.status === 'expired')) return 'flagged';
  if (q.some((i) => i.status === 'unverified')) return 'unverified';
  return q.some((i) => i.status === 'verified') ? 'verified' : 'unavailable';
}

// The comparison screen from the project plan: brand vs generic, row by row, with the clinician gate.
export default function ComparisonTable({ cmp, gate }) {
  const { t } = useSession();
  const [more, setMore] = useState(false);
  if (!cmp) return null;
  const { a, b, price } = cmp;
  const aName = a.brand_name; const bName = b.brand_name;
  const unit = price.period?.label || '';
  const diffs = cmp.attributes.filter((x) => x.status !== 'match' && x.status !== 'info');
  const perStrip = price.a && price.b && price.a.packSize === price.b.packSize ? price.a.packPrice - price.b.packPrice : null;
  const Row = ({ label, left, right, hl }) => (
    <tr className={cx('border-t border-slate-100', hl && 'bg-emerald-50/60')}>
      <th scope="row" className="w-1/3 px-4 py-3 text-left text-[13px] font-semibold text-slate-500">{label}</th>
      <td className="px-4 py-3 text-sm font-semibold text-slate-800">{left}</td>
      <td className="px-4 py-3 text-sm font-semibold text-slate-800">{right}</td>
    </tr>
  );
  const ing = (m) => m.ingredients.map((i) => `${i.name} ${i.strength}`).join(' + ');
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
      <table className="w-full table-fixed bg-white">
        <thead>
          <tr className="bg-gradient-to-r from-violet-100 to-teal-100">
            <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500"><ArrowLeftRight size={15} className="inline" /> {t('cmp.compare', 'Compare')}</th>
            <th className="px-4 py-3 text-left"><div className="text-[11px] font-bold uppercase text-violet-600">{a.virtual ? t('cmp.yourPack', 'Your pack') : t('cmp.brand', 'Brand')}</div><div className="truncate text-[15px] font-extrabold text-slate-800">{aName}</div></th>
            <th className="px-4 py-3 text-left"><div className="text-[11px] font-bold uppercase text-teal-600">{b.kind === 'generic' ? t('cmp.generic', 'Generic') : t('cmp.option', 'Option')}</div><div className="truncate text-[15px] font-extrabold text-slate-800">{bName}</div></th>
          </tr>
        </thead>
        <tbody>
          <Row label={t('cmp.ingredient', 'Active ingredient')} left={ing(a)} right={ing(b)} />
          <Row label={t('cmp.licence', 'Licence status')} left={<StatusPill status={licenceStatus(cmp.evidence.a)} />} right={<StatusPill status={licenceStatus(cmp.evidence.b)} />} />
          <Row label={t('cmp.quality', 'Quality test data')} left={<StatusPill status={a.virtual ? 'unavailable' : qualityStatus(cmp.evidence.a)} />} right={<StatusPill status={qualityStatus(cmp.evidence.b)} />} />
          <Row label={t('cmp.maker', 'Maker information')} left={a.virtual ? <span className="font-normal text-slate-500">{t('cmp.notOnFile', 'Not on file')}</span> : a.manufacturer?.name} right={b.manufacturer?.name} />
          <Row label={t('cmp.pricePer', 'Price per strip')} left={price.a ? inr(price.a.packPrice) : '-'} right={price.b ? inr(price.b.packPrice) : '-'} />
          <Row hl label={t('cmp.saving', 'Savings estimate')}
            left={<span className="font-normal text-slate-500">{unit}: {price.a ? inr(price.a.cost) : '-'}</span>}
            right={price.missing ? <span className="font-normal text-slate-500">{t('cmp.noPrice', 'Price not available')}</span> : price.saving > 0
              ? <span className="text-emerald-700">{perStrip > 0 && <span className="block">{t('cmp.save', 'Save')} {inr(perStrip)} {t('cmp.perStrip', 'per strip')}</span>}<span className={perStrip > 0 ? 'text-[13px] font-normal' : ''}>{perStrip > 0 ? '' : `${t('cmp.save', 'Save')} `}{inr(price.saving)} ({price.savingPct}%) {unit}</span></span>
              : <span className="font-normal text-slate-500">{t('cmp.noSaving', 'No saving')}</span>} />
        </tbody>
      </table>

      {price.stale && <div className="bg-amber-50 px-4 py-2 text-[13px] text-amber-800">{t('cmp.stale', 'Some prices may be out of date.')}</div>}
      <div className="border-t border-slate-100 bg-white px-4 py-3">
        <div className="mb-2 flex items-center gap-2">
          <Badge tone={cmp.verdict === 'attributes_match' ? 'emerald' : cmp.verdict === 'not_interchangeable' ? 'rose' : 'amber'}>{cmp.verdict === 'attributes_match' ? t('cmp.match', 'Attributes match') : cmp.verdict === 'not_interchangeable' ? t('cmp.diff', 'Not interchangeable') : t('cmp.check', 'Needs checking')}</Badge>
          <p className="min-w-0 flex-1 truncate text-[13px] text-slate-600">{cmp.headline}</p>
          <button onClick={() => setMore(!more)} className="flex items-center gap-1 text-[13px] font-semibold text-violet-600">{t('cmp.details', 'All details')}<ChevronDown size={15} className={cx('transition', more && 'rotate-180')} /></button>
        </div>
        {more && (
          <ul className="space-y-1.5 text-[13px]">
            {cmp.attributes.map((x) => (
              <li key={x.key} className="flex flex-wrap items-center gap-x-3 rounded-lg bg-slate-50 px-3 py-1.5">
                <span className="w-32 font-semibold text-slate-500">{x.label}</span>
                <span className="flex-1 text-slate-700">{x.a} <span className="text-slate-400">vs</span> {x.b}</span>
                <Badge tone={x.status === 'match' ? 'emerald' : x.critical ? 'rose' : 'amber'}>{x.status}</Badge>
                {x.note && <span className="w-full text-xs text-slate-500">{x.note}</span>}
              </li>
            ))}
          </ul>
        )}
        {diffs.length > 0 && !more && <p className="text-xs font-semibold text-rose-600">{diffs.length} {t('cmp.differences', 'difference(s) found. Open All details.')}</p>}
      </div>
      <div className="flex items-center gap-2.5 bg-rose-600 px-4 py-3 text-sm font-bold text-white">
        <ShieldAlert size={19} className="shrink-0" />{gate || t('cmp.gate', 'Clinician review required before any substitution')}
      </div>
    </div>
  );
}
