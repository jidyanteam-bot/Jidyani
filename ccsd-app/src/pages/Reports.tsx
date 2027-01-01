import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Layers, Table as T2, Signature } from 'lucide-react';
import { S, useApp } from '../core/store';
import { L } from '../core/i18n';
import { addDays, addMonths, fmtq, monthName, pct, sgn, shortDate, today } from '../core/util';
import { COMPANY, SECTIONS, before, change, daysIn, isPct, periodName, total, type Measure, type Sec, type Span } from '../core/sections';
import { isoReport, processReport, steps } from '../core/dept';
import { PARTS, PART_FILE, partName, type Part, type Who as Of } from '../core/daily';
import { allDepts, errorsIn, report } from '../core/period';
import { ITEMS, chosen, customReport, depthName, skusOf, type Depth } from '../core/custom';
import { preparer } from '../core/letterhead';
import { openReportSettings } from './Settings';
import { exportTables, type Format, type Table } from '../core/reports';
import { Btn, Card, Empty, Seg, cx } from '../ui/kit';
import { Columns } from '../ui/Chart';

type Who = 'company' | 'process' | 'iso' | 'custom' | Sec;
/** The choice of items stays for the next time. */
const C = { ids: ['GRN'], depth: 'sum' as Depth, sku: '', ...(() => { try { return JSON.parse(localStorage.getItem('ccsd_custom') || '{}') as object; } catch { return {}; } })() };
export const R = { who: 'company' as Who, span: 'day' as Span, part: 'sum' as Part | 'all' };
const LIMIT = 40, show = (v: Table['rows'][0][0], t?: string) => (v == null || v === '' ? '—' : typeof v === 'string' ? v : t === 'pct' ? pct(v) : t === 'var' ? (v === 0 ? '✓' : sgn(v)) : fmtq(v));

export function TableView({ t }: { t: Table }) {
  const [all, setAll] = useState(false), ty = (i: number, r?: number) => (r != null && t.types?.[r]?.[i]) || t.cols[i].t, rows = all ? t.rows : t.rows.slice(0, LIMIT);
  const cell = (v: Table['rows'][0][0], i: number, r?: number) => { const k = ty(i, r), x = typeof v === 'number' && (k === 'var' ? v !== 0 : v < 0 && k !== 'pct'); return i ? <td key={i} className={cx(k === 'text' ? 'txt' : 'num', x && (Number(v) < 0 ? 't-bad' : 't-warn'))}><bdi>{show(v, k)}</bdi></td> : <th key={i} scope="row"><bdi>{show(v, k)}</bdi></th>; };
  return <><div className="scroll"><table className="tb stick rep"><thead><tr>{t.cols.map((c, i) => <th key={i} className={c.t === 'text' ? 'txt' : ''}>{c.h}</th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{r.map((v, i) => cell(v, i, n))}</tr>)}</tbody>{t.total && <tfoot><tr>{t.total.map((v, i) => cell(v, i))}</tr></tfoot>}</table></div>
    {t.rows.length > LIMIT && !all && <Btn kind="ghost" onClick={() => setAll(true)}>{L(`عرض كل الصفوف (${t.rows.length})`, `Show all rows (${t.rows.length})`)}</Btn>}</>;
}

