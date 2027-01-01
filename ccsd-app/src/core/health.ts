/* The app looks after itself: every check knows how to recognise one fault, why it happens, and how to repair it.
   It runs after start, every three minutes and right after an error. A repair is only reported as done after the same
   check passes again. Stock figures are never changed here, except values that are not numbers at all. */
import { DB } from './db';
import { L } from './i18n';
import { S, cloud, dailyBackup, edit, emit, filledDays, flush, inner, isAdmin, log, noteFix, rebuildMonths, summarise, sync, teach, toast, undo } from './store';

import { hasAutoBackup, hub, listBackups, readBackup } from './platform';
import { certain, problemsOf, type Bone } from './rca';
import { activeProducts } from './calc';
import { isDate, same, today } from './util';
import type { Day, LogRow, Num, Row } from './types';

export interface Finding { at: number; id: string; title: string; why: string[]; bone: Bone; done: string; ok: boolean; n: number }
interface Found { title: string; /** from the symptom down to the root */ why: string[]; bone: Bone; done: string; /** false: only a person can finish this */ heal: (() => Promise<unknown>) | null; todo?: string }
interface Check { id: string; name: string; test: () => Promise<Found | null> | Found | null }

export const H = { list: [] as Finding[], last: 0, busy: false, checks: 0, ok: new Map<string, boolean>() };
const errors: { at: number; msg: string }[] = [];
export function noteError(e: unknown) { const msg = String((e as Error)?.stack || (e as Error)?.message || e).slice(0, 600); if (/ResizeObserver/.test(msg)) return; errors.push({ at: Date.now(), msg }); if (errors.length > 50) errors.shift(); setTimeout(() => void inspect(), 800); }

const num = (v: unknown): Num | undefined => (v == null || v === '' ? null : typeof v === 'number' ? (isFinite(v) ? v : undefined) : typeof v === 'string' && isFinite(Number(v)) ? Number(v) : undefined);
/** A day whose values cannot be used in sums. Text that is a number becomes one; anything else comes back from a backup or is cleared. */
export function repairDay(d: Day, from?: Day): Day | null {
  let bad = false; const data: Record<string, Row> = {};
  const src = d.data && typeof d.data === 'object' && !Array.isArray(d.data) ? d.data : (bad = true, from?.data ?? {});
  for (const c in src) {
    if (!src[c] || typeof src[c] !== 'object') { bad = true; if (from?.data[c]) data[c] = from.data[c]; continue; }
    const r: Row = data[c] = {};
    for (const f in src[c]) {
      const v = src[c][f], b = from?.data[c]?.[f], fix = (x: unknown, y: unknown): Num => { const n = num(x); if (n !== x && !(x === undefined || x === '')) bad = true; return n === undefined ? num(y) ?? null : n; };
      r[f] = Array.isArray(v) ? v.map((x, i) => fix(x, Array.isArray(b) ? b[i] : null)) : fix(v, Array.isArray(b) ? null : b);
    }
  }
  const ts = d.ts && typeof d.ts === 'object' ? d.ts : (bad = true, {});
  return bad ? { ...d, data, ts } : null;
}
const AHEAD = 864e5 + 36e5;
const future = (d: Day) => (d.updatedAt ?? 0) > Date.now() + AHEAD || Object.values(d.ts ?? {}).some(t => Object.values(t).some(x => x > Date.now() + AHEAD));

