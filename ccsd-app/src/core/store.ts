/* Application state. Days live in memory as immutable objects; the database and the cloud are written behind them. */
import { useSyncExternalStore } from 'react';
import { DB } from './db';
import { L } from './i18n';
import { N, addDays, addMonths, blank, isDate, same, today } from './util';
import { DEF_CFG, activeProducts, calcDay, calcSku, dayHas, daySummary, rowHas, setContext, G5 } from './calc';
import { mergeDay, setCell } from './merge';
import { Firebase, authErr, isConflict, isNet, netOn, type CloudCfg, type SyncState, isUnlinked } from './cloud';
import { hashPw, rndSalt } from './crypto';
import { APP_VERSION, autoBackup, hasAutoBackup, hub, desktop } from './platform';
import { setLearning } from './rca';
import type { Cfg, Change, Day, Fix, Hist, Learn, LogRow, Month, Num, Product, Q, Row, Trash, User } from './types';
import seed from './seed.json';

/** Full daily detail is kept this long (v1 kept 31 days), monthly summaries for three years. */
export const KEEP_DAYS = 400, KEEP_MONTHS = 36, TRASH_DAYS = 30;
export type View = 'quality' | 'reports' | 'home' | 'entry' | 'returns' | 'analytics' | 'products' | 'product' | 'archive' | 'settings' | 'causes';
interface Dirty { c: string; id: string; sub?: string; key?: string; n?: number }

export const S = {
  phase: 'boot' as 'boot' | 'fatal' | 'auth' | 'app', locked: false,
  user: null as User | null, users: [] as User[], products: [] as Product[], cfg: { ...DEF_CFG } as Cfg,
  days: new Map<string, Day>(), months: new Map<string, Month>(), trash: [] as Trash[], quality: new Map<string, Q>(), qV: 0,
  view: 'home' as View, date: today(), sku: null as string | null, sec: 'open',
  hist: [] as Hist[], redo: [] as Hist[], save: 'idle' as 'idle' | 'saving' | 'saved' | 'error',
  sync: 'off' as SyncState, syncErr: '', lastSync: 0, pending: 0, dataV: 0,
};
export const cloud = new Firebase();

/* ---------- subscriptions ---------- */
let version = 0;
const subs = new Set<() => void>();
export function emit() { version++; subs.forEach(f => f()); }
export function useApp() {
  useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => version);
  return S;
}

/* ---------- toasts ---------- */
export interface Toast { id: number; msg: string; kind?: 'err'; actions?: [string, () => void][] }
export let toasts: Toast[] = [];
export function toast(msg: string, actions?: [string, () => void][], kind?: 'err') {
  const t = { id: Date.now() + Math.random(), msg, actions, kind };
  toasts = [...toasts.slice(-2), t]; emit();
  setTimeout(() => dismissToast(t.id), actions ? 6500 : kind ? 5000 : 2800);
}
export const dismissToast = (id: number) => { toasts = toasts.filter(t => t.id !== id); emit(); };

/* ---------- helpers ---------- */
export const dayOf = (date = S.date): Day => S.days.get(date) ?? emptyDay(date);
const empties = new Map<string, Day>();
const emptyDay = (date: string) => { let d = empties.get(date); if (!d) empties.set(date, d = { date, data: {}, ts: {} }); return d; };
export const filledDays = (to = '9999') => [...S.days.values()].filter(d => d.date <= to && dayHas(d)).sort((a, b) => (a.date < b.date ? -1 : 1));
export const isAdmin = () => S.user?.role === 'admin';
export async function log(action: string, detail = '') {
  try { await DB.put('log', { ts: Date.now(), user: S.user?.username || '-', action, detail } satisfies LogRow); } catch { /* the log never blocks work */ }
}
function setProducts(ps: Product[]) { S.products = ps.sort((a, b) => a.order - b.order); setContext(S.cfg, S.products); S.dataV++; }

/* ---------- navigation ---------- */
const trail: { view: View; sku: string | null }[] = [];
const toTop = () => { window.scrollTo(0, 0); document.body.scrollTop = 0; };
export function go(view: View, opts: Partial<Pick<typeof S, 'sku' | 'sec' | 'date'>> = {}) {
  if (view !== S.view || (opts.sku && opts.sku !== S.sku)) { trail.push({ view: S.view, sku: S.sku }); if (trail.length > 30) trail.shift(); }
  Object.assign(S, opts, { view }); toTop(); emit();
}
export function goBack() {
  const t = trail.pop();
  if (t) { Object.assign(S, t); toTop(); emit(); return true; }
  if (S.view !== 'home') { S.view = 'home'; emit(); return true; }
  return false;
}
export const minDate = () => addDays(today(), -KEEP_DAYS);
export function setDate(d: string) {
  if (!isDate(d)) return;
  if (d > today() || d < minDate()) return toast(L('التاريخ خارج المدة المحفوظة', 'That date is outside the stored range'));
  S.date = d; emit();
}

/* ---------- editing ---------- */
const unsaved = new Set<string>();
let saveTimer: ReturnType<typeof setTimeout> | undefined, writing: Promise<void> = Promise.resolve(), savedTimer: ReturnType<typeof setTimeout> | undefined;

