/* Calculation engine — mirrors CocaCola_Stock_Tracking and Return_Variance workbooks.
   Results are cached per (immutable) row, so editing one cell only recomputes one SKU. */
import { L } from './i18n';
import { N, blank } from './util';
import type { Cfg, Day, DaySum, Num, Product, Row } from './types';

export const DEF_CFG: Cfg = { crit: 25, rop: 250, kpi: 10, auditHigh: 1000, auditMed: 100, lead: 2, safety: 3 };
export const RET_F = ['rg', 'rd', 'rp', 'rf', 'rm', 'rn'] as const;
export const TRIP_F = ['lkd', 'kd', 'dpt'] as const;
export const isTrip = (f: string) => (TRIP_F as readonly string[]).includes(f);
export const G5 = '__g5';

export const sumArr = (a: unknown) => (Array.isArray(a) ? a : []).reduce((s: number, v) => s + N(v), 0);
export const rowHas = (r?: Row) => !!r && Object.values(r).some(v => Array.isArray(v) ? v.some(z => !blank(z)) : !blank(v));
export const dayHas = (d?: Day | null) => !!d?.data && Object.values(d.data).some(rowHas);

export type Status = 'pending' | 'matched' | 'surplus' | 'shortage';
export type Rep = 'healthy' | 'reorder' | 'critical' | 'stockout';
export type Audit = 'high' | 'medium' | 'ok';

function compute(r: Row, cfg: Cfg) {
  const ndH = N(r.ndH), ndS = N(r.ndS), ndC = N(r.ndC), D = ndH + ndS + ndC;      // next-day wave
  const iH = N(r.iH), iS = N(r.iS), iC = N(r.iC), lkdT = sumArr(r.lkd), kdT = sumArr(r.kd), dpT = sumArr(r.dpt);
  const E = iH + iS + iC + lkdT + kdT + dpT;                                      // intra-day goods issue
  const F = N(r.bo), G = N(r.po), H = blank(r.po) ? 0 : G - F;                    // opening book / physical / count variance
  const R2 = iH + iS + iC, ilo = N(r.ilo), I = ilo + R2;                          // total load = load-out + second load
  const K = N(r.rd), J = N(r.rg) + K;                                             // sales return (GatePass), damage
  const Lp = I === 0 ? 0 : (I - J) / I;                                           // sales %
  const M = N(r.grn), Nd = N(r.dep);
  const O = F - D - E + M + J - Nd, P = G - D - E + M + J - Nd;                   // closing book / closing physical
  const diff = (a: unknown, b: number) => blank(a) ? null : N(a) - b;
  const vPhys = diff(r.rp, J), vMorn = diff(r.rm, N(r.rg)), vNight = diff(r.rn, N(r.rg));
  const vFs = blank(r.rf) ? null : N(r.rg) - N(r.rf);
  const vMN = blank(r.rm) || blank(r.rn) ? null : N(r.rm) - N(r.rn);
  const bookVar = diff(r.nb, O), physVar = diff(r.np, P);
  const st = (v: number | null): Status => v == null ? 'pending' : v === 0 ? 'matched' : v > 0 ? 'surplus' : 'shortage';
  const aH = Math.abs(H);
  return {
    D, E, F, G, H, I, J, K, L: Lp, M, N: Nd, O, P, ndH, ndS, ndC, iH, iS, iC, lkdT, kdT, dpT, R2, ilo,
    retHas: RET_F.some(f => !blank(r[f])), vPhys, vFs, vMorn, vNight, vMN,
    retAbs: [vPhys, vFs, vMorn, vNight, vMN].reduce((s: number, v) => s + Math.abs(N(v)), 0),
    bookVar, physVar, bookSt: st(bookVar), physSt: st(physVar), counted: !blank(r.po), gi: D + E,
    rep: (P <= 0 ? 'stockout' : P <= cfg.crit ? 'critical' : P <= cfg.rop ? 'reorder' : 'healthy') as Rep,
    audit: (aH >= cfg.auditHigh ? 'high' : aH >= cfg.auditMed ? 'medium' : 'ok') as Audit,
  };
}
export type Calc = ReturnType<typeof compute>;