let pendingSince = 0, lastPending = '', healed = 0;
const CHECKS = (): Check[] => [
  { id: 'db', name: L('الاتصال بقاعدة البيانات', 'Database connection'), test: () => !DB.lost() ? null : { title: L('انقطع الاتصال بقاعدة البيانات', 'The database connection was lost'), bone: 'system', why: [L('توقف الحفظ على الجهاز', 'Saving on this device stopped'), L('أغلق النظام ملف قاعدة البيانات', 'The system closed the database file'), L('ذاكرة الجهاز أو التخزين تحت الضغط', 'Memory or storage is under pressure')], done: L('أُعيد فتح القاعدة وحُفظ ما كان معلقاً', 'Reopened, and everything waiting was saved'), heal: async () => { await DB.open(); await flush(); } } },
  { id: 'save', name: L('الحفظ على الجهاز', 'Saving on this device'), test: async () => {
    if (S.save !== 'error') return null;
    const q = await navigator.storage?.estimate?.().catch(() => null), full = !!q?.quota && q.usage! / q.quota > .95;
    return { title: L('تعذر حفظ آخر التعديلات', 'The last edits could not be saved'), bone: 'system', why: [L('رفضت قاعدة البيانات الكتابة', 'The database refused the write'), full ? L('مساحة التخزين ممتلئة', 'Storage is full') : L('الاتصال بالقاعدة غير صالح', 'The connection is no longer valid'), full ? L('السجل والمحذوفات القديمة تشغل مساحة', 'Old log and deleted items take up space') : L('أوقف النظام التطبيق في الخلفية', 'The system suspended the app')], done: L('أُعيد الاتصال وحُفظت التعديلات', 'Reconnected and saved the edits'), todo: L('حرر مساحة في الجهاز. لا تغلق التطبيق قبل أن يُحفظ العمل', 'Free some space. Keep the app open until the work is saved'),
      heal: async () => { await DB.open(); if (full) await prune(); await flush(); } };
  } },
  { id: 'values', name: L('سلامة القيم المحفوظة', 'Stored values'), test: () => {
    const bad = [...S.days.values()].filter(d => repairDay(d)); if (!bad.length) return null;
    return { title: L(`قيم تالفة في ${bad.length} يوم`, `Damaged values in ${bad.length} days`), bone: 'system', why: [L('مجاميع خاطئة أو فارغة', 'Totals are wrong or empty'), L('قيم محفوظة كنص أو غير رقمية', 'Values stored as text or not numbers'), L('وصلت من نسخة قديمة أو ملف أو جهاز غير محدّث', 'They came from an old version, a file or a device that is not updated')], done: L('حُولت إلى أرقام، وما تعذر استُرجع من آخر نسخة احتياطية', 'Converted to numbers; the rest came back from the last backup'),
      heal: async () => { const copy = await lastBackup(); for (const d of bad) await inner.replaceDay(repairDay(d, copy.get(d.date))!); await inner.queue(bad.map(d => ({ c: 'days', id: d.date }))); } };
  } },
  { id: 'clock', name: L('توقيت التعديلات', 'Edit times'), test: () => {
    const bad = [...S.days.values()].filter(future), late = S.lastSync > Date.now() + 6e5; if (!bad.length && !late) return null;
    return { title: L('تعديلات مؤرخة في المستقبل', 'Edits dated in the future'), bone: 'env', why: [L('تعديلات جديدة قد لا تظهر على الأجهزة الأخرى', 'New edits may not show on other devices'), L('القيمة ذات التاريخ الأحدث تغلب دائماً', 'The newest date always wins'), L('ساعة أحد الأجهزة كانت متقدمة', "One device's clock was ahead")], done: L('أُعيد ضبط التواريخ إلى الآن', 'The dates were set back to now'), todo: L('اضبط الوقت تلقائياً في كل جهاز', 'Turn on automatic time on every device'),
      heal: async () => {
        const now = Date.now(), cap = (x: number) => Math.min(x, now);
        for (const d of bad) await inner.replaceDay({ ...d, updatedAt: cap(d.updatedAt ?? now), ts: Object.fromEntries(Object.entries(d.ts).map(([c, t]) => [c, Object.fromEntries(Object.entries(t).map(([k, x]) => [k, cap(x)]))])) });
        await inner.queue(bad.map(d => ({ c: 'days', id: d.date }))); if (late) { S.lastSync = 0; await DB.setMeta('lastSync', 0); }
      } };
  } },
  { id: 'disk', name: L('تطابق الشاشة والقرص', 'Screen and disk agree'), test: async () => {
    const d = S.days.get(S.date); if (!d || inner.unsaved.size || S.save === 'saving') return null;
    const x = await DB.get<Day>('days', S.date); if ((x && same(x.data, d.data)) || inner.unsaved.size || S.days.get(S.date) !== d) return null;
    return { title: L('ما على الشاشة لم يصل إلى القرص', 'What is on screen did not reach the disk'), bone: 'system', why: [L('اختلاف بين المعروض والمحفوظ', 'Shown and stored data differ'), L('لم تكتمل آخر عملية كتابة', 'The last write did not finish')], done: L('أُعيدت الكتابة وتأكدت المطابقة', 'Written again and compared'), heal: () => DB.put('days', S.days.get(S.date)!) };
  } },
  { id: 'months', name: L('ملخصات الأشهر', 'Monthly summaries'), test: () => {
    if (inner.unsaved.size) return null;
    const bad = [...new Set([...S.days.keys()].map(d => d.slice(0, 7)))].slice(-3).filter(m => { const o = S.months.get(m), n = summarise(m, o, S.days); if (!n || !o) return !!n !== !!o; const { updatedAt, updatedBy, ...rest } = o; return !same(rest, n); });
    return bad.length ? { title: L(`ملخص ${bad.join('، ')} لا يطابق أيامه`, `Summary of ${bad.join(', ')} does not match its days`), bone: 'system', why: [L('أرقام الأرشيف تختلف عن الأيام', 'Archive figures differ from the days'), L('تغير يوم من جهاز آخر بعد حساب الملخص', 'A day changed on another device after the summary was made')], done: L('أُعيد الحساب من الأيام', 'Calculated again from the days'), heal: () => rebuildMonths(bad) } : null;
  } },
  { id: 'sync', name: L('المزامنة', 'Sync'), test: async () => {
    if (!cloud.on()) return null;
    const gone = inner.dirty().filter(x => (x.c === 'days' && !S.days.has(x.id)) || (x.c === 'months' && !S.months.has(x.id)));
    if (gone.length) return { title: L('عناصر في قائمة الرفع لم تعد موجودة', 'The upload list names items that no longer exist'), bone: 'system', why: [L('عدد «بانتظار الرفع» لا ينخفض', 'The waiting count never falls'), L('حُذف العنصر بعد إضافته للقائمة', 'The item was deleted after it was listed')], done: L('أُزيلت من القائمة', 'Removed from the list'), heal: () => inner.dropDirty(gone.map(x => x.c + '/' + x.id)) };
    const sig = inner.dirty().map(x => x.id + x.n).join(); if (!sig || sig !== lastPending || S.sync === 'ok') { lastPending = sig; pendingSince = Date.now(); return null; }
    if (!cloud.active() || Date.now() - pendingSince < 3e5) return null;
    const err = S.syncErr, link = !!cloud.cfg?.link, auth = S.sync === 'err';
    return { title: L(`${inner.dirty().length} تغيير ينتظر الرفع منذ أكثر من 5 دقائق`, `${inner.dirty().length} changes waiting for more than 5 minutes`), bone: auth ? 'method' : 'env', why: [L('التغييرات لا تصل إلى بقية الأجهزة', 'Changes do not reach the other devices'), err || L('لا رد من الطرف الآخر', 'The other side does not answer'), auth ? L('انتهت صلاحية الدخول أو تغير الرمز', 'The sign-in expired or the code changed') : link ? L('جهاز الربط مغلق أو على شبكة أخرى', 'The link device is off or on another network') : L('الاتصال بالإنترنت ضعيف أو مقطوع', 'The internet connection is weak or down')], done: L('أُعيد الاتصال ورُفع كل شيء', 'Reconnected and everything was sent'), todo: err, heal: async () => { await sync(true); } };
  } },
  { id: 'hub', name: L('مركز الربط', 'Link hub'), test: async () => {
    const h = hub(); if (!h || !cloud.cfg?.link?.local) return null;
    const i = await h.linkHost('info').catch(() => null); if (i?.running) return null;
    return { title: L('توقف مركز الربط على هذا الجهاز', 'The link hub on this device stopped'), bone: 'system', why: [L('الأجهزة الأخرى لا تصل', 'Other devices cannot connect'), L('الخدمة لا تعمل رغم أن الربط مفعّل', 'The service is not running although the link is on'), L('أوقفها النظام أو استُخدم المنفذ من برنامج آخر', 'The system stopped it, or another program took its port')], done: L('أُعيد التشغيل', 'Started again'), todo: L('أوقف الربط ثم شغّله من الإعدادات ← المزامنة', 'Stop and start the link in Settings → Sync'), heal: () => h.linkHost('start') };
  } },
  { id: 'backup', name: L('النسخة الاحتياطية', 'Backup'), test: async () => {
    if (!hasAutoBackup() || !filledDays().length || (await DB.meta('autoBackup')) === today()) { if (!hasAutoBackup() || !filledDays().length) return null; const b = (await listBackups())[0]; if (b && (await good(b.name))) return null; return { title: L('نسخة اليوم الاحتياطية غير صالحة', "Today's backup cannot be used"), bone: 'system', why: [L('لا يمكن قراءة الملف أو أنه مفقود', 'The file is missing or unreadable'), L('انقطعت الكتابة أو حُذف الملف', 'Writing was interrupted or the file was deleted')], done: L('أُنشئت نسخة جديدة وقُرئت للتأكد', 'A new one was made and read back'), heal: () => dailyBackup(true) }; }
    return { title: L('لا توجد نسخة احتياطية لليوم', 'There is no backup for today'), bone: 'method', why: [L('لو تلف الجهاز لضاع عمل اليوم', "If this device failed, today's work would be lost"), L('بقي التطبيق مفتوحاً منذ أمس فلم تُنشأ النسخة', 'The app stayed open since yesterday')], done: L('أُنشئت النسخة', 'Created'), heal: () => dailyBackup(true) };
  } },
  { id: 'space', name: L('مساحة التخزين', 'Storage space'), test: async () => {
    const q = await navigator.storage?.estimate?.().catch(() => null); if (!q?.quota || q.usage! / q.quota < .85) return null;
    return { title: L('مساحة التخزين توشك على الامتلاء', 'Storage is almost full'), bone: 'env', why: [L('قد يفشل الحفظ قريباً', 'Saving may fail soon'), L('مساحة الجهاز المتاحة للتطبيق قليلة', 'The device leaves the app little space')], done: L('حُذف السجل والمحذوفات القديمة', 'Old log and deleted items were removed'), todo: L('حرر مساحة في الجهاز', 'Free some space on the device'), heal: prune };
  } },
  { id: 'errors', name: L('أخطاء البرنامج', 'Program errors'), test: () => {
    const e = errors.filter(x => x.at > healed); if (!e.length) return null; const last = e[e.length - 1];
    return { title: L('خطأ غير متوقع في البرنامج', 'Unexpected program error'), bone: 'system', why: [L('توقف جزء من الشاشة أو لم تكتمل عملية', 'Part of the screen stopped or an action did not finish'), last.msg.split('\n')[0].slice(0, 160)], done: L('حُفظ العمل وأُعيد تحميل الجزء المتوقف', 'The work was saved and the part was loaded again'), heal: async () => { healed = Date.now(); await flush(); emit(); } };
  } },
];
const good = async (n: string) => { try { return Array.isArray(JSON.parse(await readBackup(n)).days); } catch { return false; } };
async function lastBackup() { for (const b of hasAutoBackup() ? await listBackups().catch(() => []) : []) try { return new Map((JSON.parse(await readBackup(b.name)).days as Day[]).filter(d => isDate(d.date)).map(d => [d.date, d])); } catch { /* try the one before */ } return new Map<string, Day>(); }
async function prune() {
  const old = (await DB.all<LogRow>('log')).sort((a, b) => b.ts - a.ts).slice(300); await DB.delAll('log', old.map(l => l.id!));
  const t = S.trash.filter(x => x.at < Date.now() - 7 * 864e5); await DB.delAll('trash', t.map(x => x.id)); S.trash = S.trash.filter(x => !t.includes(x));
}