function put(day: Day) {
  S.days.set(day.date, { ...day, updatedAt: Date.now(), updatedBy: S.user?.username || '' });
  unsaved.add(day.date); S.dataV++; S.save = 'saving';
  clearTimeout(saveTimer); saveTimer = setTimeout(() => void flush(), cloud.on() ? 220 : 350);
}
/** Live typing: updates state now, disk shortly after. History is recorded separately by commit(). */
export function type(date: string, code: string, f: string, i: number | null | undefined, v: Num) {
  put(setCell(dayOf(date), code, f, i, v)); emit();
}
export function commit(changes: Change[], trash?: Trash) {
  if (!changes.length) return;
  S.hist.push({ changes, trash }); if (S.hist.length > 300) S.hist.shift(); S.redo = []; emit();
}
function apply(changes: Change[], side: 'old' | 'val') {
  const by = new Map<string, Day>(), now = Date.now();
  for (const c of changes) by.set(c.date, setCell(by.get(c.date) ?? dayOf(c.date), c.code, c.f, c.i, c[side], now));
  by.forEach(put);
}
/** Applies a batch as one undoable step. */
export function edit(changes: Change[], trash?: Trash) {
  changes = changes.filter(c => !same(c.old ?? null, c.val ?? null));
  if (!changes.length) return 0;
  apply(changes, 'val'); commit(changes, trash); return changes.length;
}
async function step(from: Hist[], to: Hist[], side: 'old' | 'val') {
  const h = from.pop(); if (!h) return;
  apply(h.changes, side); to.push(h); S.date = h.changes[0].date;
  if (h.trash) {
    if (side === 'old') { await DB.del('trash', h.trash.id); S.trash = S.trash.filter(t => t.id !== h.trash!.id); }
    else { await DB.put('trash', h.trash); S.trash = [...S.trash, h.trash]; }
  }
  toast(side === 'old' ? L('تم التراجع', 'Undone') : L('تمت الإعادة', 'Redone'));
}
export const undo = () => step(S.hist, S.redo, 'old');
export const redo = () => step(S.redo, S.hist, 'val');

/** Writes everything still in memory. Safe to call at any time; resolves when it is on disk. */
export function flush(): Promise<void> {
  clearTimeout(saveTimer);
  writing = writing.then(async () => {
    if (!unsaved.size) return;
    const dates = [...unsaved]; unsaved.clear();
    try {
      await DB.putAll('days', dates.map(d => S.days.get(d)!));
      await rebuildMonths(dates.map(d => d.slice(0, 7)));
      await queue(dates.map(id => ({ c: 'days', id })));
      if (!unsaved.size) S.save = 'saved';
      clearTimeout(savedTimer); savedTimer = setTimeout(() => { if (S.save === 'saved') { S.save = 'idle'; emit(); } }, 1500);
      for (const d of dates) noteEdit(d);
    } catch (e) {
      dates.forEach(d => unsaved.add(d)); S.save = 'error';
      clearTimeout(saveTimer); saveTimer = setTimeout(() => void flush(), 5000);
      toast(L('تعذر الحفظ على الجهاز، ستُعاد المحاولة. تحقق من مساحة التخزين', 'Could not save to this device; retrying. Check free storage') + ` (${(e as Error)?.name || e})`, undefined, 'err');
    }
    emit();
  });
  return writing;
}
const noted = new Map<string, number>();
function noteEdit(date: string) {
  if (Date.now() - (noted.get(date) ?? 0) < 6e5) return;          // one log line per day edited, per 10 minutes
  noted.set(date, Date.now()); void log(L('تعديل بيانات يوم', 'Edited day'), date);
}

export function clearSku(code: string, date = S.date) {
  const row = dayOf(date).data[code]; if (!rowHas(row)) return;
  edit(Object.keys(row).map(f => ({ date, code, f, old: row[f] ?? null, val: null })));
  toast(`${L('تم مسح', 'Cleared')} ${S.products.find(p => p.code === code)?.name ?? code}`, [[L('تراجع', 'Undo'), undo]]);
}
export async function deleteDay(date: string) {
  const day = dayOf(date), data: Record<string, Row> = {}, changes: Change[] = [];
  for (const c in day.data) if (rowHas(day.data[c])) { data[c] = day.data[c]; for (const f in day.data[c]) changes.push({ date, code: c, f, old: day.data[c][f] ?? null, val: null }); }
  if (!changes.length) return toast(L('لا توجد بيانات لحذفها', 'Nothing to delete'));
  const t: Trash = { id: Date.now(), kind: 'day', date, data, by: S.user!.username, at: Date.now() };
  await DB.put('trash', t); S.trash = [...S.trash, t];
  edit(changes, t); void log(L('حذف بيانات يوم', 'Deleted day'), date);
  toast(L('حُذفت بيانات اليوم', 'Day data deleted'), [[L('تراجع', 'Undo'), undo]]);
}
export async function restoreTrash(id: number) {
  const t = S.trash.find(x => x.id === id); if (!t) return;
  const day = dayOf(t.date), ch: Change[] = [];
  for (const c in t.data) for (const f in t.data[c]) ch.push({ date: t.date, code: c, f, old: day.data[c]?.[f] ?? null, val: t.data[c][f] ?? null });
  edit(ch); await flush(); await DB.del('trash', id); S.trash = S.trash.filter(x => x.id !== id);
  void log(L('استعادة يوم من السلة', 'Restored day from bin'), t.date); toast(L('تمت الاستعادة', 'Restored'));
}
export async function purgeTrash(id: number) { await DB.del('trash', id); S.trash = S.trash.filter(x => x.id !== id); emit(); }

