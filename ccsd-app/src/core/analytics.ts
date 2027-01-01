/* On-device analytics: no data leaves the phone or PC. Everything here is derived from the saved days. */
import { activeProducts, calcDay, calcSku } from './calc';
import { S, filledDays } from './store';
import { L } from './i18n';
import { addDays, diffDays, fmt, pct, pdate } from './util';
import type { Day, Product } from './types';

export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };
const stdev = (a: number[]) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };

export interface Point { date: string; v: number }
export interface Forecast {
  method: 'none' | 'mean' | 'ses' | 'ses-week'; next: Point[]; perDay: number; sigma: number;
  /** Error of the same method on the past: each day predicted from the days before it. */
  wape: number | null; tested: number;
}
/** Simple exponential smoothing; with four or more weeks of data, also a weekday profile — used only if it predicted the past better. */
export function forecast(series: Point[], horizon: number, from: string): Forecast {
  const s = series.slice(-90), n = s.length;
  const dates = Array.from({ length: horizon }, (_, i) => addDays(from, i + 1));
  if (!n) return { method: 'none', next: [], perDay: 0, sigma: 0, wape: null, tested: 0 };
  if (n < 5) { const m = mean(s.map(p => p.v)); return { method: 'mean', next: dates.map(date => ({ date, v: m })), perDay: m, sigma: stdev(s.map(p => p.v)), wape: null, tested: 0 }; }
  const warm = Math.max(3, Math.min(14, Math.floor(n / 2)));
  const factors = (upto: number) => {
    const all = mean(s.slice(0, upto).map(p => p.v)) || 1;
    return Array.from({ length: 7 }, (_, d) => { const v = s.slice(0, upto).filter(p => pdate(p.date).getDay() === d).map(p => p.v); return v.length >= 2 ? Math.max(0.05, (mean(v) * v.length + all * 2) / ((v.length + 2) * all)) : 1; });
  };
  const run = (alpha: number, weekly: boolean) => {
    let level = mean(s.slice(0, warm).map(p => p.v)), err = 0, act = 0; const res: number[] = [];
    let fac = weekly ? factors(warm) : null;
    for (let i = warm; i < n; i++) {
      if (weekly && (i - warm) % 7 === 0) fac = factors(i);
      const k = fac ? fac[pdate(s[i].date).getDay()] : 1, e = s[i].v - level * k;
      err += Math.abs(e); act += Math.abs(s[i].v); res.push(e); level += alpha * (s[i].v / k - level);
    }
    return { level, res, err, wape: act ? err / act : null };
  };
  let best = { ...run(.3, false), weekly: false };
  for (const weekly of n >= 28 ? [false, true] : [false]) for (const a of [.1, .2, .3, .5, .7]) { const r = run(a, weekly); if (r.err < best.err * .999) best = { ...r, weekly }; }
  const fac = best.weekly ? factors(n) : null;
  const next = dates.map(date => ({ date, v: Math.max(0, best.level * (fac ? fac[pdate(date).getDay()] : 1)) }));
  return { method: best.weekly ? 'ses-week' : 'ses', next, perDay: mean(next.slice(0, 7).map(p => p.v)), sigma: stdev(best.res), wape: best.wape, tested: best.res.length };
}

/** Net daily outflow: goods issue + department issue − good returns that came back to stock. */
export const outflow = (d: Day, code: string) => { const c = calcSku(d.data[code]); return Math.max(0, c.gi + c.N - c.J); };

export interface SkuStat {
  p: Product; stock: number; fc: Forecast; cover: number | null; outDate: string | null; order: number;
  total: number; share: number; abc: 'A' | 'B' | 'C'; cv: number | null; xyz: 'X' | 'Y' | 'Z' | '–'; retRate: number | null; shrink: number; nDays: number; series: Point[];
}
export interface Anomaly { p: Product; date: string; metric: string; v: number; usual: number; dir: 1 | -1 }

export function analyse(to: string, windowDays: number) {
  const all = filledDays(to), from = addDays(to, -windowDays + 1);
  const last = all[all.length - 1];
  const win = all.filter(d => d.date >= from);
  const { lead, safety } = S.cfg;
  const stats: SkuStat[] = activeProducts().map(p => {
    const seen = all.filter(d => d.data[p.code]);
    const series = seen.map(d => ({ date: d.date, v: outflow(d, p.code) }));
    const w = win.filter(d => d.data[p.code]).map(d => calcSku(d.data[p.code]));
    const flow = series.filter(x => x.date >= from).map(x => x.v);
    const fc = forecast(series, 14, to), stock = last ? calcSku(last.data[p.code]).P : 0;
    const cover = fc.perDay > 0.01 ? Math.max(0, stock) / fc.perDay : null;
    const load = w.reduce((a, c) => a + c.I, 0), ret = w.reduce((a, c) => a + c.J, 0), sd = stdev(flow), m = mean(flow);
    const need = fc.perDay * (lead + safety) + 1.65 * fc.sigma * Math.sqrt(Math.max(1, lead));   // ~95% service level over the lead time
    return {
      p, stock, fc, cover, outDate: last && cover != null && cover < 60 ? addDays(last.date, Math.floor(cover)) : null,
      order: fc.perDay > 0 ? Math.max(0, Math.ceil(need - Math.max(0, stock))) : 0,
      total: w.reduce((a, c) => a + c.gi, 0), share: 0, abc: 'C' as const, cv: flow.length >= 5 && m > 0 ? sd / m : null,
      xyz: '–' as const, retRate: load > 0 ? ret / load : null, shrink: w.reduce((a, c) => a + c.H, 0), nDays: flow.length, series,
    };
  });
  const sum = stats.reduce((a, x) => a + x.total, 0); let run = 0;
  for (const x of [...stats].sort((a, b) => b.total - a.total)) {
    x.share = sum ? x.total / sum : 0;
    x.abc = x.total > 0 && run < .8 ? 'A' : x.total > 0 && run < .95 ? 'B' : 'C'; run += x.share;
    x.xyz = x.cv == null ? '–' : x.cv <= .5 ? 'X' : x.cv <= 1 ? 'Y' : 'Z';
  }
  return { stats, days: win, all, last, anomalies: last ? anomalies(all) : [] };
}
export type Analysis = ReturnType<typeof analyse>;

