import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
// @ts-ignore plain script
import { sample } from './sample.mjs';
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
Object.assign(globalThis, { window: globalThis, localStorage: mem(), sessionStorage: mem(), scrollTo() {}, addEventListener() {}, document: { addEventListener() {}, documentElement: {} } });
const st = await import('../src/core/store'), sec = await import('../src/core/sections'), pr = await import('../src/core/process'), dept = await import('../src/core/dept'), iso = await import('../src/core/iso'), spc = await import('../src/core/spc'), rca = await import('../src/core/rca'), calc = await import('../src/core/calc'), rep = await import('../src/core/reports'), daily = await import('../src/core/daily'), per = await import('../src/core/period'), { addDays, today } = await import('../src/core/util');
type Cert = import('../src/core/types').Cert; type Capa = import('../src/core/types').Capa; type Day = import('../src/core/types').Day;
const { S } = st, T = today(), Y = T.slice(0, 4);
let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (n: number) => Math.floor(rnd() * n);
beforeAll(async () => { await st.init(); await st.createAdmin('boss', 'Boss', 'secret1'); await st.restoreBackup(JSON.stringify(sample(T, 120))); });

describe('statistics', () => {
  it('sigma levels match the published table', () => { for (const [d, s] of [[3.4, 6], [233, 5], [6210, 4], [66807, 3], [308538, 2]]) expect(spc.probit(1 - d / 1e6) + 1.5).toBeCloseTo(s, 1); expect(spc.quality(0, 0).sigma).toBeNull(); expect(spc.quality(50, 0).sigma!).toBeLessThan(4); });
  it('a stable process rarely raises a false alarm, and a real change is caught', () => {
    let f = 0; for (let k = 0; k < 400; k++) { const c = Array(30).fill(35), b = c.map(n => Array.from({ length: n }, rnd).filter(x => x < .06).length); if (spc.pChart(c, b).signals.some(s => s.rule === 'limit')) f++; } expect(f / 400 / 30).toBeLessThan(.01);
    const c = Array(30).fill(35), b = [...Array(29).fill(2), 14]; expect(spc.pChart(c, b).signals).toContainEqual({ i: 29, rule: 'limit', up: true });
  });
  it('slow loss is found by CUSUM, and noise is not', () => {
    let f = 0; for (let k = 0; k < 300; k++) if (spc.cusum(Array.from({ length: 30 }, () => Math.round((rnd() + rnd() + rnd() - 1.5) * 10)))) f++; expect(f / 300).toBeLessThan(.12);
    expect(spc.cusum(Array.from({ length: 30 }, () => -4 + Math.round((rnd() - .5) * 6)))).toMatchObject({ up: false }); expect(spc.cusum(Array(30).fill(0))).toBeNull();
  });
  it('groups differ only when chance cannot explain it', () => { let f = 0; for (let k = 0; k < 2000; k++) { const d = (n: number) => Array.from({ length: n }, rnd).filter(x => x < .1).length; if (spc.worse(d(100), 100, d(600), 600)) f++; } expect(f / 2000).toBeLessThan(.02); expect(spc.worse(40, 100, 60, 600)).toBe(true); });
});

