/* A photo of a printed SAP report: words with their places become rows, rows are matched to SKUs. */
import { parseImported } from './util';
import type { Product } from './types';

export interface Word { t: string; x: number; y: number; w: number; h: number; /** slope in degrees */ a?: number; /** certainty of the reading, 0 to 1 */ c?: number }
export interface SheetRow { text: string; nums: (number | null)[]; code: string | null; score: number; /** where the line is on the photo */ box?: { x: number; y: number; w: number; h: number; /** height of the text, and how much the line climbs for each pixel of width */ t: number; s: number }; /** matched by a person */ hand?: boolean; /** figures the reader was not certain of */ weak?: boolean[] }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
/** Same letters and sizes written differently on the report: "330 ML", "330ml", "1.5 LTR". */
const key = (s: string) => plain(s).replace(/(\d)\s+(ml|l|ltr|kg|g|gm|gr|gallon|gal)\b/g, '$1$2').replace(/ltr\b/g, 'l').replace(/(\d)(gm|gr)\b/g, '$1g').replace(/(\d)\s*gal(lon)?\b/g, '$1gallon').split(' ').filter(Boolean);
const WIDE: Record<string, string[]> = { cc: ['coca', 'cola', 'coke'], cz: ['zero'], fo: ['fanta', 'orange'], fs: ['fanta', 'strawberry'], safia: ['safia', 'water'] };
const number = (t: string) => { if (/^[oO]$/.test(t)) return 0; const s = t.replace(/[oO](?=[\d.,]|$)/g, m => (/\d/.test(t) ? '0' : m)).replace(/^[|[\]'"`]+|[|[\]'"`]+$/g, ''); return /^[-–]?[\d٠-٩][\d٠-٩.,٬٫]*[-–]?$/.test(s) ? parseImported(s.replace(/–/g, '-').replace(/\.(?=\d{3}\b.*[,.])/g, '').replace(/,(?=\d{3}(\D|$))/g, '')) ?? null : null; };

/**
 * Words on one printed line, also when the page was photographed from an angle. Seen in perspective the lines are not
 * parallel: their slope changes steadily down the page, slope = a + b * height. The slopes of the words themselves give
 * a and b roughly, and the pair that gathers the words into the sharpest lines is kept. A careless answer here would
 * move every quantity to the SKU above or below it, so the search never goes as far as the next line.
 */
export function lines(words: Word[]): Word[][] {
  if (!words.length) return [];
  const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1], h = mid(words.map(w => w.h)) || 1, P = words.map(w => ({ w, x: w.x + w.w / 2, y: w.y + w.h / 2 }));
  const x0 = (Math.min(...P.map(p => p.x)) + Math.max(...P.map(p => p.x))) / 2, y0 = (Math.min(...P.map(p => p.y)) + Math.max(...P.map(p => p.y))) / 2, W = Math.max(h, ...P.map(p => Math.abs(p.x - x0))), H = Math.max(h, ...P.map(p => Math.abs(p.y - y0)));
  const S = P.filter(p => p.w.a != null).map(p => ({ y: (p.y - y0) / H, s: Math.tan(p.w.a! * Math.PI / 180), k: Math.min(20, p.w.w / p.w.h) }));
  let a = S.length ? mid(S.map(q => q.s)) : 0, b = 0;
  if (S.length >= 8) for (let n = 0; n < 12; n++) {
    let k = 0, y = 0, s = 0, yy = 0, ys = 0; for (const q of S) { const e = Math.abs(q.s - a - b * q.y), m = q.k / Math.max(.004, e); k += m; y += m * q.y; s += m * q.s; yy += m * q.y * q.y; ys += m * q.y * q.s; }
    const d = k * yy - y * y; if (d < 1e-9 * k * k) break; b = (k * ys - y * s) / d; a = (s - b * y) / k;
  }
  const flat = (p: { x: number; y: number }, a: number, b: number) => y0 + (p.y - y0 - a * (p.x - x0)) / (1 + b * (p.x - x0) / H);
  const sharp = (a: number, b: number) => { const v = P.map(p => flat(p, a, b)).sort((m, n) => m - n); let t = 0; for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length && v[j] - v[i] < h; j++) t += Math.exp(-(((v[j] - v[i]) / (h * .18)) ** 2)); return t; };
  let step = h * .2 / W, best = sharp(a, b);
  for (let n = 0; n < 4; n++, step /= 2.5) { const [a1, b1] = [a, b]; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const q = sharp(a1 + i * step, b1 + j * step) - (i || j ? 1e-6 : 0); if (q > best) { best = q; a = a1 + i * step; b = b1 + j * step; } } }
  const pts = P.map(p => ({ w: p.w, x: p.x, y: flat(p, a, b) })).sort((m, n) => m.y - n.y), out: (typeof pts)[] = [];
  for (const p of pts) { const l = out[out.length - 1]; if (l && Math.abs(p.y - l.reduce((t, q) => t + q.y, 0) / l.length) < h * .5) l.push(p); else out.push([p]); }
  return out.map(l => l.sort((m, n) => m.x - n.x).map(p => p.w));
}
/** How well a printed description fits a SKU, 0 to 1. Sizes must agree exactly: 300ml is never 330ml. */
export function fit(text: string, p: Product): number {
  const t = key(text), set = new Set(t);
  for (const c of [p.code, p.sap, p.barcode]) if (c && set.has(String(c).toLowerCase())) return 1;
  if ((p.alias ?? []).includes(t.filter(x => !/^\d+([.,]\d+)?$/.test(x)).join(' '))) return 1;
  const want = key(p.name), size = (x: string) => /^\d+(\.\d+)?(ml|l|kg|g|gallon)$/.test(x), ws = want.filter(size), ts = t.filter(size);
  if (ws.length && !ws.every(x => ts.includes(x))) return 0;
  const names = [...want, ...(/^safia$/i.test(p.cat) ? ['safia'] : [])].filter(x => !size(x)); if (!names.length) return ws.length ? .4 : 0;
  const hit = names.filter(n => set.has(n) || (WIDE[n] ?? []).some(x => set.has(x)) || (n.length > 4 && t.some(x => x.length > 4 && (x.startsWith(n.slice(0, 5)) || n.startsWith(x.slice(0, 5)))))).length / names.length;
  return hit * (ws.length ? 1 : .8);
}
export const aliasOf = (text: string) => key(text).filter(x => !/^\d+([.,]\d+)?$/.test(x)).join(' ');

