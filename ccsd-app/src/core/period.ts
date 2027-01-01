/* The four parts of the monthly and yearly report. One entry, report(), serves the day too. */
import { activeProducts, calcSku, type Calc } from './calc';
import { PARTS, correctedTable, dailyReport, dayErrors, kindLabel, kindsOf, partName, planTable, preventionTable, sumOf, type Open, type Part, type Who } from './daily';
import { bySku, c, endOf, keep, kpis, periodLine, procTable, scorecard, series, steps } from './dept';
import { L } from './i18n';
import { analyseProcesses } from './process';
import { TYPES } from './rca';
import type { Table } from './reports';
import { COMPANY, SECTIONS, before, change, daysIn, isPct, periodName, total, type DayM, type Measure, type Period, type Section } from './sections';
import { S, listQ } from './store';
import { N } from './util';
import type { Close, Row } from './types';

type Cell = Table['rows'][number][number];
export type Get = (k: Calc, r: Row) => number | null;
const nth = (p: Period) => (p.span === 'month' ? L('الشهر', 'the month') : L('السنة', 'the year')), sumK = (ds: DayM[], k: string) => ds.reduce((a, d) => a + N(d.m[k]), 0);
/** A day without details still has the totals of each SKU for these. */
export type Old = 'gi' | 'ret' | 'dmg' | 'grn';
/** One figure of one SKU over some days; null when none of them recorded the SKU. */
export function skuSum(ds: DayM[], code: string, get: Get, old?: Old, last: boolean | 'first' = false) {
  let v: number | null = null; for (const { date } of ds) { const r = S.days.get(date), x = r ? (r.data[code] ? get(calcSku(r.data[code]), r.data[code]) : null) : old ? S.months.get(date.slice(0, 7))?.daily[date]?.sku?.[code]?.[old] ?? null : null; if (x != null) v = last === 'first' ? v ?? x : last ? x : (v ?? 0) + x; } return v;
}
const mainCol = (sec?: Section) => (sec ? sec.sku.find(x => x.l === L('الإجمالي', 'Total')) ?? (sec.id === 'stock' ? sec.sku[sec.sku.length - 1] : sec.sku.find(x => !x.v && !x.last)) : undefined);