describe('reports agree with the days', () => {
  const sum = (k: string, a: { m: Record<string, number> }[]) => a.reduce((t, d) => t + d.m[k], 0);
  it('month is the sum of its days, and year of its months', () => {
    const days = [...S.days.values()].filter(calc.dayHas), m = T.slice(0, 7);
    for (const k of ['gi', 'J', 'grn', 'dep', 'lkd', 'absH', 'retB']) { expect(sum(k, sec.daysIn({ span: 'month', arg: m }))).toBeCloseTo(days.filter(d => d.date.startsWith(m)).reduce((t, d) => t + calc.measures(d)[k], 0)); expect(sum(k, sec.daysIn({ span: 'year', arg: Y }))).toBeCloseTo(Array.from({ length: 12 }, (_, i) => `${Y}-${String(i + 1).padStart(2, '0')}`).reduce((t, arg) => t + sum(k, sec.daysIn({ span: 'month', arg })), 0)); }
    for (const d of sec.daysIn({ span: 'month', arg: m })) expect(d.m.horeca + d.m.safia + d.m.csd + d.m.lkd + d.m.kd + d.m.dpt + d.m.ilo).toBeCloseTo(d.m.gi + d.m.ilo);
  });
  it('a month whose details were removed gives the same department totals', () => {
    const m = addDays(T, -70).slice(0, 7), p = { span: 'month' as const, arg: m }, was = sec.daysIn(p), gone = [...S.days.keys()].filter(d => d.startsWith(m)), keep = gone.map(d => S.days.get(d)!); gone.forEach(d => S.days.delete(d));
    expect(sec.daysIn(p)).toEqual(was); for (const s of sec.SECTIONS()) for (const part of daily.PARTS) expect(per.report(s.id, p, part).length, `${s.id} ${part} archived`).toBeGreaterThan(part === 'sum' || part === 'perf' ? 1 : 0); for (const part of daily.PARTS) expect(per.report('company', p, part).length).toBeGreaterThan(1); keep.forEach(d => S.days.set(d.date, d));
  });
  it('every department, day, month and year, opens in Excel', async () => {
    for (const p of [{ span: 'day', arg: T }, { span: 'month', arg: addDays(T, -40).slice(0, 7) }, { span: 'year', arg: addDays(T, -40).slice(0, 4) }] as const) {
      const all = per.allDepts(p, 'all'), co = per.report('company', p, 'all'), pro = dept.processReport(p); for (const s of sec.SECTIONS()) expect(all.some(t => t.name.startsWith(s.name)), s.id + p.span).toBe(true);
      for (const t of [...all, ...co, ...pro]) { for (const r of [...t.rows, ...(t.total ? [t.total] : [])]) { expect(r.length, t.title).toBe(t.cols.length); for (const v of r) if (typeof v === 'number') expect(Number.isFinite(v), t.title).toBe(true); } }
      expect(co.length).toBeGreaterThan(15); for (const w of ['company', ...sec.SECTIONS().map(s => s.id)] as import('../src/core/daily').Who[]) for (const part of daily.PARTS) expect(per.report(w, p, part).length, `${w} ${part} ${p.span}`).toBeGreaterThan(0); const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await rep.toXlsx([...all, ...co, ...pro], ExcelJS)).buffer as ArrayBuffer); expect(wb.worksheets.length).toBe(all.length + co.length + pro.length); expect(rep.toPrintHtml(co).replace(/src=\"data:[^\"]*\"/, '')).not.toMatch(/NaN|undefined|Infinity/);
    }
  }, 60000);
});

describe('the daily report in four parts', () => {
  const who = () => ['company', ...sec.SECTIONS().map(s => s.id)] as import('../src/core/daily').Who[], find = (ts: import('../src/core/reports').Table[], title: RegExp) => ts.find(t => title.test(t.title))!;
  it('each part is complete for the company and every department, and opens in Excel', async () => {
    const wb = new ExcelJS.Workbook(); for (const w of who()) for (const part of daily.PARTS) {
      const ts = daily.dailyReport(w, T, part); expect(ts.length, `${w} ${part}`).toBeGreaterThan(0);
      for (const t of ts) for (const r of [...t.rows, ...(t.total ? [t.total] : [])]) { expect(r.length, `${w} ${part} ${t.title}`).toBe(t.cols.length); for (const v of r) { if (typeof v === 'number') expect(Number.isFinite(v), t.title).toBe(true); else if (v) expect(v).not.toMatch(/undefined|NaN/); } }
    }
    const all = daily.dailyReport('company', T, 'all'); await wb.xlsx.load((await rep.toXlsx(all, ExcelJS)).buffer as ArrayBuffer); expect(wb.worksheets.length).toBe(all.length); expect(daily.dailyReport('company', '2001-01-01', 'all')).toEqual([]);
  }, 60000);
  it('totals agree with the details', () => {
    const m = calc.measures(S.days.get(T)!), s = daily.dailyReport('company', T, 'sum'), f = daily.dailyReport('company', T, 'full'), mv = find(s, /حركة اليوم/), v = (i: number, k: number) => Number(mv.rows[i][k]);
    for (const k of [1, 2]) expect(v(0, k) - v(1, k) - v(2, k) - v(3, k) + v(4, k) + v(5, k)).toBeCloseTo(Number(mv.total![k])); expect(mv.total!.slice(1, 3)).toEqual([m.O, m.P]); expect(f[0].total!.slice(10, 12)).toEqual([m.O, m.P]);
    expect(find(s, /القنوات/).rows.reduce((a, r) => a + Number(r[3]), 0)).toBeCloseTo(m.gi); expect(find(s, /حسب المجموعة/).total![9]).toBeCloseTo(m.P); expect(find(f, /كل تحميلة/).total![12]).toBeCloseTo(m.lkd + m.kd + m.dpt);
  });
  it('an error shows its solution and prevention; once corrected it moves to the corrected list, and back when undone', async () => {
    const keep = new Map(S.days), Yd = addDays(T, -1); S.days.clear(); S.days.set(Yd, { date: Yd, ts: {}, data: { CC07: { bo: 1250, po: 1250 } } } as Day); S.days.set(T, { date: T, ts: {}, data: { CC07: { bo: 1250, po: 1520 } } } as Day);
    const e = () => daily.dayErrors('company', T), x = rca.problemsOf({ days: S.days, date: T, products: calc.activeProducts() })[0], c = x.causes[0]; expect(e().open).toMatchObject([{ kind: 'count', proven: true, size: 270 }]); expect(find(daily.dailyReport('company', T, 'err'), /الوقاية/).rows[0].slice(0, 3)).toEqual([c.prevent, 1, 270]);
    st.edit(c.fix!); await st.noteFix(x, c, true); expect(e()).toMatchObject({ open: [], fixed: [{ code: 'CC07', auto: true, text: c.fixText }] }); expect(find(daily.dailyReport('stock', T, 'err'), /صُححت/).rows.length).toBe(1); expect(daily.dayErrors('returns', T).fixed).toEqual([]);
    await st.undo(); expect(e().open.length).toBe(1); expect(e().fixed).toEqual([]); await st.flush(); S.days.clear(); keep.forEach((v, k) => S.days.set(k, v));
  });
});