const around = (l: Word[]) => { const a = l[0], z = l[l.length - 1], dx = z.x + z.w / 2 - a.x - a.w / 2, s = dx > 1 ? (z.y + z.h / 2 - a.y - a.h / 2) / dx : 0, t = l.reduce((m, w) => m + w.h, 0) / l.length; const x = Math.min(...l.map(w => w.x)), y = Math.min(...l.map(w => w.y)), h = Math.max(...l.map(w => w.y + w.h)) - y; return { x: Math.max(0, x - h * .4), y: Math.max(0, y - h * .2), w: Math.max(...l.map(w => w.x + w.w)) - x + h * .8, h: h * 1.4, t, s }; };
export function readSheet(words: Word[], ps: Product[]): SheetRow[] {
  const rows = lines(words).map(l => {
    const last = l.map(w => number(w.t) == null).lastIndexOf(true);
    // figures printed before the description are row and material numbers, not quantities
    const firstText = l.findIndex(w => number(w.t) == null), side = l.length - 1 - last >= firstText ? l.slice(last + 1) : l.slice(0, firstText);
    return { text: l.filter(w => !side.includes(w)).map(w => w.t).join(' '), nums: side.map(w => number(w.t)), weak: side.map(w => (w.c ?? 1) < .9 || /^[oO]$/.test(w.t)), all: l.map(w => w.t).join(' '), box: around(l) };
  }).filter(r => r.nums.length && /[a-z]{2}|\d{5}/i.test(r.all));
  const out: SheetRow[] = rows.map(r => ({ text: r.text || r.all, nums: r.nums, code: null, score: 0, box: r.box, weak: r.weak })), used = new Set<string>();
  const pairs = out.flatMap((r, i) => ps.map(p => ({ i, p, s: fit(rows[i].all, p) }))).filter(x => x.s >= .5).sort((a, b) => b.s - a.s);
  for (const { i, p, s } of pairs) {
    if (out[i].code || used.has(p.code)) continue;
    if (s < 1 && pairs.some(q => q.i === i && q.p !== p && q.s === s && !used.has(q.p.code))) continue;      // two SKUs fit equally: the person decides
    out[i].code = p.code; out[i].score = s; used.add(p.code);
  }
  return out;
}