export function Reports() {
  useApp(); const [who, setW] = useState(R.who), [span, setSp] = useState(R.span), [part, setPart] = useState(R.part), [busy, setBusy] = useState(false), secs = SECTIONS(), lang = document.documentElement.lang, now = today();
  const [arg, setArg] = useState(() => pick(R.span)); function pick(s: Span) { return s === 'day' ? S.date : s === 'month' ? S.date.slice(0, 7) : S.date.slice(0, 4); }
  const p = { span, arg }, sec = secs.find(s => s.id === who), dated = who !== 'iso', custom = who === 'custom', [pickd, setPicked] = useState(C), sku = pickd.sku && !skusOf(pickd.sku).length ? '' : pickd.sku, parts = who !== 'iso' && who !== 'process' && !custom, perf = part === 'perf' || part === 'all';
  const step = (n: number) => setArg(span === 'day' ? addDays(arg, n) : span === 'month' ? addMonths(arg, n) : String(+arg + n)), end = arg >= (span === 'day' ? now : span === 'month' ? now.slice(0, 7) : now.slice(0, 4));
  const choose = (x: Partial<typeof C>) => { const n = Object.assign(C, x); localStorage.setItem('ccsd_custom', JSON.stringify(n)); setPicked({ ...n }); }, items = custom ? chosen(pickd.ids) : [];
  const key = [who, span, arg, part, pickd, S.dataV, S.qV, lang], tables = useMemo(() => (who === 'custom' ? customReport(p, pickd.ids, pickd.depth, sku) : who === 'process' ? processReport(p) : who === 'iso' ? isoReport() : report(who as Of, p, part)), key);
  const ms = sec?.ms ?? COMPANY(), view = useMemo(() => { const ds = daysIn(p), was = daysIn(before(p)); return { k: ms.map(x => ({ x, v: total(ds, x), ch: change(ds, was, x) })), st: steps(p), n: ds.length }; }, key);
  const err = useMemo(() => (parts && part === 'err' && view.n ? errorsIn(who as Of, p) : null), key);
  const main: Measure = sec ? sec.ms.find(x => x.k === sec.main) ?? sec.ms[0] : ms[0], name = custom ? (items.length > 3 ? 'Custom' : items.map(x => x.id).join('_')) : who === 'company' ? 'Company' : who === 'process' ? 'Processes' : who === 'iso' ? 'ISO' : who[0].toUpperCase() + who.slice(1);
  const title = [parts || custom ? { day: L('التقرير اليومي', 'Daily report'), month: L('التقرير الشهري', 'Monthly report'), year: L('التقرير السنوي', 'Yearly report') }[span] : '', custom ? [items.length > 3 ? L(`${items.length} بنود مختارة`, `${items.length} chosen items`) : items.map(x => x.l).join(L('، ', ', ')), sku.slice(2) && (sku[0] === 's' ? skusOf(sku)[0].name : sku.slice(2)), depthName(pickd.depth)].filter(Boolean).join(' · ') : who === 'company' ? L('أداء الشركة ككل', 'Whole company') : who === 'process' ? L('تحليل العمليات', 'Process analysis') : who === 'iso' ? L('شهادات ISO والجاهزية', 'ISO certificates & readiness') : sec?.name, parts ? partName(part) : '', dated ? periodName(p) : ''].filter(Boolean).join(' · ');
  const out = async (f: Format, every = false) => { setBusy(true); try { await exportTables(`CCSD_${every ? 'Departments' : name}_${parts || custom ? `${{ day: 'Daily', month: 'Monthly', year: 'Yearly' }[span]}_${custom ? { sum: 'Totals', full: 'Details', both: 'Full' }[pickd.depth] : PART_FILE[part]}_` : ''}${dated || every ? arg : now}`, every ? allDepts(p, part) : tables, f, title); } finally { setBusy(false); } };
  return <div className="stack">
    <div className="row repbar">
      <select aria-label={L('التقرير', 'Report')} value={who} onChange={e => setW(R.who = e.target.value as Who)}><option value="company">{L('أداء الشركة ككل', 'Whole company')}</option><option value="custom">{L('تقرير مخصص: GRN، المرتجع وغيرها', 'Custom report: GRN, returns, others')}</option><optgroup label={L('الأقسام', 'Departments')}>{secs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup><optgroup label={L('الجودة', 'Quality')}><option value="process">{L('تحليل العمليات', 'Process analysis')}</option><option value="iso">{L('شهادات ISO والجاهزية', 'ISO certificates & readiness')}</option></optgroup></select>
      {dated && <><Seg label={L('الفترة', 'Period')} value={span} onChange={s => { R.span = s; setSp(s); setArg(s === 'day' ? (arg.length === 10 ? arg : S.date) : pick(s)); }} options={[['day', L('يومي', 'Daily')], ['month', L('شهري', 'Monthly')], ['year', L('سنوي', 'Yearly')]]} />
        <div className="datebar"><button aria-label={L('السابق', 'Previous')} onClick={() => step(-1)}><ChevronLeft className="flip" /></button><b className="dt">{periodName(p)}</b><button aria-label={L('التالي', 'Next')} disabled={end} onClick={() => step(1)}><ChevronRight className="flip" /></button></div></>}
      {parts && <Seg label={L('نوع التقرير', 'Kind of report')} value={part} onChange={v => setPart(R.part = v)} options={[...PARTS, 'all' as const].map(k => [k, partName(k)])} />}
      {custom && <Seg label={L('التفصيل', 'Depth')} value={pickd.depth} onChange={v => choose({ depth: v })} options={(['sum', 'full', 'both'] as const).map(k => [k, depthName(k)])} />}
      <div className="grow" />
      <Btn kind="pri" icon={FileSpreadsheet} disabled={busy || !tables.length} onClick={() => void out('xlsx')}>Excel</Btn><Btn icon={FileText} disabled={busy || !tables.length} onClick={() => void out('pdf')}>PDF</Btn><Btn icon={T2} disabled={busy || !tables.length} onClick={() => void out('csv')}>CSV</Btn>
      {parts && <Btn kind="ghost" icon={Layers} disabled={busy || !view.n} onClick={() => void out('xlsx', true)}>{L('كل الأقسام في ملف', 'All departments, one file')}</Btn>}
    </div>
    {custom && <Card title={L('ماذا يشمل التقرير؟', 'What should the report cover?')} aside={<select aria-label={L('الأصناف', 'SKUs')} value={sku} onChange={e => choose({ sku: e.target.value })}><option value="">{L('كل الأصناف', 'All SKUs')}</option><optgroup label={L('مجموعة', 'Group')}>{[...new Set(skusOf('').map(x => x.cat))].map(g => <option key={g} value={'g:' + g}>{g}</option>)}</optgroup><optgroup label={L('صنف واحد', 'One SKU')}>{skusOf('').map(x => <option key={x.code} value={'s:' + x.code}>{x.name}</option>)}</optgroup></select>}>
      <div className="items">{ITEMS().map(g => <div key={g.l} role="group" aria-label={g.l}><b>{g.l}</b><div>{g.items.map(x => { const on = pickd.ids.includes(x.id); return <button key={x.id} aria-pressed={on} onClick={() => choose({ ids: on ? pickd.ids.filter(i => i !== x.id) : [...pickd.ids, x.id] })}>{on && <Check />}{x.l}</button>; })}</div></div>)}</div>
      {pickd.ids.length > 0 && <Btn kind="ghost" onClick={() => choose({ ids: [] })}>{L('إلغاء كل الاختيارات', 'Clear the selection')}</Btn>}</Card>}
    {tables.length > 0 && <div className="row mut"><span>{L('يصدر باسم', 'Issued by')}: <b>{preparer()}</b></span><Btn kind="ghost" icon={Signature} onClick={openReportSettings}>{L('الشعار والمُعدّ والموقّعون', 'Logo, preparer, signatories')}</Btn></div>}
    {!tables.length ? <Empty icon={CalendarDays} title={custom && !items.length ? L('اختر بنداً واحداً على الأقل', 'Choose at least one item') : who === 'iso' ? L('لا توجد شهادات أو إجابات بعد', 'No certificates or answers yet') : view.n ? L('لا حركة مسجلة لهذا القسم', 'Nothing recorded for this department') : L('لا توجد بيانات لهذه الفترة', 'No data for this period')}><p>{custom && !items.length ? L('اضغط على GRN أو المرتجع أو غيرهما في الأعلى.', 'Press GRN, returns or another item above.') : who === 'iso' ? L('أضفها من صفحة الجودة.', 'Add them on the Quality page.') : L('اختر فترة أخرى أو أدخل بيانات اليوم.', 'Choose another period or enter data for the day.')}</p></Empty> : <>
      {err && <div className="kpis auto">{([[L('أخطاء قائمة', 'Open errors'), err.open.length, 1], [L('أولوية عالية', 'High priority'), err.open.filter(x => x.pri === L('عالية', 'High')).length, 1], [L('سببها مثبت', 'Cause proven'), err.open.filter(x => x.proven).length, 0], [L('لها تصحيح جاهز', 'Correction ready'), err.open.filter(x => x.fix).length, 0], [L('صُححت', 'Corrected'), err.fixed.length, 0]] as [string, number, number][]).map(([l, v, bad]) => <div className="kpi" key={l}><span>{l}</span><b className={cx('num', bad > 0 && v > 0 && 't-bad')}>{fmtq(v)}</b></div>)}</div>}
      {(who === 'company' || sec) && perf && <><div className="kpis auto">{view.k.map(({ x, v, ch }) => <div className="kpi" key={who + x.k + (x.den ?? '')}><span>{x.l}</span><b className={cx('num', x.agg !== 'ratio' && v != null && v < 0 && 't-bad')}>{v == null ? '—' : isPct(x) ? pct(v) : fmtq(x.agg === 'ratio' ? Math.round(v) : v)}</b><small>{ch != null && Math.abs(ch) >= .001 ? <><em className={cx('num', x.good && (ch * x.good > 0 ? 'ok' : 'bad'))}>{ch > 0 ? <ArrowUp /> : <ArrowDown />}{pct(Math.abs(ch), 0)}</em><span>{L('عن الفترة السابقة', 'vs previous')}</span></> : null}</small></div>)}</div>
        {view.st.length > 1 && <Card title={`${main.l}${L('، ', ', ')}${span === 'year' ? L('حسب الشهر', 'by month') : L('حسب اليوم', 'by day')}`}><Columns label={main.l} name={main.l} color="s1" height={230} cats={view.st.map(s => (span === 'year' ? monthName(s.k).split(' ')[0] : shortDate(s.k)))} vals={view.st.map(s => total(s.ds, main))} /></Card>}</>}
      {tables.map((t, i) => <Card key={who + t.name + i} title={t.title} aside={<span className="mut">{t.sub}</span>}><TableView t={t} /></Card>)}</>}
  </div>;
}
