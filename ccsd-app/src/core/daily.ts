/* Reports come in four parts, each complete by itself: totals, details, performance, and errors with their solutions
   and prevention. Every part exists for the whole company and for each department. This file holds the parts of one day
   and what they share with a month or a year, which are in period.ts. */
import { activeProducts, calcDay, calcG5, calcSku, TRIP_F } from './calc';
import { analyse } from './analytics';
import { actions, bySku, c, keep, kpis, series } from './dept';
import { L } from './i18n';
import { PROCS, analyseProcesses, gates, kindName } from './process';
import { BONES, certain, problemsOf, rivals, type Problem } from './rca';
import { dayReport, returnsReport, type Table } from './reports';
import { COMPANY, SECTIONS, before, daysIn, isPct, total, type DayM, type Measure, type Period, type Sec, type Section } from './sections';
import { quality, worse } from './spc';
import { S, listQ } from './store';
import { N, addDays, blank, diffDays, longDate, pct } from './util';
import type { Day, Fix, Num } from './types';

export type Part = 'sum' | 'full' | 'perf' | 'err';
export const PARTS: Part[] = ['sum', 'full', 'perf', 'err'];
export const partName = (p: Part | 'all') => ({ sum: L('مجاميع', 'Totals'), full: L('تفصيلي', 'Detailed'), perf: L('أداء', 'Performance'), err: L('أخطاء وحلول', 'Errors & solutions'), all: L('الكل', 'All') })[p];
export const PART_FILE = { sum: 'Totals', full: 'Details', perf: 'Performance', err: 'Errors', all: 'Full' };
export type Who = 'company' | Sec;

type Cell = Table['rows'][number][number];
const P = (arg: string): Period => ({ span: 'day', arg }); export const sumOf = (rows: Cell[][], n: number, from = 1) => Array.from({ length: n - from }, (_, i) => rows.reduce((a, r) => a + N(r[i + from]), 0));
/** The recorded days among the 30 before this one: what is usual. */
const recent = (date: string): DayM[] => [addDays(date.slice(0, 7) + '-01', -1).slice(0, 7), date.slice(0, 7)].flatMap(arg => daysIn({ span: 'month', arg })).filter(d => d.date < date && diffDays(d.date, date) <= 30);