/* ---------- 1. totals ---------- */
function totals(p: Period, sec?: Section): Table[] {
  const ds = daysIn(p), q = before(p), was = daysIn(q), sub = periodLine(p, ds), ms = (sec?.ms ?? COMPANY()).filter(x => x.agg !== 'ratio'), name = sec?.name ?? L('الشركة', 'Company');
  const k = kpis(L('المجاميع', 'Totals'), L(`${name}: مجاميع ${nth(p)}`, `${name}: totals of ${nth(p)}`), ms, p, ds, was, q), time = { ...series(L('عبر الوقت', 'Over time'), p.span === 'year' ? L(`${name}: مجاميع كل شهر`, `${name}: totals of each month`) : L(`${name}: مجاميع كل يوم`, `${name}: totals of each day`), ms, p) };
  const prods = activeProducts(), cats = [...new Set(prods.map(x => x.cat))], full = ds.filter(d => S.days.has(d.date)), part = full.length < ds.length ? L(` · من ${full.length} يوماً لها تفاصيل`, ` · from the ${full.length} days that have details`) : '';
  const group = (cols: { l: string; get: Get; last?: boolean; old?: Old }[]): Table => { const all = cols.every(x => x.old), rows: Cell[][] = cats.map(g => { const ps = prods.filter(x => x.cat === g); return [g, ps.length, ...cols.map(x => ps.reduce((a, y) => a + N(skuSum(ds, y.code, x.get, x.old, x.last)), 0))]; }); return { name: L('المجموعات', 'Groups'), title: L(`${name}: حسب المجموعة`, `${name}: by group`), sub: sub + (all ? '' : part), cols: [c(L('المجموعة', 'Group'), 'text'), c(L('الأصناف', 'SKUs')), ...cols.map(x => c(x.l))], rows: full.length || all ? rows : [], total: [L('الإجمالي', 'Total'), ...sumOf(rows, cols.length + 2)] }; };
  if (sec) { const cols = sec.sku.filter(x => !x.v); return keep([k, cols.length > 0 && group(cols), time]); }
  const a = ds[0].m, z = ds[ds.length - 1].m, wave = sumK(ds, 'wave'), gi = sumK(ds, 'gi'), dep = sumK(ds, 'dep'), grn = sumK(ds, 'grn'), J = sumK(ds, 'J'), flow = grn + J - gi - dep, move = (l: string, v: number): Cell[] => [l, v, v, null], adj = [z.O - a.bo - flow, z.P - a.po - flow];
  const thin = ds.some(d => d.thin), ch: Cell[][] = ([['Horeca', 'ndH', 'iH'], ['Safia', 'ndS', 'iS'], ['CSD', 'ndC', 'iC'], ['LKD', '', 'lkd'], ['KD', '', 'kd'], ['DEPOT', '', 'dpt']] as const).map(([l, w, i]) => { const x = w ? sumK(ds, w) : null, y = sumK(ds, i); return [l, x, y, N(x) + y, gi ? (N(x) + y) / gi : null, w ? null : sumK(ds, i + 'N')]; }), g5 = SECTIONS().find(s => s.id === 'g5')!;
  return keep([
    a.bo != null && { name: L('الحركة', 'Movement'), title: L(`حركة ${nth(p)} من الافتتاح إلى الإقفال`, `Movement of ${nth(p)}, opening to closing`), sub, cols: [c(L('البند', 'Item'), 'text', 38), c(L('دفتري SAP', 'SAP book')), c(L('فعلي', 'Physical')), c(L('الفرق', 'Var'), 'var')],
      rows: [[L('رصيد أول يوم مسجل', 'Balance of the first recorded day'), a.bo, a.po, a.po - a.bo], move(L('− موجة الغد', '− Next-day wave'), wave), move(L('− صرف اليوم', '− Intra-day issue'), gi - wave), move(L('− صرف الأقسام', '− Department issue'), dep), move(L('+ الاستلام GRN', '+ Received GRN'), grn), move(L('+ المرتجع', '+ Returns'), J), [L('± فروق الافتتاح بين الأيام', '± Opening differences between days'), adj[0], adj[1], adj[1] - adj[0]]], total: [L('= رصيد آخر يوم مسجل', '= Balance of the last recorded day'), z.O, z.P, z.P - z.O] },
    k, group([{ l: L('إجمالي الصرف', 'Total issue'), get: x => x.gi, old: 'gi' }, { l: 'GRN', get: x => x.M, old: 'grn' }, { l: L('المرتجع', 'Returns'), get: x => x.J, old: 'ret' }, { l: L('التالف', 'Damage'), get: x => x.K, old: 'dmg' }]),
    !thin && { name: L('القنوات', 'Channels'), title: L('مجاميع القنوات والتحميل', 'Channel and loading totals'), sub, cols: [c(L('القناة', 'Channel'), 'text'), c(L('موجة الغد', 'Next-day wave')), c(L('صرف اليوم', 'Intra-day issue')), c(L('الإجمالي', 'Total')), c(L('الحصة', 'Share'), 'pct'), c(L('عدد التحميلات', 'Loads'))], rows: ch, total: [L('الإجمالي', 'Total'), wave, gi - wave, gi, gi ? 1 : null, sumK(ds, 'lkdN') + sumK(ds, 'kdN') + sumK(ds, 'dptN')] },
    { name: L('الأقسام', 'Departments'), title: L('مجموع كل قسم', 'Total of each department'), sub, cols: [c(L('القسم', 'Department'), 'text', 24), c(L('المجموع', 'Total of'), 'text', 30), c(L('القيمة', 'Value')), c(periodName(q), 'num', 20), c(L('التغير لليوم الواحد', 'Change per day'), 'pct', 14)], rows: SECTIONS().map(s => { const x = s.ms.find(y => y.k === s.main)!; return [s.name, x.l, total(ds, x), total(was, x), change(ds, was, x)]; }) },
    sumK(ds, 'g5C') > 0 && kpis(L('5 جالون', '5 Gallon'), L('مجاميع 5 جالون', '5 Gallon totals'), g5.ms.filter(x => x.agg !== 'ratio'), p, ds, was, q), time]);
}