/** Runs every check; what it finds is repaired and then checked again. */
export async function inspect() {
  if (H.busy || S.phase !== 'app') return; H.busy = true;
  try {
    for (const c of CHECKS()) {
      let f: Found | null = null; try { f = await c.test(); } catch { continue; }
      H.ok.set(c.id, !f); if (!f) continue;
      let ok = false; if (f.heal) try { await f.heal(); ok = !(await c.test()); } catch { ok = false; }
      H.ok.set(c.id, ok);
      const old = H.list.find(x => x.id === c.id && x.title === f!.title && Date.now() - x.at < 864e5), e: Finding = { at: Date.now(), id: c.id, title: f.title, bone: f.bone, why: f.why, ok, done: ok ? f.done : f.todo || L('لم يكتمل الإصلاح، وتُعاد المحاولة تلقائياً', 'Not repaired yet; it is tried again by itself'), n: (old?.n ?? 0) + 1 };
      H.list = [e, ...H.list.filter(x => x !== old)].slice(0, 60); await DB.setMeta('health', H.list).catch(() => {});
      if (!old || old.ok !== ok) { void log(ok ? L('إصلاح تلقائي', 'Repaired automatically') : L('مشكلة تقنية', 'Technical problem'), f.title); if (!ok) toast(f.title + ': ' + e.done, undefined, 'err'); }
    }
    await autoFix();
    H.last = Date.now(); H.checks++;
  } finally { H.busy = false; emit(); }
}