/** Yesterday's closing (or the counted next-day figures) become today's opening; existing values are kept. */
export function carryForward() {
  const prev = S.days.get(addDays(S.date, -1));
  if (!dayHas(prev)) return toast(L('لا توجد بيانات لليوم السابق', 'No data for the previous day'));
  const cur = dayOf(), ch: Change[] = [];
  for (const p of activeProducts()) {
    const y = prev!.data[p.code]; if (!rowHas(y)) continue;
    const c = calcSku(y), r = cur.data[p.code] ?? {};
    if (blank(r.bo)) ch.push({ date: S.date, code: p.code, f: 'bo', old: null, val: blank(y.nb) ? c.O : y.nb as Num });
    if (blank(r.po)) ch.push({ date: S.date, code: p.code, f: 'po', old: null, val: blank(y.np) ? c.P : y.np as Num });
  }
  if (!edit(ch)) return toast(L('أرصدة الافتتاح مُدخلة مسبقاً', 'Opening balances already entered'));
  S.sec = 'open';
  toast(L(`تم ترحيل ${ch.length} رصيد`, `Carried ${ch.length} balances`), [[L('تراجع', 'Undo'), undo]]);
}

/* ---------- month summaries ---------- */
export function summarise(month: string, prev: Month | undefined, days: Map<string, Day>): Month | null {
  const daily: Month['daily'] = {};
  // days whose details are no longer stored here keep their archived summary
  if (prev?.daily) for (const d in prev.daily) if (!days.has(d)) daily[d] = prev.daily[d];
  for (const [d, day] of days) if (d.startsWith(month) && dayHas(day)) daily[d] = daySummary(day);
  const dates = Object.keys(daily).sort();
  if (!dates.length) return null;
  const m: Month = { month, gi: 0, wave: 0, load: 0, ret: 0, dmg: 0, grn: 0, dep: 0, perSku: {}, closePhys: 0, closeBook: 0, daily: Object.fromEntries(dates.map(d => [d, daily[d]])), days: dates.length, dates, lastDate: dates[dates.length - 1] };
  for (const d of dates) {
    const x = daily[d];
    for (const k of ['gi', 'wave', 'load', 'ret', 'dmg', 'grn', 'dep'] as const) m[k] += x[k];
    for (const c in x.sku) { const a = m.perSku[c] ??= { gi: 0, ret: 0, dmg: 0, grn: 0, P: 0 }, s = x.sku[c]; a.gi += s.gi; a.ret += s.ret; a.dmg += s.dmg; a.grn += s.grn; a.P = s.P; }
  }
  m.closePhys = daily[m.lastDate!].P; m.closeBook = daily[m.lastDate!].O;
  return m;
}
export async function rebuildMonths(months: Iterable<string>, quiet = false) {
  const q: Dirty[] = [];
  for (const k of new Set(months)) {
    const prev = S.months.get(k), m = summarise(k, prev, S.days);
    if (!m) { if (prev) { S.months.delete(k); await DB.del('months', k); } continue; }
    if (prev) { const { updatedAt, updatedBy, ...rest } = prev; if (same(rest, m)) continue; }
    m.updatedAt = Date.now(); m.updatedBy = S.user?.username || '';
    S.months.set(k, m); await DB.put('months', m); if (!quiet) q.push({ c: 'months', id: k });
  }
  await queue(q);
}

/* ---------- cloud sync ---------- */
let dirty: Dirty[] = [], seq = Date.now(), syncTimer: ReturnType<typeof setTimeout> | undefined, busy = false, again = false, watching = false;
const keyOf = (x: Dirty) => x.c + '/' + x.id;
/** Each queued change carries a ticket; an upload only clears the ticket it actually sent. */
async function queue(items: Dirty[]) {
  if (!cloud.on() || !items.length) return;
  const m = new Map(dirty.map(x => [keyOf(x), x]));
  for (const x of items) m.set(keyOf(x), { ...x, n: ++seq });
  dirty = [...m.values()]; S.pending = dirty.length;
  await DB.setMeta('dirty', dirty); syncSoon();
}
async function done(x: Dirty) { dirty = dirty.filter(y => !(keyOf(y) === keyOf(x) && y.n === x.n)); S.pending = dirty.length; await DB.setMeta('dirty', dirty); }
function syncSoon(ms = cloud.cfg?.link ? 60 : 900) { clearTimeout(syncTimer); syncTimer = setTimeout(() => void sync(), ms); }

const pubUser = (u: User) => ({ username: u.username, name: u.name, role: u.role, disabled: !!u.disabled, created: u.created, updatedAt: u.updatedAt || Date.now() });
async function takeDay(r: Day) {                       // no await between read and set: typing can never be lost here
  const loc = S.days.get(r.date), m = mergeDay(loc, r);
  if (loc && same({ d: m.data, t: m.ts }, { d: loc.data, t: loc.ts })) return m;
  S.days.set(r.date, m); S.dataV++; await DB.put('days', m); touched.add(r.date.slice(0, 7));
  return S.days.get(r.date)!;
}
const touched = new Set<string>();

