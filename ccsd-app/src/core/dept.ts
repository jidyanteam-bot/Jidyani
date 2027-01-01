/* Department, company, process and ISO reports. They are lists of tables, like every other report. */
import { activeProducts, calcSku } from './calc';
import { L } from './i18n';
import { check, checkCert, EDITIONS, type Std } from './iso';
import { analyseProcesses, capaState, fmea, kindName, problemsIn, proposals, ruleName, skuSignals, stratify, type CapaState } from './process';
import { COMPANY, SECTIONS, before, change, daysIn, isPct, periodName, total, type DayM, type Measure, type Period, type Sec, type Section } from './sections';
import { quality } from './spc';
import { S, listQ } from './store';
import { addDays, diffDays, longDate, monthName, pct, today } from './util';
import type { Col, Table } from './reports';
import type { Capa, Cert } from './types';

type Cell = Table['rows'][number][number];
export const c = (h: string, t: Col['t'] = 'num', w = t === 'text' ? 22 : 13): Col => ({ h, t, w });
export const stdList = Object.keys(EDITIONS) as Std[];
export const answerName = (a: string | null) => ({ yes: L('مطبق', 'In place'), part: L('جزئي', 'Partly'), no: L('غير مطبق', 'Not in place'), na: L('لا ينطبق', 'Not applicable') } as Record<string, string>)[a ?? ''] ?? L('لم يُجب', 'Not answered');
export const stateName = (s: CapaState) => ({ open: L('مفتوح', 'Open'), late: L('متأخر', 'Late'), check: L('قيد التحقق', 'Being verified'), good: L('فعّال', 'Effective'), back: L('عادت المشكلة', 'Problem came back') })[s];
/** Last day of the period that has data: the point from which "recent" is measured. */
const endOf = (p: Period, ds: DayM[]) => ds[ds.length - 1]?.date ?? (p.span === 'day' ? p.arg : today());