describe('the monthly and yearly report in four parts', () => {
  const find = (ts: import('../src/core/reports').Table[], title: RegExp) => ts.find(t => title.test(t.title))!, n = (v: unknown) => Number(v ?? 0);
  it('agrees with the days, and its parts with each other', () => {
    for (const p of [{ span: 'month', arg: addDays(T, -40).slice(0, 7) }, { span: 'year', arg: addDays(T, -40).slice(0, 4) }] as const) {
      const ds = sec.daysIn(p), sum = (k: string) => ds.reduce((a, d) => a + d.m[k], 0), s = per.report('company', p, 'sum'), f = per.report('company', p, 'full'), mv = find(s, /من الافتتاح إلى الإقفال/), last = ds[ds.length - 1].m;
      for (const k of [1, 2]) { const v = mv.rows.map(r => n(r[k])); expect(v[0] - v[1] - v[2] - v[3] + v[4] + v[5] + v[6]).toBeCloseTo(n(mv.total![k])); } expect(mv.total!.slice(1, 3)).toEqual([last.O, last.P]);
      expect(find(s, /القنوات/).rows.reduce((a, r) => a + n(r[3]), 0)).toBeCloseTo(sum('gi')); expect(n(find(s, /حسب المجموعة/).total![2])).toBeCloseTo(sum('gi'));
      for (const [t, k] of [[/إجمالي الصرف لكل صنف/, 'gi'], [/المرتجع لكل صنف/, 'J']] as const) { const m = find(f, t); expect(n(m.total![m.total!.length - 1])).toBeCloseTo(sum(k)); expect(m.cols.length).toBe(dept.steps(p).length + 2); }
      const e = per.errorsIn('company', p), r = per.report('company', p, 'err'), days = ds.reduce((a, d) => a + daily.dayErrors('company', d.date).open.length, 0); expect(e.open.length).toBe(days); for (const t of [/خلاصة/, /الأخطاء في كل/]) expect(find(r, t).total![1]).toBe(days); expect(find(r, /الأسباب/).rows.reduce((a, x) => a + n(x[1]), 0)).toBe(days); expect(n(find(r, /الأسباب/).rows.at(-1)![4])).toBeCloseTo(1); expect(find(r, /سجل الأخطاء/).rows.length).toBe(Math.min(300, days));
    }
  });
  it('a change is called real only when the days show it', () => {
    const x = sec.COMPANY().find(m => m.k === 'rd')!, mk = (m: number, k = 26) => Array.from({ length: k }, (_, i) => ({ date: `d${i}`, m: { rd: m + (rnd() - .5) * 20 } })); let f = 0; for (let i = 0; i < 400; i++) if (per.compare(x, mk(50), mk(50)) !== 'لا تغير مؤكد') f++; expect(f / 400).toBeLessThan(.03);
    expect(per.compare(x, mk(80), mk(50))).toBe('تراجع فعلي'); expect(per.compare(x, mk(20), mk(50))).toBe('تحسن فعلي'); expect(per.compare(x, mk(80, 5), mk(50))).toBe('بيانات غير كافية');
  });
});