const EMPTY: Row = {};
let rowCache = new WeakMap<Row, Calc>();
let dayCache = new WeakMap<Day, DayCalc>(), sumCache = new WeakMap<Day, Record<string, number>>();
let ctx = { cfg: DEF_CFG, products: [] as Product[] };

/** Called whenever thresholds or the product list change; drops cached results. */
export function setContext(cfg: Cfg, products: Product[]) {
  ctx = { cfg, products: products.filter(p => p.active).sort((a, b) => a.order - b.order) };
  rowCache = new WeakMap(); dayCache = new WeakMap(); sumCache = new WeakMap();
}
export const activeProducts = () => ctx.products;

export function calcSku(r?: Row): Calc {
  const row = r ?? EMPTY;
  let c = rowCache.get(row);
  if (!c) rowCache.set(row, c = compute(row, ctx.cfg));
  return c;
}
export interface RowX { p: Product; r: Row; c: Calc }

const SUMS = ['D', 'E', 'I', 'J', 'K', 'M', 'N', 'O', 'P', 'H', 'F', 'G', 'ndH', 'ndS', 'ndC', 'iH', 'iS', 'iC', 'lkdT', 'kdT', 'dpT', 'ilo', 'R2', 'gi', 'vPhys', 'vFs', 'vMorn', 'vNight', 'vMN'] as const;

function computeDay(day?: Day | null) {
  const rows: RowX[] = ctx.products.map(p => { const r = day?.data?.[p.code] ?? EMPTY; return { p, r, c: calcSku(r) }; });
  const t = {} as Record<(typeof SUMS)[number], number>;
  for (const k of SUMS) t[k] = rows.reduce((s, x) => s + N(x.c[k]), 0);
  const ret = {} as Record<(typeof RET_F)[number], number>;
  for (const f of RET_F) ret[f] = rows.reduce((s, x) => s + N(x.r[f]), 0);
  const count = (k: 'bookSt' | 'physSt' | 'rep', v: string) => rows.filter(x => x.c[k] === v).length;
  const rec = (k: 'bookSt' | 'physSt') => ({ m: count(k, 'matched'), v: count(k, 'surplus') + count(k, 'shortage'), p: count(k, 'pending') });
  const counted = rows.filter(x => x.c.counted), cntMatched = counted.filter(x => x.c.H === 0).length;
  const returns = rows.filter(x => x.c.retHas), retM = returns.filter(x => x.c.retAbs === 0).length;
  const groups: Record<string, { n: number; P: number; O: number; gi: number; ret: number }> = {};
  for (const x of rows) {
    const g = groups[x.p.cat] ??= { n: 0, P: 0, O: 0, gi: 0, ret: 0 };
    g.n++; g.P += x.c.P; g.O += x.c.O; g.gi += x.c.gi; g.ret += x.c.J;
  }
  return {
    rows, t: {
      ...t, ...ret, L: t.I === 0 ? 0 : (t.I - t.J) / t.I, groups,
      neg: rows.filter(x => x.c.P < 0), oos: rows.filter(x => x.c.P <= ctx.cfg.kpi),
      cntMatched, cntVar: counted.length - cntMatched, cntNot: rows.length - counted.length,
      ira: counted.length ? cntMatched / counted.length : null,
      book: rec('bookSt'), phys: rec('physSt'),
      rep: { healthy: count('rep', 'healthy'), reorder: count('rep', 'reorder'), critical: count('rep', 'critical'), stockout: count('rep', 'stockout') },
      returns, retM, retV: returns.length - retM, active: rows.length, filled: rows.filter(x => rowHas(x.r)).length,
    },
  };
}
export type DayCalc = ReturnType<typeof computeDay>;
export function calcDay(day?: Day | null): DayCalc {
  if (!day) return computeDay(null);
  let c = dayCache.get(day);
  if (!c) dayCache.set(day, c = computeDay(day));
  return c;
}

