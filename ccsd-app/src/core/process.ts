/* Process analysis: how well each step of the work runs, which changes are real, and what to do about them. */
import { activeProducts, calcSku, dayHas } from './calc';
import { L } from './i18n';
import { pareto, problemsOf, type Problem } from './rca';
import { SECTIONS, daysIn, total, type DayM, type Period, type Sec } from './sections';
import { cusum, imr, signTest, mean, pChart, quality, worse, type Signal } from './spc';
import { S, listQ } from './store';
import { DAYS, N, addDays, blank, diffDays, fmtq, pct, pdate, shortDate, today } from './util';
import type { Capa, Day } from './types';

/** Keeps names such as "5 Gallon" in order inside Arabic text. */
const nm = (s: string) => L('\u200f', '') + `\u2068${s}\u2069`;
export interface Proc { id: string; name: string; sec: Sec; c: string; b: string; what: string }
export const PROCS = (): Proc[] => [
  { id: 'entry', name: L('إدخال البيانات', 'Data entry'), sec: 'stock', c: 'act', b: 'unfil', what: L('أصناف لم تُدخل', 'SKUs not entered') },
  { id: 'count', name: L('الجرد', 'Stock count'), sec: 'stock', c: 'cnt', b: 'cntBad', what: L('أصناف فعليها يخالف SAP', 'SKUs that differ from SAP') },
  { id: 'issue', name: L('الصرف والتحميل', 'Issue & loading'), sec: 'lkd', c: 'fil', b: 'neg', what: L('أصناف صُرف منها أكثر من رصيدها', 'SKUs issued beyond their stock') },
  { id: 'returns', name: L('المرتجعات', 'Returns'), sec: 'returns', c: 'retC', b: 'retB', what: L('مقارنات لا تطابق GatePass', 'Comparisons that differ from the GatePass') },
  { id: 'recon', name: L('مطابقة الغد مع SAP', 'Next-day SAP check'), sec: 'recon', c: 'recC', b: 'recB', what: L('افتتاح لا يطابق الإقفال', 'Openings that differ from the closing') },
  { id: 'g5', name: L('5 جالون', '5 Gallon'), sec: 'g5', c: 'g5C', b: 'g5B', what: L('سطور لا تطابق SAP', 'Lines that differ from SAP') },
];
export const ruleName = (s: Signal) => ({ limit: L('خارج حدود الضبط (3 سيجما)', 'Outside the control limits (3 sigma)'), run: s.up ? L('8 أيام متتالية فوق المتوسط', '8 days in a row above average') : L('8 أيام متتالية تحت المتوسط', '8 days in a row below average'), trend: s.up ? L('6 أيام متتالية في ارتفاع', '6 days in a row rising') : L('6 أيام متتالية في انخفاض', '6 days in a row falling') })[s.rule];

export function analyseProcesses(ds: DayM[]) {
  const full = ds.filter(d => !d.thin), list = PROCS().map(p => {
    const c = full.map(d => N(d.m[p.c])), b = full.map(d => N(d.m[p.b])), q = quality(c.reduce((x, y) => x + y, 0), b.reduce((x, y) => x + y, 0)), chart = pChart(c, b), half = full.length >> 1, rate = (i: number, j: number) => { const n = c.slice(i, j).reduce((x, y) => x + y, 0); return n ? b.slice(i, j).reduce((x, y) => x + y, 0) / n : null; }, a = rate(0, half), z = rate(half, full.length);
    const A = c.slice(0, half).reduce((x, y) => x + y, 0), Z = c.slice(half).reduce((x, y) => x + y, 0), dir = a == null || z == null ? 0 : worse(z * Z, Z, a * A, A) ? 1 : worse(a * A, A, z * Z, Z) ? -1 : 0;
    return { p, q, chart, dates: full.map(d => d.date), /** 1 worse, -1 better, 0 no real change */ trend: dir as -1 | 0 | 1, stable: !chart.signals.some(s => s.up) };
  });
  const used = list.filter(x => x.q.rate != null), rty = used.length ? used.reduce((a, x) => a * (1 - x.q.rate!), 1) : null;
  return { days: full.length, list, /** share of work that passes every step right the first time */ rty };
}