it('a custom report covers only what was chosen, and agrees with the days', async () => {
  const cu = await import('../src/core/custom'), ids = cu.ITEMS().flatMap(g => g.items.map(x => x.id)); expect(new Set(ids).size).toBe(ids.length);
  for (const p of [{ span: 'day', arg: addDays(T, -2) }, { span: 'month', arg: addDays(T, -40).slice(0, 7) }, { span: 'year', arg: addDays(T, -40).slice(0, 4) }] as const) {
    const ds = sec.daysIn(p), sum = (k: string) => ds.reduce((a, d) => a + d.m[k], 0), z = ds[ds.length - 1].m, a = ds[0].m, want: [string, number][] = [['GRN', sum('grn')], ['Return', sum('J')], ['Damage', sum('rd')], ['Issue', sum('gi')], ['Wave', sum('wave')], ['LKD', sum('lkd')], ['LKDLoads', sum('lkdN')], ['CloseBook', z.O], ['ClosePhys', z.P], ['OpenBook', a.bo], ['OpenPhys', a.po]];
    for (const [id, v] of want) {
      const both = cu.customReport(p, [id], 'both'), t = both[0], by = both.find(x => x.title === 'حسب الصنف')!, mx = both.find(x => /لكل صنف/.test(x.title)); expect(t.rows.length, id).toBe(1); expect(Number(t.rows[0][1]), `${id} ${p.span}`).toBeCloseTo(v); if (by) expect(Number(by.total![3])).toBeCloseTo(v); else expect(v).toBe(0);
      const time = both.find(x => /مجاميع كل/.test(x.title)); expect(!!time).toBe(p.span !== 'day'); if (time) expect(Number(time.total![1])).toBeCloseTo(v); if (mx && !['CloseBook', 'ClosePhys', 'OpenBook', 'OpenPhys'].includes(id)) expect(Number(mx.total!.at(-1))).toBeCloseTo(v);
      const cats = [...new Set(S.products.filter(x => x.active).map(x => x.cat))]; expect(cats.reduce((s, c) => s + Number(cu.customReport(p, [id], 'sum', 'g:' + c)[0].rows[0][1] ?? 0), 0)).toBeCloseTo(v);
    }
    const every = cu.customReport(p, ids, 'both'), txt = rep.toPrintHtml(every).replace(/src="data:[^"]*"/, ''); expect(txt).not.toMatch(/NaN|undefined|Infinity/); expect(every.some(t => t.name.startsWith('5 جالون'))).toBe(true); for (const t of every) for (const r of [...t.rows, ...(t.total ? [t.total] : [])]) expect(r.length, t.title).toBe(t.cols.length);
    expect(cu.customReport(p, ['GRN'], 'sum').every(t => !/الصنف|لكل صنف/.test(t.title))).toBe(true); const one = cu.customReport(p, ['GRN', 'Return'], 'full', 's:CC07'); expect(one.length).toBeGreaterThan(0); expect(cu.customReport(p, [], 'both')).toEqual([]);
  }
  const p = { span: 'month', arg: addDays(T, -70).slice(0, 7) } as const, full = cu.customReport(p, ['GRN', 'Return'], 'both'), gone = [...S.days.values()].filter(d => d.date.startsWith(p.arg)); gone.forEach(d => S.days.delete(d.date)); expect(cu.customReport(p, ['GRN', 'Return'], 'both').map(t => [t.title, t.total])).toEqual(full.map(t => [t.title, t.total])); gone.forEach(d => S.days.set(d.date, d));
});

