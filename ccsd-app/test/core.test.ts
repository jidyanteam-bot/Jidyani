import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import * as old from './legacy.mjs';
import { calcDay, calcG5, calcSku, daySummary, DEF_CFG, setContext, G5 } from '../src/core/calc';
import { hashPw, sha256 } from '../src/core/crypto';
import { mergeDay, setCell } from '../src/core/merge';
import { parseImported, parseNum } from '../src/core/util';
import seed from '../src/core/seed.json';
import type { Day, Product } from '../src/core/types';

const products = seed.products as Product[];
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const val = () => (rnd() < .3 ? null : Math.round(rnd() * 3000) - (rnd() < .05 ? 500 : 0));
const FIELDS = ['bo', 'po', 'ndH', 'ndS', 'ndC', 'iH', 'iS', 'iC', 'ilo', 'rg', 'rd', 'rp', 'rf', 'rm', 'rn', 'grn', 'dep', 'nb', 'np'];
const row = () => ({ ...Object.fromEntries(FIELDS.filter(() => rnd() < .8).map(f => [f, val()])), ...(rnd() < .5 ? { lkd: Array.from({ length: 10 }, val) } : {}), ...(rnd() < .3 ? { dpt: Array.from({ length: 10 }, val) } : {}) });
const day = (date = '2026-12-01'): Day => ({ date, data: { ...Object.fromEntries(products.map(p => [p.code, row()])), [G5]: { fcp: val(), fcs: val(), erg: val(), ers: val() } }, ts: {} });

beforeAll(() => { setContext(DEF_CFG, products); (old as any).S.products = products; });

const plain = (d: any) => { const { s, ...x } = daySummary(d); expect(s!.gi).toBe(x.gi); return x; };   // s: section totals, new in v3.2
describe('engine equals v1', () => {
  it('every SKU figure on 2000 random rows', () => {
    for (let i = 0; i < 2000; i++) { const r = row() as any; expect(calcSku(r)).toEqual((old as any).calcSku(r)); }
  });
  it('day totals, 5 Gallon and month summaries', () => {
    for (let i = 0; i < 60; i++) {
      const d = day(), a = calcDay(d).t as any, b = (old as any).calcDay(d).t;
      for (const k of Object.keys(b)) if (!['ret', 'neg', 'oos'].includes(k)) expect(a[k], k).toEqual(b[k]);
      expect(a.neg.length).toBe(b.neg.length); expect(a.returns.length).toBe(b.ret.length);
      expect(plain(d)).toEqual((old as any).daySummary(d)); const v = (z: any) => [...z.full, ...z.empty].map((x: any) => x.v); expect(v(calcG5(d))).toEqual(v((old as any).calcG5(d)));
    }
  });
  it('the real workbook days', () => { for (const d of Object.values(seed.days) as any[]) expect(plain(d)).toEqual((old as any).daySummary(d)); });
});

it('password hashes are identical to v1', () => {
  for (const t of ['', 'abc', 'كلمة مرور', 'x'.repeat(55), 'x'.repeat(56), 'y'.repeat(200)]) expect(sha256(t)).toBe((old as any).sha256(t));
  expect(hashPw('سر123', 'aa55')).toBe((old as any).hashPw('سر123', 'aa55'));
});

describe('merge', () => {
  const base: Day = { date: '2026-12-01', data: {}, ts: {} };
  it('agrees with v1 on plain fields', () => {
    for (let i = 0; i < 200; i++) {
      let a = base, b = base;
      for (let k = 0; k < 20; k++) { const f = FIELDS[Math.floor(rnd() * 6)]; if (rnd() < .5) a = setCell(a, 'CC01', f, null, k, Math.ceil(rnd() * 1e6)); else b = setCell(b, 'CC01', f, null, k, Math.ceil(rnd() * 1e6)); }
      expect(mergeDay(a, b).data).toEqual((old as any).mergeDay(a, b).data);
      expect(mergeDay(a, b).data).toEqual(mergeDay(b, a).data);
    }
  });
  it('keeps trips typed on two devices at once (v1 lost one of them)', () => {
    const start = setCell(base, 'CC01', 'lkd', 0, 5, 100);
    const a = setCell(start, 'CC01', 'lkd', 1, 11, 200), b = setCell(start, 'CC01', 'lkd', 2, 22, 300);
    for (const m of [mergeDay(a, b), mergeDay(b, a)]) expect((m.data.CC01.lkd as number[]).slice(0, 4)).toEqual([5, 11, 22, null]);
    expect(((old as any).mergeDay(a, b).data.CC01.lkd).slice(0, 3)).toEqual([5, null, 22]);
  });
  it('accepts a newer block written by a v1 device', () => {
    const a = setCell(setCell(base, 'CC01', 'lkd', 0, 5, 100), 'CC01', 'lkd', 1, 6, 150);
    const b: Day = { ...a, data: { CC01: { lkd: [9, 9, ...Array(8).fill(null)] } }, ts: { CC01: { ...a.ts.CC01, lkd: 400 } } };
    expect((mergeDay(a, b).data.CC01.lkd as number[]).slice(0, 2)).toEqual([9, 9]);
  });
  it('clearing wins over older values and is idempotent', () => {
    const a = setCell(base, 'CC01', 'kd', 3, 7, 100), b = setCell(a, 'CC01', 'kd', null, null, 200);
    const m = mergeDay(a, b); expect((m.data.CC01.kd as any[]).every(x => x == null)).toBe(true);
    expect(mergeDay(m, m)).toEqual(m);
  });
});

it('parses typed numbers', () => {
  const t: [string, unknown][] = [['', null], ['12', 12], ['1,250', 1250], ['٣٠', 30], ['١٢٫٥', 12.5], ['120+35*2', 190], ['=(40+8)*12', 576], ['-5', -5], ['5-', undefined], ['abc', undefined], ['1/0', undefined], ['0.1+0.2', 0.3], ['(3', undefined]];
  expect(['1,234.000-', '1,234.000', '12-3', '12x-', '5-'].map(parseImported)).toEqual([-1234, 1234, 9, undefined, -5]);
  for (const [a, b] of t) expect(parseNum(a), a).toBe(b);
});
