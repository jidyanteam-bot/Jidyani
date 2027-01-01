import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';

/* A tiny Firestore: documents, updateTime preconditions and the "updatedAt >=" query. */
const docs = new Map<string, any>(); let rev = 0, online = true, beforePatch: (() => void) | null = null;
const write = (path: string, o: any, at = Date.now()) => docs.set(path, { fields: { payload: { stringValue: JSON.stringify(o) }, updatedAt: { integerValue: String(at) } }, updateTime: 'r' + ++rev });
const read = (path: string) => JSON.parse(docs.get(path).fields.payload.stringValue);
const J = (o: any, status = 200) => new Response(JSON.stringify(o), { status });
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
Object.assign(globalThis, { window: globalThis, localStorage: mem(), sessionStorage: mem(), scrollTo() {}, addEventListener() {}, document: { addEventListener() {}, documentElement: {} } });
globalThis.fetch = (async (url: string, init: any = {}) => {
  await new Promise(r => setTimeout(r, 1));
  if (!online) throw new TypeError('offline');
  const u = new URL(url);
  if (u.pathname.includes('accounts:')) return J({ idToken: 't', refreshToken: 'r', expiresIn: '3600' });
  const path = u.pathname.split('/documents')[1];
  if (path === ':runQuery') { const q = JSON.parse(init.body).structuredQuery; return J([...docs].filter(([k, d]) => k.startsWith('/' + q.from[0].collectionId + '/') && +d.fields.updatedAt.integerValue >= +q.where.fieldFilter.value.integerValue).map(([, document]) => ({ document }))); }
  if (init.method === 'GET') return docs.has(path) ? J(docs.get(path)) : J({}, 404);
  if (init.method === 'DELETE') { docs.delete(path); return J({}); }
  beforePatch?.();
  const want = u.searchParams.get('currentDocument.updateTime'), ex = u.searchParams.get('currentDocument.exists');
  if ((want && docs.get(path)?.updateTime !== want) || (ex === 'false' && docs.has(path))) return J({ error: { status: 'FAILED_PRECONDITION' } }, 400);
  docs.set(path, { ...JSON.parse(init.body), updateTime: 'r' + ++rev }); return J(docs.get(path));
}) as any;

const st = await import('../src/core/store'), { DB } = await import('../src/core/db'), rep = await import('../src/core/reports'), an = await import('../src/core/analytics'), { addDays, today } = await import('../src/core/util'), { setCell } = await import('../src/core/merge');
const { S } = st, T = today();

beforeAll(async () => { await st.init(); await st.createAdmin('boss', 'Boss', 'secret1'); });

it('saves edits, undoes them and survives a reload of the database', async () => {
  st.edit([{ date: T, code: 'CC01', f: 'po', old: null, val: 100 }, { date: T, code: 'CC01', f: 'lkd', i: 2, old: null, val: 30 }]);
  await st.flush(); expect((await DB.get<any>('days', T)).data.CC01).toMatchObject({ po: 100, lkd: [null, null, 30, ...Array(7).fill(null)] });
  expect(S.months.get(T.slice(0, 7))!.daily[T].P).toBe(70);
  await st.undo(); await st.flush(); expect((await DB.get<any>('days', T)).data.CC01.po).toBe(null);
  await st.redo(); expect(st.dayOf(T).data.CC01.po).toBe(100);
});
it('delete day → recycle bin → restore', async () => {
  await st.deleteDay(T); await st.flush(); expect(S.months.get(T.slice(0, 7))?.daily[T]).toBeUndefined();
  await st.restoreTrash(S.trash[0].id); expect(st.dayOf(T).data.CC01.po).toBe(100); expect(S.trash.length).toBe(0);
});