/** Is / is not: where the count differences gather, and whether that is more than chance. */
export function stratify(ds: DayM[]) {
  const all = { c: 0, b: 0 }, wd = new Map<string, { c: number; b: number }>(), cat = new Map<string, { c: number; b: number }>(), sku = new Map<string, { c: number; b: number }>(), add = (m: typeof wd, k: string, bad: number) => { const e = m.get(k) ?? { c: 0, b: 0 }; e.c++; e.b += bad; m.set(k, e); };
  for (const { date } of ds) for (const p of activeProducts()) { const r = S.days.get(date)?.data[p.code]; if (!r || blank(r.po) || blank(r.bo)) continue; const bad = calcSku(r).H ? 1 : 0; all.c++; all.b += bad; add(wd, DAYS()[pdate(date).getDay()], bad); add(cat, p.cat, bad); add(sku, p.name, bad); }
  const rows = ([[L('يوم الأسبوع', 'Weekday'), wd], [L('المجموعة', 'Group'), cat], [L('الصنف', 'SKU'), sku]] as const).flatMap(([t, m]) => [...m].map(([k, e]) => ({ type: t, k, ...e, rate: e.b / e.c, real: worse(e.b, e.c, all.b - e.b, all.c - e.c) || (e.c >= 8 && e.c < 20 && e.b / e.c >= .75 && all.b / all.c < .4) })));
  return { all, rows: rows.sort((a, b) => +b.real - +a.real || b.rate - a.rate) };
}
/** Single SKUs that left their own normal range, or that drift slowly in one direction. */
export function skuSignals(to: string, n = 60) {
  const out: { code: string; name: string; text: string; date: string; size: number; drift: boolean }[] = [];
  for (const p of activeProducts()) {
    const h: { d: string; v: number }[] = []; for (let i = n - 1; i >= 0; i--) { const d = addDays(to, -i), r = S.days.get(d)?.data[p.code]; if (r && !blank(r.po) && !blank(r.bo)) h.push({ d, v: calcSku(r).H }); }
    const v = h.map(x => x.v), last = imr(v).signals.filter(s => s.rule === 'limit' && s.i >= v.length - 7).pop(), c = cusum(v), seg = c ? v.slice(c.from).filter(x => x) : [], same = seg.filter(x => x > 0 === c!.up).length;
    if (c && c.at >= v.length - 30 && signTest(same, seg.length) < .02) { const sum = v.slice(c.from).reduce((a, b) => a + b, 0); out.push({ code: p.code, name: p.name, date: h[c.from].d, size: sum, drift: true, text: c.up ? L(`زيادة صغيرة متكررة منذ ${shortDate(h[c.from].d)}، مجموعها ${fmtq(sum)}`, `Small repeated surplus since ${shortDate(h[c.from].d)}, ${fmtq(sum)} in total`) : L(`نقص صغير متكرر منذ ${shortDate(h[c.from].d)}، مجموعه ${fmtq(Math.abs(sum))}`, `Small repeated loss since ${shortDate(h[c.from].d)}, ${fmtq(Math.abs(sum))} in total`) }); }
    else if (last) out.push({ code: p.code, name: p.name, date: h[last.i].d, size: v[last.i], drift: false, text: L(`فرق ${fmtq(v[last.i])} يوم ${shortDate(h[last.i].d)}، والمعتاد حول ${fmtq(Math.round(mean(v)))}`, `Difference ${fmtq(v[last.i])} on ${shortDate(h[last.i].d)}; usually about ${fmtq(Math.round(mean(v)))}`) });
  }
  return out.sort((a, b) => Math.abs(b.size) - Math.abs(a.size));
}
export const problemsIn = (ds: DayM[], kinds?: string[], limit = 31): Problem[] => ds.filter(d => !d.thin).slice(-limit).flatMap(d => problemsOf({ days: S.days, date: d.date, products: activeProducts() })).filter(x => !kinds || kinds.includes(x.kind));