async function pushDay(x: Dirty) {
  for (let attempt = 0; ; attempt++) {
    if (!S.days.has(x.id)) return;
    const { v, rev } = await cloud.get<Day>('days', x.id);
    if (v && isDate(v.date)) await takeDay(v);
    try { return await cloud.put('days', x.id, S.days.get(x.id)!, rev); }
    catch (e) { if (!isConflict(e) || attempt >= 4) throw e; }          // someone else just saved this day: merge again
  }
}
export async function sync(full = false) {
  if (!cloud.active() || !cloud.tok || !S.user) return;
  if (busy) { again = true; return; }
  busy = true; S.sync = 'sync'; emit();
  const start = Date.now(); let changed = false; touched.clear();
  try {
    await flush();
    const sending = dirty.length > 0;
    for (const x of [...dirty]) {
      if (x.c === 'days') await pushDay(x);
      else if (x.c === 'del') await cloud.del(x.sub!, x.key!).catch(e => { if (isNet(e)) throw e; });
      else if (x.c === 'quality') { const r = S.quality.get(x.id); if (r) await cloud.put('quality', x.id, r); }
      else if (x.c === 'config') await cloud.put('config', 'main', S.cfg);
      else if (x.c === 'users') { const u = await DB.get<User>('users', x.id); if (u) await cloud.put('users', x.id, pubUser(u)); }
      else if (x.c === 'products') { const p = S.products.find(y => y.code === x.id); if (p) await cloud.put('products', x.id, p); }
      else if (x.c === 'months') { const m = S.months.get(x.id); if (m) await cloud.put('months', x.id, m); }
      await done(x);
    }
    if (sending && !cloud.cfg!.link) await cloud.put('pulse', 'main', { at: Date.now() });
    // the 10-minute overlap tolerates clocks that disagree; v1 devices still stamp uploads with their edit time
    const since = full ? 0 : S.lastSync - 6e5, cut = minDate();
    const [days, months, products, config, users] = await Promise.all([cloud.since<Day>('days', since), cloud.since<Month>('months', since), cloud.since<Product>('products', since), cloud.since<Cfg>('config', since), cloud.since<User>('users', since)]);
    for (const r of await cloud.since<Q>('quality', since).catch(e => { if (/404/.test(String((e as Error).message))) return [] as Q[]; /* an older hub does not know these records */ throw e; })) if (r?.id && (r.updatedAt || 0) > (S.quality.get(r.id)?.updatedAt || 0)) { S.quality.set(r.id, r); await keepQ(); }
    const newer = (a: { updatedAt?: number }, b?: { updatedAt?: number }) => !b || (a.updatedAt || 0) > (b.updatedAt || 0);
    for (const d of days) if (isDate(d.date) && d.date >= cut) await takeDay(d);
    for (const r of months) {
      const loc = S.months.get(r.month); if (!newer(r, loc)) continue;
      const m = { ...r, daily: { ...loc?.daily, ...r.daily } };
      S.months.set(r.month, m); await DB.put('months', m); touched.add(r.month);
    }
    const ps = products.filter(r => newer(r, S.products.find(p => p.code === r.code)));
    if (ps.length) { await DB.putAll('products', ps); setProducts([...S.products.filter(p => !ps.some(r => r.code === p.code)), ...ps]); changed = true; }
    for (const c of config) if (newer(c, S.cfg)) { S.cfg = { ...DEF_CFG, ...c }; await DB.setMeta('cfg', S.cfg); setProducts(S.products); changed = true; }
    for (const r of users) { const loc = await DB.get<User>('users', r.username); if (newer(r, loc)) { await DB.put('users', { ...loc, ...r }); changed = true; } }
    if (touched.size || changed) {
      await rebuildMonths(changed ? [...S.months.keys(), ...touched] : touched, true);
      S.users = await DB.all<User>('users');
      const me = S.users.find(u => u.username === S.user?.username); if (me) S.user = me;
    }
    S.lastSync = start; await DB.setMeta('lastSync', start); S.syncErr = ''; S.sync = 'ok';
    if (S.user?.disabled) { busy = false; await logout(); toast(L('أوقف المدير هذا الحساب', 'This account was disabled by the admin'), undefined, 'err'); }
  } catch (e) { if (isUnlinked(e)) void ended(); else { S.syncErr = authErr(e); S.sync = isNet(e) ? 'offline' : 'err'; } }
  finally { busy = false; emit(); if (again) { again = false; syncSoon(100); } }
}
let mark: string | null | undefined, pulsing = false;
/** Server sync: after an upload one small document changes. The other devices look only at it, every few seconds, and fetch the rest when it moved. */
async function pulse() {
  if (pulsing) return; pulsing = true;
  while (cloud.on() && !cloud.cfg!.link && S.user) {
    await new Promise(r => setTimeout(r, 3000));
    if (document.hidden || busy || !cloud.active() || !cloud.tok) continue;
    try { const { rev } = await cloud.get('pulse', 'main'); if (mark !== undefined && rev !== mark) await sync(); mark = rev; } catch { await new Promise(r => setTimeout(r, 12000)); }
  }
  pulsing = false;
}
/** Direct link: keeps one question open on the PC, so a change made there appears here within a second. */
async function watch() {
  void pulse();
  if (watching || !cloud.cfg?.link || cloud.cfg.link.local) return;
  watching = true; let seen = -1;
  while (cloud.cfg?.link && S.user) {
    if ((document.hidden && !desktop()) || !cloud.tok) { await new Promise(r => setTimeout(r, 1500)); continue; }
    try { const s = await cloud.wait(seen); if (s !== seen) { seen = s; await sync(); } } catch (e) { if (isUnlinked(e)) { await ended(); break; } seen = -1; /* send and fetch as soon as the PC is back */ if (S.sync !== 'sync') { S.sync = 'offline'; emit(); } await new Promise(r => setTimeout(r, 4000)); }
  }
  watching = false;
}
/** Work with or without the internet. Without it nothing leaves the device or the local network; changes wait and are sent later. */
export function setNet(on: boolean) {
  localStorage.setItem('ccsd_net', on ? 'on' : 'off'); S.syncErr = '';
  if (cloud.on() && !cloud.cfg!.link) S.sync = on ? 'idle' : 'paused';
  emit(); if (on) void sync(true);
}
export async function markAllDirty() {
  await queue([...[...S.days.keys()].map(id => ({ c: 'days', id })), ...[...S.months.keys()].map(id => ({ c: 'months', id })), ...S.products.map(p => ({ c: 'products', id: p.code })), ...(await DB.all<User>('users')).map(u => ({ c: 'users', id: u.username })), { c: 'config', id: 'main' }, ...[...S.quality.keys()].map(id => ({ c: 'quality', id }))]);
}
/* for the self-repair in health.ts */
export const inner = {
  dirty: () => dirty, unsaved, queue,
  async dropDirty(keys: string[]) { dirty = dirty.filter(x => !keys.includes(keyOf(x))); S.pending = dirty.length; await DB.setMeta('dirty', dirty); },
  async replaceDay(d: Day) { S.days.set(d.date, d); S.dataV++; await DB.put('days', d); touched.add(d.date.slice(0, 7)); },
};
export async function setCloud(c: CloudCfg) {
  cloud.cfg = c; await DB.setMeta('cloud', c); S.lastSync = 0; await DB.setMeta('lastSync', 0);   // a new place: fetch everything once
  S.sync = cloud.active() ? 'idle' : 'paused'; emit();
}
/** Windows or Android: this device becomes the meeting point for the phones on the same network. */
export async function startLink() {
  const d = hub()!, i = await d.linkHost('start'); if (!i) throw new Error(L('تعذر تشغيل الربط', 'Could not start the link'));
  await DB.setMeta('dirty', dirty = []); cloud.tok = null; cloud.cfg = { apiKey: 'link', projectId: i.name, link: { ...i.link, local: true } };
  await cloud.enrol(S.user!.username, await DB.all<User>('users'));
  await setCloud({ apiKey: 'link', projectId: i.name, link: { id: i.link.id, key: '', hosts: [], port: 0, local: true } });
  await noticeDevices(true); await markAllDirty(); await sync(true); void log(L('تشغيل الربط المباشر', 'Direct link started'));
}
/** The other side ended the link: this device keeps all its data and works on alone. */
async function ended() {
  if (!cloud.on()) return; const e = authErr({ code: 'UNLINKED' });
  await forget(); S.syncErr = ''; toast(e, undefined, 'err'); void log(L('ألغى الجهاز الرئيسي الربط', 'The main device ended the link'));
}
let linked: Map<string, string> | undefined;
/** On the main device: says when a phone joins or leaves. */
export async function noticeDevices(quiet = false) {
  const i = await hub()?.linkHost('info').catch(() => null); if (!i) { linked = undefined; return; }
  const now = new Map(i.devices.map(d => [d.id, d.name] as const)), was = linked; linked = now; if (quiet || !was || !S.user) return;
  for (const [id, n] of now) if (!was.has(id)) { toast(L(`ارتبط ${n} بهذا الجهاز`, `${n} is now linked`)); void log(L('ارتبط جهاز', 'Device linked'), n); }
  for (const [id, n] of was) if (!now.has(id)) { toast(L(`ألغى ${n} الربط`, `${n} ended the link`)); void log(L('ألغى جهاز الربط', 'Device ended the link'), n); }
}
export async function unlinkDevice(id: string, name: string) { linked?.delete(id); const r = await hub()!.linkLocal({ op: 'unlink', i: id }); if (r.err) throw new Error(authErr({ code: r.err })); void log(L('فصل جهاز', 'Device unlinked'), name); }
export async function disconnectCloud() {
  if (cloud.cfg?.link?.local) await hub()?.linkHost('stop'); else if (cloud.cfg?.link && cloud.tok) await cloud.leave();
  await forget();
}
async function forget() {
  await DB.delAll('meta', ['cloud', 'token', 'dirty']); cloud.cfg = null; cloud.tok = null; dirty = []; S.pending = 0; S.sync = 'off'; emit();
}
/** Admin: creates/joins the Firebase project and uploads everything. */
export async function connectCloud(c: CloudCfg, pw: string, as?: string) {
  const name = as?.trim().toLowerCase(), own = cloud.cfg?.link?.local ? cloud.cfg.link.id : '';
  if (own && own === c.link?.id) throw new Error(L('هذا رمز هذا الجهاز نفسه. استخدم رمز الجهاز الآخر', 'This is the code of this same device. Use the code of the other one'));
  const moved = async () => { if (own) await hub()?.linkHost('stop'); };  // it was a main device itself; now it follows another
  // joining a PC with the account used there: this device continues as that account and keeps its figures
  if (c.link && name && name !== S.user!.username) {
    checkCreds(name, pw); const prev = cloud.cfg, tok = cloud.tok; cloud.cfg = c; let prof: User | null;
    try { await cloud.auth('signInWithPassword', name, pw); prof = (await cloud.get<User>('users', name)).v; } catch (e) { cloud.cfg = prev; cloud.tok = tok; throw new Error(authErr(e)); }
    await moved(); await setCloud(c); const salt = rndSalt(), me: User = { ...(await DB.get<User>('users', name)), ...(prof ?? { name, role: 'user' as const, created: Date.now() }), username: name, salt, hash: hashPw(pw, salt) } as User;
    await DB.put('users', me); S.user = me; S.users = await DB.all('users'); remember(name, true); await markAllDirty(); await sync(true); void watch(); void log(L('ربط بجهاز رئيسي', 'Linked to a main device'), c.projectId); emit(); return;
  }
  const u = (await DB.get<User>('users', S.user!.username))!;
  if (u.hash !== hashPw(pw, u.salt!)) throw new Error(L('كلمة المرور غير صحيحة', 'Wrong password'));
  if (!c.link && pw.length < 6) throw new Error(L('يتطلب Firebase ستة أحرف على الأقل. غيّر كلمة مرورك أولاً', 'Firebase needs at least 6 characters. Change your password first'));
  const prev = cloud.cfg, tok = cloud.tok; cloud.cfg = c; let joined = false;
  try {
    try { await cloud.auth('signUp', u.username, pw); } catch (e) { if (/EMAIL_EXISTS/.test(String((e as { code?: string }).code)) || c.link) { await cloud.auth('signInWithPassword', u.username, pw); joined = true; } else throw e; }
  } catch (e) { cloud.cfg = prev; cloud.tok = tok; throw new Error(authErr(e)); }
  await moved(); await setCloud(c);
  // joining an existing team: its admin decides this account's name and role
  const prof = joined ? (await cloud.get<User>('users', u.username)).v : null;
  if (prof) { Object.assign(u, prof); S.user = u; } else u.updatedAt = Date.now();
  await DB.put('users', u); S.users = await DB.all('users'); await markAllDirty(); await sync(true); void watch();
  void log(L('ربط المزامنة السحابية', 'Cloud sync connected'), c.projectId);
}