/* ---------- 2. details ---------- */
/** SKU by day in a month, SKU by month in a year. */
export function matrix(p: Period, title: string, name: string, get: Get, old?: Old, last: boolean | 'first' = false, prods = activeProducts()): Table {
  const st = steps(p), ds = daysIn(p), rows = prods.map(x => { const v = st.map(s => skuSum(s.ds, x.code, get, old, last)); return [x.name, ...v, ...(last ? [] : [v.reduce((a: number, y) => a + N(y), 0)])] as Cell[]; }).filter(r => r.slice(1).some(v => N(v as number) !== 0));
  return { name, title, sub: periodLine(p, ds), cols: [c(L('الصنف', 'SKU'), 'text', 24), ...st.map(s => c(p.span === 'year' ? s.k : String(+s.k.slice(8)), 'num', p.span === 'year' ? 11 : 8)), ...(last ? [] : [c(L('الإجمالي', 'Total'))])], rows, total: [L('الإجمالي', 'Total'), ...sumOf(rows, st.length + (last ? 1 : 2))] };
}
function details(p: Period, sec?: Section): Table[] {
  const ds = daysIn(p), by = p.span === 'year' ? L('حسب الشهر', 'by month') : L('حسب اليوم', 'by day'), log = (ms: Measure[], name: string) => series(L('السجل', 'Log'), p.span === 'year' ? L(`${name}: كل شهر`, `${name}: every month`) : L(`${name}: كل يوم`, `${name}: every day`), ms, p);
  if (sec) { const m = mainCol(sec), t = bySku(sec, ds, p); return keep([t, m && matrix(p, `${sec.name}: ${m.l}${L('، ', ', ')}${by}`, L('الأصناف عبر الوقت', 'SKUs over time'), m.get, undefined, m.last), log(sec.ms, sec.name)]); }
  const all = (name: string, title: string, sku: Section['sku']) => { const t = bySku({ id: 'stock', name: title, main: '', ms: [], kinds: [], sku }, ds, p); return t && { ...t, name }; }, trip = (f: 'lkd' | 'kd' | 'dpt') => (_: Calc, r: Row) => (Array.isArray(r[f]) ? (r[f] as unknown[]).filter(v => N(v)).length : 0);
  return keep([
    all(L('حركة الأصناف', 'SKU movement'), L('حركة الأصناف', 'SKU movement'), [{ l: L('موجة الغد', 'Wave'), get: k => k.D }, { l: L('صرف اليوم', 'Issue'), get: k => k.E }, { l: 'GRN', get: k => k.M }, { l: L('المرتجع', 'Returns'), get: k => k.J }, { l: L('التالف', 'Damage'), get: k => k.K }, { l: L('صرف الأقسام', 'Dept issue'), get: k => k.N }, { l: L('مجموع فرق الجرد', 'Sum of count var'), get: k => (k.counted ? k.H : null), v: true }, { l: L('آخر دفتري', 'Last book'), get: k => k.O, last: true }, { l: L('آخر فعلي', 'Last physical'), get: k => k.P, last: true }]),
    all(L('القنوات والتحميل', 'Channels'), L('القنوات والتحميل', 'Channels and loads'), [{ l: 'Horeca', get: k => k.ndH + k.iH }, { l: 'Safia', get: k => k.ndS + k.iS }, { l: 'CSD', get: k => k.ndC + k.iC }, { l: 'LKD', get: k => k.lkdT }, { l: L('عدد LKD', 'LKD loads'), get: trip('lkd') }, { l: 'KD', get: k => k.kdT }, { l: L('عدد KD', 'KD loads'), get: trip('kd') }, { l: 'DEPOT', get: k => k.dpT }, { l: L('عدد DEPOT', 'DEPOT loads'), get: trip('dpt') }, { l: 'LoadOut', get: k => k.ilo }]),
    all(L('المرتجعات', 'Returns'), L('المرتجعات', 'Returns'), SECTIONS().find(s => s.id === 'returns')!.sku), all(L('مطابقة SAP', 'SAP check'), L('مطابقة SAP', 'SAP reconciliation'), SECTIONS().find(s => s.id === 'recon')!.sku),
    matrix(p, `${L('إجمالي الصرف لكل صنف، ', 'Total issue of each SKU, ')}${by}`, L('الصرف عبر الوقت', 'Issue over time'), k => k.gi, 'gi'), matrix(p, `${L('المرتجع لكل صنف، ', 'Returns of each SKU, ')}${by}`, L('المرتجع عبر الوقت', 'Returns over time'), k => k.J, 'ret'), log(COMPANY(), L('الشركة', 'Company'))]);
}