it('every report carries the logo, the preparer and three signatures', async () => {
  const lh = await import('../src/core/letterhead'), was = st.S.cfg, me = st.S.user; st.S.user = { username: 'x', name: 'سامر <b>', role: 'admin' }; st.S.cfg = { ...was, supervisor: 'علي & أحمد' };
  const sets = [...(['day', 'month', 'year'] as const).flatMap(span => [...daily.PARTS, 'all' as const].map(k => per.report('company', { span, arg: span === 'day' ? T : span === 'month' ? T.slice(0, 7) : Y }, k))), per.allDepts({ span: 'day', arg: T }, 'sum'), dept.processReport({ span: 'day', arg: T }), dept.isoReport(), (await import('../src/core/custom')).customReport({ span: 'month', arg: T.slice(0, 7) }, ['GRN', 'Return'], 'both'), rep.returnsReport(T), rep.orderReport(T), rep.yearReport(), rep.monthReport(T.slice(0, 7))].filter(s => s.length), roles = ['محلل البيانات', 'المشرف', 'مدير المخازن'];
  expect(sets.length).toBeGreaterThan(18); expect(lh.pngSize(lh.logo()).w).toBeGreaterThan(300);
  for (const s of sets) { const h = rep.toPrintHtml(s), csv = rep.toCsv(s); expect(h.match(/<img src="data:image\/png/g)!.length).toBe(1); expect(h).toContain('سامر &lt;b&gt;'); expect(h).toContain('علي &amp; أحمد'); for (const r of roles) { expect(h).toContain(r); expect(csv).toContain(r); } expect(csv).toContain('إعداد,سامر'); }
  for (const s of [sets[1], sets[4], sets[9], sets[15], sets[16], sets[sets.length - 1]]) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await rep.toXlsx(s, ExcelJS)).buffer as ArrayBuffer); for (const ws of wb.worksheets) { const all: string[] = []; ws.eachRow(r => r.eachCell(c => void all.push(String(c.value)))); expect(ws.getImages().length, ws.name).toBe(1); expect(all.some(v => v.includes('إعداد: سامر'))).toBe(true); for (const r of roles) expect(all.filter(v => v === r).length, `${ws.name} ${r}`).toBeGreaterThan(0); } }
  lh.setPreparer('ليلى'); expect(lh.preparer()).toBe('ليلى'); lh.setPreparer(''); expect(lh.preparer()).toBe('سامر <b>'); st.S.cfg = { ...was, logo: 'javascript:alert(1)' }; expect(lh.logo()).toMatch(/^data:image\/png/); st.S.cfg = was; st.S.user = me;
});

describe('actions, gate and ISO', () => {
  it('an action is called effective only after five clean days, and not if the problem returns', () => {
    const base: Capa = { id: 'x', kind: 'capa', title: '', why: '', act: '', prevent: '', sec: 'stock', opened: T, due: addDays(T, 3), watch: { kind: 'count', code: 'CC01' } }; expect(pr.capaState(base).s).toBe('open'); expect(pr.capaState({ ...base, due: addDays(T, -1) }).s).toBe('late');
    const keep = new Map(S.days), put = (i: number, po: number) => S.days.set(addDays(T, -i), { date: addDays(T, -i), ts: {}, data: { CC01: { bo: 500, po } } } as Day); S.days.clear(); for (let i = 0; i < 7; i++) put(i, 500);
    expect(pr.capaState({ ...base, done: addDays(T, -6) }).s).toBe('good'); expect(pr.capaState({ ...base, done: addDays(T, -2) })).toEqual({ s: 'check', clean: 2 }); put(1, 463); expect(pr.capaState({ ...base, done: addDays(T, -3) })).toEqual({ s: 'back', clean: 1 });
    const g = pr.gates(addDays(T, -1)); expect(g.find(x => x.id === 'var')!.ok).toBe(false); expect(g.find(x => x.id === 'neg')!.ok).toBe(true); S.days.clear(); keep.forEach((v, k) => S.days.set(k, v));
  });
  it('certificates: expiry, audits and editions', () => {
    const c: Cert = { id: 'c', kind: 'cert', std: '9001', edition: '2026', no: '1', body: 'X', accreditor: 'GAC', issued: '2026-10-01', expires: '2029-09-30' }, f = (o: Partial<Cert>, now: string) => iso.checkCert({ ...c, ...o }, now).map(x => x.tone);
    expect(f({}, '2026-12-01')).toEqual(['ok']); expect(f({}, '2029-10-02')).toContain('bad'); expect(f({ lastAudit: '2028-10-01' }, '2029-08-01')).toEqual(['warn', 'warn']); expect(f({}, '2027-11-01')).toContain('bad'); expect(f({ edition: '2015' }, '2026-12-01')).toEqual(['warn']); expect(f({ edition: '2015', lastAudit: '2029-09-01' }, '2029-10-01')).toContain('bad'); expect(f({ edition: '2015', issued: '2028-05-01', expires: '2029-09-01' }, '2028-06-01')).toContain('bad'); expect(f({ edition: '2008' }, '2026-12-01')).toContain('bad'); expect(f({ expires: '2026-01-01' }, '2026-12-01')).toEqual(['bad']);
  });
  it('an answer cannot be better than the evidence', async () => {
    const id = 'iso-9001-10_2', get = () => iso.check('9001').list.find(x => x.id === id)!; expect(get().a).toBe('no'); await st.saveQ({ id, kind: 'iso', a: 'yes' } as any); expect(get()).toMatchObject({ a: 'no', by: 'app' }); await st.saveQ({ id, kind: 'iso', a: 'na' } as any); expect(get().a).toBe('na');
    for (const k of dept.stdList) { const l = iso.clauses(k); expect(new Set(l.map(x => x.id)).size).toBe(l.length); } expect(dept.isoReport().length).toBe(4); expect(JSON.parse(await st.backupText()).quality.length).toBeGreaterThan(0);
  });
});