/* ---------- accounts ---------- */
const NAME_RE = /^[a-z0-9_.-]{3,24}$/;
const minPw = () => (cloud.on() && !cloud.cfg!.link ? 6 : 4);
function checkCreds(u: string, p: string) {
  if (!NAME_RE.test(u)) throw new Error(L('اسم المستخدم: 3–24 حرفاً إنجليزياً أو رقماً', 'Username: 3–24 English letters or digits'));
  if (p.length < minPw()) throw new Error(L(`كلمة المرور ${minPw()} أحرف على الأقل`, `Password must be at least ${minPw()} characters`));
}
const wrap = (e: unknown) => ((e as { code?: string })?.code || e instanceof TypeError || (e as Error)?.name === 'TimeoutError' ? new Error(authErr(e)) : e as Error);
const remember = (u: string, keep: boolean) => { localStorage.removeItem('ccsd_session'); sessionStorage.removeItem('ccsd_session'); (keep ? localStorage : sessionStorage).setItem('ccsd_session', u); };

export async function createAdmin(username: string, name: string, p: string) {
  const u = username.trim().toLowerCase(); checkCreds(u, p);
  const salt = rndSalt(), user: User = { username: u, name: name.trim() || u, role: 'admin', salt, hash: hashPw(p, salt), created: Date.now(), updatedAt: Date.now() };
  try { if (cloud.on()) { await cloud.auth('signUp', u, p); await cloud.put('users', u, pubUser(user)); } } catch (e) { throw wrap(e); }
  await DB.put('users', user); S.user = user; remember(u, true); void log(L('إنشاء حساب المدير', 'Admin account created'), u); await enter();
}
export async function login(username: string, p: string, keep: boolean) {
  const u = username.trim().toLowerCase(); checkCreds(u, p);
  let user = await DB.get<User>('users', u);
  const localOk = () => !!user?.hash && user.hash === hashPw(p, user.salt!);
  if (cloud.on()) {
    try {
      await cloud.auth('signInWithPassword', u, p);
      const prof = (await cloud.get<User>('users', u)).v, salt = rndSalt();
      user = { ...user, ...(prof ?? { name: u, role: 'user' as const }), username: u, salt, hash: hashPw(p, salt) };
      await DB.put('users', user);
    } catch (e) {
      if (isUnlinked(e) && localOk()) await ended();
      else if (!isNet(e)) throw wrap(e);
      else if (!localOk()) throw new Error(L('لا يوجد اتصال، ولم يسجل هذا المستخدم دخوله على هذا الجهاز من قبل', 'Offline, and this user has not signed in on this device before'));
    }
  } else if (!localOk()) throw new Error(L('اسم المستخدم أو كلمة المرور غير صحيحة', 'Wrong username or password'));
  if (user!.disabled) throw new Error(L('هذا الحساب موقوف', 'This account is disabled'));
  S.user = user!; remember(u, keep); void log(L('تسجيل دخول', 'Signed in')); await enter();
}
export async function logout() {
  await flush(); await log(L('تسجيل خروج', 'Signed out'));
  localStorage.removeItem('ccsd_session'); sessionStorage.removeItem('ccsd_session');
  Object.assign(S, { user: null, hist: [], redo: [], phase: 'auth', locked: false }); emit();
}
export async function checkPassword(p: string) { const u = await DB.get<User>('users', S.user!.username); return !!u?.hash && u.hash === hashPw(p, u.salt!); }
export async function changePassword(old: string, next: string) {
  if (!(await checkPassword(old))) throw new Error(L('كلمة المرور الحالية غير صحيحة', 'Current password is wrong'));
  if (next.length < minPw()) throw new Error(L('كلمة المرور الجديدة قصيرة', 'New password is too short'));
  try { if (cloud.on()) await cloud.changePw(next); } catch (e) { throw wrap(e); }
  const u = (await DB.get<User>('users', S.user!.username))!; u.salt = rndSalt(); u.hash = hashPw(next, u.salt); await DB.put('users', u); S.user = u;
  void log(L('تغيير كلمة المرور', 'Password changed'));
}
export async function addUser(username: string, name: string, p: string, role: User['role']) {
  const u = username.trim().toLowerCase(); checkCreds(u, p);
  if (await DB.get('users', u)) throw new Error(L('الاسم مستخدم مسبقاً', 'Username already exists'));
  const salt = rndSalt(), user: User = { username: u, name: name.trim() || u, role, salt, hash: hashPw(p, salt), created: Date.now(), updatedAt: Date.now() };
  try { if (cloud.on()) { await cloud.auth('signUp', u, p, false); await cloud.put('users', u, pubUser(user)); } } catch (e) { throw wrap(e); }
  await DB.put('users', user); S.users = await DB.all('users'); void log(L('إضافة مستخدم', 'User added'), u); emit();
}
export async function toggleUser(username: string) {
  const u = await DB.get<User>('users', username); if (!u) return;
  u.disabled = !u.disabled; u.updatedAt = Date.now(); await DB.put('users', u); S.users = await DB.all('users'); await queue([{ c: 'users', id: username }]);
  void log(u.disabled ? L('إيقاف مستخدم', 'User disabled') : L('تفعيل مستخدم', 'User enabled'), username); emit();
}
export async function saveProduct(p: Product, isNew: boolean) {
  if (!p.code || !p.name) throw new Error(L('الكود والوصف مطلوبان', 'Code and description are required'));
  if (isNew && S.products.some(x => x.code === p.code)) throw new Error(L('الكود موجود مسبقاً', 'Code already exists'));
  const np = { ...p, updatedAt: Date.now(), updatedBy: S.user!.username };
  await DB.put('products', np); setProducts([...S.products.filter(x => x.code !== p.code), np]); await queue([{ c: 'products', id: p.code }]);
  void log(isNew ? L('إضافة صنف', 'SKU added') : L('تعديل صنف', 'SKU edited'), p.code); emit();
}
export async function saveCfg(c: Partial<Cfg>, what = L('تعديل حدود التنبيه', 'Thresholds changed')) {
  S.cfg = { ...S.cfg, ...c, updatedAt: Date.now(), updatedBy: S.user?.username || '' };
  await DB.setMeta('cfg', S.cfg); setProducts(S.products); await queue([{ c: 'config', id: 'main' }]); void log(what); emit();
}

