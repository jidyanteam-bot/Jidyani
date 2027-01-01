import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { KEEP_MONTHS, S, go, minDate, useApp } from '../core/store';
import { dayHas } from '../core/calc';
import { L } from '../core/i18n';
import { DAYS_S, addMonths, compact, fmt, longDate, monthName, pad, pct, pdate, today } from '../core/util';
import { Btn, Card, Empty, ModalHead, Seg, cx, openModal } from '../ui/kit';
import { Columns } from '../ui/Chart';
import { runExport } from '../core/reports';
import type { DaySum } from '../core/types';

const METRICS = () => ({ gi: L('الصرف', 'Issue'), ret: L('المرتجع', 'Returns'), grn: L('الاستلام', 'Receipts'), P: L('الرصيد', 'Stock') });
type M = keyof ReturnType<typeof METRICS>;
export function ArchivePage() {
  useApp();
  const [tab, setTab] = useState<'month' | 'year'>('month'), [m, setM] = useState(S.date.slice(0, 7)), [k, setK] = useState<M>('gi'), now = today().slice(0, 7), lo = addMonths(now, 1 - KEEP_MONTHS);
  const X = METRICS(), pick = <Seg value={k} onChange={setK} options={Object.entries(X) as [M, string][]} label={L('المؤشر', 'Metric')} />;
  const head = <div className="row"><Seg value={tab} onChange={setTab} options={[['month', L('شهر', 'Month')], ['year', L('12 شهراً', '12 months')]]} />
    {tab === 'month' && <div className="datebar"><button aria-label={L('الشهر السابق', 'Previous month')} disabled={m <= lo} onClick={() => setM(addMonths(m, -1))}><ChevronLeft className="flip" /></button><b className="dt">{monthName(m)}</b><button aria-label={L('الشهر التالي', 'Next month')} disabled={m >= now} onClick={() => setM(addMonths(m, 1))}><ChevronRight className="flip" /></button></div>}
    <div className="grow" />{(tab === 'year' || S.months.has(m)) && (['xlsx', 'pdf'] as const).map(f => <Btn key={f} icon={Download} onClick={() => void runExport(tab, tab === 'year' ? '' : m, f)}>{f === 'xlsx' ? 'Excel' : 'PDF'}</Btn>)}</div>;
  if (tab === 'year') {
    const list = Array.from({ length: 12 }, (_, i) => addMonths(now, i - 11)), val = (x: string) => { const s = S.months.get(x); return s ? (k === 'P' ? s.closePhys : s[k]) : 0; };
    return <div className="stack">{head}<Card title={L('آخر 12 شهراً', 'Last 12 months')} aside={pick}><Columns label={X[k]} name={X[k]} cats={list.map(x => `${x.slice(5)}/${x.slice(2, 4)}`)} vals={list.map(val)} height={280} onPick={i => { if (list[i]) { setM(list[i]); setTab('month'); } }} /></Card>
      <Card><div className="scroll"><table className="tb stick"><thead><tr><th>{L('الشهر', 'Month')}</th><th>{L('الأيام', 'Days')}</th><th>{L('الصرف', 'Issue')}</th><th>{L('التحميل', 'Load')}</th><th>{L('المرتجع', 'Returns')}</th><th>{L('نسبة المرتجع', 'Return rate')}</th><th>{L('التالف', 'Damage')}</th><th>GRN</th><th>{L('آخر رصيد', 'Last stock')}</th></tr></thead><tbody>{[...list].reverse().map(x => { const s = S.months.get(x); return <tr key={x} className={s ? 'link' : 'dim'} onClick={() => { if (s) { setM(x); setTab('month'); } }}><th scope="row">{monthName(x)}</th>{s ? <><td className="num">{s.days}</td><td className="num">{fmt(s.gi)}</td><td className="num">{fmt(s.load)}</td><td className="num">{fmt(s.ret)}</td><td className="num">{s.load ? pct(s.ret / s.load) : '—'}</td><td className="num">{fmt(s.dmg)}</td><td className="num">{fmt(s.grn)}</td><td className="num">{fmt(s.closePhys)}</td></> : <td colSpan={8}>{L('لا توجد بيانات', 'No data')}</td>}</tr>; })}</tbody></table></div></Card></div>;
  }
  const sum = S.months.get(m), n = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), ds = Array.from({ length: n }, (_, i) => `${m}-${pad(i + 1)}`), mx = Math.max(1, ...ds.map(d => Math.abs(sum?.daily[d]?.[k] ?? 0)));
  const open = (d: string) => { if (dayHas(S.days.get(d)) || (d >= minDate() && !sum?.daily[d])) go('home', { date: d }); else if (sum?.daily[d]) openModal(<Old d={d} x={sum.daily[d]} />); };
  return <div className="stack">{head}
    <div className="grid"><Card className="c7" title={L('تقويم الشهر', 'Month calendar')} aside={pick}><div className="cal">{DAYS_S().map(d => <b key={d}>{d}</b>)}{Array.from({ length: pdate(ds[0]).getDay() }, (_, i) => <span key={i} />)}
      {ds.map(d => { const x = sum?.daily[d], v = x?.[k] ?? 0; return <button key={d} disabled={d > today() || d < minDate() && !x} className={cx(d === today() && 'today', x && 'has')} style={x ? { '--a': `${Math.round(12 + Math.max(0, v) / mx * 68)}%` } as React.CSSProperties : undefined} onClick={() => open(d)} aria-label={`${longDate(d)}${x ? ` ${X[k]} ${fmt(v)}` : ''}`}><i className="num">{+d.slice(8)}</i>{x && <small className="num">{compact(v)}</small>}{!!x?.neg && <em title={L('به أرصدة سالبة', 'Negative stock')} />}</button>; })}</div>
      <p className="mut">{L('كلما اشتد اللون زادت القيمة. النقطة الحمراء: يوم به أرصدة سالبة.', 'Darker means a higher value. Red dot: a day with negative stock.')}</p></Card>
      {sum ? <Card className="c5" title={L('ملخص الشهر', 'Month summary')}><dl className="dl">{([[L('الأيام المسجلة', 'Recorded days'), sum.days], [L('إجمالي الصرف', 'Total issue'), sum.gi], [L('موجة الغد', 'Next-day wave'), sum.wave], [L('التحميل', 'Load'), sum.load], [L('المرتجع', 'Returns'), sum.ret], [L('التالف', 'Damage'), sum.dmg], [L('الاستلام GRN', 'GRN receipts'), sum.grn], [L('صرف الأقسام', 'Dept issue'), sum.dep], [L('آخر رصيد فعلي', 'Last physical'), sum.closePhys], [L('آخر رصيد دفتري', 'Last book'), sum.closeBook]] as [string, number][]).map(([l, v]) => <div key={l}><dt>{l}</dt><dd className="num">{fmt(v)}</dd></div>)}</dl></Card>
        : <div className="c5"><Empty icon={CalendarDays} title={L('لا توجد بيانات محفوظة لهذا الشهر', 'No saved data for this month')} /></div>}
      {sum && <Card className="c12" title={`${X[k]} ${L('اليومي', 'by day')}`}><Columns label={X[k]} name={X[k]} color="s1" cats={ds.map(d => String(+d.slice(8)))} vals={ds.map(d => sum.daily[d]?.[k] ?? null)} onPick={i => ds[i] && ds[i] <= today() && open(ds[i])} /></Card>}</div></div>;
}
const Old = ({ d, x }: { d: string; x: DaySum }) => <><ModalHead title={longDate(d)} /><p className="mut">{L('يوم مؤرشف: بقي ملخصه دون تفاصيل الأصناف.', 'Archived day: only its summary is kept.')}</p><dl className="dl">{([[L('الصرف', 'Issue'), x.gi], [L('التحميل', 'Load'), x.load], [L('المرتجع', 'Returns'), x.ret], [L('التالف', 'Damage'), x.dmg], ['GRN', x.grn], [L('رصيد فعلي', 'Physical'), x.P], [L('رصيد دفتري', 'Book'), x.O]] as [string, number][]).map(([l, v]) => <div key={l}><dt>{l}</dt><dd className="num">{fmt(v)}</dd></div>)}</dl></>;