/* ---------- preventive and corrective actions ---------- */
export interface Proposal { id: string; title: string; why: string; act: string; prevent: string; sec: Sec; weight: number; watch?: Capa['watch'] }
const SEC_OF = (kind: string): Sec => SECTIONS().find(s => s.kinds.includes(kind))?.id ?? 'stock';
/** What to do next, strongest evidence first. Nothing is proposed for ordinary variation. */
export function proposals(to: string): Proposal[] {
  const ds = daysIn({ span: 'month', arg: to.slice(0, 7) }).concat(daysIn({ span: 'month', arg: addDays(to.slice(0, 7) + '-01', -1).slice(0, 7) })).filter(d => d.date <= to && diffDays(d.date, to) < 30).sort((a, b) => (a.date < b.date ? -1 : 1)), A = analyseProcesses(ds), out: Proposal[] = [];
  const by = new Map<string, { x: Problem; n: number; size: number }>(); for (const x of problemsIn(ds, undefined, 30)) { const c = x.causes[0]; if (!c) continue; const k = `${x.kind}.${x.p.code}.${c.proven ? c.id.split(':')[0] : 'open'}`, e = by.get(k) ?? { x, n: 0, size: 0 }; e.n++; e.size += Math.abs(x.size); e.x = x; by.set(k, e); }
  // The same failure on many SKUs is one fault in the way of working, not many faults in the goods.
  const rep = [...by].filter(([, e]) => e.n >= 3), wide = new Map<string, typeof rep>(); for (const r of rep) { const g = r[0].split('.')[0] + '.' + r[0].split('.').pop(); wide.set(g, [...(wide.get(g) ?? []), r]); }
  for (const [g, rs] of wide) if (rs.length >= 4) {
    const kind = rs[0][1].x.kind, c = rs[0][1].x.causes[0], n = rs.reduce((a, r) => a + r[1].n, 0), size = rs.reduce((a, r) => a + r[1].size, 0), names = rs.sort((a, b) => b[1].n - a[1].n).slice(0, 4).map(r => nm(r[1].x.p.name)).join(L('، ', ', '));
    out.push({ id: 'wide.' + g, sec: SEC_OF(kind), title: L(`${kindName(kind)}: يتكرر في ${rs.length} أصناف، ${n} مرة في 30 يوماً`, `${kindName(kind)}: repeats on ${rs.length} SKUs, ${n} times in 30 days`), why: L(`تكراره في أصناف كثيرة يعني خللاً في طريقة العمل لا في صنف بعينه. أكثرها: ${names}`, `On this many SKUs the fault is in the way of working, not in one SKU. Most often: ${names}`), act: c.act, prevent: c.prevent, weight: 20 + rs.length + Math.log10(1 + size) * 4, watch: { kind } });
  }
  for (const [k, e] of rep) if ((wide.get(k.split('.')[0] + '.' + k.split('.').pop())?.length ?? 0) < 4) { const c = e.x.causes[0]; out.push({ id: 'rep.' + k, sec: SEC_OF(e.x.kind), title: L(`${nm(e.x.p.name)}: المشكلة نفسها ${e.n} مرات في 30 يوماً`, `${e.x.p.name}: the same problem ${e.n} times in 30 days`), why: c.proven ? c.title : L('السبب غير مثبت بعد، ويلزم تتبع ميداني', 'The cause is not proven yet; follow the SKU on the floor'), act: c.act, prevent: c.prevent, weight: e.n * 3 + Math.log10(1 + e.size) * 4, watch: { kind: e.x.kind, code: e.x.p.code } }); }
  for (const s of skuSignals(to)) if (s.drift) out.push({ id: 'drift.' + s.code, sec: 'stock', title: `${nm(s.name)}: ${s.text}`, why: L('كل فرق وحده صغير، لكن تراكمها باتجاه واحد ليس صدفة', 'Each difference is small, but adding up in one direction is not chance'), act: s.size < 0 ? L('جرد يومي للصنف ومطابقة كل خروج مع سنده لمدة أسبوع', 'Count the SKU daily and match every exit to its slip for a week') : L('راجع الاستلام ومعامل الوحدة لهذا الصنف', 'Check receipts and the unit factor of this SKU'), prevent: L('ضع الصنف ضمن الجرد الدوري اليومي', 'Put the SKU in the daily cycle count'), weight: 14 + Math.log10(1 + Math.abs(s.size)) * 4, watch: { kind: 'count', code: s.code } });
  for (const r of stratify(ds).rows.filter(r => r.real && r.type !== L('الصنف', 'SKU')).slice(0, 3)) out.push({ id: 'strat.' + [...r.k].map(c => c.charCodeAt(0).toString(36)).join('').slice(0, 24), sec: 'stock', title: L(`فروقات الجرد تتركز في: ${nm(r.k)} (${pct(r.rate, 0)})`, `Count differences gather in: ${r.k} (${pct(r.rate, 0)})`), why: L('الفرق عن البقية أكبر من أن يكون صدفة (ثقة 99%)', 'The gap to the rest is too large to be chance (99% confidence)'), act: L('قارن ما يختلف هنا: الأشخاص، الوقت، الموقع، ضغط العمل', 'Compare what is different here: people, time, place, workload'), prevent: L('طبّق طريقة عمل المجموعة الأفضل على هذه', 'Apply the way of working of the best group here'), weight: 12 });
  for (const x of A.list) {
    if (x.trend === 1) out.push({ id: 'trend.' + x.p.id, sec: x.p.sec, title: L(`عملية «${x.p.name}» ساءت فعلاً خلال الفترة`, `“${x.p.name}” really got worse in this period`), why: L('نسبة الخطأ في النصف الأخير أعلى بفارق لا تفسره الصدفة', 'The error rate in the last half is higher than chance explains'), act: L('حدد ما تغير منذ منتصف الفترة: شخص، إجراء، أو نظام', 'Find what changed since the middle of the period: a person, a procedure or a system'), prevent: L('راجع مخطط الضبط أسبوعياً', 'Review the control chart weekly'), weight: 15 });
    if (x.p.id === 'entry' && x.q.rate! > .05) out.push({ id: 'entry', sec: 'stock', title: L(`${pct(x.q.rate, 0)} من الأصناف لم تُدخل`, `${pct(x.q.rate, 0)} of SKUs were not entered`), why: L('لا توجد بوابة توقف إقفال اليوم قبل اكتماله', 'Nothing stops the day being closed before it is complete'), act: L('أكمل الأصناف الناقصة', 'Complete the missing SKUs'), prevent: L('اعتمد بوابة الجودة قبل إقفال كل يوم، وفعّل التذكير اليومي', 'Use the quality gate before closing each day, and turn on the daily reminder'), weight: 10 });
  }
  const open = new Set(listQ<Capa>('capa').map(c => c.id)); return out.filter(p => !open.has('capa-' + p.id.replace(/[^A-Za-z0-9.-]/g, '')) ).sort((a, b) => b.weight - a.weight).slice(0, 12);
}
export const capaOf = (p: Proposal): Capa => ({ id: 'capa-' + p.id.replace(/[^A-Za-z0-9.-]/g, ''), kind: 'capa', title: p.title, why: p.why, act: p.act, prevent: p.prevent, sec: p.sec, opened: today(), due: addDays(today(), 7), watch: p.watch });
export type CapaState = 'open' | 'late' | 'check' | 'good' | 'back';
/** Effectiveness is measured, not declared: after the action the problem must stay away for five counted days. */
export function capaState(c: Capa, now = today()): { s: CapaState; clean: number } {
  if (!c.done) return { s: c.due < now ? 'late' : 'open', clean: 0 };
  if (!c.watch) return { s: 'good', clean: 0 }; let clean = 0;
  for (let d = addDays(c.done, 1); d <= now; d = addDays(d, 1)) {
    const day = S.days.get(d); if (!dayHas(day) || (c.watch.code && (!day!.data[c.watch.code] || (c.watch.kind === 'count' && blank(day!.data[c.watch.code].po))))) continue;
    if (problemsOf({ days: S.days, date: d, products: activeProducts() }).some(x => x.kind === c.watch!.kind && (!c.watch!.code || x.p.code === c.watch!.code))) return { s: 'back', clean };
    if (++clean >= 5) return { s: 'good', clean };
  }
  return { s: 'check', clean };
}

