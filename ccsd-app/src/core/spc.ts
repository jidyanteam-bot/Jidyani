/* Statistical process control: separates ordinary variation from a real change, so people act on causes and not on noise. */
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
/** Inverse of the normal distribution (Acklam), for sigma levels. */
export function probit(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
  if (p < .02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > .97575) return -probit(1 - p);
  const q = p - .5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
/** Defects per million checks, and the sigma level with the usual 1.5 shift. With no defects the level is limited by how much was checked. */
export function quality(checks: number, defects: number) {
  if (!checks) return { checks, defects, rate: null, dpmo: null, sigma: null, low: null };
  const rate = defects / checks, bound = Math.max(rate, 1 / (checks + 2)), z = 1.96, n = checks;
  const up = (rate + z * z / (2 * n) + z * Math.sqrt(rate * (1 - rate) / n + z * z / (4 * n * n))) / (1 + z * z / n);                     // Wilson upper limit
  return { checks, defects, rate, dpmo: Math.round(rate * 1e6), sigma: Math.max(0, Math.min(6, probit(1 - bound) + 1.5)), /** the true error rate is below this with 95% confidence */ low: up };
}
export interface Signal { i: number; rule: 'limit' | 'run' | 'trend'; up: boolean }
/** p-chart: share of failed checks per day, with limits that follow the number of checks that day. */
export function pChart(c: number[], b: number[]) {
  const C = c.reduce((x, y) => x + y, 0), p = C ? b.reduce((x, y) => x + y, 0) / C : 0, v = c.map((n, i) => (n ? b[i] / n : null)), lim = c.map(n => (n ? Math.min(1, p + 3 * Math.sqrt(p * (1 - p) / n)) : null)), out: Signal[] = [];
  v.forEach((x, i) => { if (x != null && x > lim[i]! + 1e-9) out.push({ i, rule: 'limit', up: true }); });
  return { p, v, lim, signals: [...out, ...runs(v, p)] };
}
/** Western Electric and Nelson run rules: 8 in a row on one side, 6 in a row rising or falling. Reported once, where the run is complete. */
function runs(v: (number | null)[], centre: number): Signal[] {
  const out: Signal[] = []; let side = 0, n = 0, dir = 0, k = 0, last: number | null = null;
  v.forEach((x, i) => {
    if (x == null) return; const s = Math.sign(x - centre); n = s && s === side ? n + 1 : s ? 1 : 0; side = s; if (n === 8) out.push({ i, rule: 'run', up: s > 0 });
    const d = last == null ? 0 : Math.sign(x - last); k = d && d === dir ? k + 1 : d ? 1 : 0; dir = d; last = x; if (k === 5) out.push({ i, rule: 'trend', up: d > 0 });
  });
  return out;
}
/** Individuals and moving range chart. */
export function imr(v: number[]) {
  const m = mean(v), mr = mean(v.slice(1).map((x, i) => Math.abs(x - v[i]))), s = mr / 1.128, out: Signal[] = [];
  if (v.length >= 8 && s > 0) v.forEach((x, i) => { if (Math.abs(x - m) > 3 * s) out.push({ i, rule: 'limit', up: x > m }); });
  return { m, s, lo: m - 3 * s, hi: m + 3 * s, signals: v.length >= 8 ? [...out, ...runs(v, m)] : [] };
}
/** CUSUM: many small differences in one direction, each too small to notice. Returns where the drift was certain and when it began. */
export function cusum(v: number[], target = 0) {
  const s = mean(v.slice(1).map((x, i) => Math.abs(x - v[i]))) / 1.128 || (v.some(x => x !== target) ? mean(v.map(x => Math.abs(x - target))) : 0); if (v.length < 8 || !s) return null;
  let hi = 0, lo = 0, h0 = 0, l0 = 0;
  for (let i = 0; i < v.length; i++) { const z = (v[i] - target) / s; if (!(hi = Math.max(0, hi + z - .5))) h0 = i + 1; if (!(lo = Math.max(0, lo - z - .5))) l0 = i + 1; if (hi > 5) return { at: i, from: h0, up: true }; if (lo > 5) return { at: i, from: l0, up: false }; }
  return null;
}
/** Is a group really worse, or only smaller? Two-proportion test at 99%. */
export const worse = (b1: number, n1: number, b2: number, n2: number) => { if (n1 < 20 || n2 < 20) return false; const p = (b1 + b2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)); return se > 0 && (b1 / n1 - b2 / n2) / se > 2.58; };
/** Chance of at least k of n differences falling in the same direction if direction were random. */
export const signTest = (k: number, n: number) => { let p = 0, c = 1; for (let i = 0; i <= n; i++) { if (i >= k) p += c; c = c * (n - i) / (i + 1); } return n ? p / 2 ** n : 1; };