/* ---------- quality records ---------- */
const learned = () => Object.fromEntries([...S.quality.values()].filter(r => r.kind === 'learn').map(r => [r.id.slice(6), r as Learn]));
async function keepQ() { setLearning(learned()); S.qV++; await DB.setMeta('quality', [...S.quality.values()]); }
export async function saveQ<T extends Q>(r: T) {
  S.quality.set(r.id, { ...r, updatedAt: Date.now(), updatedBy: S.user?.username || '' }); await keepQ(); await queue([{ c: 'quality', id: r.id }]); emit();
}
export const listQ = <T extends Q>(kind: T['kind']) => [...S.quality.values()].filter(r => r.kind === kind && !r.deleted) as T[];
/** A person accepted or took back a correction: that kind of cause is trusted more, or less, from now on. */
/** Remembers a correction for the daily report of its day. */
export const noteFix = (x: { kind: string; p: { code: string }; date: string; size: number }, c: { id: string; title: string; prevent: string; fix?: Change[]; fixText?: string }, auto: boolean) => saveQ<Fix>({ id: `fix-${x.date}-${x.p.code}-${x.kind}-${c.id}`.replace(/[^\w.-]/g, '_'), kind: 'fix', date: x.date, code: x.p.code, what: x.kind, size: x.size, cause: c.title, text: c.fixText ?? '', prevent: c.prevent, auto, by: S.user?.name ?? '', at: Date.now(), changes: c.fix ?? [] });
export async function teach(cause: string, ok: boolean) { const id = 'learn-' + cause, r = (S.quality.get(id) as Learn) ?? { id, kind: 'learn', ok: 0, no: 0 }; await saveQ<Learn>({ ...r, ok: r.ok + (ok ? 1 : 0), no: r.no + (ok ? 0 : 1) }); }