/* ---------- FMEA ---------- */
export function fmea(ds: DayM[]) {
  const by = new Map<string, { kind: string; cause: string; n: number; s: number; d: number; size: number; act: string }>(), days = Math.max(1, Math.min(31, ds.filter(d => !d.thin).length));
  for (const x of problemsIn(ds)) { const c = x.causes[0], cause = c?.proven ? c.title.split(':')[0].replace(/ \d+$/, '') : L('سبب لم يُثبت', 'Cause not proven'), k = x.kind + cause, e = by.get(k) ?? { kind: x.kind, cause, n: 0, s: 0, d: x.rpn.d, size: 0, act: c?.prevent ?? '' }; e.n++; e.s = Math.max(e.s, x.rpn.s); e.size += Math.abs(x.size); by.set(k, e); }
  return [...by.values()].map(e => { const o = Math.max(1, Math.min(10, Math.ceil(e.n / days * 3))); return { ...e, o, rpn: e.s * o * e.d }; }).sort((a, b) => b.rpn - a.rpn || b.size - a.size);
}
export const kindName = (k: string) => ({ count: L('فرق جرد', 'Count variance'), neg: L('رصيد سالب', 'Negative stock'), ret: L('فرق مرتجع', 'Return variance'), book: L('فرق دفتري الغد', 'Next-day book variance'), flow: L('انقطاع بين يومين', 'Break between days') } as Record<string, string>)[k] ?? k;

