import { expect, it } from 'vitest';
import heard from './heard.json';
import seed from '../src/core/seed.json';
import { spokenNumber, understand } from '../src/core/spoken';
import { fit, readSheet, type Word } from '../src/core/sheet';
import type { Product } from '../src/core/types';

it('spoken numbers, formal and everyday', () => {
  const t: Record<string, number | null> = { 'خمسة': 5, 'اثنا عشر': 12, 'خمسة وعشرون': 25, 'مئة وعشرون': 120, 'مية وعشرة': 110, 'ثلاثمئة وخمسة وسبعون': 375, 'خمسمية': 500, 'ألف ومئتان': 1200, 'ألفين وثلاثمئة وخمسين': 2350, 'أربعة الاف وخمسمائة': 4500, 'تسعة آلاف وثمان مئة وستة وسبعون.': 9876, 'خمسة عشر ألفا وأربع مئة': 15400, 'سبعة و ثمانين': 87, 'ألف': 1000, 'صفر.': 0, 'ثلاثة آلاف وخمسة': 3005, 'اثنان وعشرون ألف وخمسمئة': 22500, 'مئة ألف': 100000, 'واحد وعشرين ألف': 21000, 'مئة وخمسة وعشرون ألف وستة': 125006, 'أحد عشر': 11, 'ألف وخمسة عشر': 1015, 'خمسة كرتون': 5, '4500': 4500, '4,500': 4500, '٣٣٠': 330, 'سالب عشرة': -10, 'واحد وعشرون': 21, 'تسعة عشر': 19, 'ألف وتسعمئة وتسعة وتسعون': 1999,
    'وعشرون': 20, '': null, 'قف': null, 'سفر': null, 'خمسة ستة': null, 'خمسة وستة': null, 'عشرون وثلاثون': null, 'مئة مئة': null, 'ألف ألف': null, 'لا ذنب له': null, 'السمية وأربعين': null, 'هل أنت؟': null, 'خمسة و': null, 'صفر خمسة': null, 'مئة وألف': null, 'خمسة وألف': null };
  for (const [k, v] of Object.entries(t)) expect(spokenNumber(k), k).toBe(v);
});
it('what the model really heard from 402 recordings is never turned into a wrong number', () => {
  const v: Record<string, number> = { 'صفر': 0, 'واحد': 1, 'اثنين': 2, 'ثلاثة': 3, 'أربعة': 4, 'خمسة': 5, 'ستة': 6, 'سبعة': 7, 'ثمانية': 8, 'تسعة': 9 }; let ok = 0;
  for (const [w, t] of heard as [string, string][]) { const n = spokenNumber(t); if (n != null) { expect(n, `${w} heard as ${t}`).toBe(v[w]); ok++; } }
  expect(ok / heard.length).toBeGreaterThan(.6);
});
it('several readings vote', () => {
  expect(understand(['', 'ستة', 'شد'])).toEqual({ n: 6, sure: true }); expect(understand(['ستة', 'سبعة'])).toBe(null); expect(understand(['ستة', 'سبعة', 'ستة'])).toEqual({ n: 6, sure: false });
  expect(understand(['التالي'])).toEqual({ cmd: 'next' }); expect(understand(['', ''])).toBe(null);
});

const ps = seed.products as Product[];
/** Lays text out like a printed page, optionally turned by some degrees. */
const page = (rows: string[][], deg = 0): Word[] => rows.flatMap((r, y) => r.flatMap((c, k) => c.split(' ').map((t, j) => { const a = deg * Math.PI / 180, x = k * 300 + j * 70 + 30, yy = y * 40 + 20; return { t, x: x * Math.cos(a) - yy * Math.sin(a) - 30, y: x * Math.sin(a) + yy * Math.cos(a) - 10, w: 60, h: 20, a: deg }; })));
it('a printed stock list becomes rows and SKUs', () => {
  const rows = [['Material', 'Description', 'Unrestricted', 'Blocked'], ['100231', 'SAFIA 330 ML', '1,250.000', '12'], ['100232', 'SAFIA 600ML', '980', '0'], ['100301', 'Sprite 300ml', '45-', '3'], ['100302', 'Sprite 250 ML Cans', '3,004', '1'], ['100303', 'FANTA ORANGE 250 ML', '77', '0'], ['100400', 'Unknown thing 9kg', '5', '0']];
  for (const deg of [0, 4, -5]) {
    const r = readSheet(page(rows, deg), ps), by = Object.fromEntries(r.filter(x => x.code).map(x => [x.code, x.nums]));
    expect(by, `${deg}°`).toEqual({ CC01: [1250, 12], CC02: [980, 0], CC13: [-45, 3], CC16: [3004, 1], CC07: [77, 0] });
    expect(r.filter(x => !x.code).map(x => x.nums)).toEqual([[5, 0]]);
  }
});
it('sizes never mix, codes and learned names win', () => {
  const p = (c: string) => ps.find(x => x.code === c)!;
  expect(fit('SAFIA 300ml', p('CC01'))).toBe(0); expect(fit('CAPO 1KG', p('CC21'))).toBe(0); expect(fit('CC 300ml', p('CC09'))).toBe(1);
  expect(fit('0001234 whatever', { ...p('CC09'), sap: '0001234' })).toBe(1); expect(fit('WTR SML PK 330', { ...p('CC01'), alias: ['wtr sml pk'] })).toBe(1);
});

it('a page photographed in perspective never moves a quantity to another SKU', () => {
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rows = ps.map((p, i) => [`${100200 + i}`, (/safia/i.test(p.cat) ? 'SAFIA ' : '') + p.name, String(1000 + i * 7), String(i)]);
  for (let n = 0; n < 150; n++) {
    const r = (rnd() - .5) * .2, gx = (rnd() - .5) * .00028, gy = (rnd() - .5) * .00028;
    const at = (x: number, y: number) => { const X = x - 600, Y = y - 700, w = 1 + gx * X + gy * Y, a = X / w, b = Y / w; return [a * Math.cos(r) - b * Math.sin(r) + 700, a * Math.sin(r) + b * Math.cos(r) + 800]; };
    const words: Word[] = rows.flatMap((q, y) => q.flatMap((c, k) => { let x = [20, 220, 800, 1050][k]; return c.split(' ').map(t => { const w = t.length * 13, [x1, y1] = at(x, y * 38), [x2, y2] = at(x + w, y * 38); x += w + 10; return { t, x: (x1 + x2) / 2 - w / 2, y: (y1 + y2) / 2 - 11 + (rnd() - .5) * 3, w, h: 22, a: Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI + (rnd() - .5) * 1.2 }; }); }));
    for (const x of readSheet(words, ps)) if (x.code) expect(x.nums, `${n}: ${x.code}`).toEqual([1000 + ps.findIndex(p => p.code === x.code) * 7, ps.findIndex(p => p.code === x.code)]);
  }
});
