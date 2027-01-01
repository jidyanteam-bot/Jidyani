import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarCheck, ChevronLeft, CircleCheck, Copy, Info, PencilLine, Share2, TriangleAlert } from 'lucide-react';
import { S, carryForward, filledDays, go, setDate, toast, useApp } from '../core/store';
import { activeProducts, calcDay } from '../core/calc';
import { insights } from '../core/analytics';
import { alerts } from '../core/iso';
import { problemsOf } from '../core/rca';
import { L } from '../core/i18n';
import { addDays, fmt, longDate, pct, sgn, shortDate } from '../core/util';
import { Bars, Btn, Card, Empty, Seg, Spark, Tag, catColor, catName, cx, type Tone } from '../ui/kit';
import { Line, Waterfall } from '../ui/Chart';
import { canShareText, copyText, shareText } from '../core/platform';
import { dayText } from '../core/reports';

export const REP = () => ({ healthy: [L('سليم', 'Healthy'), 'ok'], reorder: [L('إعادة طلب', 'Reorder'), 'warn'], critical: [L('حرج', 'Critical'), 'bad'], stockout: [L('نفاد', 'Stockout'), 'bad'] } as Record<string, [string, Tone]>);
export const openSku = (sku: string) => go('product', { sku });

function Kpi({ l, v, sub, now, was, good }: { l: string; v: string; sub?: string; now?: number; was?: number | null; good?: 1 | -1 }) {
  const d = was && now != null ? (now - was) / Math.abs(was) : null;
  return <div className="kpi"><span>{l}</span><b className="num">{v}</b><small>{d != null && Math.abs(d) >= .001 && <em className={cx('num', good && (d * good > 0 ? 'ok' : 'bad'))} title={L('مقارنة باليوم السابق', 'vs previous day')}>{d > 0 ? <ArrowUp /> : <ArrowDown />}{pct(Math.abs(d), 0)}</em>}{sub}</small></div>;
}
function Meter({ l, parts }: { l: string; parts: [number, string, string][] }) {
  const sum = parts.reduce((a, p) => a + p[0], 0) || 1;
  return <div className="meter"><div className="row"><b>{l}</b><span className="num">{pct(parts[0][0] / (parts[0][0] + parts[1][0] || 1), 0)}</span></div>
    <div className="seg-bar">{parts.map(([v, c], i) => v > 0 && <i key={i} style={{ flexGrow: v / sum, background: `var(--${c})` }} />)}</div>
    <div className="lg">{parts.map(([v, c, t]) => <span key={t}><i style={{ background: `var(--${c})` }} />{t} <b className="num">{v}</b></span>)}</div></div>;
}