it('automatic corrections: measured accuracy', () => {
  const ps = calc.activeProducts(), at = (bo: number, po: number, v: number) => new Map<string, Day>([[addDays(T, -1), { date: addDays(T, -1), ts: {}, data: { CC01: { bo: v, po: v } } }], [T, { date: T, ts: {}, data: { CC01: { bo, po } } }]]);
  const run = (bo: number, po: number, v: number) => { const x = rca.problemsOf({ days: at(bo, po, v), date: T, products: ps }).find(y => y.kind === 'count'); return x && rca.certain(x) ? x.causes[0].fix! : null; };
  let slips = 0, right = 0, wrong = 0, real = 0, harm = 0;
  for (let i = 0; i < 6000; i++) {
    const v = 100 + int(6000), o = rca.slips(v); if (o.length) { const bad = o[int(o.length)].to, po = rnd() < .5; slips++; const f = run(po ? v : bad, po ? bad : v, v); if (f) { if (f.length === 1 && f[0].f === (po ? 'po' : 'bo') && f[0].val === v) right++; else wrong++; } }
    const d = (rnd() < .7 ? -1 : 1) * (1 + int(rnd() < .1 ? 400 : 60)); if (v + d > 0) { real++; if (run(v, v + d, v)) harm++; }
  }
  console.log(`slips ${slips}: fixed ${right} (${(right / slips * 100).toFixed(1)}%), wrong ${wrong}; real differences ${real}: wrongly "corrected" ${harm} (${(harm / real * 100).toFixed(2)}%)`);
  // Slips too small to tell from a real shortage are offered with one tap, not applied.
  expect(wrong / slips).toBeLessThan(.001); expect(right / slips).toBeGreaterThan(.5); expect(harm / real).toBeLessThan(.001);
}, 60000);
it('one undone correction makes that kind ask first', async () => {
  const o = () => { const x = rca.problemsOf({ days: new Map<string, Day>([[addDays(T, -1), { date: addDays(T, -1), ts: {}, data: { CC01: { bo: 1250, po: 1250 } } }], [T, { date: T, ts: {}, data: { CC01: { bo: 1250, po: 1520 } } }]]), date: T, products: calc.activeProducts() }).find(y => y.kind === 'count')!; return rca.certain(x); };
  expect(o()).toBe(true); await st.teach('slip', false); expect(o()).toBe(false); for (let i = 0; i < 12; i++) await st.teach('slip', true); expect(o()).toBe(true);
});
it('analysis of a full year stays quick', () => { const t = performance.now(); per.report('company', { span: 'year', arg: addDays(T, -40).slice(0, 4) }, 'all'); per.allDepts({ span: 'year', arg: addDays(T, -40).slice(0, 4) }, 'all'); dept.processReport({ span: 'year', arg: Y }); const ms = performance.now() - t; console.log(`year ${ms.toFixed(0)} ms`); expect(ms).toBeLessThan(4000); void fs; });
