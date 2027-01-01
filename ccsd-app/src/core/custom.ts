/* A report about chosen items only, such as GRN or returns, for a day, a month or a year, as totals or in detail,
   for all SKUs, one group or one SKU. */
import { activeProducts } from './calc';
import { sumOf } from './daily';
import { c, keep, periodLine, steps } from './dept';
import { L } from './i18n';
import { matrix, report, skuSum, type Get, type Old } from './period';
import type { Table } from './reports';
import { before, daysIn, periodName, type DayM, type Period } from './sections';
import { S } from './store';
import { N } from './util';
import type { Row } from './types';

type Cell = Table['rows'][number][number];
export interface Item { id: string; l: string; get?: Get; /** kept for days whose details are gone */ old?: Old; /** a balance: the first or last day counts, not the sum */ at?: 'first' | 'last'; v?: boolean }
export type Depth = 'sum' | 'full' | 'both';
export const depthName = (d: Depth) => ({ sum: L('مجاميع', 'Totals'), full: L('تفصيلي', 'Detailed'), both: L('مجاميع وتفصيلي', 'Totals and details') })[d];
const raw = (f: keyof Row): Get => (_, r) => (r[f] == null ? null : N(r[f] as number)), loads = (f: 'lkd' | 'kd' | 'dpt'): Get => (_, r) => (Array.isArray(r[f]) ? (r[f] as unknown[]).filter(v => N(v)).length : 0);
export const ITEMS = (): { l: string; items: Item[] }[] => [
  { l: L('الحركة', 'Movement'), items: [{ id: 'GRN', l: L('الاستلام GRN', 'Received GRN'), get: k => k.M, old: 'grn' }, { id: 'Issue', l: L('إجمالي الصرف', 'Total issue'), get: k => k.gi, old: 'gi' }, { id: 'Wave', l: L('موجة الغد', 'Next-day wave'), get: k => k.D }, { id: 'IntraDay', l: L('صرف اليوم', 'Intra-day issue'), get: k => k.E }, { id: 'Dept', l: L('صرف الأقسام', 'Department issue'), get: k => k.N }] },
  { l: L('المرتجع', 'Returns'), items: [{ id: 'Return', l: L('إجمالي المرتجع', 'Total returns'), get: k => k.J, old: 'ret' }, { id: 'Good', l: L('مرتجع جيد', 'Good returns'), get: raw('rg') }, { id: 'Damage', l: L('التالف', 'Damage'), get: k => k.K, old: 'dmg' }, { id: 'RetPhysVar', l: L('فرق المرتجع الفعلي', 'Return physical var'), get: k => k.vPhys, v: true }, { id: 'RetFsVar', l: L('فرق FS', 'FS var'), get: k => k.vFs, v: true }, { id: 'RetMornVar', l: L('فرق الصباحي', 'Morning var'), get: k => k.vMorn, v: true }, { id: 'RetNightVar', l: L('فرق الليلي', 'Night var'), get: k => k.vNight, v: true }] },
  { l: L('القنوات والتحميل', 'Channels and loads'), items: [{ id: 'Horeca', l: 'Horeca', get: k => k.ndH + k.iH }, { id: 'Safia', l: 'Safia', get: k => k.ndS + k.iS }, { id: 'CSD', l: 'CSD', get: k => k.ndC + k.iC }, { id: 'LKD', l: 'LKD', get: k => k.lkdT }, { id: 'LKDLoads', l: L('عدد تحميلات LKD', 'LKD loads'), get: loads('lkd') }, { id: 'KD', l: 'KD', get: k => k.kdT }, { id: 'KDLoads', l: L('عدد تحميلات KD', 'KD loads'), get: loads('kd') }, { id: 'DEPOT', l: 'DEPOT', get: k => k.dpT }, { id: 'DEPOTLoads', l: L('عدد تحميلات DEPOT', 'DEPOT loads'), get: loads('dpt') }, { id: 'LoadOut', l: 'LoadOut', get: k => k.ilo }, { id: 'Load', l: L('إجمالي التحميل', 'Total load'), get: k => k.I }] },
  { l: L('الأرصدة والجرد', 'Balances and count'), items: [{ id: 'OpenBook', l: L('افتتاح دفتري', 'Opening book'), get: k => k.F, at: 'first' }, { id: 'OpenPhys', l: L('افتتاح فعلي', 'Opening physical'), get: k => k.G, at: 'first' }, { id: 'CountVar', l: L('فرق الجرد', 'Count variance'), get: k => (k.counted ? k.H : null), v: true }, { id: 'CloseBook', l: L('ختامي دفتري', 'Closing book'), get: k => k.O, at: 'last' }, { id: 'ClosePhys', l: L('ختامي فعلي', 'Closing physical'), get: k => k.P, at: 'last' }, { id: 'NextBookVar', l: L('فرق دفتري الغد', 'Next-day book var'), get: k => k.bookVar, v: true }, { id: 'NextPhysVar', l: L('فرق فعلي الغد', 'Next-day physical var'), get: k => k.physVar, v: true }] },
  { l: L('5 جالون', '5 Gallon'), items: [{ id: '5Gallon', l: L('5 جالون ممتلئ وفارغ', '5 Gallon full and empty') }] },
];
/** who: '' for every SKU, 'g:' and a group, or 's:' and a code. */
export const skusOf = (who: string) => activeProducts().filter(p => !who || who === 'g:' + p.cat || who === 's:' + p.code);
export const chosen = (ids: string[]) => ITEMS().flatMap(g => g.items).filter(x => ids.includes(x.id));