describe('sync', () => {
  beforeAll(async () => { await st.connectCloud({ apiKey: 'k', projectId: 'p' }, 'secret1'); });
  it('uploads everything on first connect', () => { expect(S.sync, S.syncErr).toBe('ok'); expect(read('/days/' + T).data.CC01.po).toBe(100); expect(JSON.stringify([...docs])).not.toContain(S.user!.hash); });
  it('quality records go up, and a newer one from another device comes down', async () => {
    await st.saveQ({ id: 'capa-1', kind: 'capa', title: 'a' } as any); await st.sync(true); expect(read('/quality/capa-1').title).toBe('a'); write('/quality/capa-1', { id: 'capa-1', kind: 'capa', title: 'b', updatedAt: Date.now() + 5 }, Date.now() + 5); await st.sync(true); expect((S.quality.get('capa-1') as any).title).toBe('b'); expect(S.pending).toBe(0);
  });
  it('an edit made while its day is uploading is neither lost nor left unsent', async () => {
    st.type(T, 'CC02', 'po', null, 5);
    beforePatch = () => { beforePatch = null; st.type(T, 'CC02', 'po', null, 55); };
    await st.sync(); expect(st.dayOf(T).data.CC02.po).toBe(55);
    await st.flush(); expect(S.pending).toBeGreaterThan(0); await st.sync(); expect(read('/days/' + T).data.CC02.po).toBe(55); expect(S.pending).toBe(0);
  });
  it('another device saving between our read and write is merged, not overwritten', async () => {
    st.type(T, 'CC03', 'po', null, 7);
    beforePatch = () => { beforePatch = null; write('/days/' + T, setCell(read('/days/' + T), 'CC04', 'po', null, 8)); };
    await st.sync(); expect(read('/days/' + T).data).toMatchObject({ CC03: { po: 7 }, CC04: { po: 8 } }); expect(st.dayOf(T).data.CC04.po).toBe(8);
  });
  it('work typed offline is stamped as new when it is uploaded, so others will fetch it', async () => {
    online = false; st.type(T, 'CC05', 'po', null, 9); await st.sync(); expect(S.sync).toBe('offline'); expect(st.dayOf(T).data.CC05.po).toBe(9);
    online = true; const t0 = Date.now(); await st.sync(); expect(+docs.get('/days/' + T).fields.updatedAt.integerValue).toBeGreaterThanOrEqual(t0);
  });
});

it('backup restores into an empty device', async () => {
  const txt = await st.backupText(), before = st.dayOf(T).data; S.days.clear(); S.months.clear();
  await st.restoreBackup(txt); expect(st.dayOf(T).data).toEqual(before); await expect(st.restoreBackup('{"a":1}')).rejects.toThrow();
});
it('keeps archived months of v1 whose daily details are gone', () => {
  const prev: any = { month: '2026-11', daily: { '2026-11-02': { gi: 5, wave: 5, load: 0, ret: 0, dmg: 0, grn: 0, dep: 0, P: 9, O: 9, neg: 0, sku: {} } } };
  expect(st.summarise('2026-11', prev, S.days)!.daily['2026-11-02'].gi).toBe(5);
});

it('Excel: report opens, template round-trips with trips and formulas', async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await rep.toXlsx(rep.dayReport(T), ExcelJS)).buffer as any); expect(wb.worksheets.length).toBeGreaterThan(3);
  const t = new ExcelJS.Workbook(); await t.xlsx.load((await rep.templateBytes(T, ExcelJS)).buffer as any);
  const ws = t.worksheets[0], ids = (ws.getRow(1).values as any[]); ws.getCell(4, ids.indexOf('kd.4')).value = 44; ws.getCell(5, ids.indexOf('grn')).value = { formula: '2*6', result: 12 } as any;
  const r = await rep.readTemplate(await t.xlsx.writeBuffer() as any, ExcelJS); expect(r.changes).toEqual([{ date: T, code: 'CC01', f: 'kd', i: 4, old: null, val: 44 }, { date: T, code: 'CC02', f: 'grn', i: null, old: null, val: 12 }]);
});

it('forecast finds a weekly pattern and reports its own error', () => {
  const s = Array.from({ length: 70 }, (_, i) => { const date = addDays('2026-06-01', i), d = new Date(date + 'T12:00').getDay(); return { date, v: d === 5 ? 20 : 100 + (i % 3) }; });
  const f = an.forecast(s, 14, s[69].date); expect(f.method).toBe('ses-week'); expect(f.wape!).toBeLessThan(.12);
  const fri = f.next.find(p => new Date(p.date + 'T12:00').getDay() === 5)!; expect(fri.v).toBeLessThan(35); expect(an.forecast([], 7, T).next).toEqual([]);
});