/* ---------- 3. performance ---------- */
/** Compares the days of two periods; only a gap that ordinary day-to-day variation cannot explain (99%) is called a change. */
export function compare(x: Measure, ds: DayM[], was: DayM[]) {
  if (x.agg === 'last') return ''; const v = (a: DayM[]) => a.map(d => total([d], x)).filter((n): n is number => n != null), a = v(ds), b = v(was); if (a.length < 7 || b.length < 7) return L('بيانات غير كافية', 'Not enough data');
  const mean = (h: number[]) => h.reduce((s, y) => s + y, 0) / h.length, vr = (h: number[], m: number) => h.reduce((s, y) => s + (y - m) ** 2, 0) / (h.length - 1) / h.length, ma = mean(a), mb = mean(b), d = ma - mb, se = Math.sqrt(vr(a, ma) + vr(b, mb));
  return Math.abs(d) <= 2.7 * se + 1e-9 ? L('لا تغير مؤكد', 'No certain change') : x.good ? (d * x.good > 0 ? L('تحسن فعلي', 'Really better') : L('تراجع فعلي', 'Really worse')) : d > 0 ? L('ارتفاع فعلي', 'Really higher') : L('انخفاض فعلي', 'Really lower');
}
function performance(p: Period, sec?: Section): Table[] {
  const ds = daysIn(p), q = before(p), was = daysIn(q), sub = periodLine(p, ds), ms = sec?.ms ?? COMPANY(), name = sec?.name ?? L('الشركة', 'Company'), full = ds.filter(d => !d.thin), A = analyseProcesses(full), avg = (v: number | null, x: Measure, n: number) => (v == null || !n ? null : x.agg === 'sum' ? Math.round(v / n * 10) / 10 : v);
  const main = kpis(L('الأداء', 'Performance'), L(`${name}: أداء ${nth(p)}`, `${name}: performance of ${nth(p)}`), ms, p, ds, was, q), pctRow = ms.map(x => isPct(x));
  const perf: Table = { ...main, sub: `${sub} · ${L('المقارنة بمتوسط اليوم المسجل', 'compared per recorded day')}`, cols: [c(L('المؤشر', 'Measure'), 'text', 30), c(L('القيمة', 'Value'), 'num', 14), c(L('متوسط اليوم', 'Daily average'), 'num', 14), c(L(`متوسط اليوم، ${periodName(q)}`, `Daily average, ${periodName(q)}`), 'num', 20), c(L('التغير', 'Change'), 'pct'), c(L('التقييم', 'Assessment'), 'text', 20)], rows: ms.map(x => { const v = total(ds, x); return [x.l, v, avg(v, x, ds.length), avg(total(was, x), x, was.length), change(ds, was, x), compare(x, ds, was)]; }), types: pctRow.map(y => (y ? ['text', 'pct', 'pct', 'pct', 'pct', 'text'] : undefined)) };
  const peaks: Cell[][] = [], pt: Table['types'] = []; for (const x of ms) if (x.agg !== 'last') { const v = ds.map(d => ({ d: d.date, v: total([d], x) })).filter((y): y is { d: string; v: number } => y.v != null); if (v.length < 2) continue; const hi = v.reduce((a, b) => (b.v > a.v ? b : a)), lo = v.reduce((a, b) => (b.v < a.v ? b : a)); if (hi.v === lo.v) continue; peaks.push([x.l, hi.v, hi.d, lo.v, lo.d]); pt.push(isPct(x) ? ['text', 'pct', 'text', 'pct', 'text'] : undefined); }
  const col = mainCol(sec), get: Get | null = sec ? (sec.id === 'stock' ? null : col?.get ?? null) : k => k.gi, old: Old | undefined = sec ? undefined : 'gi', has = (a: DayM[]) => (old ? a.length : a.filter(d => S.days.has(d.date)).length), n = has(ds), m = has(was); let sku: Table | null = null;
  if (get && n) {
    const list = activeProducts().map(x => ({ x, v: N(skuSum(ds, x.code, get, old)), w: m ? N(skuSum(was, x.code, get, old)) : null })).filter(x => x.v || x.w).sort((a, b) => b.v - a.v), all = list.reduce((a, x) => a + x.v, 0); let run = 0;
    sku = { name: L('أداء الأصناف', 'SKU performance'), title: L(`${name}: أداء الأصناف`, `${name}: SKU performance`), sub: L('الفئة A تغطي أول 80% من الكمية، وB حتى 95%', 'Class A covers the first 80% of the quantity, B up to 95%'), cols: [c(L('الصنف', 'SKU'), 'text', 24), c(L('الفئة', 'Class'), 'text', 8), c(sec ? col!.l : L('إجمالي الصرف', 'Total issue')), c(L('الحصة', 'Share'), 'pct'), c(L('متوسط اليوم', 'Daily average')), c(L('متوسط الفترة السابقة', 'Previous average'), 'num', 16), c(L('التغير', 'Change'), 'pct')],
      rows: list.map(({ x, v, w }) => { const k = !v ? 'C' : run < .8 ? 'A' : run < .95 ? 'B' : 'C', a = v / n, b = w == null ? null : w / m; run += all ? v / all : 0; return [x.name, k, v, all ? v / all : null, Math.round(a * 10) / 10, b == null ? null : Math.round(b * 10) / 10, b ? (a - b) / b : null]; }) };
  }
  const sc = scorecard(p).filter(x => !sec || x.s.id === sec.id), proc = procTable(A);
  return keep([perf,
    !sec && full.length > 0 && { name: L('بطاقة الأقسام', 'Scorecard'), title: L('أداء الأقسام', 'Department scorecard'), sub, cols: [c(L('القسم', 'Department'), 'text', 22), c(L('المؤشر', 'Measure'), 'text', 26), c(L('القيمة', 'Value')), c(L('التغير لليوم', 'Change per day'), 'pct'), c(L('فحوص', 'Checks')), c(L('أخطاء', 'Errors')), c(L('نسبة الخطأ', 'Error rate'), 'pct'), c(L('مستوى سيجما', 'Sigma level'))], rows: sc.map(x => [x.s.name, x.m.l, x.v, x.ch, x.q?.checks ?? null, x.q?.checks ? x.q.defects : null, x.q?.rate ?? null, x.q?.sigma == null ? null : Math.round(x.q.sigma * 10) / 10]) },
    full.length > 0 && (sec ? { ...proc, sub, rows: proc.rows.filter(r => A.list.some(x => x.p.name === r[0] && x.p.sec === sec.id)) } : proc),
    { name: L('أعلى وأدنى يوم', 'Peaks'), title: L('أعلى يوم وأدنى يوم', 'Highest and lowest day'), sub, cols: [c(L('المؤشر', 'Measure'), 'text', 30), c(L('الأعلى', 'Highest')), c(L('تاريخه', 'On'), 'text', 14), c(L('الأدنى', 'Lowest')), c(L('تاريخه', 'On'), 'text', 14)], rows: peaks, types: pt },
    sku, series(L('عبر الوقت', 'Over time'), L(`${name}: عبر الوقت`, `${name}: over time`), ms, p)]);
}