/* ---------- 1. totals ---------- */
function totals(who: Who, date: string, sec?: Section): Table[] {
  const { rows, t } = calcDay(S.days.get(date)), sub = longDate(date), ds = daysIn(P(date)), q = before(P(date)), was = daysIn(q), m = ds[0].m, cats = [...new Set(rows.map(x => x.p.cat))];
  if (sec) {
    const ms = sec.ms.filter(x => x.agg !== 'ratio'), cols = sec.sku.filter(x => !x.v), g: Cell[][] = cats.map(k => { const r = rows.filter(x => x.p.cat === k); return [k, r.length, ...cols.map(x => r.reduce((a, y) => a + N(x.get(y.c, y.r)), 0))]; });
    return keep([kpis(L('المجاميع', 'Totals'), L(`${sec.name}: مجاميع اليوم`, `${sec.name}: totals of the day`), ms, P(date), ds, was, q),
      cols.length > 0 && { name: L('حسب المجموعة', 'By group'), title: L(`${sec.name}: حسب المجموعة`, `${sec.name}: by group`), sub, cols: [c(L('المجموعة', 'Group'), 'text'), c(L('الأصناف', 'SKUs')), ...cols.map(x => c(x.l))], rows: g, total: [L('الإجمالي', 'Total'), ...sumOf(g, cols.length + 2)] }]);
  }
  const move = (l: string, v: number): Cell[] => [l, v, v, null], grp: Cell[][] = cats.map(k => { const r = rows.filter(x => x.p.cat === k), s = (f: (x: typeof r[number]) => number) => r.reduce((a, x) => a + f(x), 0); return [k, r.length, s(x => x.c.F), s(x => x.c.G), s(x => x.c.gi), s(x => x.c.M), s(x => x.c.J), s(x => x.c.N), s(x => x.c.O), s(x => x.c.P), s(x => x.c.P - x.c.O)]; });
  const ch: Cell[][] = [['Horeca', m.ndH, m.iH, null], ['Safia', m.ndS, m.iS, null], ['CSD', m.ndC, m.iC, null], ['LKD', null, m.lkd, m.lkdN], ['KD', null, m.kd, m.kdN], ['DEPOT', null, m.dpt, m.dptN]].map(([l, a, b, n]) => [l, a, b, N(a as Num) + N(b as Num), m.gi ? (N(a as Num) + N(b as Num)) / m.gi : null, n] as Cell[]);
  const src = (l: string, f: 'rp' | 'rf' | 'rm' | 'rn', base: 'J' | 'rg'): Cell[] => { const r = t.returns.filter(x => !blank(x.r[f])), a = r.reduce((s, x) => s + N(x.r[f]), 0), b = r.reduce((s, x) => s + (base === 'J' ? x.c.J : N(x.r.rg)), 0); return [l, r.length, r.length ? a : null, r.length ? b : null, r.length ? a - b : null]; }, z = calcG5(S.days.get(date));
  return keep([
    { name: L('حركة اليوم', 'Movement'), title: L('مجاميع حركة اليوم', 'Totals of the day'), sub, cols: [c(L('البند', 'Item'), 'text', 30), c(L('دفتري SAP', 'SAP book')), c(L('فعلي', 'Physical')), c(L('الفرق', 'Var'), 'var')],
      rows: [[L('الرصيد الافتتاحي', 'Opening balance'), t.F, t.G, t.G - t.F], move(L('− موجة الغد', '− Next-day wave'), t.D), move(L('− صرف اليوم', '− Intra-day issue'), t.E), move(L('− صرف الأقسام', '− Department issue'), t.N), move(L('+ الاستلام GRN', '+ Received GRN'), t.M), move(L('+ المرتجع', '+ Returns'), t.J)], total: [L('= الرصيد الختامي', '= Closing balance'), t.O, t.P, t.P - t.O] },
    kpis(L('المؤشرات', 'Measures'), L('المجاميع مقابل اليوم السابق', 'Totals against the previous day'), COMPANY().filter(x => x.agg !== 'ratio'), P(date), ds, was, q),
    { name: L('المجموعات', 'Groups'), title: L('المجاميع حسب المجموعة', 'Totals by group'), sub, cols: [c(L('المجموعة', 'Group'), 'text'), c(L('الأصناف', 'SKUs')), c(L('افتتاح دفتري', 'Opening book')), c(L('افتتاح فعلي', 'Opening physical')), c(L('إجمالي الصرف', 'Total issue')), c('GRN'), c(L('المرتجع', 'Returns')), c(L('صرف الأقسام', 'Dept issue')), c(L('ختامي دفتري', 'Closing book')), c(L('ختامي فعلي', 'Closing physical')), c(L('الفرق', 'Var'), 'var')], rows: grp, total: [L('الإجمالي', 'Total'), ...sumOf(grp, 11)] },
    { name: L('القنوات', 'Channels'), title: L('مجاميع القنوات والتحميل', 'Channel and loading totals'), sub, cols: [c(L('القناة', 'Channel'), 'text'), c(L('موجة الغد', 'Next-day wave')), c(L('صرف اليوم', 'Intra-day issue')), c(L('الإجمالي', 'Total')), c(L('الحصة', 'Share'), 'pct'), c(L('عدد التحميلات', 'Loads'))], rows: ch, total: [L('الإجمالي', 'Total'), t.D, t.E, m.gi, m.gi ? 1 : null, m.lkdN + m.kdN + m.dptN] },
    t.returns.length > 0 && { name: L('المرتجعات', 'Returns'), title: L('مجاميع المرتجع مقابل GatePass', 'Return totals against the GatePass'), sub: L(`جيد ${t.rg}، تالف ${t.rd}، الإجمالي ${t.J}`, `Good ${t.rg}, damage ${t.rd}, total ${t.J}`), cols: [c(L('المصدر', 'Source'), 'text', 24), c(L('أصناف سُجلت', 'SKUs recorded')), c(L('الكمية', 'Quantity')), c('GatePass'), c(L('الفرق', 'Var'), 'var')], rows: [src(L('العد الفعلي', 'Physical count'), 'rp', 'J'), src('FS', 'rf', 'rg'), src(L('العد الصباحي', 'Morning count'), 'rm', 'rg'), src(L('العد الليلي', 'Night count'), 'rn', 'rg')] },
    { name: L('حالة المخزون', 'Stock status'), title: L('حالة المخزون', 'Stock status'), sub, cols: [c(L('الحالة', 'Status'), 'text'), c(L('عدد الأصناف', 'SKUs')), c(L('النسبة', 'Share'), 'pct')], rows: ([[L('سليم', 'Healthy'), t.rep.healthy], [L('إعادة طلب', 'Reorder'), t.rep.reorder], [L('حرج', 'Critical'), t.rep.critical], [L('نفاد', 'Stockout'), t.rep.stockout]] as [string, number][]).map(([l, n]) => [l, n, t.active ? n / t.active : null]), total: [L('الإجمالي', 'Total'), t.active, t.active ? 1 : null] },
    { name: L('الأقسام', 'Departments'), title: L('مجموع كل قسم', 'Total of each department'), sub, cols: [c(L('القسم', 'Department'), 'text', 24), c(L('المجموع', 'Total of'), 'text', 30), c(L('القيمة', 'Value'))], rows: SECTIONS().map(s => { const x = s.ms.find(y => y.k === s.main)!; return [s.name, x.l, total(ds, x)]; }) },
    z.has && { name: L('5 جالون', '5 Gallon'), title: L('مجاميع 5 جالون', '5 Gallon totals'), sub, cols: [c('', 'text', 24), c(L('فعلي', 'Physical')), c('SAP ERP'), c(L('الفرق', 'Var'), 'var')], rows: [...z.full.map(x => [L(`ممتلئ: ${x.l}`, `Full: ${x.l}`), x.p, x.s, x.v]), ...z.empty.map(x => [L(`فارغ: ${x.l}`, `Empty: ${x.l}`), x.p ?? x.gp, x.s, x.v])] },
  ]);
}

