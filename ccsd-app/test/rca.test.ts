import { beforeAll, describe, expect, it } from 'vitest';
import { DEF_CFG, calcSku, setContext } from '../src/core/calc';
import { certain, pareto, problemsOf, slips } from '../src/core/rca';
import { addDays } from '../src/core/util';
import seed from '../src/core/seed.json';
import type { Day, Product, Row } from '../src/core/types';

const ps = seed.products as Product[], D = '2026-05-10', Y = addDays(D, -1);
beforeAll(() => setContext(DEF_CFG, ps));
const days = (o: Record<string, Record<string, Row>>) => new Map<string, Day>(Object.entries(o).map(([date, data]) => [date, { date, data, ts: {} }]));
const run = (o: Record<string, Record<string, Row>>, date = D) => problemsOf({ days: days(o), products: ps, date });
const first = (o: Record<string, Record<string, Row>>, kind: string) => run(o).find(x => x.kind === kind)!;
const fixed = (o: Record<string, Record<string, Row>>, kind: string) => { const x = first(o, kind), d = structuredClone(o[D]); for (const c of x.causes[0].fix!) { if (c.i != null) (d[c.code][c.f] as unknown[])[c.i] = c.val; else d[c.code][c.f] = c.val; } return problemsOf({ days: days({ ...o, [D]: d }), products: ps, date: D }).filter(y => y.kind === kind); };

describe('the planted cause is found, and its correction removes the difference', () => {
  it('two digits swapped', () => { const o = { [D]: { CC01: { bo: 1520, po: 1250 } } }, x = first(o, 'count'); expect(x.causes[0].id).toMatch(/^slip/); expect(x.causes[0].proven).toBe(true); expect(fixed(o, 'count')).toEqual([]); });
  it('yesterday decides which side was mistyped', () => {
    const y = { CC01: { bo: 1250, po: 1250 } }; expect(first({ [Y]: y, [D]: { CC01: { bo: 1520, po: 1250 } } }, 'count').causes[0].fix![0]).toMatchObject({ f: 'bo', val: 1250 });
    expect(first({ [Y]: y, [D]: { CC01: { bo: 1250, po: 1520 } } }, 'count').causes[0].fix![0]).toMatchObject({ f: 'po', val: 1250 }); expect(certain(first({ [Y]: y, [D]: { CC01: { bo: 1250, po: 1520 } } }, 'count'))).toBe(true);
  });
  it('extra and missing zero', () => { expect(first({ [D]: { CC01: { bo: 450, po: 4500 } } }, 'count').causes[0].id).toMatch(/slip/); expect(slips(4500).map(s => s.to)).toContain(450); expect(slips(45).map(s => s.to)).toEqual([54, 450]); });
  it('quantity on a neighbouring SKU', () => { const o = { [D]: { CC07: { bo: 900, po: 863 }, CC08: { bo: 500, po: 537 } } }, x = first(o, 'count'); expect(x.causes[0].id).toMatch(/^line:/); expect(fixed(o, 'count')).toEqual([]); });
  it('opening never entered', () => { const o = { [Y]: { CC01: { bo: 800, po: 800 } }, [D]: { CC01: { iS: 300 } } }, x = first(o, 'neg'); expect(x.causes[0].id).toBe('open'); expect(fixed(o, 'neg')).toEqual([]); });
  it('a movement SAP has not posted', () => { const o = { [Y]: { CC01: { bo: 1000, po: 1000, iS: 137, grn: 60 } }, [D]: { CC01: { bo: 1060, po: 923 } } }, x = first(o, 'count'); expect(x.causes[0].id).toBe('post:iS'); expect(x.causes[0].fix).toBeUndefined(); });
  it('a trip recorded twice', () => { const o = { [D]: { CC01: { bo: 1000, po: 1000, lkd: [84, 84, null, 30], nb: 886 } } }, x = first(o, 'book'); expect(x.causes[0].id).toBe('dup:lkd1'); expect(fixed(o, 'book')).toEqual([]); });
  it('returns: damage counted, damage left out, wrong GatePass', () => {
    expect(first({ [D]: { CC01: { bo: 1, po: 1, rg: 40, rd: 7, rm: 47 } } }, 'ret').causes[0].id).toBe('dmg'); expect(first({ [D]: { CC01: { rg: 40, rd: 7, rp: 40 } } }, 'ret').causes[0].id).toBe('dmg2');
    const o = { [D]: { CC01: { rg: 43, rp: 46, rm: 46, rn: 46 } } }; expect(first(o, 'ret').causes[0].id).toBe('gp'); expect(fixed(o, 'ret')).toEqual([]);
  });
  it('the same direction for days is a process fault', () => { const o: Record<string, Record<string, Row>> = {}; for (let i = 0; i < 9; i++) o[addDays(D, -i)] = { CC01: { bo: 1000, po: 1000 - 11 - i * 3 } }; expect(first(o, 'count').causes[0].id).toBe('chronic'); expect(first(o, 'count').repeats).toBe(8); });
});
it('a clean day has no problems, and an unexplained one is never called proven', () => {
  expect(run({ [D]: { CC01: { bo: 500, po: 500 } } })).toEqual([]); const x = first({ [D]: { CC01: { bo: 1000, po: 963 } } }, 'count'); expect(x.causes.some(c => c.proven)).toBe(false); expect(certain(x)).toBe(false); expect(x.causes.length).toBeGreaterThan(1);
});
it('random unexplained differences are rarely mistaken for a certain cause', () => {
  let s = 7, n = 0; const rnd = (k: number) => (s = (s * 48271) % 2147483647) % k, N = 1500;
  for (let i = 0; i < N; i++) { const bo = 200 + rnd(5000), x = problemsOf({ days: days({ [D]: { CC01: { bo, po: bo + 1 + rnd(400) } } }), products: ps, date: D })[0]; if (certain(x)) n++; }
  expect(n / N).toBeLessThan(.03);
});
it('pareto adds up', () => { const r = pareto(days({ [D]: { CC01: { bo: 1520, po: 1250 }, CC02: { bo: 100, po: 63 } } }), ps, D); expect(r.total).toBe(307); expect(r.causes.at(-1)!.cum).toBeCloseTo(1); expect(calcSku({ bo: 1 }).F).toBe(1); });
it('two numbers typed into one cell', () => { expect(first({ [D]: { CC07: { bo: 15201250, po: 1250 } } }, 'count').causes[0].proven).toBe(true); });
it('a month of full days is analysed quickly', () => {
  const o: Record<string, Record<string, Row>> = {}; for (let i = 0; i < 60; i++) o[addDays(D, -i)] = Object.fromEntries(ps.map((p, j) => [p.code, { bo: 1000 + j * 7, po: 1000 + j * 7 - (i * j) % 5, iS: 130 + j, grn: 90, lkd: [20, 30, 20, 44], nb: 900 + j, rg: 12, rp: 11, rm: 12 } as Row]));
  const t = performance.now(); pareto(days(o), ps, D); const ms = performance.now() - t; console.log(`pareto ${ms.toFixed(0)} ms`); expect(ms).toBeLessThan(3000);
});