/* ---------- quality gate before closing a day ---------- */
export interface Gate { id: string; name: string; ok: boolean; info: string; to?: { view: 'entry' | 'causes'; sec?: string } }
export function gates(date: string): Gate[] {
  const d = daysIn({ span: 'day', arg: date })[0]?.m, ps = d ? problemsOf({ days: S.days, date, products: activeProducts() }) : [], n = (k: string) => N(d?.[k]), prev: Day | undefined = S.days.get(addDays(date, -1));
  const same = d && prev && activeProducts().filter(p => { const a = S.days.get(date)!.data[p.code], b = prev.data[p.code]; return a && b && N(a.po) > 0 && JSON.stringify([a.bo, a.po, a.iH, a.iS, a.iC, a.ndH, a.ndS, a.ndC]) === JSON.stringify([b.bo, b.po, b.iH, b.iS, b.iC, b.ndH, b.ndS, b.ndC]) && calcSku(a).gi > 0; }).length, pr = ps.filter(x => x.kind !== 'count');
  return [
    { id: 'full', name: L('كل الأصناف مدخلة', 'Every SKU is entered'), ok: !!d && n('fil') >= n('act'), info: `${n('fil')} / ${n('act')}`, to: { view: 'entry', sec: 'open' } },
    { id: 'count', name: L('كل الأصناف مجرودة', 'Every SKU is counted'), ok: !!d && n('cnt') >= n('act'), info: `${n('cnt')} / ${n('act')}`, to: { view: 'entry', sec: 'open' } },
    { id: 'var', name: L('لا فروقات جرد بلا تفسير', 'No unexplained count variance'), ok: !!d && !ps.some(x => x.kind === 'count'), info: L(`${ps.filter(x => x.kind === 'count').length} فرق`, `${ps.filter(x => x.kind === 'count').length} variances`), to: { view: 'causes' } },
    { id: 'neg', name: L('لا أرصدة سالبة', 'No negative balances'), ok: !!d && !n('neg'), info: String(n('neg')), to: { view: 'causes' } },
    { id: 'ret', name: L('المرتجعات متطابقة', 'Returns agree'), ok: !!d && !n('retB'), info: `${n('retC') - n('retB')} / ${n('retC')}`, to: { view: 'causes' } },
    { id: 'flow', name: L('الأرصدة متصلة مع أمس والغد', 'Balances follow from yesterday to tomorrow'), ok: !!d && !pr.some(x => x.kind === 'flow' || x.kind === 'book'), info: L(`${pr.filter(x => x.kind === 'flow' || x.kind === 'book').length} انقطاع`, `${pr.filter(x => x.kind === 'flow' || x.kind === 'book').length} breaks`), to: { view: 'causes' } },
    { id: 'copy', name: L('الأرقام ليست نسخة من أمس', 'Figures are not a copy of yesterday'), ok: !!d && !(same && same >= 5), info: same ? L(`${same} صنف مطابق لأمس`, `${same} SKUs same as yesterday`) : '✓', to: { view: 'entry', sec: 'open' } },
  ];
}
export { pareto, total };