const periodLine = (p: Period, ds: DayM[]) => {
  const thin = ds.filter(d => d.thin).length, n = p.span === 'day' ? '' : ` · ${ds.length} ${L('يوم مسجل', 'recorded days')}`;
  return periodName(p) + n + (thin ? ` · ${L(`${thin} يوماً قديماً دون تفاصيل الأقسام`, `${thin} old days without department details`)}` : '');
};
export function kpis(name: string, title: string, ms: Measure[], p: Period, ds: DayM[], was: DayM[], q: Period): Table {
  const per = p.span !== 'day';
  return { name, title, sub: periodLine(p, ds), cols: [c(L('المؤشر', 'Measure'), 'text', 30), c(L('القيمة', 'Value'), 'num', 16), ...(per ? [c(L('متوسط اليوم', 'Daily average'), 'num', 16)] : []), c(periodName(q), 'num', 22), c(per ? L('التغير لليوم الواحد', 'Change per day') : L('التغير', 'Change'), 'pct', 14)],
    rows: ms.map(x => { const v = total(ds, x); return [x.l, v, ...(per ? [x.agg === 'sum' && v != null && ds.length ? Math.round(v / ds.length * 10) / 10 : null] : []), total(was, x), change(ds, was, x)]; }), types: ms.map(x => (isPct(x) ? ['text', 'pct', ...(per ? ['pct'] : []), 'pct', 'pct'] : undefined) as Col['t'][] | undefined) };
}
/** By day inside a month, by month inside a year, and the last 14 recorded days for a single day. */
export function steps(p: Period): { k: string; ds: DayM[] }[] {
  if (p.span === 'year') return Array.from({ length: 12 }, (_, i) => `${p.arg}-${String(i + 1).padStart(2, '0')}`).map(m => ({ k: m, ds: daysIn({ span: 'month', arg: m }) })).filter(x => x.ds.length);
  if (p.span === 'month') return daysIn(p).map(d => ({ k: d.date, ds: [d] }));
  const out: { k: string; ds: DayM[] }[] = []; for (let i = 0; i < 40 && out.length < 14; i++) { const d = daysIn({ span: 'day', arg: addDays(p.arg, -i) }); if (d.length) out.unshift({ k: d[0].date, ds: d }); } return out;
}
export function series(name: string, title: string, ms: Measure[], p: Period): Table {
  const st = steps(p), year = p.span === 'year';
  return { name, title, sub: p.span === 'day' ? L('آخر 14 يوماً مسجلاً', 'Last 14 recorded days') : periodName(p), cols: [c(year ? L('الشهر', 'Month') : L('التاريخ', 'Date'), 'text', 16), ...(year ? [c(L('الأيام', 'Days'))] : []), ...ms.map(x => c(x.l, isPct(x) ? 'pct' : 'num', 15))],
    rows: st.map(({ k, ds }) => [year ? monthName(k) : k, ...(year ? [ds.length] : []), ...ms.map(x => total(ds, x))]),
    ...(p.span === 'day' ? {} : { total: [L('الإجمالي', 'Total'), ...(year ? [st.reduce((a, x) => a + x.ds.length, 0)] : []), ...ms.map(x => total(st.flatMap(s => s.ds), x))] }) };
}
export function bySku(sec: Section, ds: DayM[], p: Period): Table | null {
  if (!sec.sku.length) return null; const have = ds.filter(d => S.days.has(d.date)); if (!have.length) return null;
  const rows = activeProducts().map(pr => {
    const v = sec.sku.map(() => null as number | null);
    for (const d of have) { const r = S.days.get(d.date)!.data[pr.code]; if (!r) continue; const k = calcSku(r); sec.sku.forEach((x, i) => { const y = x.get(k, r); if (y != null) v[i] = x.last ? y : (v[i] ?? 0) + y; }); }
    return [pr.name, pr.cat, ...v] as Cell[];
  }).filter(r => r.slice(2).some(v => v != null && v !== 0));
  return { name: L('الأصناف', 'SKUs'), title: L(`${sec.name}: حسب الصنف`, `${sec.name}: by SKU`), sub: periodName(p) + (have.length < ds.length ? ` · ${L(`تفاصيل الأصناف متاحة لـ ${have.length} من ${ds.length} يوماً`, `SKU details kept for ${have.length} of ${ds.length} days`)}` : ''),
    cols: [c(L('الصنف', 'SKU'), 'text', 24), c(L('المجموعة', 'Group'), 'text', 22), ...sec.sku.map(x => c(x.l, x.v ? 'var' : 'num'))], rows, total: [L('الإجمالي', 'Total'), '', ...sec.sku.map((_, i) => rows.reduce((a, r) => a + Number(r[i + 2] ?? 0), 0))] };
}
function findings(ds: DayM[], kinds: string[] | undefined, title: string): Table {
  const ps = problemsIn(ds, kinds), rows = ps.sort((a, b) => b.rpn.v - a.rpn.v || Math.abs(b.size) - Math.abs(a.size)).slice(0, 60);
  return { name: L('الأخطاء', 'Errors'), title, sub: L(`${ps.length} خطأ${ds.length > 31 ? ' في آخر 31 يوماً مسجلاً' : ''}`, `${ps.length} errors${ds.length > 31 ? ' in the last 31 recorded days' : ''}`), cols: [c(L('التاريخ', 'Date'), 'text', 12), c(L('الصنف', 'SKU'), 'text', 22), c(L('المشكلة', 'Problem'), 'text', 24), c(L('الفرق', 'Size'), 'var'), c(L('السبب', 'Cause'), 'text', 38), c(L('مثبت', 'Proven'), 'text', 9), c(L('الإجراء الوقائي', 'Preventive action'), 'text', 46)],
    rows: rows.map(x => [x.date, x.p.name, kindName(x.kind), x.size, x.causes[0]?.title ?? '', x.causes[0]?.proven ? L('نعم', 'Yes') : L('لا', 'No'), x.causes[0]?.prevent ?? '']) };
}
export function actions(to: string, sec?: Sec): Table {
  const open = listQ<Capa>('capa').filter(x => !sec || x.sec === sec), pro = proposals(to).filter(x => !sec || x.sec === sec);
  return { name: L('الإجراءات', 'Actions'), title: L('الإجراءات التصحيحية والوقائية', 'Corrective and preventive actions'), sub: L('المقترحات مبنية على آخر 30 يوماً', 'Proposals are based on the last 30 days'), cols: [c(L('الموضوع', 'Subject'), 'text', 40), c(L('السبب', 'Cause'), 'text', 38), c(L('الإجراء', 'Action'), 'text', 38), c(L('لمنع التكرار', 'Prevention'), 'text', 40), c(L('المسؤول', 'Owner'), 'text', 14), c(L('الموعد', 'Due'), 'text', 12), c(L('الحالة', 'State'), 'text', 14)],
    rows: [...open.map(x => [x.title, x.why, x.act, x.prevent, x.owner ?? '', x.due, stateName(capaState(x).s)]), ...pro.map(x => [x.title, x.why, x.act, x.prevent, '', '', L('مقترح', 'Proposed')])] };
}
const keep = (ts: (Table | null)[]) => ts.filter((t): t is Table => !!t && t.rows.length > 0);