/* ---------- backup ---------- */
export async function backupText() {
  await flush();
  return JSON.stringify({ app: 'ccsd_stock', v: 3, ver: APP_VERSION, at: new Date().toISOString(), products: S.products, days: [...S.days.values()], months: [...S.months.values()], users: await DB.all('users'), trash: S.trash, cfg: S.cfg, quality: [...S.quality.values()] });
}
/** Merges a v1/v2/v3 backup into this device. Nothing newer on the device is overwritten. */
export async function restoreBackup(text: string) {
  let o: any; try { o = JSON.parse(text); } catch { o = null; }
  if (o?.app !== 'ccsd_stock') throw new Error(L('هذا الملف ليس نسخة احتياطية لهذا التطبيق', 'This file is not a backup from this app'));
  await flush();
  const list = (k: string): any[] => (Array.isArray(o[k]) ? o[k] : []), q: Dirty[] = [];
  const ps: Product[] = list('products').filter(x => typeof x?.code === 'string' && typeof x.name === 'string' && !((S.products.find(p => p.code === x.code)?.updatedAt || 0) > (x.updatedAt || 0)));
  await DB.putAll('products', ps); setProducts([...S.products.filter(p => !ps.some(x => x.code === p.code)), ...ps]); ps.forEach(p => q.push({ c: 'products', id: p.code }));
  if (o.cfg && (o.cfg.updatedAt || 0) > (S.cfg.updatedAt || 0)) { S.cfg = { ...DEF_CFG, ...o.cfg }; await DB.setMeta('cfg', S.cfg); setProducts(S.products); q.push({ c: 'config', id: 'main' }); }
  for (const r of list('quality') as Q[]) if (typeof r?.id === 'string' && (r.updatedAt || 0) > (S.quality.get(r.id)?.updatedAt || 0)) { S.quality.set(r.id, r); q.push({ c: 'quality', id: r.id }); }
  await keepQ();
  const ds: Day[] = list('days').filter(d => isDate(d?.date) && d.data && typeof d.data === 'object').map(d => mergeDay(S.days.get(d.date), { ...d, ts: d.ts || {} }));
  await DB.putAll('days', ds); ds.forEach(d => { S.days.set(d.date, d); q.push({ c: 'days', id: d.date }); });
  for (const m of list('months') as Month[]) {
    if (!/^\d{4}-\d{2}$/.test(m?.month)) continue;
    const loc = S.months.get(m.month); S.months.set(m.month, { ...m, ...loc, daily: { ...m.daily, ...loc?.daily } });
  }
  const tr = list('trash').filter(t => t?.id && isDate(t.date)); await DB.putAll('trash', tr);
  const have = await DB.all<User>('users');
  if (!have.length || isAdmin()) await DB.putAll('users', list('users').filter(u => NAME_RE.test(u?.username) && !have.some(h => h.username === u.username)));
  S.users = await DB.all('users'); S.dataV++;
  await rebuildMonths([...S.months.keys(), ...ds.map(d => d.date.slice(0, 7))]); await queue(q); await retention(); S.trash = await DB.all('trash');
  void log(L('استعادة نسخة', 'Backup restored')); emit();
  return ds.length;
}
export async function dailyBackup(force = false) {
  if (!hasAutoBackup() || (!force && (await DB.meta('autoBackup')) === today())) return false;
  if (!filledDays().length) return false;
  const ok = await autoBackup(`CCSD_Auto_${today()}.json`, await backupText());
  if (ok) await DB.setMeta('autoBackup', today());
  return ok;
}

