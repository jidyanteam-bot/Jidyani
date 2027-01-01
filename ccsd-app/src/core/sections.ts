/* The departments, and every figure their reports contain. One list, so the daily, monthly and yearly reports cannot disagree. */
import { calcDay, measures, type Calc } from './calc';
import { L } from './i18n';
import { S } from './store';
import { N, addDays, addMonths, longDate, monthName } from './util';
import type { Day, Row } from './types';

export type Sec = 'stock' | 'wave' | 'horeca' | 'safia' | 'csd' | 'lkd' | 'kd' | 'depot' | 'returns' | 'receiving' | 'depts' | 'recon' | 'g5';
export type M = Record<string, number>;
/** sum: totals over the days; last: the value on the last day; ratio: a/b over the period. */
export interface Measure { k: string; l: string; agg: 'sum' | 'last' | 'ratio'; den?: string; good?: 1 | -1; /** a percent change would mean nothing: the value crosses zero */ flat?: boolean }
export interface SkuCol { l: string; get: (c: Calc, r: Row) => number | null; last?: boolean; v?: boolean }
export interface Section { id: Sec; name: string; main: string; ms: Measure[]; sku: SkuCol[]; /** checks made and failed */ check?: [string, string]; kinds: string[] }
const s = (k: string, l: string, good?: 1 | -1): Measure => ({ k, l, agg: 'sum', good }), last = (k: string, l: string, good?: 1 | -1): Measure => ({ k, l, agg: 'last', good }), r = (k: string, den: string, l: string, good?: 1 | -1): Measure => ({ k, den, l, agg: 'ratio', good });
const trip = (id: Sec, name: string, f: 'lkd' | 'kd' | 'dpt', k: 'lkdT' | 'kdT' | 'dpT'): Section => ({ id, name, main: f, kinds: [], ms: [s(f, L('الكمية', 'Quantity')), s(f + 'N', L('عدد التحميلات', 'Loads')), r(f, f + 'N', L('متوسط التحميلة', 'Average load')), r(f, 'gi', L('الحصة من إجمالي الصرف', 'Share of total issue'))], sku: [{ l: L('الكمية', 'Quantity'), get: c => c[k] }, { l: L('عدد التحميلات', 'Loads'), get: (_, x) => (Array.isArray(x[f]) ? (x[f] as unknown[]).filter(v => N(v)).length : 0) }] });
const channel = (id: Sec, name: string, w: 'ndH' | 'ndS' | 'ndC', i: 'iH' | 'iS' | 'iC'): Section => ({ id, name, main: id, kinds: [], ms: [s(id, L('إجمالي القناة', 'Channel total')), s(w, L('موجة الغد', 'Next-day wave')), s(i, L('صرف اليوم', 'Intra-day issue')), r(id, 'gi', L('الحصة من إجمالي الصرف', 'Share of total issue'))], sku: [{ l: L('موجة الغد', 'Wave'), get: c => c[w] }, { l: L('صرف اليوم', 'Issue'), get: c => c[i] }, { l: L('الإجمالي', 'Total'), get: c => c[w] + c[i] }] });