/* ---------- 2. details ---------- */
function trips(date: string, only?: (typeof TRIP_F)[number]): Table {
  const fs = only ? [only] : [...TRIP_F], rows = activeProducts().flatMap(p => fs.map(f => { const a = S.days.get(date)?.data[p.code]?.[f], v = Array.from({ length: 10 }, (_, i) => (Array.isArray(a) ? a[i] ?? null : null)); return [p.name, { lkd: 'LKD', kd: 'KD', dpt: 'DEPOT' }[f], ...v, v.reduce((s: number, x) => s + N(x), 0)] as Cell[]; })).filter(r => r.slice(2, 12).some(v => N(v as Num) !== 0));
  return { name: L('التحميلات', 'Loads'), title: L('تفاصيل كل تحميلة', 'Every load'), sub: longDate(date), cols: [c(L('الصنف', 'SKU'), 'text', 24), c(L('القناة', 'Channel'), 'text', 10), ...Array.from({ length: 10 }, (_, i) => c(String(i + 1), 'num', 8)), c(L('الإجمالي', 'Total'))], rows, total: [L('الإجمالي', 'Total'), '', ...sumOf(rows, 13, 2)] };
}
function details(who: Who, date: string, sec?: Section): Table[] {
  const ds = daysIn(P(date)), all = dayReport(date); if (!sec) return keep([...all, trips(date)]);
  const own = sec.id === 'stock' ? [all[0]] : sec.id === 'recon' ? [all[all.length - 1]] : sec.id === 'returns' ? returnsReport(date).slice(0, 1) : sec.id === 'g5' ? returnsReport(date).slice(1) : sec.id === 'lkd' || sec.id === 'kd' ? [trips(date, sec.id)] : sec.id === 'depot' ? [trips(date, 'dpt')] : [bySku(sec, ds, P(date))];
  const out = keep(own); return out.length ? out : [{ name: L('التفاصيل', 'Details'), title: L(`${sec.name}: التفاصيل`, `${sec.name}: details`), sub: longDate(date), cols: [c(L('ملاحظة', 'Note'), 'text', 50)], rows: [[L('لا حركة مسجلة لهذا القسم في هذا اليوم', 'Nothing was recorded for this department on this day')]] }];
}

