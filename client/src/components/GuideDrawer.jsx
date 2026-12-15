import { useState } from 'react';
import { Play, ChevronRight, ShieldCheck, Lightbulb } from 'lucide-react';
import { useSession } from '../lib/session.jsx';
import { GUIDE, LEGEND } from '../lib/guide.js';
import { Drawer, Button, StatusPill, TONES, cx, Badge } from './kit.jsx';

export default function GuideDrawer() {
  const { guideOpen, setGuideOpen, user, lang, guideActions, t } = useSession();
  const [done, setDone] = useState({});
  if (!user) return null;
  const g = GUIDE[user.role];
  const L = (o) => o[lang] || o.en;
  const tryIt = (a) => { setGuideOpen(false); setTimeout(() => guideActions.current?.[a]?.(), 250); };

  return (
    <Drawer open={guideOpen} onClose={() => setGuideOpen(false)} width="max-w-2xl"
      title={t('guide.title', 'How to use TRUSTMED')} subtitle={L(g.intro)}>
      <ol className="space-y-3">
        {g.steps.map((s, i) => (
          <li key={i} className={cx('card flex gap-4 p-4 transition', done[i] && 'opacity-60')}>
            <button onClick={() => setDone((d) => ({ ...d, [i]: !d[i] }))} title="Mark as read"
              className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-extrabold text-white', done[i] ? 'bg-emerald-500' : TONES[s.tone].chip)}>
              {done[i] ? '✓' : i + 1}
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-slate-800">{L(s.title)}</h3>
              <p className="mt-0.5 text-[14px] leading-relaxed text-slate-600">{L(s.body)}</p>
              {s.action && <Button tone={s.tone} variant="soft" size="sm" icon={Play} className="mt-2.5" onClick={() => tryIt(s.action)}>{L(s.actionLabel)}</Button>}
            </div>
          </li>
        ))}
      </ol>

      {user.role === 'patient' && (
        <div className="card p-5">
          <h3 className="mb-3 flex items-center gap-2 font-bold text-slate-800"><ShieldCheck size={18} className="text-emerald-600" />{t('guide.legend', 'What the labels mean')}</h3>
          <ul className="space-y-2.5">
            {LEGEND.map((x) => (
              <li key={x.status} className="flex items-start gap-3"><span className="w-28 shrink-0"><StatusPill status={x.status} /></span><span className="text-[14px] text-slate-600">{L(x.text)}</span></li>
            ))}
          </ul>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-emerald-50 p-3 text-[13px] font-semibold text-emerald-800">“{t('guide.nosource', 'No source, no claim.')}”<div className="font-normal">{t('guide.nosourceText', 'If we cannot show where a fact comes from, we do not state it.')}</div></div>
            <div className="rounded-xl bg-pink-50 p-3 text-[13px] font-semibold text-pink-800">“{t('guide.ai', 'AI explains, never decides.')}”<div className="font-normal">{t('guide.aiText', 'The explanation only rewords the facts. A doctor makes every decision.')}</div></div>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-amber-50 p-4 text-[14px] text-amber-900 ring-1 ring-amber-200">
        <p className="mb-1 flex items-center gap-2 font-bold"><Lightbulb size={17} />{t('guide.tips', 'Good to know')}</p>
        <ul className="list-disc space-y-1 pl-5">{g.tips.map((x, i) => <li key={i}>{L(x)}</li>)}</ul>
      </div>
      <p className="text-center text-xs text-slate-400">{t('guide.demo', 'Demo data is fictional. TRUSTMED never replaces a doctor.')}</p>
    </Drawer>
  );
}