export const SECTIONS = (): Section[] => [
  { id: 'stock', name: L('المستودع والجرد', 'Warehouse & count'), main: 'P', check: ['cnt', 'cntBad'], kinds: ['count', 'neg'], ms: [last('P', L('الرصيد الفعلي الختامي', 'Closing physical')), last('O', L('الرصيد الدفتري الختامي', 'Closing book')), r('mat', 'cnt', L('دقة الجرد', 'Count accuracy'), 1), s('absH', L('مجموع فروقات الجرد', 'Total count difference'), -1), r('cnt', 'act', L('نسبة الأصناف المجرودة', 'SKUs counted'), 1), s('neg', L('أرصدة سالبة', 'Negative balances'), -1), s('oos', L('حالات نفاد', 'Stockouts'), -1)],
    sku: [{ l: L('افتتاح دفتري', 'Opening book'), get: c => c.F, last: true }, { l: L('افتتاح فعلي', 'Opening count'), get: c => c.G, last: true }, { l: L('فرق الجرد', 'Count var'), get: c => (c.counted ? c.H : null), v: true }, { l: L('ختامي دفتري', 'Closing book'), get: c => c.O, last: true }, { l: L('ختامي فعلي', 'Closing physical'), get: c => c.P, last: true }] },
  { id: 'wave', name: L('موجة الغد', 'Next-day wave'), main: 'wave', kinds: [], ms: [s('wave', L('إجمالي الموجة', 'Wave total')), s('ndH', 'Horeca'), s('ndS', 'Safia'), s('ndC', 'CSD'), r('wave', 'gi', L('الحصة من إجمالي الصرف', 'Share of total issue'))], sku: [{ l: 'Horeca', get: c => c.ndH }, { l: 'Safia', get: c => c.ndS }, { l: 'CSD', get: c => c.ndC }, { l: L('الإجمالي', 'Total'), get: c => c.D }] },
  channel('horeca', 'Horeca', 'ndH', 'iH'), channel('safia', 'Safia', 'ndS', 'iS'), channel('csd', 'CSD', 'ndC', 'iC'),
  trip('lkd', 'LKD', 'lkd', 'lkdT'), trip('kd', 'KD', 'kd', 'kdT'), trip('depot', 'DEPOT', 'dpt', 'dpT'),
  { id: 'returns', name: L('المرتجعات', 'Returns'), main: 'J', check: ['retC', 'retB'], kinds: ['ret'], ms: [s('J', L('إجمالي المرتجع', 'Total returns'), -1), s('rg', L('جيد', 'Good')), s('rd', L('تالف', 'Damage'), -1), r('J', 'I', L('نسبة المرتجع من التحميل', 'Returns per load'), -1), r('rd', 'J', L('نسبة التالف من المرتجع', 'Damage share'), -1), r('retB', 'retC', L('مقارنات غير متطابقة', 'Failed comparisons'), -1), s('absR', L('مجموع الفروقات', 'Total difference'), -1)],
    sku: [{ l: L('جيد', 'Good'), get: (_, x) => N(x.rg) }, { l: L('تالف', 'Damage'), get: c => c.K }, { l: L('فرق الفعلي', 'Physical var'), get: c => c.vPhys, v: true }, { l: L('فرق FS', 'FS var'), get: c => c.vFs, v: true }, { l: L('فرق الصباحي', 'Morning var'), get: c => c.vMorn, v: true }, { l: L('فرق الليلي', 'Night var'), get: c => c.vNight, v: true }] },
  { id: 'receiving', name: L('الاستلام GRN', 'Receiving (GRN)'), main: 'grn', kinds: [], ms: [s('grn', L('الكمية المستلمة', 'Received')), s('grnN', L('سطور الاستلام', 'Receipt lines')), r('grn', 'grnN', L('متوسط السطر', 'Average line')), r('grn', 'gi', L('الاستلام مقابل الصرف', 'Received vs issued'))], sku: [{ l: L('المستلم', 'Received'), get: c => c.M }] },
  { id: 'depts', name: L('صرف الأقسام', 'Department issue'), main: 'dep', kinds: [], ms: [s('dep', L('الكمية', 'Quantity')), s('depN', L('سطور الصرف', 'Issue lines')), r('dep', 'gi', L('مقابل إجمالي الصرف', 'Against total issue'))], sku: [{ l: L('الكمية', 'Quantity'), get: c => c.N }] },
  { id: 'recon', name: L('مطابقة SAP', 'SAP reconciliation'), main: 'absB', check: ['recC', 'recB'], kinds: ['book', 'flow'], ms: [s('recC', L('مطابقات أُجريت', 'Checks made')), s('recB', L('غير متطابقة', 'Not matched'), -1), r('recB', 'recC', L('نسبة عدم التطابق', 'Mismatch rate'), -1), s('absB', L('مجموع الفروقات', 'Total difference'), -1)], sku: [{ l: L('فرق الدفتري', 'Book var'), get: c => c.bookVar, v: true }, { l: L('فرق الفعلي', 'Physical var'), get: c => c.physVar, v: true }] },
  { id: 'g5', name: L('5 جالون', '5 Gallon'), main: 'g5F', check: ['g5C', 'g5B'], kinds: [], ms: [s('g5F', L('إنتاج الممتلئ', 'Full produced')), s('g5E', L('إنتاج الفارغ', 'Empty produced')), last('g5S', L('جرد الممتلئ', 'Full count')), last('g5ES', L('جرد الفارغ', 'Empty count')), r('g5B', 'g5C', L('مقارنات غير متطابقة', 'Failed comparisons'), -1), s('absG', L('مجموع الفروقات', 'Total difference'), -1)], sku: [] },
];
/** Company measures, for the whole-company report. */
export const COMPANY = (): Measure[] => [s('gi', L('إجمالي الصرف', 'Total issue')), s('I', L('إجمالي التحميل', 'Total load')), r('sold', 'I', L('نسبة المبيعات', 'Sales %'), 1), s('J', L('المرتجع', 'Returns'), -1), s('rd', L('التالف', 'Damage'), -1), s('grn', L('الاستلام GRN', 'Received GRN')), s('dep', L('صرف الأقسام', 'Department issue')), last('P', L('الرصيد الفعلي الختامي', 'Closing physical')), { ...last('gap', L('الفرق بين الفعلي والدفتري', 'Physical minus book')), flat: true }, r('mat', 'cnt', L('دقة الجرد', 'Count accuracy'), 1), r('fil', 'act', L('اكتمال الإدخال', 'Entry completeness'), 1), s('neg', L('أرصدة سالبة', 'Negative balances'), -1)];

