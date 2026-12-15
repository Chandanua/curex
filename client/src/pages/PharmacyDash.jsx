import { useCallback, useEffect, useState } from 'react';
import { Package, Truck, CircleCheck, Boxes, Check, Zap, Pencil, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession, useLive } from '../lib/session.jsx';
import { timeAgo, inr } from '../lib/format.js';
import { Panel, Stat, Badge, Button, Empty, Spinner, cx } from '../components/kit.jsx';

const COLS = [
  ['requested', 'Requested', 'sky', 'accepted', 'Accept'],
  ['accepted', 'Accepted', 'violet', 'ready', 'Ready for pickup'],
  ['ready', 'Ready for pickup', 'amber', 'dispensed', 'Dispensed'],
  ['dispensed', 'Dispensed', 'emerald', null, null],
];

function PriceRow({ p, onSaved }) {
  const { toast } = useSession();
  const [edit, setEdit] = useState(false);
  const [price, setPrice] = useState(p.price);
  const put = async (body) => { try { await api(`/pharmacy/prices/${p.id}`, { method: 'PUT', body }); onSaved(); setEdit(false); } catch (e) { toast({ kind: 'error', title: e.message }); } };
  return (
    <tr className="border-t border-slate-100">
      <td className="px-3 py-2.5"><b className="text-slate-800">{p.brand_name}</b><div className="text-xs text-slate-500">{p.generic_name}</div></td>
      <td className="px-3 py-2.5">
        {edit ? <span className="flex items-center gap-1"><input type="number" className="input !w-24 !py-1" value={price} onChange={(e) => setPrice(e.target.value)} /><Button size="sm" tone="teal" icon={Check} onClick={() => put({ price: Number(price) })} /><Button size="sm" variant="ghost" icon={X} onClick={() => setEdit(false)} /></span>
          : <button onClick={() => setEdit(true)} className="group flex items-center gap-1.5 font-bold text-slate-800 tabular">{inr(p.price)}<Pencil size={13} className="text-slate-300 group-hover:text-teal-600" /></button>}
      </td>
      <td className="px-3 py-2.5">{p.stale ? <Badge tone="amber">Outdated</Badge> : <span className="text-xs text-slate-500">{p.updated_at}</span>}</td>
      <td className="px-3 py-2.5 text-right"><button onClick={() => put({ inStock: !p.in_stock })}><Badge tone={p.in_stock ? 'emerald' : 'rose'}>{p.in_stock ? 'In stock' : 'Out'}</Badge></button></td>
    </tr>
  );
}

export default function PharmacyDash() {
  const { user, toast } = useSession();
  const [refills, setRefills] = useState(null);
  const [shop, setShop] = useState(null);
  const [flash, setFlash] = useState(null);

  const loadR = useCallback(() => api('/refills').then((d) => setRefills(d.refills)).catch(() => {}), []);
  const loadS = useCallback(() => api('/pharmacy/me').then(setShop).catch(() => {}), []);
  useEffect(() => { loadR(); loadS(); }, [loadR, loadS]);
  useLive(['refill.created', 'refill.updated'], (p, _e, name) => { loadR(); if (name === 'refill.created') { setFlash(p.refill.id); setTimeout(() => setFlash(null), 1500); toast({ kind: 'refill', title: 'New refill request', body: `${p.refill.patientName}: ${p.refill.medicine}` }); } });
  useLive('price.updated', loadS);

  const move = async (r, status) => { try { await api(`/refills/${r.id}`, { method: 'PATCH', body: { status } }); loadR(); } catch (e) { toast({ kind: 'error', title: e.message }); } };
  const by = (s) => (refills || []).filter((r) => r.status === s);
  const open = by('requested').length + by('accepted').length + by('ready').length;
  const weekAgo = Date.now() - 7 * 86400000;

  return (
    <main className="mx-auto max-w-[1500px] space-y-5 px-4 py-6 lg:px-6">
      <div><h1 className="text-3xl font-extrabold text-slate-800">{shop?.pharmacy?.name || user.name}</h1><p className="text-slate-500">{shop?.pharmacy?.address} · {shop?.pharmacy?.hours}</p></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" icon={Package} label="New requests" value={by('requested').length} />
        <Stat tone="amber" icon={Truck} label="In progress" value={by('accepted').length + by('ready').length} />
        <Stat tone="emerald" icon={CircleCheck} label="Dispensed this week" value={by('dispensed').filter((r) => Date.parse(r.updatedAt) > weekAgo).length} />
        <Stat tone="teal" icon={Boxes} label="Products in stock" value={shop ? `${shop.prices.filter((p) => p.in_stock).length}/${shop.prices.length}` : '–'} sub={`${open} open refills`} />
      </div>

      <Panel n={1} tone="teal" title="Refill board" sub="Move each card to the right as you work. Patients see every step.">
        {!refills ? <Spinner /> : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLS.map(([key, label, tone, next, nextLabel]) => (
              <div key={key} className="rounded-2xl bg-slate-50 p-3">
                <div className="mb-3 flex items-center justify-between"><b className="text-sm text-slate-700">{label}</b><Badge tone={tone}>{by(key).length}</Badge></div>
                <div className="space-y-2.5">
                  {by(key).length === 0 && <p className="py-5 text-center text-xs text-slate-400">Empty</p>}
                  {by(key).slice(0, key === 'dispensed' ? 5 : 20).map((r) => (
                    <div key={r.id} className={cx('card p-3', flash === r.id && 'anim-flash')}>
                      <p className="font-bold text-slate-800">{r.medicine}</p>
                      <p className="text-sm text-slate-500">{r.patientName} · {r.qty} tablets</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{r.origin === 'auto_stock_low' && <Badge tone="orange" icon={Zap}>Automatic</Badge>}<span className="text-xs text-slate-400">{timeAgo(r.createdAt)}</span></div>
                      {r.note && <p className="mt-1 text-xs text-slate-500">{r.note}</p>}
                      {next && <Button size="sm" tone={tone} className="mt-2.5 w-full" onClick={() => move(r, next)}>{nextLabel}</Button>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel n={2} tone="amber" title="Prices and stock" sub="Click a price to change it. Doctors and patients see updates instantly.">
        {!shop ? <Spinner /> : shop.prices.length === 0 ? <Empty title="No products listed" /> : (
          <div className="overflow-x-auto rounded-xl ring-1 ring-slate-100">
            <table className="w-full text-sm"><thead className="bg-amber-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Product</th><th className="px-3 py-2">Price per strip</th><th className="px-3 py-2">Updated</th><th className="px-3 py-2 text-right">Stock</th></tr></thead>
              <tbody>{shop.prices.map((p) => <PriceRow key={p.id} p={p} onSaved={loadS} />)}</tbody></table>
          </div>
        )}
      </Panel>
    </main>
  );
}