export function customReport(p: Period, ids: string[], depth: Depth, who = ''): Table[] {
  const ds = daysIn(p), all = chosen(ids), its = all.filter(x => x.get), prods = skusOf(who); if (!ds.length || !all.length) return [];
  const q = before(p), was = daysIn(q), have = (a: DayM[], x: Item) => (x.old ? a.length : a.filter(d => S.days.has(d.date)).length), part = ds.filter(d => S.days.has(d.date)).length, scope = who.slice(2) && (who[0] === 's' ? prods[0]?.name ?? '' : who.slice(2));
  const sub = [periodLine(p, ds), scope, part < ds.length && its.some(x => !x.old) ? L(`لبعض البنود تفاصيل ${part} يوماً فقط`, `some items have details for ${part} days only`) : ''].filter(Boolean).join(' · ');
  const val = (a: DayM[], code: string, x: Item) => skuSum(a, code, x.get!, x.old, x.at === 'last' ? true : x.at ?? false), sum = (a: DayM[], x: Item) => { let v: number | null = null; for (const y of prods) { const n = val(a, y.code, x); if (n != null) v = (v ?? 0) + n; } return v; };
  const r1 = (v: number) => Math.round(v * 10) / 10, cols = its.map(x => c(x.l, x.v ? 'var' : 'num', Math.max(12, Math.min(20, x.l.length + 2)))), day = p.span === 'day', one = prods.length === 1, st = day ? [] : steps(p), out: (Table | false)[] = [];
  const col = (rows: Cell[][], from: number) => sumOf(rows, its.length + from, from);
  if (its.length && depth !== 'full') {
    const cats = [...new Set(prods.map(x => x.cat))], g: Cell[][] = cats.map(k => { const ps = prods.filter(x => x.cat === k); return [k, ps.length, ...its.map(x => ps.reduce((a, y) => a + N(val(ds, y.code, x)), 0))]; });
    out.push({ name: L('المجاميع', 'Totals'), title: L('مجاميع البنود المختارة', 'Totals of the chosen items'), sub, cols: [c(L('البند', 'Item'), 'text', 30), c(L('القيمة', 'Value'), 'num', 14), c(L('متوسط اليوم', 'Daily average'), 'num', 14), c(periodName(q), 'num', 22), c(L('التغير لليوم الواحد', 'Change per day'), 'pct', 16)],
      rows: its.map(x => { const v = sum(ds, x), w = sum(was, x), a = have(ds, x), b = have(was, x), m = x.at ? v : v == null || !a ? null : v / a, n = x.at ? w : w == null || !b ? null : w / b; return [x.l, v, x.at || m == null ? null : r1(m), w, x.v || m == null || !n ? null : (m - n) / Math.abs(n)]; }) },
      cats.length > 1 && { name: L('المجموعات', 'Groups'), title: L('حسب المجموعة', 'By group'), sub, cols: [c(L('المجموعة', 'Group'), 'text'), c(L('الأصناف', 'SKUs')), ...cols], rows: g, total: [L('الإجمالي', 'Total'), prods.length, ...col(g, 2)] });
  }
  if (its.length && !day) {
    const rows: Cell[][] = st.map(s => [s.k, ...its.map(x => sum(s.ds, x))]), name = p.span === 'year' ? L('كل شهر', 'By month') : L('كل يوم', 'By day');
    out.push({ name, title: p.span === 'year' ? L('مجاميع كل شهر', 'Totals of each month') : L('مجاميع كل يوم', 'Totals of each day'), sub, cols: [c(p.span === 'year' ? L('الشهر', 'Month') : L('التاريخ', 'Date'), 'text', 14), ...cols], rows, total: [L('الإجمالي', 'Total'), ...its.map(x => sum(ds, x))] });
  }
  if (its.length && depth !== 'sum' && !(one && depth === 'both')) {
    const rows = prods.map(y => [y.code, y.name, y.cat, ...its.map(x => val(ds, y.code, x))] as Cell[]).filter(r => one || r.slice(3).some(v => N(v as number) !== 0));
    out.push({ name: L('الأصناف', 'SKUs'), title: L('حسب الصنف', 'By SKU'), sub, cols: [c(L('الكود', 'Code'), 'text', 10), c(L('الصنف', 'SKU'), 'text', 24), c(L('المجموعة', 'Group'), 'text', 22), ...cols], rows, total: one ? undefined : [L('الإجمالي', 'Total'), '', '', ...col(rows, 3)] });
  }
  if (depth !== 'sum' && !day && !one) for (const x of its) out.push(matrix(p, `${x.l}: ${p.span === 'year' ? L('لكل صنف في كل شهر', 'each SKU by month') : L('لكل صنف في كل يوم', 'each SKU by day')}`, x.l, x.get!, x.old, x.at === 'last' ? true : x.at ?? false, prods));
  if (ids.includes('5Gallon')) for (const k of depth === 'both' ? (['sum', 'full'] as const) : [depth]) out.push(...report('g5', p, k).map(t => ({ ...t, name: `${L('5 جالون', '5 Gallon')} ${t.name}`.slice(0, 31) })));
  return keep(out);
}