export type Span = 'day' | 'month' | 'year';
export interface Period { span: Span; arg: string }
const whole = (m: M): M => ({ ...m, wave: N(m.ndH) + N(m.ndS) + N(m.ndC), horeca: N(m.ndH) + N(m.iH), safia: N(m.ndS) + N(m.iS), csd: N(m.ndC) + N(m.iC), sold: N(m.I) - N(m.J), gap: N(m.P) - N(m.O), cntBad: N(m.cnt) - N(m.mat), unfil: N(m.act) - N(m.fil) });
export interface DayM { date: string; m: M; /** kept only as an old monthly summary, without section details */ thin?: boolean }
const of = (d: Day) => whole(measures(d));
/** Every recorded day in the period, oldest first: from its details when they are still here, otherwise from the monthly summary. */
export function daysIn({ span, arg }: Period): DayM[] {
  const out = new Map<string, DayM>(), want = (d: string) => d.startsWith(arg);
  if (span !== 'day') for (const [m, x] of S.months) if (m.startsWith(arg.slice(0, 4))) for (const d in x.daily) if (want(d)) { const q = x.daily[d]; out.set(d, q.s ? { date: d, m: whole(q.s) } : { date: d, thin: true, m: { gi: q.gi, I: q.load, J: q.ret, rd: q.dmg, grn: q.grn, dep: q.dep, P: q.P, O: q.O, neg: q.neg, wave: q.wave, sold: q.load - q.ret, gap: q.P - q.O } }); }
  for (const [d, x] of S.days) if (want(d) && calcDay(x).t.filled) out.set(d, { date: d, m: of(x) });
  return [...out.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
export function before(p: Period): Period {
  if (p.span === 'month') return { span: 'month', arg: addMonths(p.arg, -1) }; if (p.span === 'year') return { span: 'year', arg: String(+p.arg - 1) };
  let d = addDays(p.arg, -1); for (let i = 0; i < 14 && !daysIn({ span: 'day', arg: d }).length; i++) d = addDays(d, -1); return { span: 'day', arg: d };
}
export const periodName = (p: Period) => (p.span === 'day' ? longDate(p.arg) : p.span === 'month' ? monthName(p.arg) : L(`سنة ${p.arg}`, `Year ${p.arg}`));
/** null when no day in the period recorded it. */
export function total(ds: DayM[], x: Measure): number | null {
  const has = ds.filter(d => d.m[x.k] != null && (!x.den || d.m[x.den] != null)); if (!has.length) return null;
  if (x.agg === 'last') return has[has.length - 1].m[x.k];
  const a = has.reduce((t, d) => t + d.m[x.k], 0); if (x.agg === 'sum') return a;
  const b = has.reduce((t, d) => t + d.m[x.den!], 0); return b ? a / b : null;
}
/** Ratios of two quantities of the same kind are shown as percent; "average load" is a quantity. */
export const isPct = (x: Measure) => x.agg === 'ratio' && !/N$/.test(x.den!);
/** Fair comparison between periods of different length: totals are compared per recorded day. */
export function change(now: DayM[], was: DayM[], x: Measure) {
  const a = total(now, x), b = total(was, x); if (x.flat || a == null || b == null) return null;
  const k = x.agg === 'sum' ? [now.length, was.length] : [1, 1], u = a / k[0], v = b / k[1]; return v ? (u - v) / Math.abs(v) : null;
}