export function deptReport(id: Sec, p: Period): Table[] {
  const sec = SECTIONS().find(s => s.id === id)!, ds = daysIn(p); if (!ds.length) return []; const q = before(p), was = daysIn(q), T = (t: Table | null) => t && { ...t, name: `${sec.name} ${t.name}` };
  return keep([kpis(L('الأداء', 'Performance'), L(`تقرير ${sec.name}`, `${sec.name} report`), sec.ms, p, ds, was, q), series(L('التسلسل', 'Over time'), L(`${sec.name}: عبر الوقت`, `${sec.name}: over time`), sec.ms, p), bySku(sec, ds, p), sec.kinds.length ? findings(ds, sec.kinds, L(`${sec.name}: الأخطاء وأسبابها`, `${sec.name}: errors and causes`)) : null, actions(endOf(p, ds), id)].map(T));
}
export function allDepts(p: Period): Table[] { return SECTIONS().flatMap(s => deptReport(s.id, p)); }

/** One line for each department, judged by its own checks. */
export function scorecard(p: Period) {
  const ds = daysIn(p), was = daysIn(before(p));
  return SECTIONS().map(s => { const m = s.ms.find(x => x.k === s.main) ?? s.ms[0], n = (k: string) => ds.reduce((a, d) => a + (d.m[k] ?? 0), 0), q = s.check ? quality(n(s.check[0]), n(s.check[1])) : null; return { s, m, v: total(ds, m), ch: change(ds, was, m), q }; });
}
export function companyReport(p: Period): Table[] {
  const ds = daysIn(p); if (!ds.length) return []; const q = before(p), was = daysIn(q), A = analyseProcesses(ds), sc = scorecard(p), ch = ['horeca', 'safia', 'csd'] as const, all = ds.reduce((a, d) => a + ch.reduce((t, k) => t + (d.m[k] ?? 0), 0), 0), full = ds.some(d => !d.thin);
  const sku = bySku({ id: 'stock', name: L('الشركة', 'Company'), main: '', ms: [], kinds: [], sku: [{ l: L('إجمالي الصرف', 'Total issue'), get: k => k.gi }, { l: L('المرتجع', 'Returns'), get: k => k.J }, { l: L('التالف', 'Damage'), get: k => k.K }, { l: 'GRN', get: k => k.M }, { l: L('آخر رصيد فعلي', 'Last physical'), get: k => k.P, last: true }] }, ds, p); sku?.rows.sort((a, b) => Number(b[2]) - Number(a[2]));
  return keep([
    kpis(L('أداء الشركة', 'Company'), L('تقرير أداء الشركة', 'Company performance report'), COMPANY(), p, ds, was, q),
    { name: L('بطاقة الأقسام', 'Scorecard'), title: L('أداء الأقسام', 'Department scorecard'), sub: periodLine(p, ds), cols: [c(L('القسم', 'Department'), 'text', 22), c(L('المؤشر', 'Measure'), 'text', 26), c(L('القيمة', 'Value')), c(L('التغير لليوم', 'Change per day'), 'pct'), c(L('فحوص', 'Checks')), c(L('أخطاء', 'Errors')), c(L('نسبة الخطأ', 'Error rate'), 'pct'), c(L('مستوى سيجما', 'Sigma level'))], rows: full ? sc.map(x => [x.s.name, x.m.l, x.v, x.ch, x.q?.checks ?? null, x.q?.checks ? x.q.defects : null, x.q?.rate ?? null, x.q?.sigma == null ? null : Math.round(x.q.sigma * 10) / 10]) : [] },
    { name: L('حصص القنوات', 'Channel mix'), title: L('حصص القنوات', 'Channel mix'), sub: periodName(p), cols: [c(L('القناة', 'Channel'), 'text'), c(L('الكمية', 'Quantity')), c(L('الحصة', 'Share'), 'pct')], rows: all ? ch.map(k => { const v = ds.reduce((a, d) => a + (d.m[k] ?? 0), 0); return [{ horeca: 'Horeca', safia: 'Safia', csd: 'CSD' }[k], v, v / all]; }) : [] },
    series(L('عبر الوقت', 'Over time'), L('أداء الشركة عبر الوقت', 'Company performance over time'), COMPANY(), p),
    sku, full ? procTable(A) : null, findings(ds, undefined, L('أهم الأخطاء وأسبابها', 'Main errors and causes')), actions(endOf(p, ds))]);
}
const trendName = (t: number) => (t > 0 ? L('يسوء فعلاً', 'Really worse') : t < 0 ? L('يتحسن فعلاً', 'Really better') : L('لا تغير مؤكد', 'No certain change'));
export function procTable(A: ReturnType<typeof analyseProcesses>): Table {
  return { name: L('العمليات', 'Processes'), title: L('أداء العمليات', 'Process performance'), sub: A.rty == null ? '' : L(`العمل الصحيح من أول مرة عبر كل العمليات: ${pct(A.rty)}`, `Work right the first time through every process: ${pct(A.rty)}`), cols: [c(L('العملية', 'Process'), 'text', 24), c(L('ما يُعد خطأ', 'What counts as an error'), 'text', 34), c(L('فحوص', 'Checks')), c(L('أخطاء', 'Errors')), c(L('نسبة الخطأ', 'Error rate'), 'pct'), c('DPMO'), c(L('مستوى سيجما', 'Sigma level')), c(L('الضبط', 'Control'), 'text', 16), c(L('الاتجاه', 'Trend'), 'text', 18)],
    rows: A.list.filter(x => x.q.checks).map(x => [x.p.name, x.p.what, x.q.checks, x.q.defects, x.q.rate, x.q.dpmo, Math.round(x.q.sigma! * 10) / 10, x.stable ? L('مستقرة', 'Stable') : L('خارج الضبط', 'Out of control'), trendName(x.trend)]) };
}
export function processReport(p: Period): Table[] {
  const ds = daysIn(p).filter(d => !d.thin); if (!ds.length) return []; const A = analyseProcesses(ds), st = stratify(ds), to = endOf(p, ds);
  return keep([procTable(A),
    { name: L('إشارات الضبط', 'Control signals'), title: L('إشارات مخططات الضبط', 'Control chart signals'), sub: L('ما يخرج عن التغير الطبيعي وله سبب يستحق البحث', 'What goes beyond ordinary variation and has a cause worth finding'), cols: [c(L('العملية', 'Process'), 'text', 24), c(L('التاريخ', 'Date'), 'text', 14), c(L('الإشارة', 'Signal'), 'text', 40)], rows: A.list.flatMap(x => x.chart.signals.map(s => [x.p.name, x.dates[s.i], ruleName(s)])) },
    { name: L('انحراف الأصناف', 'SKU drift'), title: L('أصناف خرجت عن نطاقها أو تنحرف ببطء', 'SKUs outside their range or drifting'), sub: longDate(to), cols: [c(L('الصنف', 'SKU'), 'text', 24), c(L('النوع', 'Type'), 'text', 16), c(L('المجموع', 'Total'), 'var'), c(L('التفصيل', 'Detail'), 'text', 60)], rows: skuSignals(to).map(x => [x.name, x.drift ? L('انحراف بطيء', 'Slow drift') : L('خارج النطاق', 'Out of range'), x.size, x.text]) },
    { name: L('أين تقع الأخطاء', 'Where'), title: L('أين تقع فروقات الجرد وأين لا تقع', 'Where count variances are, and are not'), sub: L(`المعدل العام ${pct(st.all.c ? st.all.b / st.all.c : null)}`, `Overall rate ${pct(st.all.c ? st.all.b / st.all.c : null)}`), cols: [c(L('التقسيم', 'Split'), 'text', 14), c('', 'text', 26), c(L('فحوص', 'Checks')), c(L('فروقات', 'Variances')), c(L('النسبة', 'Rate'), 'pct'), c(L('أعلى من الصدفة', 'Beyond chance'), 'text', 16)], rows: st.rows.filter(r => r.real || r.type !== L('الصنف', 'SKU')).map(r => [r.type, r.k, r.c, r.b, r.rate, r.real ? L('نعم', 'Yes') : L('لا', 'No')]) },
    { name: 'FMEA', title: L('تحليل أنماط الفشل FMEA', 'Failure modes (FMEA)'), sub: L('الأولوية = الشدة × التكرار × صعوبة الاكتشاف', 'Priority = severity × occurrence × detection'), cols: [c(L('الفشل', 'Failure'), 'text', 20), c(L('السبب', 'Cause'), 'text', 34), c(L('المرات', 'Times')), c(L('الشدة', 'Severity')), c(L('التكرار', 'Occurrence')), c(L('الاكتشاف', 'Detection')), c('RPN'), c(L('الإجراء الوقائي', 'Prevention'), 'text', 46)], rows: fmea(ds).map(e => [kindName(e.kind), e.cause, e.n, e.s, e.o, e.d, e.rpn, e.act]) },
    actions(to)]);
}
export function isoReport(): Table[] {
  const now = today();
  return keep([
    { name: L('الشهادات', 'Certificates'), title: L('سجل شهادات ISO', 'ISO certificates'), sub: longDate(now), cols: [c(L('المعيار', 'Standard'), 'text', 24), c(L('الإصدار', 'Edition'), 'text', 10), c(L('الرقم', 'Number'), 'text', 18), c(L('الجهة المانحة', 'Certification body'), 'text', 22), c(L('جهة الاعتماد', 'Accreditation'), 'text', 16), c(L('الإصدار في', 'Issued'), 'text', 12), c(L('الانتهاء', 'Expires'), 'text', 12), c(L('الأيام المتبقية', 'Days left')), c(L('نتيجة الفحص', 'Result'), 'text', 60)], rows: listQ<Cert>('cert').map(x => [EDITIONS[x.std as Std]?.name() ?? x.std, x.edition, x.no, x.body, x.accreditor ?? '', x.issued, x.expires, diffDays(now, x.expires), checkCert(x).map(f => f.text).join(' | ')]) },
    ...stdList.map(k => { const r = check(k); return { name: `ISO ${k}`, title: L(`جاهزية ${EDITIONS[k].name()}`, `${EDITIONS[k].name()} readiness`), sub: L(`الجاهزية ${pct(r.score, 0)}، أُجيب ${r.answered} من ${r.of}. فحص ذاتي وليس شهادة`, `Readiness ${pct(r.score, 0)}, ${r.answered} of ${r.of} answered. A self-check, not a certificate`), cols: [c(L('البند', 'Clause'), 'text', 9), c(L('السؤال', 'Question'), 'text', 60), c(L('النتيجة', 'Result'), 'text', 14), c(L('الدليل', 'Evidence'), 'text', 50), c(L('المصدر', 'Source'), 'text', 14)], rows: r.answered ? r.list.map(x => [x.n, x.q, answerName(x.a), x.e, x.by === 'app' ? L('بيانات التطبيق', 'App data') : x.by ? L('إجابة', 'Answer') : '']) : [] } as Table; })]);
}