/** Flags values of the latest day that sit far from that SKU's own history (robust z-score on median/MAD). */
export function anomalies(all: Day[]): Anomaly[] {
  const last = all[all.length - 1], hist = all.slice(-31, -1), out: (Anomaly & { z: number })[] = [];
  if (hist.length < 7) return [];
  const metrics: [string, (c: ReturnType<typeof calcSku>) => number][] = [[L('الصرف', 'Goods issue'), c => c.gi], [L('المرتجع', 'Returns'), c => c.J], [L('التالف', 'Damage'), c => c.K], [L('الاستلام', 'Receipts'), c => c.M]];
  for (const p of activeProducts()) {
    if (!last.data[p.code]) continue;
    const c = calcSku(last.data[p.code]);
    for (const [metric, f] of metrics) {
      const h = hist.filter(d => d.data[p.code]).map(d => f(calcSku(d.data[p.code]))).filter(v => v > 0), v = f(c);
      if (h.length < 7 || v === 0) continue;
      const med = median(h), mad = Math.max(median(h.map(x => Math.abs(x - med))) * 1.4826, med * .1, 1), z = (v - med) / mad;
      if (Math.abs(z) > 3.5) out.push({ p, date: last.date, metric, v, usual: med, dir: z > 0 ? 1 : -1, z: Math.abs(z) });
    }
  }
  return out.sort((a, b) => b.z - a.z);
}

export interface Insight { tone: 'bad' | 'warn' | 'ok' | 'info'; text: string; sub?: string; sku?: string; to?: 'entry' | 'returns' | 'analytics' | 'causes' | 'quality'; sec?: string }
/** Plain-language findings for one day, most urgent first. */
export function insights(date: string): Insight[] {
  const day = S.days.get(date), { rows, t } = calcDay(day), out: Insight[] = [];
  if (!t.filled) return [];
  for (const x of t.neg.slice(0, 4)) out.push({ tone: 'bad', text: L(`رصيد سالب: ${x.p.name}`, `Negative stock: ${x.p.name}`), sub: L(`الختامي الفعلي ${fmt(x.c.P)}. راجع الصرف أو الاستلام غير المسجل`, `Closing physical ${fmt(x.c.P)}. Check issue or an unrecorded receipt`), sku: x.p.code });
  const an = analyse(date, 30);
  for (const s of an.stats.filter(s => s.cover != null && s.stock > 0 && s.cover < S.cfg.lead + 1).sort((a, b) => a.cover! - b.cover!).slice(0, 4))
    out.push({ tone: 'warn', text: L(`${s.p.name} يكفي ${s.cover!.toFixed(1)} يوم`, `${s.p.name} covers ${s.cover!.toFixed(1)} days`), sub: L(`متوسط السحب المتوقع ${fmt(s.fc.perDay)} يومياً، والطلب المقترح ${fmt(s.order)}`, `Expected draw ${fmt(s.fc.perDay)}/day, suggested order ${fmt(s.order)}`), sku: s.p.code });
  for (const a of an.anomalies.slice(0, 3)) out.push({ tone: 'warn', text: L(`قيمة غير معتادة: ${a.metric}، ${a.p.name}`, `Unusual ${a.metric.toLowerCase()}: ${a.p.name}`), sub: L(`${fmt(a.v)} والمعتاد نحو ${fmt(a.usual)}. تأكد من الإدخال`, `${fmt(a.v)}, usually about ${fmt(a.usual)}. Verify the entry`), sku: a.p.code });
  const big = rows.filter(x => x.c.audit === 'high');
  if (big.length) out.push({ tone: 'bad', text: L(`${big.length} صنف بفرق جرد كبير`, `${big.length} SKUs with a large count variance`), sub: big.slice(0, 3).map(x => `${x.p.name} (${fmt(x.c.H)})`).join(' · '), sku: big[0].p.code });
  if (t.retV) out.push({ tone: 'warn', text: L(`${t.retV} صنف بفروقات مرتجع`, `${t.retV} SKUs with return variance`), sub: L('قارن GatePass بالفعلي و FS', 'Compare GatePass with physical and FS'), to: 'returns' });
  const prev = S.days.get(addDays(date, -1));
  if (prev && t.I > 0) { const r = calcDay(prev).t, now = t.J / t.I, was = r.I ? r.J / r.I : 0; if (was && now > was * 1.3 && now > .05) out.push({ tone: 'warn', text: L(`ارتفعت نسبة المرتجع إلى ${pct(now)}`, `Return rate rose to ${pct(now)}`), sub: L(`كانت ${pct(was)} في اليوم السابق`, `It was ${pct(was)} the day before`), to: 'returns' }); }
  if (t.cntNot && t.cntNot < t.active) out.push({ tone: 'info', text: L(`${t.cntNot} صنف لم يُجرد في الافتتاح`, `${t.cntNot} SKUs not counted at opening`), to: 'entry', sec: 'open' });
  if (!out.length) out.push({ tone: 'ok', text: L('لا توجد ملاحظات على هذا اليوم', 'Nothing needs attention today'), sub: L('الأرصدة موجبة والجرد مطابق', 'Balances are positive and counts match') });
  return out;
}
export const gapDays = (a: string, b: string) => diffDays(a, b);