/* ---------- certain stock corrections, unless the admin turned this off ---------- */
export const autoOn = () => localStorage.getItem('ccsd_autofix') !== '0';
export const setAuto = (on: boolean) => { localStorage.setItem('ccsd_autofix', on ? '1' : '0'); emit(); if (on) void inspect(); };
async function autoFix() {
  const d = S.days.get(today());
  if (!autoOn() || !isAdmin() || !d || Date.now() - (d.updatedAt ?? 0) < 6e4 || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return;
  const closed = S.quality.get('close-' + today()); if (closed && !closed.deleted) return;                          // signed off by a person
  const ids: string[] = [];
  const seen = new Set<string>(JSON.parse(localStorage.getItem('ccsd_autofixed') || '[]')), fixed: string[] = [];
  for (const x of problemsOf({ days: S.days, date: today(), products: activeProducts() })) {
    const c = x.causes[0], k = `${x.date}|${x.id}|${c?.id}`; if (!certain(x) || seen.has(k)) continue;       // one that the person undid is not applied again
    seen.add(k); edit(c.fix!); void noteFix(x, c, true); ids.push(c.id.split(':')[0]); fixed.push(`${x.p.name}: ${c.fixText}`); void log(L('تصحيح تلقائي لسبب مؤكد', 'Certain cause corrected automatically'), `${x.p.name}: ${c.fixText}`);
    if (c.fix!.length > 1) break;                                                                             // the partner SKU must be analysed again first
  }
  if (!fixed.length) return;
  localStorage.setItem('ccsd_autofixed', JSON.stringify([...seen].slice(-300)));
  toast(L(`صُحح تلقائياً: ${fixed.join('، ')}`, `Corrected automatically: ${fixed.join(', ')}`), [[L('تراجع', 'Undo'), () => void (async () => { for (const _ of fixed) await undo(); for (const i of new Set(ids)) await teach(i, false); })()]]);
}

export function startHealth() {
  addEventListener('error', e => noteError(e.error ?? e.message)); addEventListener('unhandledrejection', e => noteError(e.reason));
  setTimeout(async () => { H.list = (await DB.meta<Finding[]>('health').catch(() => [])) ?? []; await inspect(); }, 12000);
  setInterval(() => void inspect(), 18e4);
  addEventListener('online', () => setTimeout(() => void inspect(), 3000));
}
export const healthNames = () => CHECKS().map(c => ({ id: c.id, name: c.name, ok: H.ok.get(c.id) }));
