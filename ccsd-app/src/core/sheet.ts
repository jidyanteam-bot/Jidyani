/* A photo of a printed SAP report: words with their places become rows, rows are matched to SKUs. */
import { parseImported } from './util';
import type { Product } from './types';

export interface Word { t: string; x: number; y: number; w: number; h: number; a?: number }
export interface SheetRow { text: string; nums: (number | null)[]; code: string | null; score: number; /** where the line is on the photo */ box?: { x: number; y: number; w: number; h: number }; /** matched by a person */ hand?: boolean }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
/** Same letters and sizes written differently on the report: "330 ML", "330ml", "1.5 LTR". */
const key = (s: string) => plain(s).replace(/(\d)\s+(ml|l|ltr|kg|g|gm|gr|gallon|gal)\b/g, '$1$2').replace(/ltr\b/g, 'l').replace(/(\d)(gm|gr)\b/g, '$1g').replace(/(\d)\s*gal(lon)?\b/g, '$1gallon').split(' ').filter(Boolean);
const WIDE: Record<string, string[]> = { cc: ['coca', 'cola', 'coke'], cz: ['zero'], fo: ['fanta', 'orange'], fs: ['fanta', 'strawberry'], safia: ['safia', 'water'] };
const number = (t: string) => { const s = t.replace(/[oO](?=[\d.,]|$)/g, m => (/\d/.test(t) ? '0' : m)).replace(/^[|'"`]+|[|'"`]+$/g, ''); return /^[-–]?[\d٠-٩][\d٠-٩.,٬٫]*[-–]?$/.test(s) ? parseImported(s.replace(/–/g, '-').replace(/\.(?=\d{3}\b.*[,.])/g, '').replace(/,(?=\d{3}(\D|$))/g, '')) ?? null : null; };

/** Words on one printed line, even when the paper was photographed at an angle. */
export function lines(words: Word[]): Word[][] {
  if (!words.length) return [];
  const an = words.map(w => w.a ?? 0).sort((a, b) => a - b)[words.length >> 1] * Math.PI / 180, hs = words.map(w => w.h).sort((a, b) => a - b), h = hs[hs.length >> 1] || 1;
  const pts = words.map(w => { const cx = w.x + w.w / 2, cy = w.y + w.h / 2; return { w, x: cx * Math.cos(an) + cy * Math.sin(an), y: -cx * Math.sin(an) + cy * Math.cos(an) }; }).sort((a, b) => a.y - b.y);
  const out: (typeof pts)[] = [];
  for (const p of pts) { const l = out[out.length - 1]; if (l && Math.abs(p.y - l.reduce((a, q) => a + q.y, 0) / l.length) < h * .6) l.push(p); else out.push([p]); }
  return out.map(l => l.sort((a, b) => a.x - b.x).map(p => p.w));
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

const around = (l: Word[]) => { const x = Math.min(...l.map(w => w.x)), y = Math.min(...l.map(w => w.y)), h = Math.max(...l.map(w => w.y + w.h)) - y; return { x: Math.max(0, x - h * .4), y: Math.max(0, y - h * .2), w: Math.max(...l.map(w => w.x + w.w)) - x + h * .8, h: h * 1.4 }; };
export function readSheet(words: Word[], ps: Product[]): SheetRow[] {
  const rows = lines(words).map(l => {
    const last = l.map(w => number(w.t) == null).lastIndexOf(true);
    // figures printed before the description are row and material numbers, not quantities
    const firstText = l.findIndex(w => number(w.t) == null), side = l.length - 1 - last >= firstText ? l.slice(last + 1) : l.slice(0, firstText);
    return { text: l.filter(w => !side.includes(w)).map(w => w.t).join(' '), nums: side.map(w => number(w.t)), all: l.map(w => w.t).join(' '), box: around(l) };
  }).filter(r => r.nums.length && /[a-z]{2}|\d{5}/i.test(r.all));
  const out: SheetRow[] = rows.map(r => ({ text: r.text || r.all, nums: r.nums, code: null, score: 0, box: r.box })), used = new Set<string>();
  const pairs = out.flatMap((r, i) => ps.map(p => ({ i, p, s: fit(rows[i].all, p) }))).filter(x => x.s >= .5).sort((a, b) => b.s - a.s);
  for (const { i, p, s } of pairs) {
    if (out[i].code || used.has(p.code)) continue;
    if (s < 1 && pairs.some(q => q.i === i && q.p !== p && q.s === s && !used.has(q.p.code))) continue;      // two SKUs fit equally: the person decides
    out[i].code = p.code; out[i].score = s; used.add(p.code);
  }
  return out;
}