export interface G5Row { l: string; p: Num; gp: Num; s: Num; v: number | null }
/** 5 Gallon full & empty — stored as the special row "__g5" so it syncs, merges and undoes like any SKU. */
export function calcG5(day?: Day | null) {
  const g = day?.data?.[G5] ?? EMPTY;
  const sku = ctx.products.find(p => /5\s*gallon/i.test(p.name));
  const r = (sku && day?.data?.[sku.code]) || EMPTY;
  const row = (l: string, p: unknown, gp: unknown, s: unknown, gpBase = false): G5Row => {
    const a = gpBase ? gp : p;
    return { l, p: (p ?? null) as Num, gp: (gp ?? null) as Num, s: (s ?? null) as Num, v: blank(a) && blank(s) ? null : N(a) - N(s) };
  };
  const stock = L('جرد المخزون', 'Stock count'), ret = L('المرتجع', 'Return'), prod = L('الإنتاج', 'Production');
  return {
    full: [row(stock, g.fcp, g.fcg, g.fcs), row(ret, r.rp, blank(r.rg) && blank(r.rd) ? null : N(r.rg) + N(r.rd), r.rf), row(prod, g.fpp, g.fpg, g.fps)],
    empty: [row(stock, g.ecp, g.ecg, g.ecs), row(ret, g.erp, g.erg, g.ers, true), row(prod, g.epp, g.epg, g.eps)],
    has: rowHas(g),
  };
}

/** Totals of every section for one day. Months and years are sums of these, so every report agrees with the days. */
export function measures(day: Day): Record<string, number> { let m = sumCache.get(day); if (!m) sumCache.set(day, m = total(day)); return m; }
function total(day: Day): Record<string, number> {
  const { rows, t } = calcDay(day), z = calcG5(day), n = (f: (x: RowX) => boolean) => rows.filter(f).length, sum = (f: (x: RowX) => number) => rows.reduce((a, x) => a + f(x), 0);
  const trips = (f: string) => sum(x => (Array.isArray(x.r[f]) ? (x.r[f] as Num[]).filter(v => N(v) !== 0).length : 0)), cmp = ['vPhys', 'vFs', 'vMorn', 'vNight'] as const, g5 = [...z.full, ...z.empty].filter(x => x.v != null);
  return {
    act: t.active, fil: t.filled, cnt: t.cntMatched + t.cntVar, mat: t.cntMatched, absH: sum(x => Math.abs(x.c.H)), H: t.H, bo: t.F, po: t.G, P: t.P, O: t.O, neg: t.neg.length, oos: t.rep.stockout,
    ndH: t.ndH, ndS: t.ndS, ndC: t.ndC, iH: t.iH, iS: t.iS, iC: t.iC, lkd: t.lkdT, kd: t.kdT, dpt: t.dpT, lkdN: trips('lkd'), kdN: trips('kd'), dptN: trips('dpt'), ilo: t.ilo, I: t.I, gi: t.gi,
    rg: t.rg, rd: t.rd, J: t.J, rp: t.rp, rf: t.rf, rm: t.rm, rn: t.rn, retN: t.returns.length, retC: sum(x => cmp.filter(k => x.c[k] != null).length), retB: sum(x => cmp.filter(k => x.c[k]).length), absR: sum(x => x.c.retAbs),
    grn: t.M, grnN: n(x => x.c.M !== 0), dep: t.N, depN: n(x => x.c.N !== 0), recC: n(x => x.c.bookVar != null) + n(x => x.c.physVar != null), recB: n(x => !!x.c.bookVar) + n(x => !!x.c.physVar), absB: sum(x => Math.abs(N(x.c.bookVar)) + Math.abs(N(x.c.physVar))),
    g5F: N(z.full[2].p), g5E: N(z.empty[2].p), g5S: N(z.full[0].p), g5ES: N(z.empty[0].p), g5C: g5.length, g5B: g5.filter(x => x.v !== 0).length, absG: g5.reduce((a, x) => a + Math.abs(x.v!), 0),
  };
}
export function daySummary(day: Day): DaySum {
  const { rows, t } = calcDay(day);
  return {
    gi: t.D + t.E, wave: t.D, load: t.I, ret: t.J, dmg: t.K, grn: t.M, dep: t.N, P: t.P, O: t.O, neg: t.neg.length, s: measures(day),
    sku: Object.fromEntries(rows.map(x => [x.p.code, { gi: x.c.D + x.c.E, ret: x.c.J, dmg: x.c.K, grn: x.c.M, P: x.c.P }])),
  };
}