export function Home() {
  useApp();
  const day = S.days.get(S.date), { rows, t } = calcDay(day), R = REP();
  const before = calcDay(S.days.get(addDays(S.date, -1))).t, p = before.filled ? before : null;
  const list = useMemo(() => { const q = alerts(), x = problemsOf({ days: S.days, date: S.date, products: activeProducts() }), k = x.filter(p => p.causes[0]?.proven); return [...(k.length ? [{ tone: 'bad' as const, text: L(`وُجد تفسير مطابق لـ ${k.length} من ${x.length} خطأ`, `An exact explanation was found for ${k.length} of ${x.length} errors`), sub: `${k[0].p.name}: ${k[0].causes[0].title}`, to: 'causes' as const } as ReturnType<typeof insights>[0]] : []), ...q, ...insights(S.date)]; }, [S.dataV, S.qV, S.date, document.documentElement.lang]);
  const hist = useMemo(() => filledDays(S.date).slice(-30), [S.dataV, S.date]);
  const [all, setAll] = useState(false);
  const [metric, setMetric] = useState<'P' | 'gi' | 'J'>('P');
  if (!t.filled) return <Blank />;
  const low = rows.filter(x => x.c.rep !== 'healthy').sort((a, b) => a.c.P - b.c.P), movers = rows.filter(x => x.c.gi > 0).sort((a, b) => b.c.gi - a.c.gi).slice(0, 8);
  const audit = rows.filter(x => x.c.counted && x.c.H !== 0).sort((a, b) => Math.abs(b.c.H) - Math.abs(a.c.H)).slice(0, 8);
  const M = { P: L('الرصيد الفعلي', 'Physical stock'), gi: L('إجمالي الصرف', 'Total issue'), J: L('المرتجع', 'Returns') };
  return <div className="grid">
    <section className="hero c5">
      <div className="row"><span>{L('الرصيد الفعلي الختامي', 'Closing physical stock')}</span><Btn icon={canShareText() ? Share2 : Copy} className="on-red" onClick={async () => { const x = dayText(S.date); if (canShareText()) shareText(x); else toast(await copyText(x) ? L('نُسخ ملخص اليوم، الصقه في واتساب', 'Day summary copied, paste it in WhatsApp') : L('تعذر النسخ', 'Could not copy')); }}>{L('ملخص', 'Summary')}</Btn></div>
      <strong className="num">{fmt(t.P)}</strong>
      <dl><div><dt>{L('الدفتري', 'Book')}</dt><dd className="num">{fmt(t.O)}</dd></div><div><dt>{L('الفرق', 'Gap')}</dt><dd className="num">{sgn(t.P - t.O)}</dd></div><div><dt>{L('دقة الجرد', 'Count accuracy')}</dt><dd className="num">{pct(t.ira)}</dd></div><div><dt>{L('اكتمال الإدخال', 'Entry')}</dt><dd className="num">{t.filled}/{t.active}</dd></div></dl>
      <Spark vals={hist.map(d => calcDay(d).t.P)} color="#fff" h={92} />
    </section>
    <Card className="c7" title={L('مسار المخزون اليوم', "Today's stock flow")}><Waterfall label={L('من الافتتاح إلى الإقفال', 'From opening to closing')} height={250} steps={[{ l: L('الافتتاح', 'Opening'), v: t.G, total: true }, { l: L('استلام GRN', 'GRN'), v: t.M }, { l: L('مرتجع', 'Returns'), v: t.J }, { l: L('موجة الغد', 'Next-day wave'), v: -t.D }, { l: L('صرف اليوم', 'Intra-day'), v: -t.E }, { l: L('الأقسام', 'Depts'), v: -t.N }, { l: L('الإقفال', 'Closing'), v: t.P, total: true }]} /></Card>
    <div className="kpis c12">
      <Kpi l={L('موجة الغد', 'Next-day wave')} v={fmt(t.D)} now={t.D} was={p?.D} />
      <Kpi l={L('الصرف خلال اليوم', 'Intra-day issue')} v={fmt(t.E)} now={t.E} was={p?.E} />
      <Kpi l={L('إجمالي التحميل', 'Total load')} v={fmt(t.I)} now={t.I} was={p?.I} />
      <Kpi l={L('المرتجع', 'Returns')} v={fmt(t.J)} now={t.J} was={p?.J} good={-1} sub={t.K ? `${L('تالف', 'damage')} ${fmt(t.K)}` : ''} />
      <Kpi l={L('نسبة المبيعات', 'Sales %')} v={t.I ? pct(t.L) : '—'} now={t.L} was={p?.L} good={1} />
      <Kpi l={L('الاستلام GRN', 'GRN receipts')} v={fmt(t.M)} now={t.M} was={p?.M} />
    </div>
    <Card className="c5" title={L('ما يحتاج انتباهك', 'Needs attention')}><ul className="ins">{(all ? list : list.slice(0, 6)).map((i, n) => { const I = i.tone === 'ok' ? CircleCheck : i.tone === 'info' ? Info : TriangleAlert, can = i.sku || i.to; return <li key={n}><button disabled={!can} onClick={() => (i.sku ? openSku(i.sku) : go(i.to!, i.sec ? { sec: i.sec } : {}))}><I className={i.tone} /><span><b><bdi>{i.text}</bdi></b>{i.sub && <small>{i.sub}</small>}</span>{can && <ChevronLeft className="flip end" />}</button></li>; })}</ul>{list.length > 6 && <Btn kind="ghost" onClick={() => setAll(!all)}>{all ? L('عرض الأهم فقط', 'Show top only') : L(`عرض الكل (${list.length})`, `Show all (${list.length})`)}</Btn>}</Card>
    <Card className="c7 fill" title={L('آخر 30 يوماً', 'Last 30 days')} aside={<Seg value={metric} onChange={setMetric} options={Object.entries(M) as ['P', string][]} />}>
      {hist.length > 1 ? <Line name={M[metric]} label={M[metric]} color={({ P: 's1', gi: 's2', J: 's3' } as const)[metric]} cats={hist.map(d => shortDate(d.date))} vals={hist.map(d => calcDay(d).t[metric])} onPick={i => hist[i] && setDate(hist[i].date)} height="100%" /> : <p className="mut pad">{L('يظهر الرسم بعد يومين من البيانات', 'The chart appears after two days of data')}</p>}</Card>
    <Card className="c4" title={L('حسب القناة', 'By channel')}><h4>{L('موجة الغد', 'Next-day wave')}</h4><Bars fmt={fmt} items={[['Horeca', t.ndH], ['Safia', t.ndS], ['CSD', t.ndC]].map(([l, v]) => ({ k: l as string, label: l, v: v as number, color: 'var(--s1)' }))} />
      <h4>{L('خلال اليوم', 'Intra-day')}</h4><Bars fmt={fmt} items={[['Horeca', t.iH], ['Safia', t.iS], ['CSD', t.iC], ['LKD', t.lkdT], ['KD', t.kdT], ['DEPOT', t.dpT]].map(([l, v]) => ({ k: l as string, label: l, v: v as number, color: 'var(--s2)' }))} /></Card>
    <Card className="c4" title={L('الأكثر حركة', 'Top movers')}><Bars empty={L('لا توجد حركة صرف لهذا اليوم', 'No goods issue for this day')} fmt={fmt} items={movers.map(x => ({ k: x.p.code, label: x.p.name, v: x.c.gi, color: catColor(x.p.cat), onClick: () => openSku(x.p.code) }))} />
      <div className="lg">{Object.keys(t.groups).map(c => <span key={c}><i style={{ background: catColor(c) }} />{catName(c)}</span>)}</div></Card>
    <Card className="c4" title={L('المطابقة والرقابة', 'Reconciliation')}>
      <Meter l={L('جرد الافتتاح', 'Opening count')} parts={[[t.cntMatched, 'ok', L('مطابق', 'Matched')], [t.cntVar, 'bad', L('فروقات', 'Variance')], [t.cntNot, 'mutbar', L('لم يُجرد', 'Not counted')]]} />
      <Meter l={L('دفتري الغد', 'Next-day book')} parts={[[t.book.m, 'ok', L('مطابق', 'Matched')], [t.book.v, 'bad', L('فروقات', 'Variance')], [t.book.p, 'mutbar', L('بانتظار', 'Pending')]]} />
      <Meter l={L('فعلي الغد', 'Next-day physical')} parts={[[t.phys.m, 'ok', L('مطابق', 'Matched')], [t.phys.v, 'bad', L('فروقات', 'Variance')], [t.phys.p, 'mutbar', L('بانتظار', 'Pending')]]} />
      <Meter l={L('المرتجعات', 'Returns')} parts={[[t.retM, 'ok', L('مطابق', 'Matched')], [t.retV, 'bad', L('فروقات', 'Variance')], [t.active - t.returns.length, 'mutbar', L('بلا مرتجع', 'No return')]]} /></Card>
    <Card className="c4" title={L('المجموعات', 'Groups')}><div className="scroll"><table className="tb"><thead><tr><th>{L('المجموعة', 'Group')}</th><th>{L('فعلي', 'Physical')}</th><th>{L('دفتري', 'Book')}</th><th>{L('صرف', 'Issue')}</th></tr></thead><tbody>{Object.entries(t.groups).map(([c, v]) => <tr key={c}><td><i className="dot" style={{ background: catColor(c) }} /><bdi>{catName(c)}</bdi></td><td className="num">{fmt(v.P)}</td><td className="num">{fmt(v.O)}</td><td className="num">{fmt(v.gi)}</td></tr>)}</tbody></table></div></Card>
    <Card className="c4" title={L('حالة إعادة التعبئة', 'Replenishment')} aside={<span className="num mut">{low.length}</span>}><div className="tagrow">{(['stockout', 'critical', 'reorder', 'healthy'] as const).map(k => <Tag key={k} tone={R[k][1]}>{R[k][0]} <b className="num">{t.rep[k]}</b></Tag>)}</div>
      <ul className="rows">{low.slice(0, 7).map(x => <li key={x.p.code}><button onClick={() => openSku(x.p.code)}><bdi>{x.p.name}</bdi><b className={cx('num', x.c.P < 0 && 't-bad')}>{fmt(x.c.P)}</b><Tag tone={R[x.c.rep][1]}>{R[x.c.rep][0]}</Tag></button></li>)}</ul></Card>
    <Card className="c4" title={L('أولوية إعادة الجرد', 'Recount priority')}>{audit.length ? <ul className="rows">{audit.map(x => <li key={x.p.code}><button onClick={() => openSku(x.p.code)}><bdi>{x.p.name}</bdi><b className={cx('num', x.c.H < 0 ? 't-bad' : 't-warn')}>{sgn(x.c.H)}</b><Tag tone={x.c.audit === 'high' ? 'bad' : x.c.audit === 'medium' ? 'warn' : 'ok'}>{x.c.audit === 'high' ? L('عاجل', 'High') : x.c.audit === 'medium' ? L('مراجعة', 'Review') : L('ضمن الحد', 'Within limit')}</Tag></button></li>)}</ul> : <p className="mut pad">{L('لا توجد فروقات جرد', 'No count variances')}</p>}</Card>
    <button className="fab" onClick={() => go('entry')}><PencilLine />{L('إدخال', 'Enter')}</button>
  </div>;
}
function Blank() {
  const last = filledDays(S.date).pop();
  return <Empty icon={CalendarCheck} title={L('لا توجد بيانات لهذا اليوم بعد', 'No data for this day yet')}>
    <p>{last ? L(`آخر يوم مسجّل: ${longDate(last.date)}`, `Last recorded day: ${longDate(last.date)}`) : L('ابدأ بأرصدة الافتتاح، وتُحسب بقية الأرقام تلقائياً.', 'Start with opening balances; everything else is calculated.')}</p>
    <div className="row mid"><Btn kind="pri" icon={PencilLine} onClick={() => go('entry', { sec: 'open' })}>{L('إدخال بيانات اليوم', 'Enter this day')}</Btn>
      {last && last.date === addDays(S.date, -1) && <Btn icon={Copy} onClick={carryForward}>{L('ترحيل إقفال الأمس', "Carry yesterday's closing")}</Btn>}
      {last && last.date !== S.date && <Btn onClick={() => setDate(last.date)}>{L('عرض آخر يوم مسجّل', 'Show the last recorded day')}</Btn>}</div></Empty>;
}