/* ---------- 3. performance ---------- */
/** Judged against this company's own last 30 days, so an ordinary up or down is not called good or bad. */
function judge(x: Measure, v: number | null, h: number[]) {
  if (v == null || h.length < 7) return L('بيانات غير كافية', 'Not enough data'); const m = h.reduce((a, b) => a + b, 0) / h.length, sd = Math.sqrt(h.reduce((a, b) => a + (b - m) ** 2, 0) / (h.length - 1)), d = v - m;
  return Math.abs(d) <= 2 * sd + 1e-9 ? L('ضمن المعتاد', 'As usual') : x.good ? (d * x.good > 0 ? L('أفضل من المعتاد', 'Better than usual') : L('أسوأ من المعتاد', 'Worse than usual')) : d > 0 ? L('أعلى من المعتاد', 'Higher than usual') : L('أقل من المعتاد', 'Lower than usual');
}
function performance(who: Who, date: string, sec?: Section): Table[] {
  const sub = longDate(date), ds = daysIn(P(date)), q = before(P(date)), was = daysIn(q), past = recent(date), full = past.filter(d => !d.thin), ms = sec?.ms ?? COMPANY(), name = sec?.name ?? L('الشركة', 'Company');
  const rows = ms.map(x => { const v = total(ds, x), h = past.map(d => total([d], x)).filter((n): n is number => n != null), m = h.length ? h.reduce((a, b) => a + b, 0) / h.length : null; return [x.l, v, total(was, x), m == null || isPct(x) ? m : Math.round(m * 10) / 10, m && !x.flat && v != null ? (v - m) / Math.abs(m) : null, judge(x, v, h)] as Cell[]; });
  const today = analyseProcesses(ds), A = analyseProcesses(full), prs = PROCS().map((p, i) => ({ p, a: today.list[i].q, b: A.list[i].q })).filter(x => x.a.checks && (!sec || x.p.sec === sec.id));
  const verdict = (x: (typeof prs)[number]) => !x.b.checks ? L('بيانات غير كافية', 'Not enough data') : worse(x.a.defects, x.a.checks, x.b.defects, x.b.checks) ? L('أسوأ من المعتاد', 'Worse than usual') : worse(x.b.defects, x.b.checks, x.a.defects, x.a.checks) ? L('أفضل من المعتاد', 'Better than usual') : L('ضمن المعتاد', 'As usual');
  let sku: Table | null = null; const col = sec?.sku.find(x => x.l === L('الإجمالي', 'Total')) ?? sec?.sku.find(x => !x.v && !x.last), get = sec ? col?.get : (k: ReturnType<typeof calcSku>) => k.gi;
  if (get) {
    const day = S.days.get(date)!, st = sec ? null : new Map(analyse(date, 30).stats.map(s => [s.p.code, s])), list = activeProducts().map(p => { const r = day.data[p.code] ?? {}, k = calcSku(r), h = full.map(d => S.days.get(d.date)?.data[p.code]).filter(Boolean).map(x => N(get(calcSku(x), x!))); return { p, k, v: N(get(k, r)), m: h.length ? h.reduce((a, b) => a + b, 0) / h.length : null }; }).filter(x => x.v || x.m).sort((a, b) => b.v - a.v), all = list.reduce((a, x) => a + x.v, 0);
    sku = { name: L('أداء الأصناف', 'SKU performance'), title: L(`${name}: أداء الأصناف`, `${name}: SKU performance`), sub: L('من الأعلى إلى الأقل اليوم، مقابل متوسط 30 يوماً', 'Highest first today, against the 30-day average'), cols: [c(L('الصنف', 'SKU'), 'text', 24), c(sec ? col!.l : L('إجمالي الصرف', 'Total issue')), c(L('الحصة', 'Share'), 'pct'), c(L('متوسط 30 يوماً', '30-day average')), c(L('الفرق عن المتوسط', 'Against average'), 'pct'), ...(sec ? [] : [c(L('الرصيد الفعلي', 'Physical stock')), c(L('أيام التغطية', 'Days of cover'))])],
      rows: list.map(x => { const cv = st?.get(x.p.code)?.cover; return [x.p.name, x.v, all ? x.v / all : null, x.m == null ? null : Math.round(x.m * 10) / 10, x.m ? (x.v - x.m) / Math.abs(x.m) : null, ...(sec ? [] : [x.k.P, cv == null ? null : Math.round(cv * 10) / 10])]; }) };
  }
  const score = SECTIONS().filter(s => s.check).map(s => { const g = (d: DayM[], k: string) => d.reduce((a, x) => a + N(x.m[k]), 0), a = quality(g(ds, s.check![0]), g(ds, s.check![1])), b = quality(g(full, s.check![0]), g(full, s.check![1])); return [s.name, a.checks, a.defects, a.rate == null ? null : 1 - a.rate, b.rate == null ? null : 1 - b.rate] as Cell[]; }).filter(r => r[1]);
  return keep([
    { name: L('الأداء', 'Performance'), title: L(`${name}: أداء اليوم`, `${name}: performance of the day`), sub: `${sub} · ${L(`المعتاد محسوب من ${past.length} يوماً مسجلاً`, `Usual is taken from ${past.length} recorded days`)}`, cols: [c(L('المؤشر', 'Measure'), 'text', 30), c(L('اليوم', 'Today')), c(longDate(q.arg), 'num', 18), c(L('متوسط 30 يوماً', '30-day average')), c(L('الفرق عن المتوسط', 'Against average'), 'pct'), c(L('التقييم', 'Assessment'), 'text', 20)], rows, types: ms.map(x => (isPct(x) ? ['text', 'pct', 'pct', 'pct', 'pct', 'text'] : undefined)) },
    !sec && { name: L('دقة الأقسام', 'Accuracy'), title: L('دقة عمل الأقسام', 'Department accuracy'), sub: L('نسبة الفحوص المتطابقة', 'Share of checks that agree'), cols: [c(L('القسم', 'Department'), 'text', 24), c(L('فحوص', 'Checks')), c(L('أخطاء', 'Errors')), c(L('الدقة اليوم', 'Accuracy today'), 'pct'), c(L('آخر 30 يوماً', 'Last 30 days'), 'pct')], rows: score },
    { name: L('العمليات', 'Processes'), title: L('أداء العمليات', 'Process performance'), sub: !sec && today.rty != null ? L(`العمل الصحيح من أول مرة اليوم: ${pct(today.rty)}`, `Work right the first time today: ${pct(today.rty)}`) : sub, cols: [c(L('العملية', 'Process'), 'text', 24), c(L('ما يُعد خطأ', 'What counts as an error'), 'text', 34), c(L('فحوص', 'Checks')), c(L('أخطاء', 'Errors')), c(L('نسبة الخطأ', 'Error rate'), 'pct'), c(L('نسبة 30 يوماً', '30-day rate'), 'pct'), c(L('التقييم', 'Assessment'), 'text', 20)], rows: prs.map(x => [x.p.name, x.p.what, x.a.checks, x.a.defects, x.a.rate, x.b.rate, verdict(x)]) },
    sku, series(L('عبر الوقت', 'Over time'), L(`${name}: آخر الأيام`, `${name}: recent days`), ms, P(date))]);
}