/* ---------- start-up ---------- */
async function retention() {
  const cut = minDate(), old = [...S.days.keys()].filter(d => d < cut);
  if (old.length) {
    await rebuildMonths(old.map(d => d.slice(0, 7)));
    await DB.delAll('days', old); old.forEach(d => S.days.delete(d));
    await queue(old.map(key => ({ c: 'del', id: 'days/' + key, sub: 'days', key })));
  }
  const cm = addMonths(today().slice(0, 7), 1 - KEEP_MONTHS), oldM = [...S.months.keys()].filter(m => m < cm);
  await DB.delAll('months', oldM); oldM.forEach(m => S.months.delete(m));
  const now = Date.now();
  await DB.delAll('log', (await DB.all<LogRow>('log')).filter(l => l.ts < now - 365 * 864e5).map(l => l.id!));
  await DB.delAll('trash', S.trash.filter(t => t.at < now - TRASH_DAYS * 864e5).map(t => t.id));
  S.trash = S.trash.filter(t => t.at >= now - TRASH_DAYS * 864e5);
}
async function enter() {
  S.users = await DB.all('users'); S.date = today(); S.view = 'home'; S.hist = []; S.redo = []; trail.length = 0; S.phase = 'app'; emit();
  void sync(); void watch(); setTimeout(() => void dailyBackup().catch(() => {}), 4000);
}
export async function init() {
  try { await DB.open(); } catch { S.phase = 'fatal'; return emit(); }
  void navigator.storage?.persist?.().catch(() => {});
  if (!(await DB.all('products')).length) await DB.putAll('products', seed.products);
  if (!(await DB.meta('seeded'))) {
    // first run: the figures from the Excel workbooks, stamped with the oldest edit time so any later edit wins
    const out: Day[] = [];
    for (const [date, d] of Object.entries(seed.days as unknown as Record<string, { data: Record<string, Row>; g5?: Row }>)) {
      if (date < minDate() || await DB.get('days', date)) continue;
      const data = d.g5 ? { ...d.data, [G5]: d.g5 } : d.data;
      out.push({ date, data, ts: Object.fromEntries(Object.entries(data).map(([c, r]) => [c, Object.fromEntries(Object.keys(r).map(f => [f, 1]))])), updatedAt: 1, updatedBy: 'excel' });
    }
    await DB.putAll('days', out); await DB.setMeta('seeded', 1);
  }
  S.cfg = { ...DEF_CFG, ...(await DB.meta<Cfg>('cfg')) }; for (const r of (await DB.meta<Q[]>('quality')) ?? []) S.quality.set(r.id, r); setLearning(learned());
  const [products, days, months, trash, users] = await Promise.all([DB.all<Product>('products'), DB.all<Day>('days'), DB.all<Month>('months'), DB.all<Trash>('trash'), DB.all<User>('users')]);
  setProducts(products); S.trash = trash; S.users = users;
  for (const d of days) S.days.set(d.date, d.ts ? d : { ...d, ts: {} });
  for (const m of months) S.months.set(m.month, m);
  cloud.cfg = (await DB.meta<CloudCfg>('cloud')) ?? null; cloud.tok = (await DB.meta<any>('token')) ?? null;
  S.lastSync = (await DB.meta<number>('lastSync')) || 0; dirty = (await DB.meta<Dirty[]>('dirty')) || []; S.pending = dirty.length; S.sync = !cloud.on() ? 'off' : cloud.active() ? 'idle' : 'paused';
  hub()?.onLink(() => { if (cloud.cfg?.link?.local) { syncSoon(40); void noticeDevices(); } }); if (cloud.cfg?.link?.local) void noticeDevices(true);
  await rebuildMonths([...S.days.keys()].map(d => d.slice(0, 7))); await retention();

  setInterval(() => { if (S.user && (cloud.cfg?.link || navigator.onLine !== false)) void sync(); }, 60000);
  addEventListener('online', () => void sync());
  addEventListener('offline', () => { if (cloud.active() && !cloud.cfg!.link) { S.sync = 'offline'; emit(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flush().then(() => { if (cloud.cfg?.link) void sync(); }); else void sync(); });
  addEventListener('pagehide', () => void flush());
  window.flushSave = flush; window.desktop?.onFlush(flush);

  const sid = localStorage.getItem('ccsd_session') || sessionStorage.getItem('ccsd_session');
  const u = sid ? users.find(x => x.username === sid) : undefined;
  if (u && !u.disabled) { S.user = u; if (localStorage.getItem('ccsd_lock') !== null && localStorage.getItem('ccsd_lock') !== '0') S.locked = true; await enter(); }
  else { S.phase = 'auth'; emit(); }
}
export const num = N;