/* ---------- 4. errors, solutions, prevention ---------- */
export function errorsIn(who: Who, p: Period) {
  const open: Open[] = [], fixed: ReturnType<typeof dayErrors>['fixed'] = [], ds = daysIn(p).filter(d => S.days.has(d.date)); for (const d of ds) { const e = dayErrors(who, d.date); open.push(...e.open); fixed.push(...e.fixed); } return { open, fixed, days: ds.length };
}
const LOG = 300;
function errors(who: Who, p: Period, sec?: Section): Table[] {
  const ds = daysIn(p), q = before(p), { open, fixed, days } = errorsIn(who, p), prev = errorsIn(who, q), name = sec?.name ?? L('الشركة', 'Company'), high = L('عالية', 'High'), abs = (a: Open[]) => a.reduce((t, x) => t + Math.abs(x.size), 0);
  const sub = periodName(p) + (days < ds.length ? L(` · من ${days} يوماً لها تفاصيل من أصل ${ds.length}`, ` · from ${days} of ${ds.length} days, those that have details`) : ` · ${ds.length} ${L('يوم مسجل', 'recorded days')}`);
  const sum: Cell[][] = kindsOf(sec, [...open, ...prev.open], [...fixed, ...prev.fixed]).map(k => { const o = open.filter(x => x.kind === k); return [kindLabel(k), o.length, prev.days ? prev.open.filter(x => x.kind === k).length : null, new Set(o.map(x => x.date)).size, abs(o), o.filter(x => x.proven).length, o.filter(x => x.pri === high).length, fixed.filter(f => f.what === k).length]; });
  const rep = new Map<string, Open[]>(), type = new Map<string, Open[]>(), into = (m: typeof rep, k: string, x: Open) => { const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); }, T = TYPES(); for (const x of open) { into(rep, x.same, x); into(type, x.proven ? T[x.type] ?? x.cause : L(`${x.cause} (محتمل)`, `${x.cause} (possible)`), x); }
  const again = [...rep.values()].filter(a => a.length > 1).sort((a, b) => b.length - a.length || abs(b) - abs(a)), size = abs(open); let run = 0;
  const log = [...open].sort((a, b) => b.rpn - a.rpn || Math.abs(b.size) - Math.abs(a.size)).slice(0, LOG).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.rpn - a.rpn));
  const closed = new Map(listQ<Close>('close').map(x => [x.date, x])), sign = ds.map(d => closed.get(d.date)).filter(x => !!x), unfil = ds.filter(d => N(d.m.unfil) > 0).length;
  return keep([
    { name: L('خلاصة الأخطاء', 'Summary'), title: L(`${name}: خلاصة أخطاء ${nth(p)}`, `${name}: errors of ${nth(p)}`), sub, cols: [c(L('النوع', 'Type'), 'text', 24), c(L('أخطاء قائمة', 'Open')), c(periodName(q), 'num', 18), c(L('أيام حدث فيها', 'Days affected')), c(L('مجموع الفروقات', 'Total difference')), c(L('سببه مثبت', 'Cause proven')), c(L('أولوية عالية', 'High priority')), c(L('صُحح', 'Corrected'))], rows: sum.length ? sum : [[L('لا أخطاء', 'No errors'), 0, prev.days ? 0 : null, 0, 0, 0, 0, 0]], total: [L('الإجمالي', 'Total'), open.length, prev.days ? prev.open.length : null, new Set(open.map(x => x.date)).size, size, open.filter(x => x.proven).length, open.filter(x => x.pri === high).length, fixed.length] },
    { name: L('الأسباب', 'Causes'), title: L('الأسباب الأكثر تأثيراً', 'Causes by effect'), sub: L('ابدأ بما يغطي 80% من الفروقات', 'Start with what covers 80% of the differences'), cols: [c(L('السبب', 'Cause'), 'text', 34), c(L('المرات', 'Times')), c(L('مجموع الفروقات', 'Total difference')), c(L('الحصة', 'Share'), 'pct'), c(L('تراكمي', 'Cumulative'), 'pct')], rows: [...type].sort((a, b) => abs(b[1]) - abs(a[1])).map(([k, a]) => [k, a.length, abs(a), size ? abs(a) / size : null, size ? (run += abs(a)) / size : null]) },
    { name: L('أخطاء متكررة', 'Repeated'), title: L('الأخطاء المتكررة وحلولها', 'Repeated errors and solutions'), sub: L('الأكثر تكراراً أولاً', 'Most frequent first'), cols: [c(L('الصنف', 'SKU'), 'text', 22), c(L('النوع', 'Type'), 'text', 18), c(L('المرات', 'Times')), c(L('مجموع الفروقات', 'Total difference')), c(L('آخر مرة', 'Last time'), 'text', 12), c(L('السبب', 'Cause'), 'text', 36), c(L('الإثبات', 'Evidence'), 'text', 12), c(L('الحل', 'Solution'), 'text', 38), c(L('الوقاية', 'Prevention'), 'text', 38)], rows: again.map(a => { const x = a[a.length - 1]; return [x.name, kindLabel(x.kind), a.length, abs(a), x.date, x.cause, x.sure, x.act, x.prevent]; }) },
    { name: L('الأخطاء عبر الوقت', 'Errors over time'), title: p.span === 'year' ? L('الأخطاء في كل شهر', 'Errors in each month') : L('الأخطاء في كل يوم', 'Errors on each day'), sub, cols: [c(p.span === 'year' ? L('الشهر', 'Month') : L('التاريخ', 'Date'), 'text', 14), c(L('أخطاء قائمة', 'Open')), c(L('أولوية عالية', 'High priority')), c(L('مجموع الفروقات', 'Total difference')), c(L('صُحح', 'Corrected'))], rows: steps(p).filter(s => s.ds.some(d => S.days.has(d.date))).map(s => { const o = open.filter(x => x.date.startsWith(s.k)); return [s.k, o.length, o.filter(x => x.pri === high).length, abs(o), fixed.filter(f => f.date.startsWith(s.k)).length]; }), total: [L('الإجمالي', 'Total'), open.length, open.filter(x => x.pri === high).length, size, fixed.length] },
    preventionTable(open, fixed, periodName(p)), planTable(endOf(p, ds), sec), correctedTable(fixed, sub, true),
    !sec && { name: L('إقفال الأيام', 'Closing'), title: L('انضباط إقفال الأيام', 'Day closing'), sub, cols: [c(L('البند', 'Item'), 'text', 40), c(L('الأيام', 'Days')), c(L('النسبة', 'Share'), 'pct')], rows: ([[L('أيام مسجلة', 'Recorded days'), ds.length], [L('أُقفلت بالاعتماد', 'Signed off'), sign.length], [L('أُقفلت رغم فحص لم ينجح', 'Signed off with a failed check'), sign.filter(x => x!.failed.length).length], [L('فيها أصناف لم تُدخل', 'With SKUs not entered'), unfil]] as [string, number][]).map(([l, n]) => [l, n, ds.length ? n / ds.length : null]) },
    { name: L('سجل الأخطاء', 'Error log'), title: L('سجل الأخطاء وحلولها', 'Error log with solutions'), sub: open.length > LOG ? L(`أهم ${LOG} من ${open.length} خطأ. الباقي في التقرير اليومي`, `The ${LOG} most important of ${open.length}. The rest is in the daily reports`) : L(`${open.length} خطأ`, `${open.length} errors`), cols: [c(L('التاريخ', 'Date'), 'text', 12), c(L('الأولوية', 'Priority'), 'text', 10), c(L('الصنف', 'SKU'), 'text', 20), c(L('الخطأ', 'Error'), 'text', 24), c(L('الفرق', 'Size'), 'var'), c(L('السبب', 'Cause'), 'text', 36), c(L('الإثبات', 'Evidence'), 'text', 12), c(L('الحل', 'Solution'), 'text', 38), c(L('التصحيح المقترح', 'Proposed correction'), 'text', 34)], rows: log.map(x => [x.date, x.pri, x.name, x.title, x.size, x.cause, x.sure, x.act, x.fix]) }]);
}

/* ---------- every period, every part ---------- */
export function report(who: Who, p: Period, part: Part | 'all'): Table[] {
  if (p.span === 'day') return dailyReport(who, p.arg, part); if (!daysIn(p).length) return []; const sec = SECTIONS().find(s => s.id === who);
  const one = (k: Part) => (k === 'sum' ? totals(p, sec) : k === 'full' ? details(p, sec) : k === 'perf' ? performance(p, sec) : errors(who, p, sec));
  return part === 'all' ? PARTS.flatMap(k => one(k).map(t => ({ ...t, title: `${partName(k)}: ${t.title}` }))) : one(part);
}
export const allDepts = (p: Period, part: Part | 'all') => SECTIONS().flatMap(s => report(s.id, p, part).map(t => ({ ...t, name: `${s.name} ${t.name}`, title: t.title.includes(s.name) ? t.title : `${s.name}: ${t.title}` })));