/* ---------- 4. errors, solutions, prevention ---------- */
export const FIELDS: Partial<Record<Sec, string[]>> = { wave: ['ndH', 'ndS', 'ndC'], horeca: ['ndH', 'iH'], safia: ['ndS', 'iS'], csd: ['ndC', 'iC'], lkd: ['lkd'], kd: ['kd'], depot: ['dpt'], receiving: ['grn'], depts: ['dep'] };
/** A department that has no check of its own owns the errors whose main cause lies in its figures. */
const mine = (x: Problem, sec?: Section) => { if (!sec) return true; if (sec.kinds.length) return sec.kinds.includes(x.kind); const f = FIELDS[sec.id], k = x.causes[0]; return !!f && !!k && (k.fix?.some(c => f.includes(c.f)) || (k.id.startsWith('post:') && k.id.slice(5).split('+').some(n => f.includes(n)))); };
const level = (x: Problem) => (x.rpn.v >= 120 ? L('عالية', 'High') : x.rpn.v >= 50 ? L('متوسطة', 'Medium') : L('منخفضة', 'Low'));
/** Corrections recorded for the day whose value still stands; one that was undone or overwritten is not listed. */
const fixesOf = (date: string) => listQ<Fix>('fix').filter(f => f.date === date && f.changes.every(h => { const v = S.days.get(date)?.data[h.code]?.[h.f]; return ((h.i == null ? v : Array.isArray(v) ? v[h.i] : null) ?? null) === (h.val ?? null); })).sort((a, b) => a.at - b.at);
/** The errors of a day, kept until something changes: a year's report asks for hundreds of days, once for each department. */
let memo = { sig: '', days: new Map<string, { d?: Day; y?: Day; ps: Problem[] }>() };
export function problemsOn(date: string): Problem[] {
  const sig = [S.dataV, S.qV, document.documentElement.lang].join(), d = S.days.get(date), y = S.days.get(addDays(date, -1)); if (memo.sig !== sig) memo = { sig, days: new Map() };
  const m = memo.days.get(date); if (m && m.d === d && m.y === y) return m.ps;
  const ps = problemsOf({ days: S.days, date, products: activeProducts() }); memo.days.set(date, { d, y, ps }); return ps;
}
export interface Open { date: string; /** the same fault on the same item, whatever the day */ same: string; type: string; rpn: number; kind: string; name: string; size: number; title: string; cause: string; root: string; sure: string; act: string; fix: string; prevent: string; bone: string; pri: string; proven: boolean }
export function dayErrors(who: Who, date: string): { open: Open[]; fixed: Fix[] } {
  const sec = SECTIONS().find(s => s.id === who), B = BONES(), d = S.days.get(date);
  const open: Open[] = problemsOn(date).filter(x => mine(x, sec)).map(x => { const k = x.causes[0], type = k.proven ? k.id.split(':')[0] : 'open'; return { date, type, same: `${x.kind}|${x.p.code}|${type}`, rpn: x.rpn.v, kind: x.kind, name: x.p.name, size: x.size, title: x.title, cause: k.title, root: k.whys[k.proven ? k.whys.length - 1 : Math.min(2, k.whys.length - 1)].a, /* beyond the third step an unproven chain is the same for every error */ sure: !k.proven ? L('محتمل', 'Possible') : rivals(x) ? L('الورقة تحسم', 'Paper decides') : certain(x) ? L('مؤكد', 'Certain') : L('مثبت', 'Proven'), act: k.act, fix: k.fixText ?? '', prevent: k.prevent, bone: B[k.bone], pri: level(x), proven: k.proven }; });
  if (!sec || sec.id === 'g5') { const z = calcG5(d); for (const [l, rs] of [[L('ممتلئ', 'Full'), z.full], [L('فارغ', 'Empty'), z.empty]] as const) for (const x of rs) if (x.v && z.has) open.push({ date, type: 'open', same: `g5|${l}|${x.l}`, rpn: Math.abs(x.v) >= 100 ? 120 : 50, kind: 'g5', name: L(`5 جالون ${l}`, `5 Gallon ${l}`), size: x.v, title: L(`فرق ${x.l}`, `${x.l} variance`), cause: L('السجل لا يطابق SAP', 'The record differs from SAP'), root: L('لا تكفي الأرقام لتحديد السبب', 'The figures cannot tell the cause'), sure: L('محتمل', 'Possible'), act: L('أعد العد وقارنه بالإيصال ثم بحركة SAP', 'Count again, then compare with the receipt and the SAP movement'), fix: '', prevent: L('طابق الممتلئ والفارغ مع الإيصال قبل مغادرة السيارة', 'Match full and empty with the receipt before the truck leaves'), bone: B.measure, pri: Math.abs(x.v) >= 100 ? L('عالية', 'High') : L('متوسطة', 'Medium'), proven: false }); }
  const rank = [L('عالية', 'High'), L('متوسطة', 'Medium'), L('منخفضة', 'Low')]; open.sort((a, b) => rank.indexOf(a.pri) - rank.indexOf(b.pri));
  const of = FIELDS[who as Sec]; return { open, fixed: fixesOf(date).filter(f => !sec || (sec.kinds.length ? sec.kinds.includes(f.what) : !!of && f.changes.some(h => of.includes(h.f)))) };
}
const nameOf = (code: string) => S.products.find(p => p.code === code)?.name ?? code;
export const kindLabel = (k: string) => (k === 'g5' ? L('فرق 5 جالون', '5 Gallon variance') : kindName(k));
export const kindsOf = (sec: Section | undefined, open: Open[], fixed: Fix[]) => (sec ? (sec.kinds.length ? sec.kinds : sec.id === 'g5' ? ['g5'] : [...new Set([...open.map(x => x.kind), ...fixed.map(f => f.what)])]) : ['count', 'neg', 'ret', 'book', 'flow', 'g5']);
export const correctedTable = (fixed: Fix[], sub: string, dated = false): Table => ({ name: L('ما صُحح', 'Corrected'), title: L('أخطاء صُححت', 'Errors corrected'), sub, cols: [c(dated ? L('التاريخ', 'Date') : L('الوقت', 'Time'), 'text', 12), c(L('الصنف', 'SKU'), 'text', 20), c(L('الخطأ', 'Error'), 'text', 18), c(L('السبب', 'Cause'), 'text', 38), c(L('التصحيح', 'Correction'), 'text', 38), c(L('بواسطة', 'By'), 'text', 16)], rows: fixed.map(f => [dated ? f.date : new Date(f.at).toTimeString().slice(0, 5), nameOf(f.code), kindLabel(f.what), f.cause, f.text, f.auto ? L('التطبيق تلقائياً', 'The app') : f.by]) });
export function preventionTable(open: Open[], fixed: Fix[], sub: string): Table {
  const by = new Map<string, { n: number; size: number; names: Set<string>; bones: Set<string>; why: Set<string> }>(), add = (prevent: string, nm: string, size: number, bone: string, why: string) => { if (!prevent) return; const e = by.get(prevent) ?? { n: 0, size: 0, names: new Set(), bones: new Set(), why: new Set() }; e.n++; e.size += Math.abs(size); e.names.add(nm); if (bone) e.bones.add(bone); e.why.add(why); by.set(prevent, e); };
  for (const x of open) add(x.prevent, x.name, x.size, x.bone, x.root); for (const f of fixed) add(f.prevent, nameOf(f.code), f.size, '', f.cause);
  const list = (s: Set<string>, n: number) => { const a = [...s].map(x => `\u2068${x}\u2069`); return a.slice(0, n).join(L('، ', ', ')) + (a.length > n ? L(` و${a.length - n} غيرها`, ` and ${a.length - n} more`) : ''); };
  return { name: L('الوقاية', 'Prevention'), title: L('اقتراحات الوقاية', 'How to prevent these errors'), sub: `${sub} · ${L('مرتبة حسب عدد الأخطاء التي تمنعها', 'ordered by how many errors each one prevents')}`, cols: [c(L('الإجراء الوقائي', 'Preventive action'), 'text', 46), c(L('أخطاء يمنعها', 'Errors prevented')), c(L('مجموع الفروقات', 'Total difference')), c(L('يعالج', 'Addresses'), 'text', 46), c(L('المجال', 'Area'), 'text', 18), c(L('الأصناف', 'SKUs'), 'text', 40)], rows: [...by].sort((a, b) => b[1].n - a[1].n || b[1].size - a[1].size).map(([p, e]) => [p, e.n, e.size, list(e.why, 2), list(e.bones, 3), list(e.names, 4)]) };
}
export const planTable = (to: string, sec?: Section): Table => ({ ...actions(to, sec?.id), name: L('خطة العمل', 'Action plan'), title: L('خطة الإجراءات التصحيحية والوقائية', 'Corrective and preventive plan') });
function errors(who: Who, date: string, sec?: Section): Table[] {
  const sub = longDate(date), { open, fixed } = dayErrors(who, date), name = sec?.name ?? L('الشركة', 'Company');
  const kinds = kindsOf(sec, open, fixed), sum = kinds.map(k => { const o = open.filter(x => x.kind === k); return [kindLabel(k), o.length, o.reduce((a, x) => a + Math.abs(x.size), 0), o.filter(x => x.proven).length, o.filter(x => x.pri === L('عالية', 'High')).length, fixed.filter(f => f.what === k).length] as Cell[]; });
  return keep([
    { name: L('خلاصة الأخطاء', 'Summary'), title: L(`${name}: خلاصة أخطاء اليوم`, `${name}: errors of the day`), sub: `${sub} · ${L(`قائم: ${open.length}، صُحح: ${fixed.length}`, `Open: ${open.length}, corrected: ${fixed.length}`)}`, cols: [c(L('النوع', 'Type'), 'text', 24), c(L('قائم', 'Open')), c(L('مجموع الفروقات', 'Total difference')), c(L('سببه مثبت', 'Cause proven')), c(L('أولوية عالية', 'High priority')), c(L('صُحح', 'Corrected'))], rows: sum.length ? sum : [[L('لا أخطاء', 'No errors'), 0, 0, 0, 0, 0]], total: [L('الإجمالي', 'Total'), ...sumOf(sum, 6)] },
    { name: L('الأخطاء وحلولها', 'Errors'), title: L('الأخطاء وأسبابها وحلولها', 'Errors, causes and solutions'), sub: `${sub} · ${L('الأهم أولاً', 'Most important first')}`, cols: [c(L('الأولوية', 'Priority'), 'text', 10), c(L('الصنف', 'SKU'), 'text', 20), c(L('الخطأ', 'Error'), 'text', 24), c(L('الفرق', 'Size'), 'var'), c(L('السبب', 'Cause'), 'text', 36), c(L('السبب الجذري المرجح', 'Likely root cause'), 'text', 36), c(L('الإثبات', 'Evidence'), 'text', 12), c(L('الحل', 'Solution'), 'text', 38), c(L('التصحيح المقترح', 'Proposed correction'), 'text', 34)], rows: open.map(x => [x.pri, x.name, x.title, x.size, x.cause, x.root, x.sure, x.act, x.fix]) },
    correctedTable(fixed, sub), preventionTable(open, fixed, sub), planTable(date, sec),
    !sec && { name: L('بوابة الإقفال', 'Closing gate'), title: L('فحوص إقفال اليوم', 'Checks before closing the day'), sub, cols: [c(L('الفحص', 'Check'), 'text', 40), c(L('النتيجة', 'Result'), 'text', 14), c(L('التفصيل', 'Detail'), 'text', 24)], rows: gates(date).map(g => [g.name, g.ok ? L('ناجح', 'Passed') : L('لم ينجح', 'Failed'), g.info]) }]);
}

const BUILD = { sum: totals, full: details, perf: performance, err: errors };
export function dailyReport(who: Who, date: string, part: Part | 'all'): Table[] {
  if (!daysIn(P(date)).length) return []; const sec = SECTIONS().find(s => s.id === who);
  return (part === 'all' ? PARTS : [part]).flatMap(k => BUILD[k](who, date, sec).map(t => (part === 'all' ? { ...t, title: `${partName(k)}: ${t.title}` } : t)));
}
